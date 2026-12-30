import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { randomUUID } from 'node:crypto';
import { textInput,webUrl } from './security.js';
import {validateRoomConfig} from './store.js';

const identifier = /^[a-z][a-z0-9_-]{0,59}$/;
const forbidden = new Set(['__proto__','constructor','prototype']);
export const stepTypes = ['agent','browser','terminal','condition','approval','output','room'];
const key = value => {
  if (typeof value !== 'string' || !identifier.test(value) || forbidden.has(value)) throw new Error('Use lowercase names starting with a letter; letters, numbers, hyphens and underscores only.');
  return value;
};
const optionalText = (value, max=20000) => value == null || value === '' ? '' : textInput(value,max);
export function validateSkillFiles(files = []) {
  if (!Array.isArray(files) || files.length > 100) throw Error('Choose up to 100 skill resource files.');
  let size = 0;
  const paths = new Set();
  return files.map(file=>{
    const path = file?.path, content = file?.content;
    if (typeof path !== 'string' || path.length > 240 || path.split('/').some(part=>!part || part==='.' || part==='..') || /[\\\x00-\x1f:]/.test(path) || path.toLowerCase()==='skill.md' || path.toLowerCase().startsWith('skill.md/') || [...paths].some(existing=>existing===path.toLowerCase() || existing.startsWith(path.toLowerCase()+'/') || path.toLowerCase().startsWith(existing+'/'))) throw Error('Invalid or duplicate skill resource path.');
    if (typeof content !== 'string' || Buffer.from(content,'base64').toString('base64')!==content) throw Error('Invalid skill resource content.');
    paths.add(path.toLowerCase()); size += Buffer.from(content,'base64').length;
    if (size > 5*1024*1024) throw Error('Skill resources must total at most 5 MB.');
    return {path,content};
  });
}
export function skillInstructions(skill, workspace, folders) {
  if (!skill.files?.length) return skill.instructions;
  const cached=folders?.get(skill);
  if(cached && cached.instructions===skill.instructions && cached.files===skill.files)return cached.prompt;
  const files = validateSkillFiles(skill.files);
  mkdirSync(workspace,{recursive:true});
  const directory = mkdtempSync(join(workspace,'.skill-'));
  writeFileSync(join(directory,'SKILL.md'),skill.instructions);
  for (const file of files) {
    const path = join(directory,file.path);
    mkdirSync(dirname(path),{recursive:true});
    writeFileSync(path,Buffer.from(file.content,'base64'));
  }
  const prompt = `${skill.instructions}\n\nSkill folder: ${directory}\nResolve skill-relative paths from this folder. Bundled files:\n${files.map(file=>file.path).join('\n')}`;
  folders?.set(skill,{instructions:skill.instructions,files:skill.files,prompt});
  return prompt;
}
export function validateSkill(input) {
  const files = validateSkillFiles(input.files);
  return {id:input.id || randomUUID(),name:textInput(input.name,80),command:key(input.command),description:optionalText(input.description),instructions:textInput(input.instructions),...(files.length ? {files} : {}),updatedAt:new Date().toISOString()};
}
export function importSkill(source, files) {
  if (typeof source !== 'string' || Buffer.byteLength(source,'utf8') > 30000) throw new Error('Choose a SKILL.md file under 30 KB.');
  const match = source.replace(/^\uFEFF/,'').match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/);
  if (!match) throw new Error('SKILL.md needs YAML frontmatter between --- lines and Markdown instructions.');
  let metadata;
  try { metadata = Bun.YAML.parse(match[1]); }
  catch { throw new Error('Skill frontmatter contains invalid YAML.'); }
  if (!metadata || typeof metadata.name !== 'string' || !metadata.name.trim()) throw new Error('Skill frontmatter needs a name.');
  const command = metadata.command ?? metadata.name.toLowerCase().replace(/[^a-z0-9_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,60);
  return validateSkill({name:metadata.name,command,description:metadata.description,instructions:match[2],files});
}
export function validateWorkflow(input,state) {
  const command = key(input.command), id = input.id || randomUUID();
  if (state.workflows?.some(w=>w.command===command && w.id!==id) || state.skills?.some(s=>s.command===command)) throw new Error('Command already exists.');
  if (!Array.isArray(input.steps) || !input.steps.length || input.steps.length>100) throw new Error('Add 1 to 100 steps.');
  const inputs = (input.inputs || []).map(field=>({name:key(field.name),label:optionalText(field.label,80) || field.name,required:field.required===true,...(field.default!==undefined ? {default:field.default} : {})}));
  if (inputs.length>30 || new Set(inputs.map(f=>f.name)).size!==inputs.length) throw new Error('Use up to 30 uniquely named inputs.');
  const steps = input.steps.map((step,index)=>{
    if (!stepTypes.includes(step.type)) throw new Error('Choose a supported step type.');
    if (step.agentId && !state.agents.some(a=>a.id===step.agentId)) throw new Error('Step agent not found.');
    if (!Array.isArray(step.skills || []) || (step.skills || []).length>30 || new Set(step.skills || []).size!==(step.skills || []).length || (step.skills || []).some(id=>!state.skills?.some(s=>s.id===id))) throw new Error('Step skill not found.');
    if (!Array.isArray(step.tools || []) || new Set(step.tools || []).size!==(step.tools || []).length || (step.tools || []).some(t=>!['browser','terminal','search','ask','send_file','remember','schedule','mcp','connection'].includes(t))) throw new Error('Choose supported tools.');
    const next = step.next === undefined ? input.steps[index+1]?.id || null : step.next;
    const retries = step.retries ?? 0;
    if (!Number.isInteger(retries) || retries<0 || retries>5) throw new Error('Retries must be between 0 and 5.');
    const result = {id:key(step.id),name:optionalText(step.name,80) || step.id,type:step.type,agentId:step.agentId || null,skills:[...(step.skills || [])],tools:step.tools===undefined ? ['browser','terminal','search','ask','send_file'] : [...step.tools],prompt:optionalText(step.prompt),next,retries,retrySafe:step.retrySafe===true,format:step.format==='json' ? 'json':'text'};
    if(step.monitor!==undefined){
      const {start,period,connectionId}=step.monitor;
      if(connectionId!==undefined&&(!input.taught||!state.connections?.some(c=>c.id===connectionId&&c.enabled)))throw Error('Choose an enabled connection.');
      const url=start?webUrl(start):null;
      if(step.type!=='agent'||(!url&&!connectionId)||url?.search||url?.hash||!['today','yesterday','week','month','rolling24','custom'].includes(period))throw Error('Check the monitoring site and time range.');
      result.monitor={start:url?.href,period,connectionId};
      result.tools=[...(url?['browser']:[]),...(connectionId?['connection']:[]),'ask'];
    }
    if(step.position!==undefined) {
      if(!step.position || ['x','y'].some(axis=>!Number.isFinite(step.position[axis]) || step.position[axis]<0 || step.position[axis]>10000)) throw new Error('Canvas positions must be between 0 and 10,000.');
      result.position={x:step.position.x,y:step.position.y};
    }
    if (['agent','approval','output','room'].includes(step.type) && !result.prompt) throw new Error('Add step instructions.');
    if (['agent','output'].includes(step.type) && step.responsePrompt?.trim()) {
      result.responsePrompt=textInput(step.responsePrompt,8000);
      result.responseLabel=optionalText(step.responseLabel,80) || 'Send selected items';
      result.responseItems=key(step.responseItems || 'items');
      if(step.type==='agent') result.format='json';
    }
    if(step.type==='room'){
      result.room=validateRoomConfig(state,step.room||{});if(!result.room.governance)throw new Error('Room stages require explicit roles and review gates.');
    }
    if(step.type==='approval') result.options=structuredClone(step.options || []);
    if (step.type==='browser' || step.type==='terminal') {
      if (!step.action || Array.isArray(step.action) || typeof step.action!=='object') throw new Error('Add action parameters.');
      result.action=structuredClone(step.action);
    }
    if (step.type==='condition') {
      if (!['equals','not_equals','contains','exists','truthy','greater_than','less_than'].includes(step.operator)) throw new Error('Choose a condition operator.');
      result.value=step.value ?? ''; result.compare=step.compare ?? ''; result.operator=step.operator; result.otherwise=step.otherwise ?? null;
    }
    return result;
  });
  if(steps.some(s=>s.type==='room')&&steps.some(s=>s.type!=='room'))throw new Error('Use room stages together in a room workflow. Keep individual task workflows separate.');
  const ids = new Set(steps.map(s=>s.id));
  if (ids.size!==steps.length) throw new Error('Step IDs must be unique.');
  for(const step of steps){
    if(step.type!=='browser')continue;
    const a=step.action;
    if(a.action==='search' && !a.text?.trim())throw Error('Enter a SearXNG search query.');
    if(a.action==='open_result'){
      if(!steps.some(s=>s.type==='browser' && s.id===a.search && s.action.action==='search'))throw Error('Choose an existing search step for '+step.name+'.');
      if(!a.origin || !Number.isInteger(a.index) || a.index<0 || a.index>4)throw Error('Choose a site and a result number between 0 and 4.');
    }
    if(a.label && (!a.tag || !a.origin || typeof a.label!=='string'))throw Error('A recorded control requires a label, tag and site.');
    for(const origin of [a.origin,a.expectedOrigin]){
      if(origin && (!/^https?:\/\//.test(origin) || new URL(origin).origin!==origin))throw Error('Use a site origin without a path, such as https://example.com.');
    }
    for(const value of Object.values(a)){
      if(typeof value!=='string')continue;
      for(const [,name] of value.matchAll(/\{\{\s*inputs\.([\w-]+)\s*\}\}/g)){
        if(!inputs.some(field=>field.name===name))throw Error('Missing input '+name+' in '+step.name+'.');
      }
    }
  }
  const start = input.start || steps[0].id;
  if (!ids.has(start) || steps.some(s=>s.next!==null && !ids.has(s.next) || s.type==='condition' && s.otherwise!==null && !ids.has(s.otherwise))) throw new Error('Connections must point to an existing step or Finish.');
  const maxSteps = input.maxSteps ?? 100;
  if (!Number.isInteger(maxSteps) || maxSteps<1 || maxSteps>1000) throw new Error('Execution limit must be between 1 and 1,000 steps.');
  if(input.autoAdvance!==undefined&&typeof input.autoAdvance!=='boolean')throw Error('Choose an automatic stage transition mode.');
  const items=input.taught===true&&input.reportItems;
  if(input.route!==undefined&&!['auto','connections','browser'].includes(input.route))throw Error('Choose how to run the lesson.');
  if(items&&(!Array.isArray(items)||!items.length||items.length>30))throw Error('List 1 to 30 metrics.');
  return {id,...(items?{reportItems:items.map(item=>textInput(item,250))}:{}),...(input.taught===true?{taught:true,route:input.route,delegateId:state.agents?.find(a=>a.id===input.delegateId)?.id}:{}),name:textInput(input.name,80),command,description:optionalText(input.description,input.taught===true?2000:500),inputs,steps,start,maxSteps,autoAdvance:input.autoAdvance===true,updatedAt:new Date().toISOString()};
}
export function pathValue(path,context) {
  let value=context;
  for (const part of path.trim().split('.')) {
    if (forbidden.has(part) || value==null || !Object.hasOwn(Object(value),part)) throw new Error(`Unavailable workflow field: ${path}`);
    value=value[part];
  }
  return value;
}
export function interpolate(value,context) {
  if (typeof value==='string') {
    const exact=value.match(/^\{\{\s*([\w.-]+)\s*\}\}$/);
    if (exact) return structuredClone(pathValue(exact[1],context));
    return value.replace(/\{\{\s*([\w.-]+)\s*\}\}/g,(_,path)=>{const field=pathValue(path,context);return typeof field==='string' ? field:JSON.stringify(field);});
  }
  if (Array.isArray(value)) return value.map(item=>interpolate(item,context));
  if (value && typeof value==='object') return Object.fromEntries(Object.entries(value).map(([name,item])=>{
    if (forbidden.has(name)) throw new Error('Unsafe workflow field.');
    return [name,interpolate(item,context)];
  }));
  return value;
}
export function condition(step,context) {
  let value;
  try {value=interpolate(step.value,context);} catch(error) {if(step.operator==='exists') return false;throw error;}
  const compare=['exists','truthy'].includes(step.operator) ? undefined:interpolate(step.compare,context);
  switch(step.operator) {
    case 'equals': return isDeepStrictEqual(value,compare);
    case 'not_equals': return !isDeepStrictEqual(value,compare);
    case 'contains': return Array.isArray(value) ? value.includes(compare):String(value).includes(String(compare));
    case 'exists': return value!==undefined && value!==null;
    case 'truthy': return !!value;
    case 'greater_than': return Number(value)>Number(compare);
    case 'less_than': return Number(value)<Number(compare);
  }
}
export function workflowInvocation(prompt,state) {
  const match=prompt.trim().match(/^([/$])([a-z][a-z0-9_-]*)(?:\s+([\s\S]*))?$/);
  if (!match) return null;
  const workflow=state.workflows?.find(w=>w.command===match[2]),skill=state.skills?.find(s=>s.command===match[2]);
  if (!workflow && !skill) throw new Error(`Unknown command: ${match[1]}${match[2]}. Create it in Workflows.`);
  const argument=(match[3] || '').trim();
  let inputs={};
  if (workflow && argument) {
    if (argument.startsWith('{')) {
      inputs=JSON.parse(argument);
      if (!inputs || Array.isArray(inputs) || typeof inputs!=='object') throw new Error('Supply workflow inputs as a JSON object.');
    } else if (workflow.inputs.length) inputs[workflow.inputs[0].name]=argument;
    else inputs={args:argument};
  }
  return workflow ? {workflow,inputs}:{skill,argument};
}

export function commandParameters(action,context) {
  const parameters=interpolate({...action,command:undefined},context);
  if(typeof action.command!=='string') throw new Error('Add a terminal command.');
  // Templates are shell arguments, never raw shell code from a previous step.
  parameters.command=action.command.replace(/\{\{\s*([\w.-]+)\s*\}\}/g,(match,path,offset)=>{
    const prefix=action.command.slice(0,offset);let quote=null,escaped=false;
    for(const character of prefix) {
      if(escaped){escaped=false;continue;}
      if(character==='\\' && quote!=="'"){escaped=true;continue;}
      if(quote){if(character===quote)quote=null;}
      else if(["'",'"','`'].includes(character))quote=character;
    }
    if(quote || escaped || action.command.includes('<<')) throw new Error('Place terminal field references outside quotes and heredocs. Values are quoted automatically.');
    const value=pathValue(path,context),argument=typeof value==='string' ? value:JSON.stringify(value);
    return "'"+argument.replaceAll("'","'\\''")+"'";
  });
  return parameters;
}
