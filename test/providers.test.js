import { test, expect } from 'bun:test';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.js';
import { openStore } from '../store.js';
import { createJob } from '../store.js';
import { AIProvider, validateProvider } from '../providers.js';
import { Runtime } from '../runtime.js';
import { defaults, agentModeInstructions, agentTurnInstructions } from '../public/profile.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { oddyAction } from '../oddy.js';

const wait = async condition => {
  for (let i = 0; i < 300 && !condition(); i++) await Bun.sleep(10);
  expect(condition()).toBe(true);
};
const fakeCodex = () => Object.assign(new EventEmitter(), { request: async () => ({ account: null }), stop() {} });

test('Claude preserves Oddy object, boolean and array arguments through the SDK',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-oddy-claude-')),store=openStore(directory);let received;
  const provider=new AIProvider({workspace:directory,config:validateProvider({type:'claude',model:'sonnet'}),codex:fakeCodex(),claudeAuth:async()=>({loggedIn:true}),query:({options})=>(async function*(){
    const client=new Client({name:'oddy-test',version:'1.0.0'}),[clientTransport,serverTransport]=InMemoryTransport.createLinkedPair();
    await options.mcpServers.odwyn.instance.connect(serverTransport);await client.connect(clientTransport);
    try{
      const result=await client.callTool({name:'odwyn_manage',arguments:{action:'create_agent',parameters:{name:'Senior Engineer',specialization:'Senior Software Engineer',skillIds:[],overrideWorkspace:false}}});
      expect(result.isError).toBe(false);expect(result.content[0].text).toContain('Senior Software Engineer');
      yield {type:'result',subtype:'success',result:'Agent created.'};
    }finally{await client.close();}
  })()});
  const runtime=new Runtime({store,codex:provider,browser:{},workspace:directory});
  runtime.oddy=async(job,args)=>{received=args;return oddyAction(args).body;};
  try{
    await runtime.refreshAccount();const job=runtime.submit({prompt:'Add a Senior Software Engineer'});
    await wait(()=>['completed','failed'].includes(job.status));expect(job.status).toBe('completed');
    expect(received.parameters).toEqual({name:'Senior Engineer',specialization:'Senior Software Engineer',skillIds:[],overrideWorkspace:false});
  }finally{await runtime.close();provider.stop();store.close();rmSync(directory,{recursive:true,force:true});}
});

test('Claude login uses SDK OAuth, checks state, hides exchange errors, and closes login sessions',async()=>{
  let closed=0,callback,fail=false;const events=[];
  const provider=new AIProvider({config:{type:'claude',model:'sonnet'},workspace:tmpdir(),codex:fakeCodex(),query:({prompt,options})=>{
    expect(options.tools).toEqual([]);expect(options.strictMcpConfig).toBe(true);
    return {claudeAuthenticate:async subscription=>{expect(subscription).toBe(true);const pending=prompt.next();expect(await Promise.race([pending.then(()=>'ended'),new Promise(r=>setTimeout(()=>r('open'),20))])).toBe('open');return {manualUrl:'https://claude.com/cai/oauth/authorize?state=expected'};},claudeOAuthCallback:async(code,state)=>{callback={code,state};if(fail)throw new Error('secret-token');return {account:{email:'test@example.com'}};},close(){closed++;}};
  }});
  provider.on('notification',event=>events.push(event));
  try {
    const login=await provider.request('account/login/start');expect(login.manual).toBe(true);expect(login.verificationUrl).toContain('https://claude.com/');
    await expect(provider.request('account/login/complete',{loginId:login.loginId,code:'code#wrong'})).rejects.toThrow('Paste the sign-in code');expect(callback).toBeUndefined();
    fail=true;await expect(provider.request('account/login/complete',{loginId:login.loginId,code:'code#expected'})).rejects.toThrow('Claude sign-in failed. Check the code or connect again.');
    expect(provider.login).not.toBeNull();fail=false;
    await provider.request('account/login/complete',{loginId:login.loginId,code:'code#expected'});expect(callback).toEqual({code:'code',state:'expected'});expect(provider.login).toBeNull();expect(closed).toBe(1);
    expect(events.at(-1)).toMatchObject({method:'account/login/completed',params:{success:true}});
    await expect(provider.request('account/login/complete',{loginId:login.loginId,code:'code'})).rejects.toThrow('expired');
    await provider.request('account/login/start');await provider.request('account/login/cancel');expect(closed).toBe(2);
    await provider.request('account/login/start');provider.stop();expect(closed).toBe(3);
    provider.query=()=>({claudeAuthenticate:async()=>{throw new Error('secret-token');},close(){closed++;}});
    await expect(provider.request('account/login/start')).rejects.toThrow('Claude sign-in could not start.');expect(provider.login).toBeNull();expect(closed).toBe(4);
  } finally {provider.stop();}
});

