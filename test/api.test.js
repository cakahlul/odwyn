import { test, expect } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { createApp } from '../server.js';
import { defaults } from '../public/profile.js';
import { openStore, createJob } from '../store.js';

test('API protects files and browser control, persists uploads and validates schedules', async () => {
  const directory = mkdtempSync(join(tmpdir(),'odwyn-api-'));
  const codex = new EventEmitter(); codex.request = async () => ({ account:null }); codex.stop = () => {};
  const browser = { frame:async () => null, close:async () => {}, serial:async fn => fn(), start:async () => {} };
  const app = createApp({ directory, user:'owner', password:'test-password-long-enough', origin:'https://assistant.test', codex, browser });
  await app.runtime.refreshAccount();
  const headers = { authorization:'Basic ' + Buffer.from('owner:test-password-long-enough').toString('base64'), origin:'https://assistant.test', 'content-type':'application/json' };
  const request = (path, method='GET', body, extra={}) => app.fetch(new Request(`https://assistant.test${path}`, { method, headers:{...headers,...extra}, ...(body ? { body:JSON.stringify(body) } : {}) }));
  try {
    expect((await app.fetch(new Request('https://assistant.test/api/state'))).status).toBe(401);
    expect((await app.fetch(new Request('https://assistant.test/api/images?url=http://127.0.0.1/image'))).status).toBe(401);
    expect((await request('/api/images?url=http://127.0.0.1/image')).status).toBe(400);
    expect((await request('/api/images')).status).toBe(400);
    expect((await request('/api/images?url=https://example.com/image','GET',null,{'sec-fetch-site':'cross-site'})).status).toBe(403);
    expect((await request('/api/jobs','POST',{prompt:'Read a website'},{origin:'https://evil.test'})).status).toBe(403);
    const profile = {...defaults,name:'Pip',ownerName:'Alex',specialization:'Travel planning',palette:'harbor',shape:'cat',tone:'crisp'};
    expect((await request('/api/customization','PUT',profile,{origin:'https://evil.test'})).status).toBe(403);
    expect((await request('/api/customization','PUT',profile)).status).toBe(200);
    expect((await request('/api/customization','PUT',{...profile,bodyColor:'red" onload="alert(1)'})).status).toBe(400);
    expect((await request('/api/customization','PUT',{...profile,name:'',palette:'__proto__'})).status).toBe(400);
    expect((await request('/api/customization','PUT',{...profile,specialization:'x'.repeat(100_001)})).status).toBe(400);
    expect((await (await request('/api/state')).json()).customization).toEqual(profile);
    const persisted = openStore(directory); expect(persisted.state.customization).toEqual(profile); persisted.close();
    const primary = app.runtime.state.agents[0];
    const added = await (await request('/api/agents','POST',{...profile,name:'Scout'})).json();
    expect(added.customization.name).toBe('Scout');
    expect((await request(`/api/customization?agentId=${added.id}`,'PUT',{...profile,name:'Researcher'})).status).toBe(200);
    expect(app.runtime.state.customization.name).toBe('Pip');
    const otherJob = await (await request('/api/jobs','POST',{prompt:'Separate chat',agentId:added.id})).json();
    expect(otherJob.agentId).toBe(added.id);
    expect((await request(`/api/jobs/${otherJob.id}/permissions`,'POST',{interactionMode:'allow'},{origin:'https://evil.test'})).status).toBe(403);
    expect((await request(`/api/jobs/${otherJob.id}/permissions`,'POST',{interactionMode:'invalid'})).status).toBe(400);
    expect((await request(`/api/jobs/${otherJob.id}/permissions`,'POST',{interactionMode:'allow'})).status).toBe(200);
    expect(app.runtime.state.jobs.find(job=>job.id===otherJob.id).interactionMode).toBe('allow');
    const permissionsPath = `/api/conversations/${otherJob.conversationId}/permissions`;
    expect((await request(permissionsPath,'POST',{interactionMode:'safe'},{origin:'https://evil.test'})).status).toBe(403);
    expect((await request(permissionsPath,'POST',{interactionMode:'invalid'})).status).toBe(400);
    expect((await request(permissionsPath,'POST',{interactionMode:'safe'})).status).toBe(200);
    expect(app.runtime.state.jobs.find(job=>job.id===otherJob.id).interactionMode).toBe('safe');
    const permissionStore = openStore(directory);
    expect(permissionStore.state.conversations.find(c=>c.id===otherJob.conversationId).interactionMode).toBe('safe'); permissionStore.close();
    const snapshot = await (await request(`/api/state?view=chat&conversationId=${otherJob.conversationId}`)).json();
    expect(snapshot.conversations.find(c=>c.id===otherJob.conversationId).interactionMode).toBe('safe');
    const shared = await request('/api/jobs','POST',{prompt:'Continue with Pip',agentId:primary.id,conversationId:otherJob.conversationId});
    expect(shared.status).toBe(201);
    const sharedJob = await shared.json(); expect(sharedJob.interactionMode).toBe('safe'); expect(sharedJob.agentId).toBe(primary.id); expect(sharedJob.conversationId).toBe(otherJob.conversationId);
    await request(`/api/jobs/${sharedJob.id}/cancel`,'POST',{});
    expect((await request(`/api/conversations/${otherJob.conversationId}`,'PATCH',{title:'Travel plans'},{origin:'https://evil.test'})).status).toBe(403);
    expect((await request(`/api/conversations/${otherJob.conversationId}`,'PATCH',{title:'  Travel plans  '})).status).toBe(200);
    for (const title of ['', 'x'.repeat(71), 'Bad\nname']) expect((await request(`/api/conversations/${otherJob.conversationId}`,'PATCH',{title})).status).toBe(400);
    expect(app.runtime.state.conversations.find(c=>c.id===otherJob.conversationId).title).toBe('Travel plans');
    expect((await request('/api/conversations/00000000-0000-0000-0000-000000000000','PATCH',{title:'Missing'})).status).toBe(404);

    expect((await request('/api/jobs','POST',{prompt:'Unknown agent',agentId:'missing'})).status).toBe(400);
    await request(`/api/jobs/${otherJob.id}/cancel`,'POST',{});
    const creates = await Promise.all(Array.from({length:5},(_,i) => request('/api/agents','POST',{...profile,name:`Agent ${i}`})));
    expect(creates.filter(r => r.status===201)).toHaveLength(3);
    expect(creates.filter(r => r.status===400)).toHaveLength(2);
    expect((await request('/api/agents','POST',profile)).status).toBe(400);
    expect(app.runtime.state.agents).toHaveLength(5);
    const savedAgents = openStore(directory); expect(savedAgents.state.agents).toHaveLength(5); expect(savedAgents.state.agents[1].customization.name).toBe('Researcher'); savedAgents.close();
    const members = [primary.id,added.id];
    expect((await request('/api/rooms','POST',{spaceId:'legacy',title:'Planning room',memberIds:members},{origin:'https://evil.test'})).status).toBe(403);
    expect((await request('/api/rooms','POST',{spaceId:'legacy',title:'Bad room',memberIds:[primary.id]})).status).toBe(400);
    const roomResponse = await request('/api/rooms','POST',{spaceId:'legacy',title:'Planning room',memberIds:members});
    expect(roomResponse.status).toBe(201); const room = await roomResponse.json();
    expect((await request(`/api/rooms/${room.id}`,'PATCH',{title:'Weekend planning',memberIds:members})).status).toBe(200);
    expect((await request(`/api/rooms/${room.id}/messages`,'POST',{prompt:'Discuss options'})).status).toBe(400);
    expect((await request('/api/jobs','POST',{conversationId:room.id,agentId:app.runtime.state.agents[2].id,prompt:'Not a participant'})).status).toBe(400);
    for (const id of members) app.runtime.accounts.set(id,{account:{type:'test'}});
    // Keep this API fixture queued; runtime turn routing is covered separately.
    app.runtime.takeover = true;
    const discussion = await request(`/api/rooms/${room.id}/messages`,'POST',{prompt:'Discuss options'});
    expect(discussion.status).toBe(201); const oldTurns = (await discussion.json()).jobs; expect(oldTurns).toHaveLength(2);
    expect((await request(`/api/rooms/${room.id}/messages`,'POST',{prompt:'@Missing invalid redirect'})).status).toBe(400);
    expect(oldTurns.every(j=>app.runtime.state.jobs.find(saved=>saved.id===j.id).status==='queued')).toBe(true);
    expect((await request(`/api/rooms/${room.id}/messages`,'POST',{prompt:'New direction'})).status).toBe(400);
    expect(oldTurns.every(job=>app.runtime.state.jobs.find(saved=>saved.id===job.id).status==='queued')).toBe(true);
    expect((await request(`/api/rooms/${room.id}/messages`,'POST',{prompt:'New direction',redirect:true})).status).toBe(201);
    expect(oldTurns.every(j=>app.runtime.state.jobs.find(saved=>saved.id===j.id).status==='cancelled')).toBe(true);
    expect((await request('/api/jobs','POST',{conversationId:room.id,prompt:'Redirect through jobs API',redirect:true})).status).toBe(201);
    expect((await request(`/api/rooms/${room.id}`,'PATCH',{title:'Busy edit',memberIds:members})).status).toBe(400);
    expect((await request(`/api/rooms/${room.id}/cancel`,'POST',{})).status).toBe(200);
    app.runtime.takeover = false;
    for (const id of members) app.runtime.accounts.set(id,{account:null});
    expect(app.runtime.state.conversations.find(c=>c.id===room.id).messages).toHaveLength(3);
    const savedRoom = openStore(directory); expect(savedRoom.state.conversations.find(c=>c.id===room.id).title).toBe('Weekend planning'); savedRoom.close();
    expect((await request('/api/browser/action','POST',{action:'navigate',url:'https://example.com'})).status).toBe(409);
    const job = await (await request('/api/jobs','POST',{prompt:'Read a website'})).json();
    expect(job.status).toBe('queued');
    expect((await request('/api/schedules','POST',{prompt:'Daily check',at:'2020-01-01',intervalMinutes:1440})).status).toBe(400);
    const schedule = await (await request('/api/schedules','POST',{prompt:'Daily check',at:new Date(Date.now()+60_000).toISOString(),intervalMinutes:1440})).json();
    expect(schedule.enabled).toBe(true);
    const schedulePath=`/api/schedules/${schedule.id}`;
    await request(schedulePath,'PATCH',{enabled:false});
    const saved=app.runtime.state.schedules.find(s=>s.id===schedule.id);
    saved.lastAt='2026-01-01T00:00:00Z';
    const edit={agentId:primary.id,prompt:'Weekly check',at:new Date(Date.now()+3600000).toISOString(),intervalMinutes:10080};
    for (const invalid of [{...edit,at:'2020-01-01'},{...edit,intervalMinutes:14},{...edit,agentId:'missing'},{...edit,prompt:''}]) {
      expect((await request(schedulePath,'PATCH',invalid)).status).toBe(400);
      expect(saved.prompt).toBe('Daily check');
    }
    expect((await request(schedulePath,'PATCH',edit,{origin:'https://evil.test'})).status).toBe(403);
    expect((await request(schedulePath,'PATCH',edit)).status).toBe(200);
    expect(saved).toMatchObject({id:schedule.id,prompt:'Weekly check',enabled:false,intervalMinutes:10080,lastAt:'2026-01-01T00:00:00Z',createdAt:schedule.createdAt});
    const scheduleStore=openStore(directory);expect(scheduleStore.state.schedules.find(s=>s.id===schedule.id)).toEqual(saved);scheduleStore.close();

    const form = new FormData(); form.append('file',new File(['safe content'],'<script>.txt'));
    const uploaded = await (await app.fetch(new Request('https://assistant.test/api/files',{method:'POST',headers:{authorization:headers.authorization,origin:headers.origin},body:form}))).json();
    const download = await request(`/api/files/${uploaded.id}`);
    expect(download.headers.get('content-type')).toBe('application/octet-stream');
    expect(await download.text()).toBe('safe content');
    expect((await request(`/api/files/${uploaded.id}/preview`)).status).toBe(415);
    const imageForm = new FormData(); imageForm.append('file',new File([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXioAAAAASUVORK5CYII=','base64')],'answer.png'));
    const image = await (await app.fetch(new Request('https://assistant.test/api/files',{method:'POST',headers:{authorization:headers.authorization,origin:headers.origin},body:imageForm}))).json();
    const preview = await request(`/api/files/${image.id}/preview`);
    expect(preview.status).toBe(200); expect(preview.headers.get('content-type')).toBe('image/png');
    expect(preview.headers.get('content-disposition')).toBe('inline');
    expect((await request(`/api/files/${image.id}`)).headers.get('content-disposition')).toContain('attachment;');
    expect((await app.fetch(new Request(`https://assistant.test/api/files/${image.id}/preview`))).status).toBe(401);
    expect((await app.fetch(new Request(`https://assistant.test/api/files/${uploaded.id}`))).status).toBe(401);
    expect((await request('/api/files/../../.env')).status).toBe(404);
    const profileBefore=JSON.stringify(app.runtime.state.customization);
    expect((await request('/api/appearance','PUT',{palette:'harbor',motion:'reduced'})).status).toBe(200);
    expect(app.runtime.state.appearance).toEqual({palette:'harbor',motion:'reduced'});
    expect(JSON.stringify(app.runtime.state.customization)).toBe(profileBefore);
    expect((await request('/api/appearance','PUT',{palette:'__proto__',motion:'system'})).status).toBe(400);
    expect(app.runtime.state.appearance).toEqual({palette:'harbor',motion:'reduced'});
    const appearanceStore=openStore(directory); expect(appearanceStore.state.appearance).toEqual({palette:'harbor',motion:'reduced'}); appearanceStore.close();
    const override={...app.runtime.state.customization,overrideWorkspace:true,palette:'rose',motion:'system'};
    expect((await request('/api/customization','PUT',override)).status).toBe(200);
    const overrideStore=openStore(directory); expect(overrideStore.state.customization).toEqual(override); expect(overrideStore.state.appearance.palette).toBe('harbor'); overrideStore.close();
    expect((await request('/api/customization','PUT',{...override,overrideWorkspace:'yes'})).status).toBe(400);
    expect((await request('/api/customization','PUT',{...override,overrideWorkspace:false})).status).toBe(200);

    expect(app.runtime.state.currency).toBe('source');
    expect((await request('/api/preferences','PUT',{text:'Based in Jakarta',currency:'IDR',ownerName:'Global Alex',language:'id',detail:'brief',userContext:'Shared background',appearance:{palette:'harbor',motion:'reduced'}})).status).toBe(200);
    expect(app.runtime.state.currency).toBe('IDR');
    expect(app.runtime.state.appearance).toEqual({palette:'harbor',motion:'reduced'});
    const reopened=openStore(directory); expect(reopened.state.currency).toBe('IDR'); expect(reopened.state.appearance).toEqual(app.runtime.state.appearance); reopened.close();
    for (const appearance of [null,{palette:'__proto__',motion:'system'},{palette:'paper',motion:'invalid'}]) {
      expect((await request('/api/preferences','PUT',{text:'Invalid change',ownerName:'Changed name',currency:'USD',appearance})).status).toBe(400);
      expect(app.runtime.state.appearance).toEqual({palette:'harbor',motion:'reduced'});
      expect(app.runtime.state.owner.ownerName).toBe('Global Alex');
      expect(app.runtime.state.preferences).toBe('Based in Jakarta'); expect(app.runtime.state.currency).toBe('IDR');
    }
    expect((await request('/api/preferences','PUT',{text:'Invalid change',currency:'NOT_A_CURRENCY'})).status).toBe(400);
    expect((await request('/api/preferences','PUT',{text:'Bad name',ownerName:'x'.repeat(41)})).status).toBe(400);
    expect((await request('/api/preferences','PUT',{text:'Bad language',language:'__proto__'})).status).toBe(400);
    expect(app.runtime.state.owner).toEqual({ownerName:'Global Alex',language:'id',detail:'brief',userContext:'Shared background'});
    const ownerStore = openStore(directory); expect(ownerStore.state.owner).toEqual(app.runtime.state.owner); ownerStore.close();
    expect(app.runtime.state.preferences).toBe('Based in Jakarta'); expect(app.runtime.state.currency).toBe('IDR');
    await request('/api/preferences','PUT',{text:'Based in Jakarta'});
    expect(app.runtime.state.owner.ownerName).toBe('Global Alex');
    expect(app.runtime.state.currency).toBe('IDR');
    expect(app.runtime.state.appearance).toEqual({palette:'harbor',motion:'reduced'});
    expect((await (await request('/api/settings')).json()).preferences).toBe('Based in Jakarta');
    await request(`/api/jobs/${job.id}/cancel`,'POST',{});
    expect(app.runtime.state.jobs[0].status).toBe('cancelled');
    expect((await request(`/api/conversations/${job.conversationId}`,'DELETE',null,{origin:'https://evil.test'})).status).toBe(403);
    expect((await request(`/api/conversations/${job.conversationId}`,'DELETE')).status).toBe(200);
    expect(app.runtime.state.jobs.some(j=>j.id===job.id)).toBe(false);
    const live=await (await request('/api/jobs','POST',{prompt:'Keep live conversation'})).json();
    expect((await request(`/api/conversations/${live.conversationId}`,'DELETE')).status).toBe(400);
    expect((await request(`/api/conversations/${room.id}`,'DELETE')).status).toBe(200);
    expect(app.runtime.state.conversations.some(c=>c.id===room.id)).toBe(false);
    expect((await request(`/api/conversations/${room.id}`,'DELETE')).status).toBe(404);

  } finally { await app.close(); rmSync(directory,{recursive:true}); }
});

test('agent deletion preserves history, updates rooms, removes routines and protects live work', async () => {
  const directory = mkdtempSync(join(tmpdir(),'odwyn-delete-agent-'));
  const codex = new EventEmitter(); codex.request = async () => ({account:null}); codex.stop = () => {};
  const app = createApp({directory,user:'owner',password:'test-password-long-enough',origin:'https://assistant.test',codex,browser:{close:async()=>{}}});
  const headers = {authorization:'Basic '+Buffer.from('owner:test-password-long-enough').toString('base64'),origin:'https://assistant.test','content-type':'application/json'};
  const request = (path,method='GET',body,origin=headers.origin)=>app.fetch(new Request(`https://assistant.test${path}`,{method,headers:{...headers,origin},...(body?{body:JSON.stringify(body)}:{})}));
  try {
    await app.runtime.refreshAccount();
    const primary=app.runtime.state.agents[0].id;
    await request('/api/customization','PUT',{...defaults,name:'Original'});
    expect((await request(`/api/agents/${primary}`,'DELETE')).status).toBe(400);
    const second=await (await request('/api/agents','POST',{...defaults,name:'Scout'})).json();
    const third=await (await request('/api/agents','POST',{...defaults,name:'Pip'})).json();
    const room=await (await request('/api/rooms','POST',{spaceId:'legacy',title:'Team',memberIds:[primary,second.id,third.id]})).json();
    const pair=await (await request('/api/rooms','POST',{spaceId:'legacy',title:'Pair',memberIds:[second.id,primary]})).json();
    const job=await (await request('/api/jobs','POST',{prompt:'Keep this chat',agentId:primary})).json();
    const chat=app.runtime.state.conversations.find(c=>c.id===job.conversationId);
    chat.messages.push({id:'old-reply',agentId:primary,role:'assistant',text:'Original answer',at:new Date().toISOString()});
    chat.threadId='old-thread'; chat.providerKey='old-provider'; chat.sessions={[primary]:{threadId:'old-thread'}};
    expect((await request(`/api/agents/${primary}`,'DELETE')).status).toBe(400);
    for (const status of ['running','waiting','takeover','stopping']) { app.runtime.state.jobs.find(j=>j.id===job.id).status=status; expect((await request(`/api/agents/${primary}`,'DELETE')).status).toBe(400); }
    app.runtime.state.jobs.find(j=>j.id===job.id).status='cancelled';
    const roomJob=createJob(app.runtime.state,{prompt:'Room turn',agentId:second.id,conversationId:room.id});
    // A different agent speaking in a shared room also blocks participant deletion.
    expect((await request(`/api/agents/${primary}`,'DELETE')).status).toBe(400);
    await request(`/api/jobs/${roomJob.id}/cancel`,'POST',{});
    await request('/api/schedules','POST',{agentId:primary,prompt:'Remove this routine',at:new Date(Date.now()+60_000).toISOString()});
    await request('/api/schedules','POST',{agentId:second.id,prompt:'Keep this routine',at:new Date(Date.now()+60_000).toISOString()});
    const theme={...app.runtime.state.appearance};
    expect((await request(`/api/agents/${primary}`,'DELETE',null,'https://evil.test')).status).toBe(403);
    expect((await request(`/api/agents/${primary}`,'DELETE')).status).toBe(200);
    expect(app.runtime.state.agents.map(a=>a.id)).toEqual([second.id,third.id]);
    expect(app.runtime.state.customization.name).toBe('Scout');
    expect(app.runtime.providers.has(primary)).toBe(false); expect(app.runtime.accounts.has(primary)).toBe(false);
    expect(app.runtime.state.schedules.map(s=>s.agentId)).toEqual([second.id]);
    expect(chat.messages.at(-1).agentProfile.name).toBe('Original'); expect(chat.messages.at(-1).text).toBe('Original answer');
    expect(chat.agentId).toBe(second.id); expect(chat.sessions[primary]).toBeUndefined(); expect(chat.threadId).toBeUndefined();
    const team=app.runtime.state.conversations.find(c=>c.id===room.id), formerPair=app.runtime.state.conversations.find(c=>c.id===pair.id);
    expect(team.memberIds).toEqual([second.id,third.id]); expect(team.kind).toBe('room');
    expect(formerPair.kind).toBeUndefined(); expect(formerPair.agentId).toBe(second.id);
    expect(app.runtime.state.appearance).toEqual(theme);
    expect((await request(`/api/jobs/${job.id}/retry`,'POST',{})).status).toBe(400);
    expect((await request('/api/jobs','POST',{prompt:'Continue saved chat',agentId:second.id,conversationId:chat.id})).status).toBe(201);
    expect((await request(`/api/agents/${primary}`,'DELETE')).status).toBe(400);
    const reopened=openStore(directory); expect(reopened.state.agents).toHaveLength(2); expect(reopened.state.customization.name).toBe('Scout'); expect(reopened.state.conversations.find(c=>c.id===chat.id).messages.find(m=>m.id==='old-reply').agentProfile.name).toBe('Original'); reopened.close();
  } finally {await app.close();rmSync(directory,{recursive:true});}
});


test('long focus, owner background and memory survive saves without truncation', async () => {
  const directory = mkdtempSync(join(tmpdir(),'odwyn-long-profile-'));
  const codex = new EventEmitter(); codex.request = async () => ({account:null}); codex.stop = () => {};
  const browser = {frame:async()=>null,close:async()=>{},serial:async fn=>fn(),start:async()=>{}};
  const app = createApp({directory,user:'owner',password:'test-password-long-enough',origin:'https://assistant.test',codex,browser});
  const request = (path,body) => app.fetch(new Request(`https://assistant.test${path}`,{method:path==='/api/agents'?'POST':'PUT',headers:{authorization:'Basic '+Buffer.from('owner:test-password-long-enough').toString('base64'),origin:'https://assistant.test','content-type':'application/json'},body:JSON.stringify(body)}));
  const long = 'Line "with quotes"\n\t'.repeat(6000).slice(0,99_999)+'x';
  const profile = {...defaults,specialization:long,userContext:long};
  try {
    expect(long.length).toBe(100_000);
    expect((await request('/api/customization',profile)).status).toBe(200);
    const added = await request('/api/agents',{...profile,name:'Long-form agent'});
    expect(added.status).toBe(201);
    const agent = await added.json();
    expect((await request('/api/preferences',{text:long,userContext:long})).status).toBe(200);
    for (const key of ['specialization','userContext']) {
      expect((await request('/api/customization',{...profile,[key]:long+'x'})).status).toBe(400);
      expect((await request('/api/customization',{...profile,[key]:'bad\u0000text'})).status).toBe(400);
    }
    expect((await request('/api/preferences',{text:long+'x'})).status).toBe(400);
    expect((await request('/api/preferences',{text:'Changed',userContext:long+'x'})).status).toBe(400);
    const reopened = openStore(directory);
    try {
      expect(reopened.state.customization.specialization).toBe(long);
      expect(reopened.state.customization.userContext).toBe(long);
      expect(reopened.state.agents.find(item=>item.id===agent.id).customization).toEqual({...profile,name:'Long-form agent'});
      expect(reopened.state.owner.userContext).toBe(long);
      expect(reopened.state.preferences).toBe(long);
    } finally { reopened.close(); }
    const html = await (await app.fetch(new Request('https://assistant.test/',{headers:{authorization:'Basic '+Buffer.from('owner:test-password-long-enough').toString('base64')}}))).text();
    for (const id of ['agent-specialization','user-context-input','global-userContext','preferences']) {
      expect(html.match(new RegExp(`<textarea[^>]*id="${id}"[^>]*>`))?.[0]).toContain('maxlength="100000"');
    }
  } finally { await app.close(); rmSync(directory,{recursive:true}); }
});

test('linked deletion requires the current dependency confirmation and refuses active dependent tasks',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'odwyn-delete-dependencies-'));
 const codex=new EventEmitter();codex.request=async()=>({account:null});codex.stop=()=>{};
 const app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:'https://assistant.test',codex,browser:{close:async()=>{}}});
 const headers={authorization:'Basic '+Buffer.from('owner:test-password-long-enough').toString('base64'),origin:'https://assistant.test','content-type':'application/json'};
 const request=(path,method='GET',body)=>app.fetch(new Request('https://assistant.test'+path,{method,headers,...(body?{body:JSON.stringify(body)}:{})}));
 try{
  const first=createJob(app.runtime.state,{prompt:'First'}),next=createJob(app.runtime.state,{prompt:'Next'});
  first.status=next.status='completed';
  app.runtime.state.conversations.find(c=>c.id===next.conversationId).handoff={sourceRoomId:first.conversationId};
  const path=`/api/conversations/${first.conversationId}`;
  const plan=await(await request(path+'/deletion')).json();expect(plan.conversationIds).toHaveLength(2);
  expect((await request(path,'DELETE')).status).toBe(400);
  next.status='running';expect((await request(path,'DELETE',plan)).status).toBe(400);next.status='completed';
  const third=createJob(app.runtime.state,{prompt:'Third'});third.status='completed';
  app.runtime.state.conversations.find(c=>c.id===third.conversationId).handoff={sourceRoomId:next.conversationId};
  expect((await request(path,'DELETE',plan)).status).toBe(400);
  const updated=await(await request(path+'/deletion')).json();
  expect((await request(path,'DELETE',updated)).status).toBe(200);
  expect(app.runtime.state.conversations).toHaveLength(0);expect(app.runtime.state.jobs).toHaveLength(0);
 }finally{await app.close();rmSync(directory,{recursive:true,force:true});}
});

