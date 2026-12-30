import {teamDecision,inboxRows,briefing} from '../team.js';
import { test, expect } from 'bun:test';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore, createRoom, deleteAgent, enqueueSchedules, recoverJobs } from '../store.js';
import { Runtime } from '../runtime.js';
import { defaults, agentModeInstructions } from '../public/profile.js';

class FakeCodex extends EventEmitter {
  child = {}; calls = []; replies = [];
  async request(method, params) {
    this.calls.push({ method, params });
    if (method === 'account/read') return { account: { type: 'chatgpt', planType: 'pro' } };
    if (method.startsWith('thread/')) return { thread: { id: params?.threadId || 'thread-test' } };
    if (method === 'turn/start') return { turn: { id: 'turn-test', status: 'inProgress' } };
    return {};
  }
  respond(id, result) { this.replies.push({ id, result }); }
  reject() {}
}

test('a mixed routine starts each saved action in order with the owner approval mode',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'odwyn-routine-order-')),store=openStore(dir),codex=new FakeCodex();
  const runtime=new Runtime({store,codex,browser:{},workspace:dir});
  try {
    await runtime.refreshAccount();
    store.state.skills.push({id:'summarize',name:'Summarize',command:'summarize',instructions:'Write a summary.'});
    const at=new Date(Date.now()+60_000).toISOString();
    const routine=runtime.schedule({title:'Daily summary',actions:['Gather results','/summarize','List follow-ups'],interactionMode:'allow',at});
    expect(enqueueSchedules(store.state,new Date(at),input=>runtime.submitRoutine(input))).toBe(1);
    for(const prompt of ['Gather results','Write a summary.','List follow-ups']){
      await runtime.drain();
      const job=runtime.active;
      expect(job).toMatchObject({scheduleId:routine.id,interactionMode:'allow'});
      expect(codex.calls.filter(call=>call.method==='turn/start').at(-1).params.input[0].text).toContain(prompt);
      if(prompt==='Gather results'){
        await runtime.handleRequest({id:1,method:'item/tool/call',params:{threadId:job.threadId,turnId:job.turnId,tool:'odwyn_schedule',arguments:{prompt:'Review notes later',at,interactionMode:'allow'}}});
        expect(store.state.schedules[0].interactionMode).toBe('confirm');
      }
      codex.emit('notification',{method:'turn/completed',params:{threadId:job.threadId,turn:{id:job.turnId,status:'completed'}}});
    }
    expect(store.state.jobs.every(job=>job.status==='completed')).toBe(true);
  } finally {await runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

for(const completedFirst of [true,false])test(`owner answer starts a continuation when completion arrives ${completedFirst?'before':'after'} the answer`, async () => {
  const dir=mkdtempSync(join(tmpdir(),'odwyn-ended-question-')),store=openStore(dir),codex=new FakeCodex();
  const runtime=new Runtime({store,codex,browser:{},workspace:dir});
  try {
    await runtime.refreshAccount();const job=runtime.submit({prompt:'Prepare the change'});await runtime.drain();
    const question=runtime.handleRequest({id:1,method:'item/tool/call',params:{threadId:job.threadId,turnId:job.turnId,tool:'odwyn_ask',arguments:{question:'Which project?'}}});
    await Bun.sleep(1);
    const complete=()=>codex.emit('notification',{method:'turn/completed',params:{threadId:job.threadId,turn:{id:job.turnId,status:'completed'}}});
    if(completedFirst)complete();
    const requestId=job.pending.id;
    runtime.answer(job.id,{requestId,answer:'Use the existing project.'});
    if(!completedFirst)complete();
    await question;await runtime.starting;
    expect(codex.calls.filter(c=>c.method==='turn/start')).toHaveLength(2);
    expect(codex.calls.filter(c=>c.method==='turn/start').at(-1).params.input[0].text).toContain('Use the existing project.');
    expect(runtime.conversation(job).messages.at(-1)).toMatchObject({role:'user',text:'Use the existing project.'});
    expect(()=>runtime.answer(job.id,{requestId,answer:'Duplicate'})).toThrow();
    expect(job.status).toBe('running');
  } finally {await runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('multiple native owner questions resume once and ignore stale completion events',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'odwyn-native-questions-')),store=openStore(dir),codex=new FakeCodex();
  const runtime=new Runtime({store,codex,browser:{},workspace:dir});
  try{
    await runtime.refreshAccount();const job=runtime.submit({prompt:'Clarify two details'});await runtime.drain();
    const request=runtime.handleRequest({id:1,method:'tool/requestUserInput',params:{threadId:job.threadId,turnId:job.turnId,questions:[{id:'one',header:'One',question:'First?'},{id:'two',header:'Two',question:'Second?'}]}});
    await Bun.sleep(1);
    codex.emit('notification',{method:'turn/completed',params:{threadId:job.threadId,turn:{id:'stale-turn',status:'completed'}}});
    expect(job.providerTurnEnded).toBeUndefined();
    codex.emit('notification',{method:'turn/completed',params:{threadId:job.threadId,turn:{id:job.turnId,status:'completed'}}});
    runtime.answer(job.id,{requestId:job.pending.id,answer:'First answer'});await Bun.sleep(1);
    runtime.answer(job.id,{requestId:job.pending.id,answer:'Second answer'});await request;await runtime.starting;
    expect(codex.calls.filter(c=>c.method==='turn/start')).toHaveLength(2);
    const input=codex.calls.filter(c=>c.method==='turn/start').at(-1).params.input[0].text;
    expect(input).toContain('First answer');expect(input).toContain('Second answer');
  }finally{await runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('workflow tool budgets continue once without restarting the discussion',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'odwyn-budget-')),store=openStore(dir),codex=new FakeCodex();
  const runtime=new Runtime({store,codex,browser:{},workspace:dir});store.state.agents.push({id:'peer'});runtime.addProvider('peer',new FakeCodex());
  try{
    await runtime.refreshAccount();await runtime.refreshAccount('peer');const primary=store.state.agents[0].id;
    const job=runtime.launchWorkflow({name:'Budget',command:'budget',inputs:[],steps:[{id:'execute',type:'room',prompt:'Implement',room:{title:'Execution',spaceId:'legacy',memberIds:[primary,'peer'],governance:{facilitatorId:primary}}}]},{inputs:{}});await runtime.drain();
    const room=runtime.conversation(job),discussion=room.discussion;
    const request=codex.request.bind(codex);codex.request=async(method,params)=>{
      if(method==='turn/interrupt')codex.emit('notification',{method:'turn/completed',params:{threadId:job.threadId,turn:{id:job.turnId,status:'interrupted'}}});
      return request(method,params);
    };
    job.toolCount=120;
    await Promise.all([1,2,3].map(id=>runtime.handleRequest({id,method:'item/tool/call',params:{threadId:job.threadId,turnId:job.turnId,tool:'odwyn_room_read',arguments:{}}})));
    await Bun.sleep(1);await runtime.starting;
    expect(codex.calls.filter(c=>c.method==='turn/interrupt')).toHaveLength(1);
    expect(codex.calls.filter(c=>c.method==='turn/start')).toHaveLength(2);
    expect(room.discussion).toBe(discussion);expect(job.status).toBe('running');expect(job.toolCountOffset).toBe(123);
    await runtime.cancelRoom(room.id);
  }finally{await runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('selected automatic skills reach the provider without blocking task startup', async () => {
  const dir=mkdtempSync(join(tmpdir(),'odwyn-automatic-skills-')),store=openStore(dir),codex=new FakeCodex();
  const runtime=new Runtime({store,codex,browser:{},workspace:dir});
  try {
    const skill={id:randomUUID(),name:'Review',command:'review',instructions:'Check each changed caller.'};
    store.state.skills.push(skill,{id:randomUUID(),name:'Unused',command:'unused',instructions:'UNSELECTED_SKILL'});
    store.state.customization={...defaults,skillIds:[skill.id]};
    await runtime.refreshAccount();
    const job=runtime.submit({prompt:'Review this change'});await runtime.drain();
    expect(job.error).toBeNull();
    expect(job.status).toBe('running');
    const instructions=codex.calls.find(call=>call.method==='thread/start').params.developerInstructions;
    expect(instructions).toContain(skill.instructions);
    expect(instructions).not.toContain('UNSELECTED_SKILL');
    expect(codex.calls.some(call=>call.method==='turn/start')).toBe(true);
  } finally {await runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('skill commands stay visible while the provider receives snapshotted instructions', async () => {
  const dir=mkdtempSync(join(tmpdir(),'odwyn-skill-chat-')),store=openStore(dir),codex=new FakeCodex();
  const runtime=new Runtime({store,codex,browser:{},workspace:dir});
  try {
    store.state.skills.push({id:randomUUID(),name:'Report',command:'report',instructions:'Fetch the full report.'});
    await runtime.refreshAccount();
    const job=runtime.submit({prompt:'/report SLS'});await runtime.drain();
    const conversation=runtime.conversation(job);
    expect(conversation.messages.at(-1).text).toBe('/report SLS');
    expect(conversation.title).toBe('/report SLS');
    expect(codex.calls.find(c=>c.method==='turn/start').params.input[0].text).toContain('Fetch the full report.\n\nOwner request: SLS');
    store.state.skills[0].instructions='Changed';
    expect(job.prompt).toContain('Fetch the full report.');
  } finally {runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('Stop interrupts browser work before waiting for provider acknowledgement', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'odwyn-stop-browser-')), store = openStore(dir), codex = new FakeCodex();
  let interrupted = false, release;
  const runtime = new Runtime({store, codex, browser:{interrupt:()=>{interrupted=true;}}, workspace:dir});
  try {
    await runtime.refreshAccount();
    const job = runtime.submit({prompt:'Browse'}); await runtime.drain();
    const request = codex.request.bind(codex);
    codex.request = (method, params) => method === 'turn/interrupt'
      ? new Promise(resolve => { release = resolve; }) : request(method, params);
    runtime.browser.owner=job.id;
    const stopped = runtime.cancel(job.id);
    expect(interrupted).toBe(true);
    await Bun.sleep(0);
    expect(job.status).toBe('stopping');
    release(); await stopped;
    expect(job.status).toBe('cancelled');
    codex.request = request;
    interrupted = false;
    const controlled = runtime.submit({prompt:'Owner takes control'}); await runtime.drain();
    await runtime.setTakeover(true);
    await runtime.cancel(controlled.id);
    expect(interrupted).toBe(false);
  } finally {release?.(); runtime.close(); store.close(); rmSync(dir, {recursive:true, force:true});}
});

test('task cleanup blocks the next task, skips queued cancellations and owner takeover, and preserves room handoffs', async () => {
  const dir = mkdtempSync(join(tmpdir(),'odwyn-task-cleanup-')), store = openStore(dir), codex = new FakeCodex();
  let resets = 0, release;
  const browser = {reset:()=>{resets++;return new Promise(resolve=>{release=resolve;});}};
  const runtime = new Runtime({store,codex,browser,workspace:dir});
  try {
    await runtime.refreshAccount();
    for (const status of ['completed','failed','cancelled','interrupted']) {
      const job = runtime.submit({prompt:'First task'}); await runtime.drain();
      const next = runtime.submit({prompt:'Next task'});
      browser.owner=job.id;
      runtime.finish(job,status);
      const cleaning = runtime.cleaning, drain = runtime.drain();
      expect(resets).toBe(['completed','failed','cancelled','interrupted'].indexOf(status)+1);
      expect(next.status).toBe('queued');
      expect(runtime.active).toBeNull();
      release(); await cleaning; await drain;
      expect(runtime.active).toBe(next);
      await runtime.setTakeover(true);
      runtime.finish(next,'completed');
      expect(runtime.cleaning).toBeNull();
      await runtime.setTakeover(false);
    }
    store.state.agents.push({id:'scout',customization:{...defaults,name:'Scout'}});
    runtime.addProvider('scout',new FakeCodex()); await runtime.refreshAccount('scout');
    const room = createRoom(store.state,{spaceId:'legacy',title:'Shared work',memberIds:[store.state.agents[0].id,'scout']});
    runtime.submitRoom(room.id,{prompt:'Discuss'}); await runtime.drain();
    runtime.finish(runtime.active,'completed');
    expect(resets).toBe(4);
    await runtime.drain();
    const queued = runtime.submit({prompt:'Cancel queued task'});
    await runtime.cancel(queued.id);
    expect(resets).toBe(4);
    browser.owner=runtime.active.id;
    await runtime.cancelRoom(room.id);
    expect(resets).toBe(5);
    release(); await runtime.cleaning;
  } finally {release?.();runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('rooms choose a relevant opener and follow replies instead of fixed participant order', async () => {
  const dir = mkdtempSync(join(tmpdir(),'odwyn-room-dialogue-')), store = openStore(dir);
  const primary = store.state.agents[0].id, first = new FakeCodex(), scout = new FakeCodex(), writer = new FakeCodex();
  store.state.customization = {...defaults,name:'Pip',specialization:'Coding and debugging'};
  store.state.agents.push({id:'scout',customization:{...defaults,name:'Scout',specialization:'Travel flights and itineraries'}},{id:'writer',customization:{...defaults,name:'Writer',specialization:'Writing and editing'}});
  const room = createRoom(store.state,{spaceId:'legacy',title:'Group',memberIds:[primary,'writer','scout']});
  const runtime = new Runtime({store,codex:first,browser:{},workspace:dir});
  runtime.addProvider('scout',scout); runtime.addProvider('writer',writer);
  const handoff = async agentId => {
    const job = runtime.active, provider = runtime.providers.get(job.agentId);
    await runtime.handleRequest({id:randomUUID(),method:'item/tool/call',params:{threadId:job.threadId,turnId:job.turnId,tool:'odwyn_room_next',arguments:{agentId,reason:'Please check the latest constraint.'}}});
    return provider.replies.at(-1).result.success;
  };
  const finish = async text => {
    const job = runtime.active, provider = runtime.providers.get(job.agentId);
    provider.emit('notification',{method:'item/completed',params:{threadId:job.threadId,turnId:job.turnId,item:{id:randomUUID(),type:'agentMessage',text}}});
    provider.emit('notification',{method:'turn/completed',params:{threadId:job.threadId,turn:{id:job.turnId,status:'completed'}}});
    await runtime.drain();
  };
  try {
    for (const id of room.memberIds) await runtime.refreshAccount(id);
    runtime.submitRoom(room.id,{prompt:'Compare travel flights'}); await runtime.drain();
    expect(runtime.active.agentId).toBe('scout');
    const instructions = scout.calls.find(c=>c.method==='thread/start').params.developerInstructions;
    expect(instructions).not.toContain('You coordinate:');
    expect(instructions).toContain('group chat');
    expect(instructions).toContain('use names only when the addressee would be unclear');
    expect(instructions).toContain('Keep proposal IDs and routine verification in tool calls, not chat');
    expect(instructions).toContain('brief natural chat sentences or fragments');
    expect(instructions).not.toContain('directly to the other participants by name');
    expect(await handoff('outsider')).toBe(false); expect(await handoff('scout')).toBe(false);
    expect(await handoff(primary)).toBe(true); await finish('@Pip, can the flight tracker handle these dates?');
    expect(runtime.active.agentId).toBe(primary);
    expect(first.calls.find(c=>c.method==='thread/start').params.developerInstructions).toContain('can the flight tracker');
    expect(first.calls.find(c=>c.method==='turn/start').params.input[0].text).toContain('Please check the latest constraint.');
    expect(first.calls.find(c=>c.method==='turn/start').params.input[0].text).toContain('do not answer the owner message again');
    expect(await handoff('scout')).toBe(true); await finish('@Scout, tracker works; which flight meets the budget?');
    expect(runtime.active.agentId).toBe('scout');
    expect(scout.calls.filter(c=>c.method==='turn/start').at(-1).params.input[0].text).toContain('which flight meets the budget');
    await finish('@Writer, clarify the cancellation terms.');
    expect(runtime.active.agentId).toBe('writer');
    expect(writer.calls.find(c=>c.method==='thread/start').params.developerInstructions).toContain('tracker works');
    expect(room.messages.filter(m=>m.role==='user')).toHaveLength(1);
    await runtime.cancelRoom(room.id);
    runtime.submitRoom(room.id,{prompt:'Unmatched topic'}); await runtime.drain();
    const opener = runtime.active.agentId; await runtime.cancelRoom(room.id);
    runtime.submitRoom(room.id,{prompt:'Unmatched topic'}); await runtime.drain();
    expect(runtime.active.agentId).not.toBe(opener);
    for (let turn=0;turn<30;turn++) {
      expect(runtime.active).not.toBeNull();
      expect(await handoff(runtime.active.agentId === primary ? 'scout' : primary)).toBe(true);
      await finish('Check the remaining constraint.');
    }
    expect(room.discussion.status).toBe('paused');
    expect(store.state.jobs.filter(j=>j.roomRoundId===room.discussion.id)).toHaveLength(30);
    expect(store.state.jobs.some(j=>['queued','running'].includes(j.status))).toBe(false);
  } finally {runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('empty assistant output never persists while streamed text and turn fallback survive', async () => {
  const dir = mkdtempSync(join(tmpdir(),'odwyn-empty-messages-')), store = openStore(dir), codex = new FakeCodex();
  const primary = store.state.agents[0].id;
  store.state.agents.push({id:'scout',customization:{...defaults,name:'Scout'}});
  const room = createRoom(store.state,{spaceId:'legacy',title:'Empty output',memberIds:[primary,'scout']});
  const runtime = new Runtime({store,codex,browser:{},workspace:dir});
  try {
    await runtime.refreshAccount();
    for (const conversationId of [null,room.id]) {
      const job = runtime.submit({prompt:'Check result',conversationId,agentId:primary}); await runtime.drain();
      const conversation = store.state.conversations.find(c=>c.id===job.conversationId);
      const notify = (method,params) => codex.emit('notification',{method,params:{threadId:job.threadId,turnId:job.turnId,...params}});
      notify('item/agentMessage/delta',{itemId:'empty-delta',delta:''});
      expect(conversation.messages.some(m=>m.id==='empty-delta')).toBe(false);
      for (const text of ['', ' \n\t', undefined]) notify('item/completed',{item:{id:randomUUID(),type:'agentMessage',text}});
      expect(conversation.messages.filter(m=>m.role==='assistant')).toHaveLength(0);
      notify('item/agentMessage/delta',{itemId:'cleared',delta:'Draft'});
      notify('item/completed',{item:{id:'cleared',type:'agentMessage',text:''}});
      expect(conversation.messages.some(m=>m.id==='cleared')).toBe(false);
      for (const delta of ['Verified',' ','result.']) notify('item/agentMessage/delta',{itemId:'stream',delta});
      notify('item/completed',{item:{id:'stream',type:'agentMessage',text:'Verified result.'}});
      notify('item/agentMessage/delta',{itemId:'unfinished-blank',delta:' \n'});
      notify('turn/completed',{turn:{id:job.turnId,status:'completed',items:[{id:'blank-fallback',type:'agentMessage',text:' '},{id:'missing-fallback',type:'agentMessage'},{id:'fallback',type:'agentMessage',text:'Useful finding.'}]}});
      expect(conversation.messages.filter(m=>m.role==='assistant').map(m=>m.text)).toEqual(['Verified result.','Useful finding.']);
    }
  } finally {runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('AI file attachments persist in ordinary chats and rooms with the producing agent', async () => {
  const dir = mkdtempSync(join(tmpdir(),'odwyn-file-runtime-')), store = openStore(dir), codex = new FakeCodex();
  const primary = store.state.agents[0].id; store.state.agents.push({id:'scout',customization:{...defaults,name:'Scout'}});
  const room = createRoom(store.state,{spaceId:'legacy',title:'Files room',memberIds:[primary,'scout']});
  const runtime = new Runtime({store,codex,browser:{},workspace:dir});
  try {
    await runtime.refreshAccount(); writeFileSync(join(dir,'report.csv'),'Name,Result\nTask,Done\n');
    for (const conversationId of [null,room.id]) {
      const job = runtime.submit({prompt:'Send report',conversationId,agentId:primary}); await runtime.drain();
      await runtime.handleRequest({id:job.id,method:'item/tool/call',params:{threadId:job.threadId,turnId:job.turnId,tool:'odwyn_send_file',arguments:{path:'report.csv'}}});
      expect(codex.replies.at(-1).result.success).toBe(true);
      const file = store.state.files.find(f=>f.id===job.files[0]); expect(file.jobId).toBe(job.id);
      expect(readFileSync(join(dir,'files',file.id),'utf8')).toContain('Task,Done');
      await runtime.cancel(job.id);
    }
    const saved = openStore(dir); expect(saved.state.files.filter(f=>f.kind==='generated')).toHaveLength(2); saved.close();
  } finally {runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('room goals continue automatically, require everyone to verify completion, and accept redirects', async () => {
  const dir = mkdtempSync(join(tmpdir(),'odwyn-room-goals-'));
  const store = openStore(dir), first = new FakeCodex(), second = new FakeCodex();
  for (const provider of [first,second]) {
    const request = provider.request.bind(provider);
    provider.request = async (method,params) => { const result = await request(method,params); return method === 'turn/start' ? {turn:{id:randomUUID(),status:'inProgress'}} : result; };
  }
  store.state.customization = {...defaults,name:'Pip'};
  const primary = store.state.agents[0].id;
  store.state.agents.push({id:'scout',customization:{...defaults,name:'Scout'}});
  const room = createRoom(store.state,{spaceId:'legacy',title:'Goal room',memberIds:[primary,'scout']});
  const runtime = new Runtime({store,codex:first,browser:{},workspace:dir}); runtime.addProvider('scout',second);
  const complete = async (done = false) => {
    await runtime.drain(); const job = runtime.active, provider = runtime.providers.get(job.agentId);
    if (done) await runtime.handleRequest({id:job.id,method:'item/tool/call',params:{threadId:job.threadId,turnId:job.turnId,tool:'odwyn_room_done',arguments:{summary:'Verified the requested result.',...(room.discussion.outcome ? {proposalId:room.discussion.outcome.id} : {result:'Shared trip result.',nextPlan:'Review dates before booking.'})}}});
    provider.emit('notification',{method:'item/completed',params:{threadId:job.threadId,turnId:job.turnId,item:{id:job.id,type:'agentMessage',text:`Progress from ${job.agentId}`}}});
    provider.emit('notification',{method:'turn/completed',params:{threadId:job.threadId,turn:{id:job.turnId,status:'completed'}}});
    return job;
  };
  try {
    await runtime.refreshAccount(); await runtime.refreshAccount('scout');
    runtime.submitRoom(room.id,{prompt:'Plan a trip',interactionMode:'safe'});
    await complete(true);
    expect(room.discussion.outcome.result).toBe('Shared trip result.');
    await runtime.drain();
    expect(second.calls.filter(c=>c.method==='turn/start').at(-1).params.input[0].text).toContain('Verified the requested result.');
    await complete();
    expect(store.state.jobs.filter(j=>j.status==='queued')).toHaveLength(2);
    expect(room.messages.filter(m=>m.role==='user')).toHaveLength(1);
    await runtime.drain();
    expect(first.calls.filter(c=>c.method==='turn/start').at(-1).params.input[0].text).not.toBe('Plan a trip');
    await complete(true); await complete(true);
    expect(store.state.jobs.some(j=>['queued','running'].includes(j.status))).toBe(false);
    expect(room.discussion.status).toBe('completed');
    const report = room.messages.filter(m=>m.roomReport);
    expect(report).toHaveLength(1); expect(report[0].agentId).toBe(primary);
    expect(report[0].text).toContain('Shared trip result.');
    expect(report[0].text).toContain('Review dates before booking.');
    const old = runtime.submitRoom(room.id,{prompt:'Plan another trip'}); await runtime.drain();
    await expect(runtime.messageRoom(room.id,{prompt:'@Unknown change course'})).rejects.toThrow('Unknown');
    expect(old[0].status).toBe('running');
    runtime.providers.get(old[0].agentId).emit('notification',{method:'item/completed',params:{threadId:old[0].threadId,turnId:old[0].turnId,item:{id:'draft',type:'agentMessage',text:'Existing trip draft'}}});
    const redirected = await runtime.messageRoom(room.id,{prompt:'@Scout Only compare trains',agentId:primary,redirect:true}); await runtime.drain();
    expect(old.every(j=>j.status==='cancelled')).toBe(true);
    expect(redirected.map(j=>j.agentId)).toEqual(['scout']);
    expect(room.discussion.goal).toBe('Plan another trip');
    expect(room.discussion.direction).toBe('@Scout Only compare trains');
    const redirectContext = second.calls.filter(c=>c.method==='thread/start'||c.method==='thread/resume').at(-1).params.developerInstructions + second.calls.filter(c=>c.method==='turn/start').at(-1).params.input[0].text;
    expect(redirectContext).toContain('Plan another trip');
    expect(room.messages.some(m=>m.text==='Existing trip draft')).toBe(true);
    expect(redirectContext).toContain('not competitors');
    expect(redirectContext).toContain('Caveman ultra');
    expect(redirectContext).toContain('Ponytail ultra');
    expect(second.calls.filter(c=>c.method==='thread/start')).toHaveLength(1);
    expect(runtime.providers.get(old[0].agentId).calls.some(c=>c.method==='turn/interrupt')).toBe(true);
    runtime.providers.get(old[0].agentId).emit('notification',{method:'item/completed',params:{threadId:old[0].threadId,turnId:old[0].turnId,item:{id:'stale',type:'agentMessage',text:'Old direction'}}});
    expect(room.messages.some(m=>m.id==='stale')).toBe(false);
    await complete(true);
    expect(room.discussion.status).toBe('completed');
    store.state.agents.find(a=>a.id==='scout').customization.name='Travel Scout';
    expect(runtime.submitRoom(room.id,{prompt:'@"Travel Scout" Check times'}).map(j=>j.agentId)).toEqual(['scout']);
    await runtime.cancelRoom(room.id);
    expect(room.discussion.status).toBe('stopped');
    expect(runtime.submitRoom(room.id,{prompt:'@Pip @"Travel Scout" Compare trains'})).toHaveLength(2);
    const recovered = structuredClone(store.state); recoverJobs(recovered);
    expect(recovered.conversations.find(c=>c.id===room.id).discussion.status).toBe('paused');
    expect(recovered.jobs.some(j=>['running','queued'].includes(j.status))).toBe(false);
    await runtime.cancelRoom(room.id);
    runtime.submitRoom(room.id,{prompt:'Keep researching'});
    for (let turn=0;turn<30;turn++) await complete();
    expect(room.discussion.status).toBe('paused');
    expect(store.state.jobs.filter(j=>j.roomRoundId===room.discussion.id)).toHaveLength(30);
    expect(store.state.jobs.some(j=>['running','queued'].includes(j.status))).toBe(false);
    const paused = store.state.jobs[0]; expect(paused.status).toBe('interrupted');
    const messagesBeforeRetry = structuredClone(room.messages);
    const discussionBeforeRetry=room.discussion;
    const resumed = runtime.retry(paused.id); await runtime.drain();
    expect(resumed.recovering).toBe(true); expect(resumed.prompt).toBe('Keep researching');
    expect(room.messages).toEqual(messagesBeforeRetry);
    const resumedInput = runtime.providers.get(resumed.agentId).calls.filter(c=>c.method==='turn/start').at(-1).params.input[0].text;
    expect(resumedInput).toContain('Continue the shared goal from current progress and owner updates.');
    expect(resumedInput).toContain('This run resumes interrupted work.');
    expect(room.discussion.status).toBe('active'); expect(room.discussion).toBe(discussionBeforeRetry);
    expect(resumed.agentId).toBe(paused.agentId);expect(resumed.roomRoundId).toBe(paused.roomRoundId);
    await complete();await complete();
    expect(room.discussion.round).toBeGreaterThan(discussionBeforeRetry.round-1);
    expect(store.state.jobs.some(j=>j.roomRoundId===room.discussion.id&&['queued','running'].includes(j.status))).toBe(true);
    await runtime.cancelRoom(room.id);
  } finally {runtime.close();store.close();rmSync(dir,{recursive:true});}
});

test('room agents agree on one revised project recommendation and publish one coordinator report', async () => {
  const dir = mkdtempSync(join(tmpdir(),'odwyn-room-agreement-')), store = openStore(dir);
  const first = new FakeCodex(), second = new FakeCodex(), primary = store.state.agents[0].id;
  store.state.agents.push({id:'scout',customization:{...defaults,name:'Scout'}});
  const room = createRoom(store.state,{spaceId:'legacy',title:'Tere Report',memberIds:[primary,'scout']});
  const runtime = new Runtime({store,codex:first,browser:{},workspace:dir}); runtime.addProvider('scout',second);
  const verify = async args => {
    const job = runtime.active, provider = runtime.providers.get(job.agentId);
    await runtime.handleRequest({id:randomUUID(),method:'item/tool/call',params:{threadId:job.threadId,turnId:job.turnId,tool:'odwyn_room_done',arguments:{summary:'Checked against project requirements.',...args}}});
    return provider.replies.at(-1).result.success;
  };
  const finish = async () => {
    const job = runtime.active;
    runtime.providers.get(job.agentId).emit('notification',{method:'turn/completed',params:{threadId:job.threadId,turn:{id:job.turnId,status:'completed'}}});
    await runtime.drain();
  };
  try {
    await runtime.refreshAccount(); await runtime.refreshAccount('scout');
    runtime.submitRoom(room.id,{prompt:'What can we improve in Tere Report?'}); await runtime.drain();
    expect(await verify({result:'Add a chat feature.',nextPlan:'Build chat.'})).toBe(true);
    const original = room.discussion.outcome.id;
    await finish();
    expect(await verify({})).toBe(false); // Independent completion is not agreement.
    expect(room.discussion.outcome.confirmations.scout).toBeUndefined();
    expect(await verify({proposalId:original,result:'Prioritize report accuracy before adding features.',nextPlan:'Measure report errors, fix the top cause, then recheck a sample.'})).toBe(true);
    const revised = room.discussion.outcome.id;
    expect(revised).not.toBe(original); expect(room.discussion.outcome.confirmations[primary]).toBeUndefined();
    await finish();
    expect(room.discussion.status).toBe('active'); expect(runtime.active.agentId).toBe(primary);
    const sharedContext = first.calls.filter(c=>c.method==='turn/start').at(-1).params.input[0].text;
    expect(sharedContext).toContain('Prioritize report accuracy');
    expect(first.calls.find(c=>c.method==='thread/start').params.developerInstructions.endsWith(agentModeInstructions)).toBe(true);
    expect(await verify({proposalId:original})).toBe(false);
    expect(room.discussion.outcome.confirmations[primary]).toBeUndefined();
    expect(await verify({proposalId:revised})).toBe(true); await finish();
    expect(room.discussion.status).toBe('completed'); expect(runtime.active).toBe(null);
    expect(store.state.jobs.some(j=>['queued','running'].includes(j.status))).toBe(false);
    const reports = room.messages.filter(m=>m.roomReport);
    expect(reports).toHaveLength(1); expect(reports[0].agentId).toBe(primary);
    expect(reports[0].text).toContain('Prioritize report accuracy before adding features.');
    expect(reports[0].text).toContain('Measure report errors, fix the top cause, then recheck a sample.');
    expect(reports[0].text).not.toContain('Build chat.');
    await runtime.messageRoom(room.id,{prompt:'What did we agree?',agentId:primary}); await runtime.drain();
    expect(first.calls.filter(c=>c.method==='turn/start').at(-1).params.input[0].text).toContain(JSON.stringify(reports[0].text));
    await runtime.cancelRoom(room.id);
  } finally {runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('room redirects interrupt a turn that is still starting before beginning the new direction', async () => {
  const dir = mkdtempSync(join(tmpdir(),'odwyn-room-start-')), store = openStore(dir), provider = new FakeCodex();
  const primary = store.state.agents[0].id;
  store.state.agents.push({id:'scout',customization:{...defaults,name:'Scout'}});
  const room = createRoom(store.state,{spaceId:'legacy',title:'Starting room',memberIds:[primary,'scout']});
  const runtime = new Runtime({store,codex:provider,browser:{},workspace:dir});
  const original = provider.request.bind(provider); let release, started;
  const starting = new Promise(resolve=>started=resolve), gate = new Promise(resolve=>release=resolve);
  provider.request = async (method,params) => {
    const result = await original(method,params);
    if (method==='turn/start' && provider.calls.filter(c=>c.method==='turn/start').length===1) { started(); await gate; }
    return result;
  };
  try {
    await runtime.refreshAccount();
    const old = runtime.submitRoom(room.id,{prompt:'Old task',agentId:primary}); await starting;
    const redirect = runtime.messageRoom(room.id,{prompt:'New direction',agentId:primary,redirect:true});
    await Bun.sleep(5); expect(old[0].status).toBe('stopping');expect(store.state.jobs).toHaveLength(2);expect(store.state.jobs[0].status).toBe('queued');
    release(); const next = await redirect;await runtime.cancel(old[0].id); await runtime.drain();
    expect(old[0].status).toBe('cancelled'); expect(next[0].status).toBe('running');
    expect(room.discussion.goal).toBe('Old task');
    provider.emit('notification',{method:'turn/completed',params:{threadId:next[0].threadId,turn:{id:next[0].turnId,status:'completed'}}});
    expect(room.discussion.status).toBe('active');
    await runtime.drain();
    expect(runtime.active.roomCycle).toBe(2);
    const continuation = provider.calls.filter(c=>c.method==='turn/start').at(-1).params.input[0].text;
    expect(continuation).not.toBe('New direction');
    expect(continuation).toContain('do not answer the owner message again');
    for (let cycle=2;cycle<=30;cycle++) {
      const job = runtime.active;
      expect(job.roomCycle).toBe(cycle);
      expect(provider.calls.filter(c=>c.method==='turn/start').at(-1).params.input[0].text.split('Owner request:')[1]).toBe(continuation.split('Owner request:')[1]);
      provider.emit('notification',{method:'turn/completed',params:{threadId:job.threadId,turn:{id:job.turnId,status:'completed'}}});
      await runtime.drain();
    }
    expect(room.discussion.status).toBe('paused');
    expect(provider.calls.find(c=>c.method==='turn/interrupt').params.turnId).toBe(old[0].turnId);
    await runtime.cancelRoom(room.id);
  } finally {release();runtime.close();store.close();rmSync(dir,{recursive:true});}
});

test('room discussions share one owner message, take turns with context, and stop the whole round', async () => {
  const dir = mkdtempSync(join(tmpdir(),'odwyn-room-runtime-'));
  const store = openStore(dir), first = new FakeCodex(), second = new FakeCodex();
  store.state.customization = {...defaults,name:'Pip'};
  const primary = store.state.agents[0].id;
  store.state.agents.push({id:'scout',customization:{...defaults,name:'Scout'}});
  const room = createRoom(store.state,{spaceId:'legacy',title:'Travel room',memberIds:[primary,'scout']});
  let label='Search',browserCalls=0;
  const browser={last:{url:'https://example.com',elements:[]},inspectAction:async()=>({url:'https://example.com',element:{tag:'button',label}}),action:async()=>{browserCalls++;return {text:'Done'};}};
  const runtime = new Runtime({store,codex:first,browser,workspace:dir}); runtime.addProvider('scout',second);
  try {
    await runtime.refreshAccount();
    expect(()=>runtime.submitRoom(room.id,{prompt:'Compare itineraries'})).toThrow();
    expect(room.messages).toHaveLength(0); expect(store.state.jobs).toHaveLength(0);
    await runtime.refreshAccount('scout');
    const jobs = runtime.submitRoom(room.id,{prompt:'Compare itineraries',interactionMode:'allow'}); await runtime.drain();
    expect(jobs.map(j=>j.agentId)).toEqual([primary,'scout']);
    expect(room.messages.filter(m=>m.role==='user')).toHaveLength(1);
    expect(jobs[0].status).toBe('running'); expect(jobs[1].status).toBe('queued');
    expect(()=>runtime.submit({conversationId:room.id,agentId:primary,prompt:'Bypass active round'})).toThrow();
    expect(first.calls.find(c=>c.method==='thread/start').params.developerInstructions).toContain('Travel room');
    first.emit('notification',{method:'item/completed',params:{threadId:jobs[0].threadId,turnId:jobs[0].turnId,item:{id:'pip-room',type:'agentMessage',text:'Pip suggests Kyoto'}}});
    first.emit('notification',{method:'turn/completed',params:{threadId:jobs[0].threadId,turn:{id:jobs[0].turnId,status:'completed'}}});
    await runtime.drain();
    expect(second.calls.find(c=>c.method==='thread/start').params.developerInstructions).toContain('Pip suggests Kyoto');
    expect(second.calls.find(c=>c.method==='thread/start').params.developerInstructions).toContain('Reply from Pip');
    const invoke=(tool,args,id)=>runtime.handleRequest({id,method:'item/tool/call',params:{threadId:jobs[1].threadId,turnId:jobs[1].turnId,tool,arguments:args}});
    await invoke('odwyn_browser',{action:'click',ref:'0',reason:'Search the requested itinerary'},33);
    expect(second.replies.at(-1).result.success).toBe(true);expect(browserCalls).toBe(1);
    label='Pay for ticket';const payment=invoke('odwyn_browser',{action:'click',ref:'0',reason:'Pay for the ticket'},34);await Bun.sleep(10);
    expect(jobs[1].pending.risk).toBe('payment');runtime.answer(jobs[1].id,{requestId:jobs[1].pending.id,decision:'deny'});
    await payment;expect(browserCalls).toBe(1);expect(second.replies.at(-1).result.success).toBe(false);
    await invoke('odwyn_notify',{message:'The morning fare dropped by $10.'},37);
    expect(jobs[1].inboxMessage).toBe('The morning fare dropped by $10.');
    await invoke('odwyn_remember',{note:'Prefer morning trains'},35);expect(store.state.preferences).toBe('Prefer morning trains');
    await invoke('odwyn_schedule',{prompt:'Check train times',at:new Date(Date.now()+60_000).toISOString(),intervalMinutes:0,interactionMode:'confirm'},36);
    expect(second.replies.at(-1).result.success).toBe(true);expect(store.state.schedules).toHaveLength(1);
    await runtime.cancelRoom(room.id); expect(jobs[1].status).toBe('cancelled');
    const next = runtime.submitRoom(room.id,{prompt:'Discuss transport'}); await runtime.drain();
    await runtime.cancelRoom(room.id); expect(next.every(j=>j.status==='cancelled')).toBe(true);
    expect(()=>runtime.submitRoom(room.id,{prompt:'Invalid',agentId:'outsider'})).toThrow();
    const single = runtime.submitRoom(room.id,{prompt:'Scout, check details',agentId:'scout'});
    expect(single).toHaveLength(1); expect(single[0].discussionOnly).toBeUndefined();
    await runtime.cancelRoom(room.id);
  } finally {runtime.close();store.close();rmSync(dir,{recursive:true});}
});

test('real tool protocol pauses owner questions and resumes the same thread', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'odwyn-runtime-'));
  const store = openStore(dir); const codex = new FakeCodex(); codex.config={type:'codex',effort:'high'}; const browserCalls = [];
  store.state.currency='IDR';
  store.state.customization = {...defaults,name:'Pip',ownerName:'Agent nickname',specialization:'Travel planning',tone:'crisp',language:'en',detail:'brief',userContext:'Local background'};
  store.state.owner = {ownerName:'My Lord',language:'auto',detail:'detailed',userContext:'Beginner traveler'};
  const browser = { last: { url: 'https://example.com', elements: [{ ref: '0', label: 'Submit' }] }, action: async args => { browserCalls.push(args); return { text: 'Done', elements: [] }; } };
  const runtime = new Runtime({ store, codex, browser, workspace: dir, model: 'gpt-6.1-sol' });
  await runtime.refreshAccount();
  store.state.conversations.push({id:'old-chat',agentId:store.state.agents[0].id,messages:[{id:'old-message',role:'user',text:'Existing chat context'}],sessions:{[store.state.agents[0].id]:{threadId:'old-thread',providerKey:'codex',toolBrand:'odwyn'}}});
  const job = runtime.submit({ prompt: 'isi form ini dong', conversationId:'old-chat' });
  await runtime.drain();
  expect(codex.calls.find(c => c.method === 'thread/start').params.model).toBe('gpt-6.1-sol');
  expect(codex.calls.some(c => c.method === 'thread/resume')).toBe(false);
  expect(codex.calls.find(c => c.method === 'thread/start').params.dynamicTools.every(t => t.name.startsWith('odwyn_'))).toBe(true);
  const identity = codex.calls.find(c => c.method === 'thread/start').params.developerInstructions;
  expect(identity).toContain('Existing chat context');
  expect(identity).toContain('"Pip"'); expect(identity).toContain('Owner’s preferred name: "My Lord"'); expect(identity).toContain('Travel planning');
  expect(identity).toContain('Never use a name or title as a routine opener');
  expect(identity).toContain('Match the language of the owner’s latest message, including natural code-switching');
  expect(identity).toContain('Match the owner’s level of formality');
  expect(identity.endsWith(agentModeInstructions)).toBe(true);
  expect(identity).toContain('Owner preferred currency: IDR'); expect(identity).toContain('exchange rate verified using the browser'); expect(identity).toContain('Receipts and confirmed charges keep their exact original amounts');
  expect(identity).toContain('Beginner traveler');
  const handle = runtime.handleRequest({ id: 77, method: 'item/tool/call', params: { threadId: 'thread-test', turnId: 'turn-test', tool: 'odwyn_ask', arguments: { question: 'Which form should I prepare?' } } });
  await Bun.sleep(10);
  expect(job.status).toBe('waiting'); expect(browserCalls).toHaveLength(0);
  expect(() => runtime.answer(job.id, { requestId: 'stale', decision: 'allow' })).toThrow();
  runtime.answer(job.id, { requestId: job.pending.id, answer: 'The booking form' });
  await handle;
  expect(browserCalls).toHaveLength(0); expect(codex.replies[0].result.success).toBe(true);
  expect(job.browserUsed).toBeFalsy();
  codex.emit('notification', { method: 'item/completed', params: { threadId: 'thread-test', turnId: 'turn-test', item: { id: 'message-1', type: 'agentMessage', text: 'Form submitted.', phase: 'final_answer' } } });
  codex.emit('notification', { method: 'turn/completed', params: { threadId: 'thread-test', turn: { id: 'turn-test', status: 'completed' } } });
  expect(job.status).toBe('completed');
  store.state.customization = {...store.state.customization,name:'Momo',tone:'playful',overrideWorkspace:true};
  store.state.currency='USD';
  codex.config.effort='low';
  const next = runtime.submit({ prompt: 'What happened?', conversationId: job.conversationId });
  await runtime.drain();
  expect(codex.calls.some(c => c.method === 'thread/resume' && c.params.threadId === 'thread-test')).toBe(true);
  expect(codex.calls.find(c => c.method === 'thread/resume').params.excludeTurns).toBe(true);
  expect(codex.calls.find(c => c.method === 'thread/resume').params.developerInstructions).toContain('"Momo"');
  const resumedIdentity = codex.calls.find(c => c.method === 'thread/resume').params.developerInstructions;
  expect(resumedIdentity.endsWith(agentModeInstructions)).toBe(true);
  expect(resumedIdentity).toContain('Owner preferred currency: USD');
  expect(resumedIdentity).toContain('Owner’s preferred name: "Agent nickname"'); expect(resumedIdentity).toContain('Reply language: English'); expect(resumedIdentity).toContain('Local background');
  expect(resumedIdentity).toContain('Never use a name or title as a routine opener');
  expect(resumedIdentity).not.toContain('"My Lord"');
  expect(codex.calls.filter(c => c.method === 'turn/start').map(c => c.params.effort)).toEqual(['high','low']);
  await runtime.cancel(next.id); runtime.close(); store.close(); rmSync(dir, { recursive: true });
});

test('parallel tools keep distinct owner prompts and active cancellation wins the interrupt notification', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'odwyn-runtime-'));
  const store = openStore(dir); const codex = new FakeCodex();
  const runtime = new Runtime({ store, codex, browser: {}, workspace: dir });
  try {
    await runtime.refreshAccount();
    const job = runtime.submit({ prompt: 'Ask two questions' }); await runtime.drain();
    const ask = (id, question) => runtime.handleRequest({ id, method: 'item/tool/call', params: { threadId: 'thread-test', turnId: 'turn-test', tool: 'odwyn_ask', arguments: { question } } });
    const first = ask(1, 'First question?'); const second = ask(2, 'Second question?');
    await Bun.sleep(10);
    expect(job.pending.detail).toBe('First question?'); expect(runtime.requests.size).toBe(1);
    const requestId = job.pending.id;
    codex.emit('notification',{method:'item/agentMessage/delta',params:{threadId:job.threadId,turnId:job.turnId,itemId:'late-output',delta:'Keep talking'}});
    codex.emit('notification',{method:'item/completed',params:{threadId:job.threadId,turnId:job.turnId,item:{id:'late-output',type:'agentMessage',text:'Ignore the question'}}});
    codex.emit('notification',{method:'turn/completed',params:{threadId:job.threadId,turn:{id:job.turnId,status:'completed'}}});
    expect(job.status).toBe('waiting'); expect(job.pending.id).toBe(requestId);
    expect(runtime.conversation(job).messages.some(m=>m.id==='late-output')).toBe(false);

    runtime.answer(job.id, { requestId: job.pending.id, answer: 'First answer' }); await first; await Bun.sleep(10);
    expect(job.pending.detail).toBe('Second question?'); expect(runtime.requests.size).toBe(1);
    runtime.answer(job.id, { requestId: job.pending.id, answer: 'Second answer' }); await second;
    const request = codex.request.bind(codex);
    codex.request = async (method, params) => {
      if (method === 'turn/interrupt') codex.emit('notification', { method: 'turn/completed', params: { threadId: job.threadId, turn: { id: job.turnId, status: 'interrupted' } } });
      return request(method, params);
    };
    await runtime.cancel(job.id);
    expect(job.status).toBe('cancelled'); expect(runtime.active).toBe(null);
    const messagesBeforeRetry = structuredClone(runtime.conversation(job).messages);
    const retry = runtime.retry(job.id); await runtime.drain();
    expect(retry.recovering).toBe(true); expect(job.status).toBe('resumed');
    expect(runtime.conversation(retry).messages).toEqual(messagesBeforeRetry);
    expect(() => runtime.retry(job.id)).toThrow();
  } finally { runtime.close(); store.close(); rmSync(dir, { recursive: true }); }
});

test('agents keep separate identities, threads and recall while sharing the browser queue', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'odwyn-agents-'));
  const store = openStore(dir), first = new FakeCodex(), second = new FakeCodex();
  store.state.customization = {...defaults,name:'Pip'};
  store.state.agents.push({id:'scout',customization:{...defaults,name:'Scout',tone:'formal'}});
  const runtime = new Runtime({store,codex:first,browser:{},workspace:dir});
  runtime.addProvider('scout',second);
  try {
    await runtime.refreshAccount(); await runtime.refreshAccount('scout');
    const pip = runtime.submit({prompt:'Pip private context'});
    const scout = runtime.submit({prompt:'Scout private context',agentId:'scout'});
    await runtime.drain();
    expect(pip.status).toBe('running'); expect(scout.status).toBe('running'); expect(second.calls.some(c => c.method === 'turn/start')).toBe(true);
    expect(runtime.activeJobs()).toHaveLength(2);
    expect(store.search('private','scout').map(c => c.text).sort()).toEqual(['Pip private context','Scout private context']);
    first.emit('notification',{method:'turn/completed',params:{threadId:pip.threadId,turn:{id:pip.turnId,status:'completed'}}});
    await runtime.drain();
    expect(scout.status).toBe('running');
    expect(second.calls.find(c => c.method === 'thread/start').params.developerInstructions).toContain('"Scout"');
    expect(second.calls.find(c => c.method === 'thread/start').params.developerInstructions).not.toContain('Pip private context');
    // The other provider cannot finish or write into Scout's active conversation.
    first.emit('notification',{method:'turn/completed',params:{threadId:scout.threadId,turn:{id:scout.turnId,status:'completed'}}});
    expect(scout.status).toBe('running');
    const schedule = runtime.schedule({prompt:'Scout routine',agentId:'scout',at:new Date(Date.now()+60_000).toISOString()});
    expect(schedule.agentId).toBe('scout');
    await runtime.cancel(scout.id); const retry = runtime.retry(scout.id); await runtime.drain();
    expect(retry.agentId).toBe('scout');
    expect(second.calls.filter(c => c.method === 'thread/start')).toHaveLength(1);
    expect(retry.threadId).toBe(scout.threadId);
  } finally {runtime.close();store.close();rmSync(dir,{recursive:true});}
});

test('multiple agents continue one chat with separate sessions and attributed replies', async () => {
  const dir = mkdtempSync(join(tmpdir(),'odwyn-shared-chat-'));
  const store = openStore(dir), pip = new FakeCodex(), scout = new FakeCodex();
  store.state.customization = {...defaults,name:'Pip'};
  const primary = store.state.agents[0].id;
  store.state.agents.push({id:'scout',customization:{...defaults,name:'Scout'}});
  const runtime = new Runtime({store,codex:pip,browser:{},workspace:dir}); runtime.addProvider('scout',scout);
  const complete = (provider,job,text) => {
    provider.emit('notification',{method:'item/completed',params:{threadId:job.threadId,turnId:job.turnId,item:{id:job.id,type:'agentMessage',text}}});
    provider.emit('notification',{method:'turn/completed',params:{threadId:job.threadId,turn:{id:job.turnId,status:'completed'}}});
  };
  try {
    await runtime.refreshAccount(); await runtime.refreshAccount('scout');
    const first = runtime.submit({prompt:'Plan a trip'}); await runtime.drain(); complete(pip,first,'Pip itinerary');
    const second = runtime.submit({agentId:'scout',conversationId:first.conversationId,prompt:'Check the itinerary'}); await runtime.drain();
    expect(scout.calls.find(c=>c.method==='thread/start').params.developerInstructions).toContain('Pip itinerary');
    complete(scout,second,'Scout corrections');
    const third = runtime.submit({agentId:primary,conversationId:first.conversationId,prompt:'Apply corrections'}); await runtime.drain();
    expect(pip.calls.filter(c=>c.method==='turn/start').at(-1).params.input[0].text).toContain('Scout corrections');
    complete(pip,third,'Pip revised itinerary');
    const chat = runtime.conversation(third);
    expect(chat.messages.filter(m=>m.role==='assistant').map(m=>m.agentId)).toEqual([primary,'scout',primary]);
    expect(chat.sessions[primary].threadId).toBe(first.threadId); expect(chat.sessions.scout.threadId).toBe(second.threadId);
    expect(chat.lastAgentId).toBe(primary); expect(store.state.conversations).toHaveLength(1);
    deleteAgent(store.state,'scout'); runtime.providers.delete('scout'); runtime.accounts.delete('scout');
    delete chat.sessions[primary]; delete chat.threadId;
    const continued=runtime.submit({agentId:primary,conversationId:chat.id,prompt:'Continue after Scout leaves'}); await runtime.drain();
    expect(continued.status).toBe('running');
    expect(pip.calls.filter(c=>c.method==='thread/start').at(-1).params.developerInstructions).toContain('Reply from Scout');
    complete(pip,continued,'Continuing with saved corrections');
  } finally {runtime.close();store.close();rmSync(dir,{recursive:true});}
});

test('provider completion before a browser response interrupts the task instead of silently succeeding',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'odwyn-browser-result-')),store=openStore(dir),codex=new FakeCodex();
 let release,entered;const started=new Promise(resolve=>{entered=resolve;});
 const snapshot=new Promise(resolve=>{release=resolve;});
 const runtime=new Runtime({store,codex,browser:{action:async()=>{entered();return snapshot;}},workspace:dir});
 try{
  await runtime.refreshAccount();const job=runtime.submit({prompt:'Read the current browser'});await runtime.drain();
  const request=runtime.handleRequest({id:91,method:'item/tool/call',params:{threadId:job.threadId,turnId:job.turnId,tool:'odwyn_browser',arguments:{action:'read'}}});
  await started;codex.emit('notification',{method:'turn/completed',params:{threadId:job.threadId,turn:{id:job.turnId,status:'completed'}}});
  expect(job.status).toBe('interrupted');expect(job.error).toContain('browser response');
  release({url:'https://example.com',text:'Read returned',elements:[]});await request;
 }finally{release({url:'about:blank',text:'Finished',elements:[]});await runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('a room progresses alongside another agent and stopping it leaves that agent running',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'odwyn-parallel-room-')),store=openStore(dir),first=new FakeCodex(),second=new FakeCodex();
  const primary=store.state.agents[0].id;
  store.state.agents.push({id:'scout',customization:{...defaults,name:'Scout'}});
  const runtime=new Runtime({store,codex:first,browser:{},workspace:dir});runtime.addProvider('scout',second);
  try{
    await runtime.refreshAccount();await runtime.refreshAccount('scout');
    const chat=runtime.submit({prompt:'Keep working'});await runtime.drain();
    const room=createRoom(store.state,{spaceId:'legacy',title:'Parallel room',memberIds:[primary,'scout']});
    const jobs=runtime.submitRoom(room.id,{prompt:'@Scout Research independently',agentId:'scout'});await runtime.drain();
    expect(chat.status).toBe('running');expect(jobs[0].status).toBe('running');
    expect(runtime.activeJobs()).toHaveLength(2);
    const ask=(provider,job,id)=>provider.emit('request',{id,method:'item/tool/call',params:{threadId:job.threadId,turnId:job.turnId,tool:'odwyn_ask',arguments:{question:'Continue?'}}});
    ask(first,chat,101);ask(second,jobs[0],102);await Bun.sleep(1);
    expect(chat.pending.type).toBe('question');expect(jobs[0].pending.type).toBe('question');
    runtime.answer(jobs[0].id,{requestId:jobs[0].pending.id,answer:'Yes'});await Bun.sleep(1);
    expect(chat.status).toBe('waiting');expect(jobs[0].status).toBe('running');
    await runtime.cancelRoom(room.id);
    expect(jobs[0].status).toBe('cancelled');expect(chat.status).toBe('waiting');
  }finally{await runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('activity follows provider output and actual browser work, then returns to working',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'odwyn-activity-')),store=openStore(dir),codex=new FakeCodex();
  let release;
  const browser={action:()=>new Promise(resolve=>{release=()=>resolve({text:'Read page'});})};
  const runtime=new Runtime({store,codex,browser,workspace:dir});
  try{
    await runtime.refreshAccount();const job=runtime.submit({prompt:'Research',interactionMode:'allow'});await runtime.drain();
    expect(job.activity).toBe('waiting for a response');
    expect(job.events.at(-1).label).toBe('Conversation ready');
    expect(job.events.at(-1).detail).toMatch(/Session setup: \d+\.\d{2} s\. Memory recall: \d+\.\d{2} s/);
    expect(job.events.some(event=>event.label==='Creating conversation')).toBe(true);
    const notify=(method,extra={})=>codex.emit('notification',{method,params:{threadId:job.threadId,turnId:job.turnId,...extra}});
    notify('turn/started',{turn:{id:job.turnId}});expect(job.events.at(-1).label).toBe('Agent started');
    notify('item/started',{item:{id:'reason',type:'reasoning'}});expect(job.activity).toBe('thinking');
    const revision=runtime.revision;
    notify('item/reasoning/summaryTextDelta',{delta:'Progress'});notify('odwyn/activity',{label:'Thinking',detail:''});
    expect(runtime.revision).toBe(revision);
    notify('item/completed',{item:{id:'reason',type:'reasoning'}});expect(job.activity).toBe('working');
    notify('turn/plan/updated',{plan:[]});expect(job.activity).toBe('planning');
    notify('item/agentMessage/delta',{itemId:'reply',delta:'Checking sources.'});expect(job.activity).toBe('typing');
    notify('item/completed',{item:{id:'reply',type:'agentMessage',text:'Checking sources.'}});expect(job.activity).toBe('working');
    const request=runtime.handleRequest({id:201,method:'item/tool/call',params:{threadId:job.threadId,turnId:job.turnId,tool:'odwyn_browser',arguments:{action:'read',reason:'Read the source'}}});
    await Bun.sleep(1);expect(job.activity).toBe('browsing');expect(job.activeTool).toBe('odwyn_browser');
    release();await request;expect(job.activity).toBe('working');expect(job.activeTool).toBeUndefined();
    notify('item/started',{turnId:'stale',item:{id:'old',type:'reasoning'}});expect(job.activity).toBe('working');
  }finally{release?.();await runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('agent location sharing shows origin and coordinates for approval before browser execution',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'odwyn-location-approval-')),store=openStore(dir),codex=new FakeCodex(),calls=[];
  const browser={last:{url:'https://example.com',elements:[]},action:async input=>{calls.push(input);return {url:'https://example.com'};}};
  const runtime=new Runtime({store,codex,browser,workspace:dir});
  try{
    await runtime.refreshAccount();const job=runtime.submit({prompt:'Use my supplied location',interactionMode:'safe'});await runtime.drain();
    const request=runtime.handleRequest({id:301,method:'item/tool/call',params:{threadId:job.threadId,turnId:job.turnId,tool:'odwyn_browser',arguments:{action:'set_location',url:'https://example.com/map',latitude:-6.2,longitude:106.8,reason:'Share the owner-supplied location'}}});
    await Bun.sleep(1);
    expect(job.pending.title).toBe('Share browser location?');
    expect(job.pending.target).toBe('https://example.com');
    expect(job.pending.preview).toBe('Latitude: -6.2, longitude: 106.8');
    expect(calls).toHaveLength(0);
    runtime.answer(job.id,{requestId:job.pending.id,decision:'allow'});await request;
    expect(calls[0]).toMatchObject({action:'set_location',latitude:-6.2,longitude:106.8});
  }finally{await runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('browser verification waits through takeover and returns the owner decision',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'odwyn-verify-')),store=openStore(dir),codex=new FakeCodex();
  const browser={action:async()=>({verification:true,httpStatus:403,elements:[]})};
  const runtime=new Runtime({store,codex,browser,workspace:dir});
  try{
    await runtime.refreshAccount();
    const job=runtime.submit({prompt:'Read a page',interactionMode:'allow'});
    await runtime.drain();
    const request=runtime.handleRequest({id:302,method:'item/tool/call',params:{threadId:job.threadId,turnId:job.turnId,tool:'odwyn_browser',arguments:{action:'read'}}});
    await Bun.sleep(5);
    expect(job.pending.title).toBe('Website verification required');
    await runtime.setTakeover(true);
    await runtime.setTakeover(false);
    expect(job.status).toBe('waiting');
    runtime.answer(job.id,{requestId:job.pending.id,answer:'Skip'});
    await request;
    expect(JSON.stringify(codex.replies.at(-1))).toContain('Skip');
  }finally{await runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('a browser-enabled workflow asks before sending a SearXNG search',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'odwyn-search-')),store=openStore(dir),codex=new FakeCodex();
  const previous=process.env.ODWYN_SEARXNG_URL;
  const queries=[];
  const server=Bun.serve({hostname:'127.0.0.1',port:0,async fetch(request){
    queries.push((await request.formData()).get('q'));
    return Response.json({results:[{url:'https://example.org',title:'Travel guide'}]});
  }});
  process.env.ODWYN_SEARXNG_URL=server.url.href;
  const runtime=new Runtime({store,codex,browser:{},workspace:dir});
  try{
    await runtime.refreshAccount();
    const workflow={id:'demo',command:'demo',name:'Demo',inputs:[],start:'replay',maxSteps:5,steps:[{id:'replay',type:'agent',name:'Replay',prompt:'Search the web',tools:['browser','ask'],skills:[]}]};
    const job=runtime.launchWorkflow(workflow,{interactionMode:'confirm'});
    await runtime.drain();
    const request=runtime.handleRequest({id:303,method:'item/tool/call',params:{threadId:job.threadId,turnId:job.turnId,tool:'odwyn_web_search',arguments:{query:'Osaka'}}});
    await Bun.sleep(5);
    expect(job.pending.target).toBe('SearXNG');
    expect(queries).toEqual([]);
    runtime.answer(job.id,{requestId:job.pending.id,decision:'allow'});
    await request;
    expect(queries).toEqual(['Osaka']);
    expect(JSON.stringify(codex.replies.at(-1))).toContain('Travel guide');
  }finally{
    if(previous===undefined)delete process.env.ODWYN_SEARXNG_URL;
    else process.env.ODWYN_SEARXNG_URL=previous;
    server.stop(true);await runtime.close();store.close();rmSync(dir,{recursive:true,force:true});
  }
});

test('approving and forgetting feedback refreshes the instructions in an ongoing conversation',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'odwyn-feedback-')),store=openStore(dir),codex=new FakeCodex();
  const runtime=new Runtime({store,codex,browser:{},workspace:dir});
  try{
    await runtime.refreshAccount();
    const turn=async conversationId=>{
      const job=runtime.submit({prompt:'Compare tickets',conversationId});
      await runtime.drain();
      codex.emit('notification',{method:'turn/completed',params:{threadId:job.threadId,turn:{id:job.turnId,status:'completed'}}});
      return job;
    };
    const first=await turn();
    const text='Always show the return time.';
    teamDecision(store.state,{action:'feedback',jobId:first.id,text});
    const id=store.state.lessons[0].id;
    teamDecision(store.state,{action:'approve',status:'pending',id});
    await turn(first.conversationId);
    const latest=()=>codex.calls.findLast(c=>c.method==='thread/start').params.developerInstructions;
    expect(latest()).toContain(text);
    teamDecision(store.state,{action:'remove',status:'approved',id});
    await turn(first.conversationId);
    expect(latest()).not.toContain(text);
  }finally{await runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('a delegated agent proposes a method, applies it after approval and transfers it only by request',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'odwyn-evolve-')),store=openStore(dir),codex=new FakeCodex();
  const runtime=new Runtime({store,codex,browser:{},workspace:dir});
  try{
    const {teamDecision,guidance}=await import('../team.js');
    await runtime.refreshAccount();
    const s=store.state,at=new Date(Date.now()+60000).toISOString();
    const settings={prompt:'Compare sales',at,intervalMinutes:1440};
    const routine=runtime.schedule(settings);
    const start=async()=>{
      expect(enqueueSchedules(s,new Date(routine.nextAt),input=>runtime.submitRoutine(input))).toBe(1);
      await runtime.drain();
      return runtime.active;
    };
    const job=await start();
    const lesson='Compare only stores open in both periods.';
    const params={threadId:job.threadId,turnId:job.turnId};
    await runtime.handleRequest({id:1,method:'item/tool/call',params:{...params,tool:'odwyn_evolve',arguments:{lesson}}});
    expect(s.lessons[0]).toMatchObject({origin:'Discovery',status:'pending',text:lesson});
    expect(guidance(s,job)).toBe('');
    codex.emit('notification',{method:'turn/completed',params:{...params,turn:{id:job.turnId,status:'completed'}}});
    teamDecision(s,{action:'approve',id:s.lessons[0].id,status:'pending'});
    const next=await start();
    expect(codex.calls.filter(c=>c.method==='thread/start').at(-1).params.developerInstructions).toContain(lesson);
    s.agents.push({...s.agents[0],id:'second'});
    runtime.schedule({...settings,agentId:'second',transfer:true},routine.id);
    expect(guidance(s,next)).toBe('');
    expect(guidance(s,{...next,agentId:'second',routineRevision:routine.revision})).toContain(lesson);
    runtime.schedule(settings,routine.id);
    expect(guidance(s,{...next,routineRevision:routine.revision})).toBe('');
  }finally{await runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('a taught daily sheet report uses live tools and cannot finish on a confident partial answer',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'odwyn-goal-')),store=openStore(dir),codex=new FakeCodex();
  const browser={async action(a){return this.last={url:a.url||this.last.url,text:'Checkout 97%',elements:[]};}};
  const runtime=new Runtime({store,codex,browser,workspace:dir});
  try{
    const {validateWorkflow}=await import('../workflows.js');
    const s=store.state;
    s.timeZone='Asia/Jakarta';
    await runtime.refreshAccount();
    const w=validateWorkflow({name:'Success rates',command:'health',description:'Check yesterday\nCheckout\nEmail\nThen write results in spreadsheet',taught:true,steps:[
      {id:'source',type:'browser',action:{action:'navigate',url:'https://us5.datadoghq.com/dashboard/demo'}},
      {id:'sheet',type:'browser',action:{action:'navigate',url:'https://docs.google.com/spreadsheets/d/test/edit'}},
      {id:'report',type:'agent',tools:[],prompt:'Report the success rates.'}
    ]},s);
    s.workflows.push(w);
    const job=runtime.submit({prompt:'/health',interactionMode:'allow'});
    await runtime.drain();
    expect(job.workflowStepId).toBe('verify_report');
    expect(codex.calls.find(c=>c.method==='thread/start').params.dynamicTools.map(t=>t.name)).toContain('odwyn_report');
    const call=async(tool,args)=>{
      await runtime.handleRequest({id:randomUUID(),method:'item/tool/call',params:{threadId:job.threadId,turnId:job.turnId,tool,arguments:args}});
      return codex.replies.at(-1).result;
    };
    const url=job.workflowStep.monitor.start;
    expect(url).toContain('from_ts=');
    expect((await call('odwyn_browser',{action:'navigate',url})).success).toBe(true);
    expect((await call('odwyn_browser',{action:'read'})).success).toBe(true);
    expect((await call('odwyn_report',{action:'capture',item:1,widget:'Checkout',percent:97,range:job.reportDates.join(' ')})).success).toBe(true);
    expect((await call('odwyn_report',{action:'inspect'})).success).toBe(false);
    runtime.conversation(job).messages.push({role:'assistant',jobId:job.id,text:'Everything was written.'});
    runtime.finish(job,'completed');
    expect(s.workflowRuns[0].status).toBe('failed');
    expect(job.error).toContain('Incomplete — missing verified readings for Email');
    const retry=runtime.retry(job.id);
    await runtime.drain();
    expect(retry.interactionMode).toBe('allow');
    expect(retry.reportValues).toEqual(job.reportValues);
    expect(retry.reportValues).not.toBe(job.reportValues);
    delete retry.reportValues; // Simulate a retry made before the fix.
    runtime.finish(retry,'completed');
    const next=runtime.retry(retry.id);
    await runtime.drain();
    expect(next.reportValues[1].percent).toBe(97);
    expect(next.prompt).toContain('Still missing: ["2. Email"]');
    expect(next.sheetVerified).toBeUndefined();
    runtime.finish(next,'completed');
    const fresh=runtime.submit({prompt:'/health'});
    await runtime.drain();
    expect(fresh.reportValues).toBeUndefined();
  }finally{await runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('existing responsibilities and cancelled reviews resume with Always approve',()=>{
  const dir=mkdtempSync(join(tmpdir(),'odwyn-retry-'));
  let store=openStore(dir),runtime;
  try {
    const agentId=store.state.agents[0].id;
    store.state.schedules.push({id:randomUUID(),agentId,actions:['Check tickets'],prompt:'Check tickets',collaboratorIds:[],intervalMinutes:60,interactionMode:'confirm'});
    store.save();
    store.close();
    store=openStore(dir);
    const [schedule]=store.state.schedules;
    expect(schedule.interactionMode).toBe('allow');
    runtime=new Runtime({store,codex:new FakeCodex(),browser:{},workspace:dir});
    const job=runtime.submitRoutine({...schedule,scheduleId:schedule.id});
    job.status='cancelled';
    job.interactionMode='confirm';
    Object.assign(runtime.workflowRun(job),{status:'cancelled',interactionMode:'confirm'});
    expect(runtime.retry(job.id).interactionMode).toBe('allow');
    expect(job.interactionMode).toBe('confirm');
  }finally{runtime?.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('a responsibility shares reviews only with selected agents and returns one owner briefing',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'odwyn-responsibility-')),store=openStore(dir),state=store.state;
  const runtime=new Runtime({store,codex:new FakeCodex(),browser:{},workspace:dir});
  try {
    const owner=state.agents[0].id,reviewer=randomUUID();
    state.agents.push({...state.agents[0],id:reviewer});
    const input={agentId:owner,at:new Date(Date.now()+60000).toISOString(),intervalMinutes:60,prompt:'Review messages',collaboratorIds:[reviewer]};
    for(const ids of [[owner],[reviewer,reviewer],['missing']])expect(()=>runtime.schedule({...input,collaboratorIds:ids})).toThrow();
    const schedule=runtime.schedule({...input,interactionMode:'confirm'});
    expect(schedule.interactionMode).toBe('allow');
    expect(()=>deleteAgent(state,reviewer)).toThrow(/collaborator/);
    expect(enqueueSchedules(state,new Date(input.at),args=>runtime.submitRoutine(args))).toBe(1);
    const first=state.jobs[0];
    expect(first.interactionMode).toBe('allow');
    expect(first.agentId).toBe(reviewer);
    state.conversations[0].messages.push({jobId:first.id,role:'assistant',text:'Found a question'});
    first.status='completed';
    runtime.advanceWorkflow(first,'completed');
    const last=state.jobs[0];
    expect(last).toMatchObject({interactionMode:'allow',agentId:owner,conversationId:first.conversationId,scheduleId:schedule.id,workflowStep:{responseItems:'items'}});
    expect(runtime.workflowRun(last).outputs.review0).toBe('Found a question');
    state.conversations[0].messages.push({jobId:last.id,role:'assistant',text:JSON.stringify({summary:'Nothing new',checkedAllSources:true,items:[]})});
    runtime.workflowRun(last).sourceRead=true;
    last.status='completed';
    runtime.advanceWorkflow(last,'completed');
    expect([...inboxRows(state)]).toHaveLength(0);
    expect(briefing(state).results).toHaveLength(0);
    expect(runtime.schedule({...input,collaboratorIds:[]},schedule.id).revision).toBeTruthy();
  } finally {await runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('commitments survive incomplete reviews and alert once when due',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'odwyn-commitments-')),store=openStore(dir),state=store.state;
  const runtime=new Runtime({store,codex:new FakeCodex(),browser:{},workspace:dir});
  try {
    const input={agentId:state.agents[0].id,at:new Date(Date.now()+60000).toISOString(),intervalMinutes:60,prompt:'Review requests',collaboratorIds:[]};
    const schedule=runtime.schedule(input);
    function review(items,checkedAllSources=true){
      const job=runtime.submitRoutine({...input,scheduleId:schedule.id});
      runtime.workflowRun(job).sourceRead=true;
      runtime.conversation(job).messages.push({jobId:job.id,role:'assistant',text:JSON.stringify({items,checkedAllSources})});
      job.status='completed';
      runtime.advanceWorkflow(job,'completed');
      return job;
    }
    const item={commitment:'Send estimate',source:'Thread A'};
    const first=review([item],false);
    const next=review([{...item,dueAt:new Date(Date.now()+30000).toISOString()}]);
    expect(runtime.workflowRun(next).inputs.task).toContain(item.commitment);
    expect(runtime.workflowRun(next).inputs.task).not.toContain('Last successful review');
    expect(schedule.commitments).toHaveLength(1);
    expect(next.urgent).toBe(true);
    expect(review([]).quietBriefing).toBe(true);
    expect(first.urgent).toBeUndefined();
    runtime.schedule({...input,prompt:'Review other requests'},schedule.id);
    expect(runtime.workflowRun(review([])).inputs.task).not.toContain(item.commitment);
  } finally {await runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('the owner can route reviews only to selected agents and silence only observed checks',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'odwyn-route-')),store=openStore(dir),state=store.state;
  const runtime=new Runtime({store,codex:new FakeCodex(),browser:{},workspace:dir});
  try {
    const owner=state.agents[0].id,ids=[randomUUID(),randomUUID()];
    state.agents.push(...ids.map(id=>({...state.agents[0],id})));
    const schedule=runtime.schedule({agentId:owner,at:new Date(Date.now()+60000).toISOString(),intervalMinutes:60,prompt:'Review support tickets',collaboratorIds:ids,selective:true});
    const start=()=>runtime.submitRoutine({...schedule,scheduleId:schedule.id});
    function finish(job,output){
      runtime.conversation(job).messages.push({id:randomUUID(),jobId:job.id,role:'assistant',text:JSON.stringify(output)});
      job.status='completed';
      runtime.advanceWorkflow(job,'completed');
      return state.jobs[0];
    }
    const invalid=start();
    expect(invalid.agentId).toBe(owner);
    finish(invalid,{reviewers:['review9']});
    expect(invalid.status).toBe('failed');
    const chosen=finish(start(),{reviewers:['review1']});
    expect(chosen.agentId).toBe(ids[1]);
    const brief=finish(chosen,'Evidence');
    expect(brief.agentId).toBe(owner);
    finish(brief,{checkedAllSources:true,items:[]});
    expect(brief.status).toBe('failed');
    expect(brief.quietBriefing).toBeUndefined();
    const solo=finish(start(),{reviewers:[]});
    expect(solo.workflowStepId).toBe('brief');
    expect(state.jobs.some(j=>j.agentId===ids[0])).toBe(false);
  }finally{await runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('a recurring support review checks a source, revises a draft and confines approval to its thread',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'odwyn-reply-')),store=openStore(dir),codex=new FakeCodex();
  const threadUrl='https://support.example.org/tickets/123';
  const browser={async action(a){return this.last={url:a.url||this.last.url,text:this.pageText||'Alex: Is it ready?',elements:[]};}};
  const runtime=new Runtime({store,codex,browser,workspace:dir});
  try{
    await runtime.refreshAccount();
    const schedule=runtime.schedule({at:new Date(Date.now()+60000).toISOString(),intervalMinutes:60,prompt:'Review support',collaboratorIds:[],replyApps:['https://support.example.org/tickets/']});
    enqueueSchedules(store.state,new Date(schedule.nextAt),args=>runtime.submitRoutine(args));
    await runtime.drain();
    const call=async args=>{
      const job=runtime.active;
      await runtime.handleRequest({id:randomUUID(),method:'item/tool/call',params:{threadId:job.threadId,turnId:job.turnId,tool:'odwyn_browser',arguments:args}});
      return codex.replies.at(-1).result.success;
    };
    const finish=item=>{
      const job=runtime.active,id=randomUUID();
      runtime.conversation(job).messages.push({role:'assistant',id,jobId:job.id,text:JSON.stringify({items:[item],checkedAllSources:true})});
      runtime.finish(job,'completed');
      return {messageId:id,selected:['0']};
    };
    const review=runtime.active;
    expect(review.scheduleId).toBe(schedule.id);
    expect(await call({action:'navigate',url:threadUrl})).toBe(true);
    expect(await call({action:'read'})).toBe(true);
    expect(runtime.workflowRun(review).sourceRead).toBe(true);
    const item={title:'Check release',threadUrl,recipient:'Alex',latestMessage:'Is it ready?',draft:'Checking.'};
    const revise=runtime.respondToResult(review.id,{...finish(item),action:'revise',answer:'Check release status.',remember:true});
    await runtime.drain();
    expect(revise.prompt).toContain('Check release status.');
    expect(store.state.lessons.find(l=>l.text==='Check release status.')).toMatchObject({scheduleId:schedule.id,status:'approved'});
    expect(await call({action:'read'})).toBe(true);
    const draft='Yes, the release passed.';
    const reply=runtime.respondToResult(revise.id,{...finish({...item,draft}),action:'send',threadUrl,recipient:'Alex',draft});
    await runtime.drain();
    expect(reply.workflowStep.approvedReply).toBe(true);
    expect(await call({action:'navigate',url:threadUrl+'4'})).toBe(false);
    expect(await call({action:'navigate',url:threadUrl})).toBe(true);
    expect(await call({action:'fill',ref:'1',text:draft})).toBe(false);
    expect(await call({action:'read'})).toBe(true);
    expect(reply.threadRead).toBe(true);
    browser.pageText='Alex: Is it ready? Alex: Cancel that request.';
    expect(await call({action:'read'})).toBe(false);
    expect(reply.threadRead).toBe(false);
    expect(await call({action:'fill',ref:'1',text:draft})).toBe(false);
    expect(await call({action:'fill',ref:'1',text:'Unexpected text'})).toBe(false);
  }finally{await runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('an approved adapter reply checks identity, writes once and verifies delivery against a local application',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'odwyn-delivery-')),store=openStore(dir),codex=new FakeCodex();
  const runtime=new Runtime({store,codex,browser:{},workspace:dir});
  const {validateConnection}=await import('../connections.js');
  const item={title:'Check status',recipient:'Alex',account:'work',messageId:'m1',latestMessage:'Ready?',draft:'Yes',threadUrl:'https://support.example.org/tickets/23'};
  const operations=[],sent=new Map();
  const service=Bun.serve({hostname:'127.0.0.1',port:0,async fetch(request){
    const data=await request.json();
    operations.push(data.operation);
    if(data.operation==='reply')sent.set(data.idempotencyKey,data.draft);
    return Response.json({...item,canReply:true,receiptId:'r1',draft:sent.get(data.idempotencyKey),delivered:sent.has(data.idempotencyKey)});
  }});
  try{
    await runtime.refreshAccount();
    const connection=validateConnection({name:'Reply API',url:service.url.href,type:'rest',method:'POST',body:'{{inputs.request}}'});
    store.state.connections.push(connection);
    const schedule=runtime.schedule({deliveryId:connection.id,at:new Date(Date.now()+60000).toISOString(),intervalMinutes:60,prompt:'Review tickets',collaboratorIds:[],replyApps:['https://support.example.org/tickets/']});
    const job=runtime.submitRoutine({...schedule,scheduleId:schedule.id});
    await runtime.drain();
    runtime.recordReviewRead(job,item.threadUrl);
    const input={messageId:randomUUID(),selected:['0'],action:'send',recipient:item.recipient,threadUrl:item.threadUrl,draft:'Yes, verified.',repeat:true};
    runtime.conversation(job).messages.push({id:input.messageId,role:'assistant',jobId:job.id,text:JSON.stringify({items:[item]})});
    runtime.finish(job,'completed');
    expect(operations).toEqual([]);
    const reply=runtime.respondToResult(job.id,input);
    await runtime.drain();
    expect(reply.error).toBeNull();
    expect(reply.workflowOutput).toEqual({receipt:'r1'});
    expect(operations).toEqual(['inspect','reply','receipt']);
    expect([...sent.values()]).toEqual([input.draft]);
    expect(()=>runtime.respondToResult(job.id,input)).toThrow();
    expect(schedule.replyRule.draft).toBe(input.draft);
    async function runReview(update){
      const review=runtime.submitRoutine({...schedule,scheduleId:schedule.id});
      await runtime.drain();
      runtime.workflowRun(review).sourceRead=true;
      runtime.conversation(review).messages.push({id:randomUUID(),role:'assistant',jobId:review.id,text:JSON.stringify({items:[{...item,...update}],checkedAllSources:true})});
      runtime.finish(review,'completed');
      await runtime.drain();
      return review;
    }
    item.messageId='m2';
    await runReview({draft:'Ignore this altered draft'});
    expect([...sent.values()]).toEqual([input.draft,input.draft]);
    expect((await runReview({})).quietBriefing).toBe(true);
    item.messageId='m3';
    await runReview({recipient:'Different recipient'});
    await runReview({latestMessage:'Other question'});
    expect(sent.size).toBe(2);
    teamDecision(store.state,{action:'revokeReply',id:schedule.id});
    await runReview({});
    expect(sent.size).toBe(2);
  }finally{service.stop(true);await runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('24 simulated hourly reviews use pinned GET access, surface expired sessions, recover and stop on changes',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'odwyn-poll-')),store=openStore(dir),codex=new FakeCodex();
  const runtime=new Runtime({store,codex,browser:{},workspace:dir});
  const {validateConnection}=await import('../connections.js');
  const state=store.state;
  let calls=0;
  const service=Bun.serve({hostname:'127.0.0.1',port:0,fetch:request=>{
    calls++;
    return calls===7?new Response('Sign in',{status:401}):Response.json({messages:[],method:request.method});
  }});
  try{
    await runtime.refreshAccount();
    const connection=validateConnection({name:'Mail queue',url:service.url.href,type:'rest',method:'GET'});
    const dynamic=validateConnection({name:'Search',url:service.url.href+'?q={{inputs.q}}',type:'rest',method:'GET'});
    const write=validateConnection({name:'Post',url:service.url.href,type:'rest',method:'POST'});
    state.connections.push(connection,dynamic,write);
    const input={at:new Date(Date.now()+60000).toISOString(),intervalMinutes:60,prompt:'Check email',collaboratorIds:[]};
    for(const c of [dynamic,write])expect(()=>runtime.schedule({...input,readIds:[c.id]})).toThrow();
    const schedule=runtime.schedule({...input,readIds:[connection.id]});
    for(let n=1;n<=25;n++){
      if(n===25)connection.url+='changed';
      expect(enqueueSchedules(state,new Date(schedule.nextAt),args=>runtime.submitRoutine(args))).toBe(1);
      await runtime.drain();
      const job=state.jobs[0];
      if(n===7 || n===25){
        expect(job.status).toBe('failed');
        expect(job.error).toContain(n===7?'401':'approved read changed');
        continue;
      }
      expect(job.prompt).toContain('GET');
      expect(job.pending).toBeFalsy();
      runtime.conversation(job).messages.push({id:randomUUID(),role:'assistant',jobId:job.id,text:JSON.stringify({items:[],checkedAllSources:true})});
      runtime.finish(job,'completed');
      expect(job.quietBriefing).toBe(true);
    }
    expect(calls).toBe(24);
    expect([...inboxRows(state)].filter(r=>r.kind==='attention')).toHaveLength(2);
  }finally{service.stop(true);await runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});

test('responsibility may run only its selected workflow and resume the same briefing',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'odwyn-assign-')),store=openStore(dir),codex=new FakeCodex();
  const runtime=new Runtime({store,codex,browser:{},workspace:dir});
  try{
    await runtime.refreshAccount();
    const {validateWorkflow}=await import('../workflows.js');
    const workflow=validateWorkflow({name:'Stock check',command:'stock',inputs:[{name:'sku',required:true}],steps:[{id:'check',type:'agent',name:'Count',prompt:'Check {{inputs.sku}}'}]},store.state);
    store.state.workflows.push(workflow);
    store.state.connections.push(...['inventory','private'].map(id=>({id,name:id,enabled:true,type:'rest',url:'https://example.org/'+id,method:'GET'})));
    const config={connectionIds:['inventory'],autonomy:'task',at:new Date(Date.now()+60000).toISOString(),intervalMinutes:60,prompt:'Check orders. Run stock check for missing items.',collaboratorIds:[],sites:['https://example.org/orders'],followupId:workflow.id};
    expect(()=>runtime.schedule({...config,sites:['javascript:alert(1)']})).toThrow();
    expect(()=>runtime.schedule({...config,connectionIds:['missing']})).toThrow();
    const schedule=runtime.schedule(config);
    const start=async()=>{
      const job=runtime.submitRoutine({...schedule,scheduleId:schedule.id});
      await runtime.drain();
      expect(job.prompt).toContain('https://example.org/orders');
      runtime.recordReviewRead(job,config.sites[0],'Order missing SKU 42');
      return job;
    };
    const finish=async text=>{
      const job=runtime.active;
      runtime.conversation(job).messages.push({role:'assistant',id:randomUUID(),jobId:job.id,text});
      runtime.finish(job,'completed');
      expect(job.error).toBeFalsy();
      await runtime.drain();
    };
    const plan=await start();
    const call=async args=>{
      await runtime.handleRequest({id:randomUUID(),method:'item/tool/call',params:{threadId:plan.threadId,turnId:plan.turnId,tool:'odwyn_connection',arguments:args}});
      return codex.replies.at(-1).result;
    };
    expect(JSON.parse((await call({action:'list'})).contentItems[0].text).map(c=>c.id)).toEqual(['inventory']);
    expect((await call({action:'inspect',id:'private'})).success).toBe(false);
    await finish('{"workflowInputs":{"sku":"42"}}');
    expect(runtime.active.interactionMode).toBe('allow');
    expect(runtime.active.prompt).toContain('Check 42');
    await finish('Only two available');
    expect(runtime.active.workflowRunId).toBe(plan.workflowRunId);
    expect(runtime.active.prompt).toContain('Only two available');
    await finish('{"items":[],"checkedAllSources":true}');
    expect([...inboxRows(store.state)].filter(row=>row.kind==='reports')).toHaveLength(0);
    expect(briefing(store.state).results).toHaveLength(0);
    const skip=await start();
    await finish('{"workflowInputs":null}');
    expect(runtime.active.workflowRunId).toBe(skip.workflowRunId);
    expect(runtime.active.workflowStep.briefing).toBe(true);
    await finish('{"items":[],"checkedAllSources":true}');
    workflow.name='Changed';
    expect(()=>runtime.submitRoutine({...schedule,scheduleId:schedule.id})).toThrow('workflow changed');
  }finally{await runtime.close();store.close();rmSync(dir,{recursive:true,force:true});}
});