test('model discovery uses provider catalogs, paginates Codex, and closes Claude without inference', async () => {
  const calls = []; let closed = false;
  const provider = new AIProvider({config:{type:'codex',model:'saved'},workspace:tmpdir(),codex:Object.assign(new EventEmitter(),{
    request:async(method,params)=>{calls.push({method,params});return params.cursor ? {data:[{model:'second',displayName:'Second'}],nextCursor:null} : {data:[{model:'first',displayName:'First'}],nextCursor:'next'};},stop(){},
  }),query:({prompt})=>({supportedModels:async()=>{expect((await prompt.next()).done).toBe(true);return [{value:'sonnet',displayName:'Sonnet'}];},close(){closed=true;}}),fetch:async(url,options)=>{
    expect(url).toBe('https://models.example/v1/models');expect(options.headers.authorization).toBe('Bearer saved-key');expect(options.redirect).toBe('error');
    return Response.json({data:[{id:'api-model'}]});
  }});
  expect(await provider.listModels()).toEqual([{id:'first',name:'First'},{id:'second',name:'Second'}]);
  expect(calls.map(call=>call.method)).toEqual(['model/list','model/list']);expect(calls[1].params.cursor).toBe('next');
  expect(await provider.listModels({type:'claude'})).toEqual([{id:'sonnet',name:'Sonnet'}]);expect(closed).toBe(true);
  expect(await provider.listModels({type:'openai',baseUrl:'https://models.example/v1',apiKey:'saved-key'})).toEqual([{id:'api-model',name:'api-model'}]);
  expect(provider.config).toEqual({type:'codex',model:'saved'});
  closed=false;provider.query=()=>({supportedModels:async()=>{throw new Error('Unavailable');},close(){closed=true;}});
  await expect(provider.listModels({type:'claude'})).rejects.toThrow('Unavailable');expect(closed).toBe(true);
  provider.fetch=async()=>new Response('',{status:401});
  await expect(provider.listModels({type:'openai',baseUrl:'https://models.example/v1'})).rejects.toThrow('HTTP 401');
});

