import {test,expect} from 'bun:test';
import {EventEmitter} from 'node:events';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Runtime} from '../runtime.js';
import {openStore,createRoom} from '../store.js';
import {defaults,agentModeInstructions,agentTurnInstructions} from '../public/profile.js';

class Provider extends EventEmitter {
  config={type:'codex',model:'test'};child={};token={};calls=[];
  async prepare() {}
  async request(method,params) {
    this.calls.push({method,params});
    if(method==='account/read')return {account:{type:'chatgpt'}};
    if(method.startsWith('thread/')) {
      if(this.failure){this.failure=false;throw Error('Session preparation failed');}
      if(this.gate)await this.gate;
      return {thread:{id:params.threadId || randomUUID()}};
    }
    return {turn:{id:randomUUID()}};
  }
}
function fixture() {
  const directory=mkdtempSync(join(tmpdir(),'odwyn-session-')),store=openStore(directory),provider=new Provider();
  store.state.agents[0].provider={type:'codex',model:'test',configured:true};
  const runtime=new Runtime({store,codex:provider,browser:{},workspace:directory,model:'test'}),agentId=store.state.agents[0].id;
  const sessions=()=>provider.calls.filter(call=>call.method.startsWith('thread/'));
  const complete=job=>{
    provider.emit('notification',{method:'item/completed',params:{threadId:job.threadId,turnId:job.turnId,item:{id:randomUUID(),type:'agentMessage',text:'Answer'}}});
    provider.emit('notification',{method:'turn/completed',params:{threadId:job.threadId,turn:{id:job.turnId,status:'completed'}}});
  };
  return {store,provider,runtime,agentId,sessions,complete,async close(){await runtime.close();store.close();rmSync(directory,{recursive:true,force:true});}};
}

test('new chat prepares one session before any message and reuses it for consecutive sends',async()=>{
  const f=fixture();const {store,provider,runtime,agentId,sessions,complete}=f;
  try {
    store.state.skills.push({id:'guide',name:'Guide',command:'guide',instructions:'Read notes.',files:[{path:'notes.md',content:'YQ=='}]});
    store.state.customization={...defaults,skillIds:['guide']};
    await runtime.refreshAccount();await runtime.prepareConversation(null,agentId);
    expect(sessions()[0].params.developerInstructions.endsWith(agentModeInstructions)).toBe(true);
    expect(sessions()).toHaveLength(1);expect(store.state.conversations).toHaveLength(0);expect(store.state.jobs).toHaveLength(0);
    expect(provider.calls.some(call=>call.method==='turn/start')).toBe(false);
    const first=runtime.submit({prompt:'Hello'});await runtime.drain();
    expect(first.threadId).toBe(sessions()[0].params.threadId || runtime.preparedSessions.get(`${first.conversationId}:${agentId}`).response.thread.id);
    expect(sessions()).toHaveLength(1);expect(first.events.some(event=>event.label==='Session prepared')).toBe(true);
    complete(first);
    const second=runtime.submit({conversationId:first.conversationId,prompt:'Continue'});await runtime.drain();
    expect(second.threadId).toBe(first.threadId);expect(sessions()).toHaveLength(1);
    for(const call of provider.calls.filter(call=>call.method==='turn/start'))expect(call.params.input[0].text).toContain(agentTurnInstructions);
    complete(second);
    await runtime.prepareConversation(null,agentId);
    const third=runtime.submit({prompt:'A separate chat'});await runtime.drain();
    expect(sessions()).toHaveLength(2);expect(third.threadId).not.toBe(first.threadId);
  } finally {await f.close();}
});

test('a send during preparation waits for the same session instead of starting another',async()=>{
  const f=fixture();const {provider,runtime,agentId,sessions}=f;let release;
  try {
    await runtime.refreshAccount();provider.gate=new Promise(resolve=>{release=resolve;});
    const preparation=runtime.prepareConversation(null,agentId);await Bun.sleep(1);
    const job=runtime.submit({prompt:'Send while opening'}),sending=runtime.drain();
    expect(sessions()).toHaveLength(1);expect(provider.calls.some(call=>call.method==='turn/start')).toBe(false);
    release();await preparation;await sending;
    expect(sessions()).toHaveLength(1);expect(job.status).toBe('running');
    expect(provider.calls.find(call=>call.method==='turn/start').params.input[0].text).toContain('Send while opening');
  } finally {release?.();await f.close();}
});

