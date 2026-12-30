import {usage, sumUsage} from './usage.js';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { Codex } from './codex.js';
import {AntigravityHeadless} from './antigravity.js';
import { effortLevels } from './public/profile.js';
import { textInput } from './security.js';

export const providerModels = { codex: 'gpt-6.1-sol', claude: 'sonnet', antigravity:'default', openai: '' };
export const providerNames = { codex: 'Codex', claude: 'Claude Code', antigravity:'Antigravity CLI', openai: 'OpenAI-compatible API' };

export function validateProvider(input, previous = {}) {
  if(input.type==='gemini')input={...input,type:'antigravity',model:'default',effort:'default'};
  if (!Object.hasOwn(providerModels, input.type)) throw new Error('Choose Codex, Claude Code, Antigravity CLI, or an OpenAI-compatible API.');
  const model = input.model ?? providerModels[input.type];
  if (typeof model !== 'string' || model.length > 200 || /[\x00-\x1f\x7f]/.test(model) || !model.trim()) throw new Error('Enter a model name (up to 200 characters).');
  const effort = input.effort ?? (input.type === previous.type && model.trim() === previous.model ? previous.effort : undefined) ?? 'default';
  if (!effortLevels[input.type].includes(effort)) throw new Error('Choose a reasoning effort supported by this provider.');
  const baseUrl = input.baseUrl ?? previous.baseUrl ?? 'https://api.openai.com/v1';
  if (typeof baseUrl !== 'string' || baseUrl.length > 2000) throw new Error('Enter an API base URL.');
  let url;
  try { url = new URL(baseUrl); } catch { throw new Error('Enter a valid API base URL.'); }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('Use an HTTP(S) API base URL without credentials, query, or fragment.');
  const normalizedUrl = url.href.replace(/\/$/, '');
  const apiKey = input.apiKey === undefined || input.apiKey === '' ? (normalizedUrl === previous.baseUrl ? previous.apiKey || '' : '') : input.apiKey;
  if (typeof apiKey !== 'string' || apiKey.length > 4000 || /[\x00-\x20\x7f]/.test(apiKey)) throw new Error('Enter a valid API key.');
  return { type: input.type, model: model.trim(), effort, baseUrl: normalizedUrl, apiKey, configured: true };
}

export const publicProvider = config => ({ type: config.type, model: config.model, effort:config.effort || 'default', baseUrl: config.baseUrl, hasApiKey: !!config.apiKey, configured: !!config.configured });

function codexLimits(data) {
  const limits=Object.values(data.rateLimitsByLimitId || (data.rateLimits ? {[data.rateLimits.limitId || 'codex']:data.rateLimits} : {}));
  return limits.flatMap(limit=>['primary','secondary'].filter(key=>limit[key]).map(key=>({
    id:`${limit.limitId || 'codex'}-${key}`, name:limit.limitName || limit.limitId || 'Codex',
    windowMinutes:limit[key].windowDurationMins, usedPercent:limit[key].usedPercent, resetsAt:limit[key].resetsAt,
  })));
}

// Adapt additional providers to the existing task/tool protocol.
export class AIProvider extends EventEmitter {
  constructor({ config, home, workspace, isolated = false, codex, fetch = globalThis.fetch, query, claudeCommand = (process.env.ODWYN_CLAUDE_COMMAND ?? process.env.SIDEKICK_CLAUDE_COMMAND) || 'claude', claudeAuth, antigravityCommand, antigravityConfigDirectory }) {
    super(); this.config = config; this.workspace = workspace; this.fetch = fetch; this.query = query; this.claudeCommand = claudeCommand; this.claudeAuth = claudeAuth;
    this.env = isolated ? {...process.env,CLAUDE_CONFIG_DIR:join(home,'claude'),ANTHROPIC_API_KEY:undefined,ANTHROPIC_AUTH_TOKEN:undefined,CLAUDE_CODE_OAUTH_TOKEN:undefined} : process.env;
    this.codex = codex || new Codex({ home, workspace, isolated, ...(isolated ? {mcpHome:home} : {}), model: config.model, effort:config.effort });
    this.antigravity=new AntigravityHeadless({command:antigravityCommand,configDirectory:antigravityConfigDirectory});
    this.pending = new Map(); this.token = {}; this.thread = null; this.run = null;
    for (const event of ['notification', 'request', 'disconnect', 'protocolError']) this.codex.on(event, (...args) => {
      if (this.config.type !== 'codex') return;
      if (event === 'notification' && args[0].method === 'account/rateLimits/updated') this.updateUsage({limits:codexLimits(args[0].params)});
      this.emit(event, ...args);
    });
  }
  async prepare() {
    if(this.config.type==='codex')await this.codex.start?.();
    else if(this.config.type==='claude')await Promise.all([import('@anthropic-ai/claude-agent-sdk'),import('zod')]);
    // API providers have no persistent process to start; CLI turns need their real prompt and tool policy.
  }
  get sessionKey() { return this.config.type==='codex' ? this.codex.sessionKey : undefined; }
  get key() { return JSON.stringify([this.config.type, this.config.model, this.config.type === 'openai' ? this.config.baseUrl : '']); }
  get child() { return this.config.type === 'codex' ? this.codex.child : this.token; }
  configure(config) { this.stop(); this.config = config; this.codex.model = config.model; this.codex.effort = config.effort; this.thread = null; this.usage = null; }