test('provider settings validate, persist, protect keys, and preserve chats and knowledge', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'odwyn-provider-api-'));
  const browser = { close: async () => {} };
  const options = { directory, user: 'owner', password: 'test-password-long-enough', origin: 'https://assistant.test', browser, codex: fakeCodex(), providerOptions: { claudeAuth: async () => ({ loggedIn: true }) } };
  let app = createApp(options);
  const headers = { authorization: 'Basic ' + Buffer.from('owner:test-password-long-enough').toString('base64'), origin: options.origin, 'content-type': 'application/json' };
  const request = (path, method = 'GET', body) => app.fetch(new Request(`${options.origin}${path}`, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) }));
  try {
    const primaryId = app.runtime.state.agents[0].id;
    const added = await (await request('/api/agents', 'POST', { ...defaults, name:'Researcher' })).json();
    expect((await request(`/api/provider?agentId=${added.id}`, 'PUT', { type:'openai', model:'research-model', effort:'xhigh', baseUrl:'https://research.example/v1', apiKey:'research-secret' })).status).toBe(200);
    expect(app.runtime.state.provider.type).toBe('codex');
    expect(await (await request('/api/state')).text()).not.toContain('research-secret');
    const saved = await request('/api/provider', 'PUT', { type: 'openai', model: 'custom-model', baseUrl: 'https://llm.example/v1/', apiKey: 'secret-test-key' });
    expect(saved.status).toBe(200); expect(await saved.text()).not.toContain('secret-test-key');
    expect(await (await request('/api/state')).text()).not.toContain('secret-test-key');
    await request('/api/preferences', 'PUT', { text: 'Use Jakarta time.' });
    const job = createJob(app.runtime.state, { prompt: 'Discuss the Serpong trip budget' });
    app.runtime.state.customization = { ...defaults, name: 'Pip' };
    app.runtime.state.conversations[0].messages[0].text += ' filler'.repeat(300) + ' afterchunk';
    job.status = 'completed'; app.runtime.changed();
    expect((await request('/api/provider', 'PUT', { type: 'invalid', model: 'x' })).status).toBe(400);
    expect((await request('/api/provider', 'PUT', { type: 'openai', model: '', baseUrl: 'file:///tmp/key' })).status).toBe(400);
    app.runtime.active = job;
    expect((await request('/api/provider', 'PUT', { type: 'claude', model: 'sonnet' })).status).toBe(400);
    app.runtime.active = null;
    expect((await request('/api/provider', 'PUT', { type: 'claude', model: 'sonnet', effort:'high' })).status).toBe(200);
    await request('/api/account/refresh','POST',{});expect(app.runtime.account.type).toBe('claude');
    expect((await request('/api/account/login/complete', 'POST', {code:'expired'})).status).toBe(400);
    expect(app.runtime.state.conversations).toHaveLength(1); expect(app.runtime.state.preferences).toBe('Use Jakarta time.');
    await app.close(); app = createApp({ ...options, codex: fakeCodex() });
    expect(app.runtime.state.provider.type).toBe('claude');
    expect(app.runtime.state.provider.effort).toBe('high');
    expect(app.runtime.state.conversations[0].messages[0].text).toContain('Serpong');
    expect(app.runtime.state.customization.name).toBe('Pip');
    expect(app.runtime.state.agents.find(a => a.id === added.id).provider.model).toBe('research-model');
    expect(app.runtime.state.agents.find(a => a.id === added.id).provider.effort).toBe('xhigh');
    expect((await request('/api/provider','PUT',{type:'claude',model:'sonnet',effort:'xhigh'})).status).toBe(400);
    expect(validateProvider({type:'claude',model:'sonnet'},app.runtime.state.provider).effort).toBe('high');
    expect(validateProvider({type:'openai',model:'different'},app.runtime.state.provider).effort).toBe('default');
    expect(app.runtime.state.agents[0].id).toBe(primaryId);
    expect(app.runtime.store.search('Serpong')[0].text).toContain('trip budget');
    const chunks = app.runtime.store.search('afterchunk');
    expect(chunks[0].text).toContain('afterchunk'); expect(chunks[0].text.length).toBeLessThanOrEqual(1500);
    expect(app.runtime.store.search('" OR (***')).toEqual([]);
    const old = { baseUrl: 'https://llm.example/v1', apiKey: 'saved' };
    expect(validateProvider({ type: 'openai', model: 'x' }, old).apiKey).toBe('saved');
    expect(validateProvider({ type: 'openai', model: 'x', baseUrl: 'http://localhost:1234/v1' }, old).apiKey).toBe('');
    expect(() => validateProvider({ type: 'openai', model: 'x', baseUrl: 'https://user:pass@llm.example' })).toThrow();
  } finally { await app.close(); rmSync(directory, { recursive: true }); }
});