test('conversation history pages by latest activity, including completed run events', async () => {
  const directory=mkdtempSync(join(tmpdir(),'odwyn-activity-'));
  const app=createApp({directory,user:'owner',password:'history-test-password',origin:'https://assistant.test',
    codex:Object.assign(new EventEmitter(),{request:async()=>({account:null}),stop(){}}),browser:{close:async()=>{}}});
  const get=async path=>(await app.fetch(new Request('https://assistant.test'+path,{
    headers:{authorization:'Basic '+Buffer.from('owner:history-test-password').toString('base64')}
  }))).json();
  try{
    const state=app.runtime.state,agentId=state.agents[0].id;
    state.conversations=['old','new'].map((id,i)=>({id,agentId,title:id,createdAt:`2025-01-0${i+1}T00:00:00.000Z`,messages:[]}));
    const job=createJob(state,{conversationId:'old',agentId,prompt:'Resume earlier work'},false);
    job.createdAt=state.conversations[0].createdAt;
    job.status='completed';
    job.events=[{id:'event',label:'Done',at:'2025-01-03T00:00:00.000Z'}];
    app.runtime.changed();
    const home=await get('/api/state');
    expect(home.conversations.map(row=>row.id)).toEqual(['old','new']);
    const page=await get('/api/conversations?limit=1');
    expect(page.conversations.map(row=>row.id)).toEqual(['old']);
    expect(page.conversations[0].activityAt).toBe(job.events[0].at);
    const next=await get('/api/conversations?limit=1&before='+page.nextCursor);
    expect(next.conversations.map(row=>row.id)).toEqual(['new']);
  }finally{await app.close();rmSync(directory,{recursive:true,force:true});}
});