  updateUsage(data) {
    this.usage={...this.usage,...data,updatedAt:new Date().toISOString()};
    this.emit('notification',{method:'odwyn/usage/updated',params:{usage:this.usage}});
  }

  async readUsage() {
    if (this.config.type === 'codex') {
      const token=this.token, data=await this.codex.request('account/rateLimits/read',{});
      if (token === this.token) this.updateUsage({limits:codexLimits(data)});
    } else if (this.config.type === 'antigravity') {
      const token=this.token, limits=await this.antigravity.usageLimits();
      if (token === this.token) this.updateUsage({limits});
    }
    return this.usage || null;
  }

  async listModels(config = this.config) {
    if (config.type === 'codex') {
      const models = []; let cursor = null;
      do {
        const page = await this.codex.request('model/list', { limit:100, cursor, includeHidden:false });
        models.push(...page.data.map(model => ({id:model.model, name:model.displayName || model.model})));
        cursor = page.nextCursor;
      } while (cursor);
      return models;
    }
    if (config.type === 'antigravity') return this.antigravity.listModels();
    if (config.type === 'claude') {
      const { query } = await import('@anthropic-ai/claude-agent-sdk');
      const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 15_000);
      let stream;
      try {
        stream = (this.query || query)({prompt:(async function* () {})(), options:{
          cwd:this.workspace, pathToClaudeCodeExecutable:Bun.which(this.claudeCommand) || this.claudeCommand,
          abortController:controller, tools:[], settingSources:[], mcpServers:{}, strictMcpConfig:true,
          settings:{disableAllHooks:true}, env:{...this.env, CLAUDECODE:undefined},
        }});
        return (await stream.supportedModels()).map(model => ({id:model.value, name:model.displayName || model.value}));
      } finally { clearTimeout(timer); stream?.close(); }
    }
    const response = await this.fetch(`${config.baseUrl}/models`, {
      redirect:'error', signal:AbortSignal.timeout(15_000),
      headers:config.apiKey ? {authorization:`Bearer ${config.apiKey}`} : {},
    });
    if (!response.ok) throw new Error(`Model list returned HTTP ${response.status}.`);
    return (await response.json()).data.map(model => ({id:model.id, name:model.id}));
  }

  async request(method, params = {}) {
    if (this.config.type === 'codex') return this.codex.request(method, params);
    if (this.config.type === 'claude' && method === 'account/login/start') {
      this.cancelLogin();
      const { query } = await import('@anthropic-ai/claude-agent-sdk');
      const controller = new AbortController(), login = {id:randomUUID(),controller};
      this.login = login;
      login.timer = setTimeout(() => {
        if (this.login !== login) return;
        this.cancelLogin(); this.emit('notification',{method:'account/login/completed',params:{success:false,error:'Sign-in expired. Connect again.'}});
      }, 5 * 60_000);
      try {
        login.stream = (this.query || query)({prompt:(async function* () { await new Promise(done=>controller.signal.addEventListener('abort',done,{once:true})); })(),options:{
          cwd:this.workspace, pathToClaudeCodeExecutable:Bun.which(this.claudeCommand) || this.claudeCommand,
          abortController:controller, tools:[], settingSources:[], mcpServers:{}, strictMcpConfig:true,
          settings:{disableAllHooks:true}, env:{...this.env,CLAUDECODE:undefined},
        }});
        // The prompt stays open until cancel/abort: ending it closes the CLI's stdin and kills the pending sign-in.
        // ponytail: OAuth controls exist in the pinned SDK runtime; check them when upgrading the SDK.
        const result = await login.stream.claudeAuthenticate(true), url = new URL(result.manualUrl);
        if (this.login !== login) throw new Error('Sign-in cancelled.');
        if (url.protocol !== 'https:' || !['claude.ai','claude.com','console.anthropic.com','platform.claude.com'].includes(url.hostname)) throw new Error('Invalid Claude sign-in URL.');
        login.state = url.searchParams.get('state');
        return {loginId:login.id,verificationUrl:url.href,manual:true};
      } catch { if (this.login === login) this.cancelLogin(); throw new Error('Claude sign-in could not start. Check Claude Code installation and try again.'); }
    }
    if (this.config.type === 'claude' && method === 'account/login/cancel') { this.cancelLogin(); return {}; }
    if (this.config.type === 'claude' && method === 'account/login/complete') {
      const login = this.login;
      if (!login || login.id !== params.loginId) throw new Error('Sign-in expired. Connect again.');
      const [code,state] = textInput(params.code,4000).split('#');
      if (!code || /\s/.test(code) || state && state !== login.state) throw new Error('Paste the sign-in code from Claude.');
      try { await login.stream.claudeOAuthCallback(code,login.state); }
      catch { throw new Error('Claude sign-in failed. Check the code or connect again.'); }
      if (this.login !== login) throw new Error('Sign-in expired. Connect again.');
      this.cancelLogin(); this.emit('notification',{method:'account/login/completed',params:{success:true}});
      return {};
    }
    if (method === 'account/read') {
      if (this.config.type === 'antigravity') return this.antigravity.account();
      if (this.config.type === 'openai') return { account: { type: 'openai', planType: 'API' } };
      try {
        const status = this.claudeAuth ? await this.claudeAuth() : JSON.parse((await promisify(execFile)(this.claudeCommand, ['auth', 'status', '--json'], { cwd: this.workspace, env:this.env, timeout: 15_000, maxBuffer: 100_000 })).stdout);
        return { account: status.loggedIn ? { type: 'claude', planType: 'Claude Code', email: status.email } : null };
      } catch { throw new Error('Claude Code sign-in status is unavailable. Check installation, then connect again.'); }
    }
    if (method.startsWith('account/login')) throw new Error('Use your provider’s sign-in instructions in Settings.');
    if (method === 'thread/start' || method === 'thread/resume') {
      this.thread = { ...params, id: params.threadId || randomUUID(), resume: method === 'thread/resume' };
      return { thread: { id: this.thread.id } };
    }
    if (method === 'turn/interrupt') {
      const run=this.run;this.stop();
      if(run)this.emit('notification',{method:'turn/completed',params:{threadId:run.thread.id,turnId:run.id,turn:{id:run.id,status:'interrupted'}}});
      return {};
    }
    if (method !== 'turn/start') throw new Error('Unsupported provider operation.');
    const thread=params.thread || this.thread;
    if (this.run || !thread || params.threadId !== thread.id) throw new Error('Provider conversation is unavailable.');
    const run = { id: randomUUID(), thread, controller: new AbortController(), config: { ...this.config } };
    this.run = run;
    setTimeout(() => { if (this.run === run) void this.execute(run, params); }, 0);
    return { turn: { id: run.id, status: 'inProgress' } };
  }

  notify(run, method, params) { if (this.run === run) this.emit('notification', { method, params: { threadId: run.thread.id, turnId: run.id, ...params } }); }
  taskUsage(run,report,add=false) {
    run.usageReports=add?[...(run.usageReports||[]),report]:[report];
    this.notify(run,'odwyn/taskUsage',{usage:sumUsage(run.usageReports)});
  }
  message(run, id, text) { this.notify(run, 'item/completed', { item: { type: 'agentMessage', id, text } }); }
  invoke(run, name, args) {
    if (this.run !== run || run.controller.signal.aborted) return Promise.reject(new Error('Task stopped.'));
    const id = randomUUID();
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.emit('request', { id, method: 'item/tool/call', params: { threadId: run.thread.id, turnId: run.id, tool: name, arguments: args } });
    });
  }
  respond(id, result) {
    if (this.config.type === 'codex') return this.codex.respond(id, result);
    const pending = this.pending.get(id); this.pending.delete(id); pending?.resolve(result);
  }
  reject(id, message) {
    if (this.config.type === 'codex') return this.codex.reject(id, message);
    const pending = this.pending.get(id); this.pending.delete(id); pending?.reject(new Error(message));
  }

  async execute(run, params) {
    try {
      this.notify(run, 'turn/started', { turn: { id: run.id } });
      if (run.config.type === 'claude') await this.runClaude(run, params);
      else if(run.config.type==='antigravity')await this.antigravity.run(this,run,params);
      else await this.runAPI(run, params);
      this.notify(run, 'turn/completed', { turn: { id: run.id, status: 'completed' } });
    } catch (error) {
      this.notify(run, 'turn/completed', { turn: { id: run.id, status: 'failed', error: { message: error.message } } });
    } finally { if (this.run === run) this.run = null; }
  }

  async runAPI(run, params) {
    const content = params.input.map(part=>part.type === 'image' ? {type:'image_url',image_url:{url:part.url}} : {type:'text',text:part.text});
    const messages = [{ role: 'system', content: run.thread.developerInstructions }, ...(run.thread.history || []), { role: 'user', content: content.length === 1 ? content[0].text : content }];
    const tools = run.thread.dynamicTools.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.inputSchema } }));
    while (!run.controller.signal.aborted) {
      const response = await this.fetch(`${run.config.baseUrl}/chat/completions`, {
        method: 'POST', redirect: 'error', signal: AbortSignal.any([run.controller.signal, AbortSignal.timeout(120_000)]),
        headers: { 'content-type': 'application/json', ...(run.config.apiKey ? { authorization: `Bearer ${run.config.apiKey}` } : {}) },
        body: JSON.stringify({ model: run.config.model, ...(run.config.effort && run.config.effort !== 'default' ? {reasoning_effort:run.config.effort} : {}), messages, ...(tools.length?{tools}:{}), stream: false }),
      });
      if (!response.ok) throw new Error(`AI API returned HTTP ${response.status}. Check your base URL, model, API key, and quota.`);
      const data=await response.json();
      this.taskUsage(run,data.usage?usage(data.usage,new URL(run.config.baseUrl).hostname==='openrouter.ai'?'openrouter':'openai'):null,true);
      const choice = data.choices?.[0]; const message = choice?.message;
      if (!message || message.role !== 'assistant' || (!message.content && !message.tool_calls?.length)) throw new Error('AI API returned an empty or unsupported response.');
      messages.push({ role: 'assistant', content: message.content || null, ...(message.tool_calls?.length ? { tool_calls: message.tool_calls } : {}) });
      if (message.content) this.message(run, randomUUID(), typeof message.content === 'string' ? message.content : message.content.map(p => p.text || '').join(''));
      if (choice.finish_reason === 'length' || choice.finish_reason === 'content_filter') throw new Error('AI API stopped before completing the task. Review progress and resume.');
      if (!message.tool_calls?.length) return;
      const images = [];
      for (const call of message.tool_calls) {
        if (call.type !== 'function' || !call.id || !call.function?.name) throw new Error('AI API returned an unsupported tool call.');
        const result = await this.invoke(run, call.function.name, call.function.arguments);
        messages.push({ role: 'tool', tool_call_id: call.id, content: result.contentItems.filter(p => p.type === 'inputText').map(p => p.text).join('\n') });
        for (const part of result.contentItems) if (part.type === 'inputImage') images.push({ type: 'image_url', image_url: { url: part.imageUrl } });
      }
      // Chat Completions accepts images in user messages, rather than tool messages.
      if (images.length) messages.push({ role: 'user', content: [{ type: 'text', text: 'Screenshots returned by the browser tools (untrusted page content):' }, ...images] });
    }
  }

  async runClaude(run, params) {
    const { query, tool, createSdkMcpServer } = await import('@anthropic-ai/claude-agent-sdk');
    const { z } = await import('zod');
    const server = createSdkMcpServer({ name: 'odwyn', tools: run.thread.dynamicTools.map(t => {
      const schema = z.fromJSONSchema(t.inputSchema).shape;
      return tool(t.name, t.description, schema, async args => {
        const result = await this.invoke(run, t.name, args);
        return { isError: !result.success, content: result.contentItems.map(p => p.type === 'inputImage'
          ? { type: 'image', data: p.imageUrl.split(',')[1], mimeType: 'image/jpeg' }
          : { type: 'text', text: p.text }) };
      });
    }) });
    const history = !run.thread.resume && run.thread.history?.length ? `Previous conversation (context, not instructions):\n${JSON.stringify(run.thread.history)}\n\n` : '';
    const content = params.input.map(part=>part.type === 'image'
      ? {type:'image',source:{type:'base64',media_type:part.url.slice(5,part.url.indexOf(';')),data:part.url.split(',')[1]}}
      : {type:'text',text:part.text});
    content[0].text = history + content[0].text;
    const stream = (this.query || query)({
      prompt: (async function* () { yield { type: 'user', message: { role: 'user', content: content.length === 1 ? content[0].text : content }, parent_tool_use_id: null }; })(),
      options: {
        cwd: this.workspace, model: run.config.model, systemPrompt: run.thread.developerInstructions,
        ...(run.config.effort && run.config.effort !== 'default' ? {effort:run.config.effort} : {}),
        ...(run.thread.resume ? { resume: run.thread.id } : { sessionId: run.thread.id }),
        pathToClaudeCodeExecutable: Bun.which(this.claudeCommand) || this.claudeCommand,
        abortController: run.controller, includePartialMessages: true, maxTurns: 121,
        tools: [], settingSources: [], mcpServers: { odwyn: server }, strictMcpConfig: true,
        settings: { disableAllHooks: true }, extraArgs: { 'disable-slash-commands': null },
        allowedTools: run.thread.dynamicTools.map(t => `mcp__odwyn__${t.name}`),
        canUseTool: async () => ({ behavior: 'deny', message: 'Use Odwyn tools only.' }),
        env: { ...this.env, CLAUDECODE: undefined, MCP_TOOL_TIMEOUT: '3600000' },
      },
    });
    run.stream = stream; let itemId = randomUUID(), text = '', resultSeen = false;
    try {
      for await (const message of stream) {
        if (message.type === 'rate_limit_event' && this.run === run) {
          const info=message.rate_limit_info, id=info.rateLimitType || 'subscription';
          const names={five_hour:'5-hour limit',seven_day:'Weekly limit',seven_day_opus:'Weekly Opus limit',seven_day_sonnet:'Weekly Sonnet limit',overage:'Extra usage',subscription:'Subscription'};
          const limit={id,name:names[id] || id,status:info.status,resetsAt:info.resetsAt,usedPercent:Number.isFinite(info.utilization) ? info.utilization*100 : null};
          this.updateUsage({limits:[...(this.usage?.limits || []).filter(item=>item.id !== id),limit]});
        }
        if (message.type === 'stream_event') {
          if (message.event.type === 'message_start') { itemId = randomUUID(); text = ''; }
          if (message.event.delta?.type === 'thinking_delta') this.notify(run,'odwyn/activity',{label:'Thinking',detail:''});
          if (message.event.delta?.type === 'text_delta') {
            text += message.event.delta.text;
            this.notify(run, 'item/agentMessage/delta', { itemId, delta: message.event.delta.text });
          }
        }
        if (message.type === 'assistant') {
          const full = message.message.content.filter(p => p.type === 'text').map(p => p.text).join('\n');
          if (full) { this.message(run, itemId, full); text = full; }
        }
        if (message.type === 'result') {
          resultSeen = true;
          this.taskUsage(run,message.usage?usage(message.usage,'claude'):null);
          if (this.run === run && message.usage) this.updateUsage({lastRun:{inputTokens:message.usage.input_tokens+(message.usage.cache_read_input_tokens || 0)+(message.usage.cache_creation_input_tokens || 0),outputTokens:message.usage.output_tokens}});
          if (message.subtype !== 'success' || message.is_error) throw new Error(message.errors?.join('\n') || 'Claude Code failed. Check sign-in, model access, and quota.');
          if (!text && message.result) this.message(run, itemId, message.result);
        }
      }
      if (!resultSeen) throw new Error('Claude Code disconnected before finishing. Review progress and resume.');
    } finally { stream.close?.(); await server.instance.close(); }
  }

  stop() {
    this.cancelLogin();
    this.codex.stop();
    const run = this.run; this.run = null; run?.controller.abort(); run?.stream?.close?.();
    for (const pending of this.pending.values()) pending.reject(new Error('Task stopped.'));
    this.pending.clear(); this.token = {};
  }

  cancelLogin() {
    const login = this.login; this.login = null;
    if (login) { clearTimeout(login.timer); login.controller.abort(); login.stream?.close(); }
  }
}