test('OpenAI-compatible owner questions, browser, search, terminal, resume and cancel', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'odwyn-provider-openai-'));
  const store = openStore(directory); const requests = []; let hanging = false, aborted = false;
  const completion = (content, tool_calls) => Response.json({ choices: [{ finish_reason: tool_calls ? 'tool_calls' : 'stop', message: { role: 'assistant', content, ...(tool_calls ? { tool_calls } : {}) } }] });
  const call = (name, args) => [{ type: 'function', id: `call-${requests.length}`, function: { name, arguments: JSON.stringify(args) } }];
  const provider = new AIProvider({ workspace: directory, config: validateProvider({ type: 'openai', model: 'vision-model', baseUrl: 'http://localhost:1234/v1', apiKey: 'private-key' }), codex: fakeCodex(), fetch: async (url, options) => {
    const body = JSON.parse(options.body); requests.push({ url, options, body });
    if (hanging) return new Promise((resolve, reject) => options.signal.addEventListener('abort', () => { aborted = true; reject(new Error('Aborted')); }, { once: true }));
    if (requests.length === 1) return completion(null, call('odwyn_ask', { question: 'Budget?' }));
    if (requests.length === 2) return completion(null, call('odwyn_browser', { action: 'read', reason: 'Inspect the page' }));
    if (requests.length === 3) return completion(null, call('odwyn_search', { query: 'Serpong' }));
    if (requests.length === 4) return completion(null, call('odwyn_terminal', { command: 'printf api-terminal', reason: 'Check terminal access' }));
    return completion('Result saved.');
  } });
  const old = createJob(store.state, { prompt: 'Serpong hotel budget: Rp2 million.' }); old.status = 'completed';
  const runtime = new Runtime({ store, codex: provider, browser: { action: async () => ({ image: 'test-base64', text: 'Screenshot' }) }, workspace: directory, model: 'vision-model' });
  try {
    await runtime.refreshAccount(); const job = runtime.submit({ prompt: 'Research hotels',interactionMode:'allow' });
    await wait(() => job.status === 'waiting'); expect(requests).toHaveLength(1);
    runtime.answer(job.id, { requestId: job.pending.id, answer: 'Rp2 million' });
    await wait(() => job.status === 'completed');
    expect(requests[0].url).toBe('http://localhost:1234/v1/chat/completions');
    expect(requests[0].options.headers.authorization).toBe('Bearer private-key');
    expect(requests[0].body.tools[0].function.parameters.type).toBe('object');
    expect(Object.hasOwn(requests[0].body,'reasoning_effort')).toBe(false);
    expect(requests[1].body.messages.some(m => m.role === 'tool' && m.content.includes('Rp2 million'))).toBe(true);
    expect(requests[2].body.messages.some(message=>message.role==='tool'&&message.content?.includes('Screenshot'))).toBe(true);
    expect(requests[3].body.messages.at(-1).content).toContain('Serpong hotel budget');
    expect(requests[4].body.messages.at(-1).content).toContain('api-terminal');
    const follow = runtime.submit({ conversationId: job.conversationId, prompt: 'Recall the result' });
    await wait(() => follow.status === 'completed');
    expect(requests.at(-1).body.messages.some(m => m.role === 'assistant' && m.content === 'Result saved.')).toBe(true);
    hanging = true; const stop = runtime.submit({ prompt: 'Long task' }); await wait(() => requests.length === 7);
    await runtime.cancel(stop.id); expect(stop.status).toBe('cancelled'); expect(aborted).toBe(true);
    await Bun.sleep(20); expect(stop.status).toBe('cancelled');
  } finally { runtime.close(); provider.stop(); store.close(); rmSync(directory, { recursive: true }); }
});