test('existing chat resumes on opening, then refreshes only for changed settings or provider connection',async()=>{
  const f=fixture();const {store,provider,runtime,agentId,sessions,complete}=f;
  try {
    await runtime.refreshAccount();const first=runtime.submit({prompt:'Start'});await runtime.drain();complete(first);
    const chat=runtime.conversation(first);runtime.preparedSessions.clear();
    await runtime.prepareConversation(chat,agentId);
    expect(sessions()).toHaveLength(2);expect(sessions()[1].method).toBe('thread/resume');
    const send=async mode=>{const job=runtime.submit({conversationId:chat.id,prompt:'Continue',interactionMode:mode});await runtime.drain();expect(job.status).toBe('running');complete(job);return job;};
    await send();expect(sessions()).toHaveLength(2);
    store.state.customization={...defaults,name:'Updated'};
    await send();expect(sessions()).toHaveLength(3);expect(sessions().at(-1).params.developerInstructions).toContain('Updated');
    await send('safe');expect(sessions()).toHaveLength(4);expect(sessions().at(-1).params.mcpApprovalMode).toBe('writes');
    provider.sessionKey='changed MCP definitions';await send();expect(sessions()).toHaveLength(5);
    provider.child={};await send();expect(sessions()).toHaveLength(6);
    provider.token={};await send();expect(sessions()).toHaveLength(7);
  } finally {await f.close();}
});

test('failed background setup retries on send without leaving jobs or empty conversations',async()=>{
  const f=fixture();const {store,provider,runtime,agentId,sessions}=f;
  try {
    await runtime.refreshAccount();provider.failure=true;
    await runtime.prepareConversation(null,agentId);
    expect(store.state.conversations).toHaveLength(0);expect(store.state.jobs).toHaveLength(0);
    const job=runtime.submit({prompt:'Retry session'});await runtime.drain();
    expect(job.status).toBe('running');expect(sessions()).toHaveLength(2);
  } finally {await f.close();}
});

test('opening a room prepares each member and sending reuses sessions with the current room goal',async()=>{
  const f=fixture();const {store,runtime,agentId,sessions}=f;const other=new Provider();
  try {
    store.state.agents.push({id:'scout',customization:{...defaults,name:'Scout'},provider:{type:'codex',model:'test',configured:true}});
    runtime.addProvider('scout',other);await runtime.refreshAccount();await runtime.refreshAccount('scout');
    const room=createRoom(store.state,{title:'Room',memberIds:[agentId,'scout']});
    await runtime.prepareConversation(room,agentId);
    expect(sessions()).toHaveLength(1);expect(other.calls.filter(call=>call.method.startsWith('thread/'))).toHaveLength(1);
    expect(store.state.jobs).toHaveLength(0);expect(room.messages).toHaveLength(0);
    const jobs=runtime.submitRoom(room.id,{prompt:'New goal after opening'});await runtime.drain();
    expect(sessions()).toHaveLength(1);expect(other.calls.filter(call=>call.method.startsWith('thread/'))).toHaveLength(1);
    const active=runtime.activeJobs()[0],provider=runtime.providers.get(active.agentId);
    expect(provider.calls.find(call=>call.method==='turn/start').params.input[0].text).toContain('New goal after opening');
    expect(jobs.map(job=>job.threadId).filter(Boolean)).toContain(room.sessions[active.agentId].threadId);
  } finally {await f.close();}
});


test('opening an empty saved conversation after restart recreates its unstarted session',async()=>{
  const f=fixture();const {store,runtime,provider,agentId,sessions}=f;
  try {
    const chat={id:randomUUID(),agentId,title:'Empty chat',createdAt:new Date().toISOString(),messages:[]};
    store.state.conversations.push(chat);
    await runtime.refreshAccount();await runtime.prepareConversation(chat,agentId);
    const first=chat.sessions[agentId].threadId;
    runtime.preparedSessions.clear();provider.child={};
    await runtime.prepareConversation(chat,agentId);
    expect(sessions().map(call=>call.method)).toEqual(['thread/start','thread/start']);
    expect(chat.sessions[agentId].threadId).not.toBe(first);
    const job=runtime.submit({conversationId:chat.id,prompt:'First message'});await runtime.drain();
    expect(sessions()).toHaveLength(2);expect(job.status).toBe('running');
  } finally {await f.close();}
});