test('Claude SDK uses restricted tools, streams output, waits for owner input, and resumes sessions', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'odwyn-provider-claude-'));
  const store = openStore(directory); const optionsSeen = [];
  const previous = createJob(store.state, { prompt: 'Remember the Serpong hotel budget.' }); previous.status = 'completed';
  const conversation = store.state.conversations[0]; conversation.threadId = 'legacy-codex-thread';
  const provider = new AIProvider({ workspace: directory, config: validateProvider({ type: 'claude', model: 'sonnet' }), codex: fakeCodex(), claudeAuth: async () => ({ loggedIn: true }), query: ({ prompt, options }) => (async function* () {
    optionsSeen.push(options); const input = (await prompt[Symbol.asyncIterator]().next()).value;
    expect(input.message.content).toContain('Ask');
    if (optionsSeen.length === 1) { expect(input.message.content).toContain('Serpong hotel budget'); expect(options.resume).toBeUndefined(); }
    expect(options.tools).toEqual([]); expect(options.settingSources).toEqual([]);
    expect(options.strictMcpConfig).toBe(true); expect(options.settings.disableAllHooks).toBe(true);
    expect((await options.canUseTool('Bash', {})).behavior).toBe('deny');
    const client = new Client({ name: 'test', version: '1.0.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await options.mcpServers.odwyn.instance.connect(serverTransport); await client.connect(clientTransport);
    try {
      const listed = await client.listTools(); expect(listed.tools.some(t => t.name === 'odwyn_search')).toBe(true);
      expect(listed.tools.some(t => t.name === 'odwyn_terminal')).toBe(true);
      const answer = await client.callTool({ name: 'odwyn_ask', arguments: { question: 'Your preference?' } }, undefined, { timeout: 5000 });
      expect(answer.content[0].text).toContain('Morning');
      const terminal = await client.callTool({ name: 'odwyn_terminal', arguments: { command: 'printf claude-terminal', reason: 'Check terminal access' } }, undefined, { timeout: 5000 });
      expect(terminal.isError).toBeFalsy();expect(terminal.content[0].text).toContain('claude-terminal');
      yield { type: 'stream_event', event: { type: 'message_start' } };
      yield { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Understood.' } } };
      yield { type: 'assistant', message: { content: [{ type: 'text', text: 'Understood.' }] } };
      yield {type:'rate_limit_event',rate_limit_info:{status:'allowed_warning',rateLimitType:'five_hour',utilization:0.8,resetsAt:1900000000}};
      yield {type:'rate_limit_event',rate_limit_info:{status:'allowed',rateLimitType:'seven_day',resetsAt:1900100000}};
      yield { type: 'result', subtype: 'success', result: 'Understood.', usage:{input_tokens:123,cache_read_input_tokens:10,cache_creation_input_tokens:20,output_tokens:45} };
    } finally { await client.close(); }
  })() });
  const runtime = new Runtime({ store, codex: provider, browser: {}, workspace: directory, model: 'sonnet' });
  try {
    await runtime.refreshAccount(); const job = runtime.submit({ conversationId: conversation.id, prompt: 'Ask my preference', interactionMode:'allow' });
    await wait(() => job.status === 'waiting'); runtime.answer(job.id, { requestId: job.pending.id, answer: 'Morning' });
    await wait(() => job.status === 'completed');
    expect(runtime.conversation(job).messages.filter(m => m.role === 'assistant').map(m => m.text)).toEqual(['Your preference?','Understood.']);
    const usage=runtime.accounts.get(store.state.agents[0].id).usage;
    expect(usage.limits[0]).toMatchObject({name:'5-hour limit',usedPercent:80,status:'allowed_warning',resetsAt:1900000000});
    expect(usage.limits[1]).toMatchObject({name:'Weekly limit',usedPercent:null,status:'allowed'});
    expect(usage.lastRun).toEqual({inputTokens:153,outputTokens:45});
    await runtime.refreshAccount();expect(runtime.accounts.get(store.state.agents[0].id).usage).toEqual(usage);
    const follow = runtime.submit({ conversationId: job.conversationId, prompt: 'Ask again', interactionMode:'allow' });
    await wait(() => follow.status === 'waiting'); runtime.answer(follow.id, { requestId: follow.pending.id, answer: 'Morning' });
    await wait(() => follow.status === 'completed');
    expect(optionsSeen[1].resume).toBe(optionsSeen[0].sessionId);
  } finally { runtime.close(); provider.stop(); store.close(); rmSync(directory, { recursive: true }); }
});

test('Codex, Claude and API agents route queued work to their own model and session', async () => {
  const directory = mkdtempSync(join(tmpdir(),'odwyn-mixed-agents-'));
  const codex = fakeCodex(), codexInstructions = [], claudeOptions = [], claudeInputs = [], apiRequests = [];
  codex.request = async (method, params) => {
    if(method.startsWith('thread/'))codexInstructions.push(params.developerInstructions);
    return method === 'account/read' ? {account:{type:'chatgpt'}} : method.startsWith('thread/') ? {thread:{id:params.threadId || 'codex-thread'}} : {turn:{id:'codex-turn'}};
  };
  const app = createApp({directory,user:'owner',password:'test-password-long-enough',origin:'https://assistant.test',codex,browser:{close:async()=>{}},providerOptions:{
    claudeAuth:async()=>({loggedIn:true}),
    query:({prompt,options}) => (async function* () {
      claudeOptions.push(options); claudeInputs.push((await prompt[Symbol.asyncIterator]().next()).value.message.content);
      yield {type:'assistant',message:{content:[{type:'text',text:'Claude-only answer'}]}};
      yield {type:'result',subtype:'success'};
    })(),
    fetch:async (url,options) => {
      apiRequests.push({url,headers:options.headers,body:JSON.parse(options.body)});
      return Response.json({choices:[{finish_reason:'stop',message:{role:'assistant',content:'API-only answer'}}]});
    },
  }});
  const headers = {authorization:'Basic '+Buffer.from('owner:test-password-long-enough').toString('base64'),origin:'https://assistant.test','content-type':'application/json'};
  const request = (path,body) => app.fetch(new Request(`https://assistant.test${path}`,{method:'POST',headers,body:JSON.stringify(body)}));
  try {
    await app.runtime.refreshAccount();
    const claude = await (await request('/api/agents',{...defaults,name:'Claude researcher'})).json();
    const api = await (await request('/api/agents',{...defaults,name:'API researcher'})).json();
    const configure = (id,body) => app.fetch(new Request(`https://assistant.test/api/provider?agentId=${id}`,{method:'PUT',headers,body:JSON.stringify(body)}));
    expect((await configure(claude.id,{type:'claude',model:'claude-agent-model',effort:'max'})).status).toBe(200);
    expect((await configure(api.id,{type:'openai',model:'api-agent-model',effort:'low',baseUrl:'https://agent.example/v1',apiKey:'agent-private-key'})).status).toBe(200);
    await app.runtime.prepareConversation(null,claude.id);
    await app.runtime.prepareConversation(null,api.id);
    expect(claudeOptions).toHaveLength(0);expect(apiRequests).toHaveLength(0);
    const first = app.runtime.submit({prompt:'Codex-only question'}); await app.runtime.drain();
    const second = app.runtime.submit({conversationId:first.conversationId,prompt:'Claude-only question',agentId:claude.id});
    const third = app.runtime.submit({conversationId:first.conversationId,prompt:'API-only question',agentId:api.id});
    expect(second.status).toBe('queued'); expect(third.status).toBe('queued'); expect(claudeOptions).toHaveLength(0); expect(apiRequests).toHaveLength(0);
    codex.emit('notification',{method:'turn/completed',params:{threadId:first.threadId,turn:{id:first.turnId,status:'completed'}}});
    await app.runtime.drain(); await wait(()=>second.status==='completed');
    await app.runtime.drain(); await wait(()=>third.status==='completed');
    expect(claudeOptions[0].model).toBe('claude-agent-model'); expect(claudeOptions[0].effort).toBe('max'); expect(claudeOptions[0].systemPrompt).toContain('"Claude researcher"');
    expect(apiRequests[0].url).toBe('https://agent.example/v1/chat/completions'); expect(apiRequests[0].headers.authorization).toBe('Bearer agent-private-key');
    expect(apiRequests[0].body.model).toBe('api-agent-model'); expect(apiRequests[0].body.reasoning_effort).toBe('low'); expect(apiRequests[0].body.messages[0].content).toContain('"API researcher"');
    expect(claudeInputs[0]).toContain('Codex-only question'); expect(claudeInputs[0]).not.toContain('API-only question');
    expect(apiRequests[0].body.messages.find(m => m.role === 'assistant').content).toBe('Reply from Claude researcher:\nClaude-only answer');
    const follow = app.runtime.submit({agentId:claude.id,conversationId:second.conversationId,prompt:'Continue Claude'});
    await app.runtime.drain(); await wait(()=>follow.status==='completed');
    expect(claudeOptions[1].resume).toBe(claudeOptions[0].sessionId);
    expect(codexInstructions[0].endsWith(agentModeInstructions)).toBe(true);
    for(const options of claudeOptions)expect(options.systemPrompt.endsWith(agentModeInstructions)).toBe(true);
    for(const input of claudeInputs)expect(input).toContain(agentTurnInstructions);
    expect(apiRequests[0].body.messages[0].content.endsWith(agentModeInstructions)).toBe(true);
    expect(apiRequests[0].body.messages.at(-1).content).toContain(agentTurnInstructions);
    expect(claudeInputs[1]).toContain('API-only answer');
    expect(app.runtime.state.conversations).toHaveLength(1);
    expect(app.runtime.conversation(third).messages.filter(m=>m.role==='assistant').map(m=>m.agentId)).toEqual([claude.id,api.id,claude.id]);
  } finally {await app.close();rmSync(directory,{recursive:true});}
});

test('provider preparation starts transport or loads SDK without inference or tool calls',async()=>{
  let starts=0,turns=0;
  const codex=Object.assign(fakeCodex(),{start:async()=>{starts++;},request:async()=>{turns++;return {};}});
  for(const type of ['codex','claude','openai','antigravity']){
    const provider=new AIProvider({config:validateProvider({type,model:type==='openai'?'test':undefined}),workspace:tmpdir(),codex,query:()=>{throw Error('Preparation must not run inference.');},fetch:()=>{throw Error('Preparation must not call a model.');}});
    await provider.prepare();
  }
  expect(starts).toBe(1);expect(turns).toBe(0);
});

test('Claude can page and search results that exceed its tool output limit',async()=>{
  const huge=JSON.stringify({rows:'x'.repeat(120_000)+'Needle 99.87'+'y'.repeat(60_000)});let expired;
  const provider=new AIProvider({config:validateProvider({type:'claude'}),workspace:tmpdir(),codex:fakeCodex(),query:({options})=>(async function*(){
    expect(options.allowedTools).toEqual(['mcp__odwyn__big','mcp__odwyn__odwyn_result']);
    expect(Number(options.env.MCP_TOOL_TIMEOUT)).toBeGreaterThan(24*60*60_000);
    const client=new Client({name:'large-test',version:'1.0.0'}),[a,b]=InMemoryTransport.createLinkedPair();
    await options.mcpServers.odwyn.instance.connect(b);await client.connect(a);
    try{
      const read=async(name,args)=>(await client.callTool({name,arguments:args}));
      if(expired){expect((await read('odwyn_result',{resultId:expired})).isError).toBe(true);yield {type:'result',subtype:'success',result:'ok'};return;}
      const preview=(await read('big',{})).content[0].text;
      expect(preview.length).toBeLessThan(50_000);
      const resultId=preview.match(/resultId: ([a-f0-9-]{36})/)[1];
      expect((await read('odwyn_result',{resultId,query:'needle'})).content[0].text).toContain('Needle 99.87');
      expect((await read('odwyn_result',{resultId,query:'absent'})).content[0].text).toContain('No matches');
      let text='',offset=0;
      while(offset!==undefined){
        const page=(await read('odwyn_result',{resultId,offset})).content[0].text,split=page.indexOf('\n');
        expect(page.length).toBeLessThan(50_000);text+=page.slice(split+1);
        const next=page.slice(0,split).match(/offset (\d+)/);offset=next?Number(next[1]):undefined;
      }
      expect(text).toBe(huge);expired=resultId;
      yield {type:'result',subtype:'success',result:'ok'};
    }finally{await client.close();}
  })()});
  provider.on('request',({id})=>provider.respond(id,{success:true,contentItems:[{type:'inputText',text:huge}]}));
  const run=async()=>{
    const {thread}=await provider.request('thread/start',{developerInstructions:'',dynamicTools:[{name:'big',description:'Big',inputSchema:{type:'object',properties:{}}}]});
    const done=new Promise(resolve=>provider.on('notification',event=>{if(event.method==='turn/completed'&&event.params.threadId===thread.id)resolve(event.params.turn);}));
    await provider.request('turn/start',{threadId:thread.id,input:[{type:'text',text:'Go'}]});
    expect(await done).toMatchObject({status:'completed'});
  };
  try{await run();await run();}finally{provider.stop();}
});

test('Claude usage reads limits, reuses recent data, and keeps percentages from task events',async()=>{
  let reads=0,closed=0;
  const provider=new AIProvider({config:validateProvider({type:'claude'}),workspace:tmpdir(),codex:fakeCodex(),query:()=>({close(){closed++;},request:async input=>{
    expect(input.subtype).toBe('get_usage');reads++;
    return {response:{rate_limits_available:true,rate_limits:{five_hour:{utilization:40,resets_at:'2030-03-17T17:46:40Z'},model_scoped:[{display_name:'Fable',utilization:7,resets_at:null}]}}};
  }})});
  try{
    const usage=await provider.readUsage();
    expect(usage.limits).toEqual([{id:'five_hour',name:'5-hour limit',usedPercent:40,resetsAt:1900000000},{id:'seven_day_fable',name:'Weekly Fable limit',usedPercent:7,resetsAt:null}]);
    await provider.readUsage();expect(reads).toBe(1);
    await provider.readUsage({force:true});expect(reads).toBe(2);expect(closed).toBe(2);
    provider.query=()=>(async function*(){
      yield {type:'rate_limit_event',rate_limit_info:{status:'allowed',rateLimitType:'five_hour',resetsAt:1900000000}};
      yield {type:'result',subtype:'success',result:'ok'};
    })();
    const {thread}=await provider.request('thread/start',{developerInstructions:'',dynamicTools:[]});
    const done=new Promise(resolve=>provider.on('notification',event=>{if(event.method==='turn/completed')resolve(event.params.turn);}));
    await provider.request('turn/start',{threadId:thread.id,input:[{type:'text',text:'Go'}]});
    expect((await done).status).toBe('completed');
    expect(provider.usage.limits.find(limit=>limit.id==='five_hour')).toMatchObject({status:'allowed',usedPercent:40});
    provider.query=()=>({close(){},request:async()=>({response:{rate_limits_available:true,rate_limits:null}})});
    await expect(provider.readUsage()).rejects.toThrow('unavailable');
  }finally{provider.stop();}
});
