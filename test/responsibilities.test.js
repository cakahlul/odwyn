import {test,expect} from 'bun:test';
import {compareSources,observeSource,processBriefing,checkNativeReply,deliverReply,inQuietHours,reviewSettings} from '../responsibilities.js';
import {teamDecision,briefing,inboxRows} from '../team.js';
import {enqueueSchedules} from '../store.js';
import {createApp} from '../server.js';
import {EventEmitter} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('authenticated events coalesce while busy and keep the ordinary schedule intact',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-events-')),origin='http://127.0.0.1:8472',password='test-password-long-enough';
  const codex=Object.assign(new EventEmitter(),{request:async()=>({account:null}),stop(){}});
  const app=createApp({directory,user:'owner',password,origin,codex,browser:{close:async()=>{}}});
  try{
    const {runtime}=app,state=runtime.state,at=new Date(Date.now()+600000).toISOString();
    const schedule=runtime.schedule({at,prompt:'Check support',intervalMinutes:60,collaboratorIds:[]});
    const trigger=(eventId,auth=true)=>app.fetch(new Request(origin+'/api/schedules/'+schedule.id+'/events',{method:'POST',headers:{origin,'content-type':'application/json',authorization:auth?'Basic '+btoa('owner:'+password):''},body:JSON.stringify({eventId})}));
    expect((await trigger('1',false)).status).toBe(401);
    expect((await trigger('a/b')).status).toBe(400);
    expect((await trigger('1')).status).toBe(202);
    expect(await (await trigger('1')).json()).toEqual({duplicate:true});
    const tick=()=>enqueueSchedules(state,new Date(),args=>runtime.submitRoutine(args));
    tick();
    expect(state.jobs).toHaveLength(1);
    expect(schedule.nextAt).toBe(at);
    expect((await trigger('2')).status).toBe(202);expect((await trigger('3')).status).toBe(202);expect(schedule.triggered).toBe(true);
    expect(tick()).toBe(0);
    state.jobs[0].status='completed';
    expect(tick()).toBe(1);
    expect(tick()).toBe(0);
    expect(schedule.nextAt).toBe(at);
  }finally{await app.close();rmSync(directory,{recursive:true,force:true});}
});

test('quiet hours cross midnight in workspace time, snooze hides only the requested result',()=>{
  const schedule={id:'s',agentId:'a',quietStart:'22:00',quietEnd:'07:00',collaboratorIds:[]};
  expect(inQuietHours(schedule,'Asia/Shanghai',new Date('2026-01-01T14:00Z'))).toBe(true);
  expect(inQuietHours(schedule,'Asia/Shanghai',new Date('2026-01-01T23:00Z'))).toBe(false);
  expect(()=>reviewSettings({quietStart:'12:00'},null,{})).toThrow();
  const jobs=[1,2,3].map(i=>({id:String(i),agentId:'a',scheduleId:'s',conversationId:String(i),status:'completed'}));
  const state={jobs,schedules:[schedule],workflowRuns:[],agents:[{id:'a'}]};
  for(const job of jobs)teamDecision(state,{action:'snooze',id:job.id});
  expect([...inboxRows(state)].filter(row=>row.kind==='reports')).toHaveLength(0);
  jobs[0].snoozeUntil=Date.now()-10;
  expect([...inboxRows(state)].filter(row=>row.kind==='reports')).toHaveLength(1);
  expect(state.lessons[0].status).toBe('pending');
  for(const job of jobs){delete job.scheduleId;job.prompt='Review support queue';}
  const suggestion=briefing(state).suggestion;
  expect(suggestion.prompt).toBe(jobs[0].prompt);
  teamDecision(state,{action:'skipReview',id:suggestion.id});
  expect(briefing(state).suggestion).toBeUndefined();
});

test('stale or mismatched threads cannot be written, and a missing receipt cannot trigger a retry',async()=>{
  const task={threadUrl:'https://support.example.org/42',recipient:'Alex',account:'work',messageId:'m1',draft:'Yes',latestMessage:'Ready?'};
  for(const mismatch of [{recipient:'other'},{messageId:'m2'},{latestMessage:'changed'},{account:'other'},{canReply:false}]){
    const calls=[];
    await expect(deliverReply(task,async data=>{calls.push(data.operation);return {ok:true,data:{...task,canReply:true,...mismatch}};})).rejects.toThrow();
    expect(calls).toEqual(['inspect']);
  }
  const calls=[];
  await expect(deliverReply(task,async data=>{calls.push(data.operation);return {ok:true,data:{...task,canReply:true,receiptId:'r'}};})).rejects.toThrow('unconfirmed');
  expect(calls).toEqual(['inspect','reply','receipt']);
});

test('desktop replies require the approved link, fresh snapshot and exact draft',()=>{
  const task={threadUrl:'https://tickets.example.org/t/1',draft:'Verified.'},job={};
  const type={action:'type',text:task.draft,snapshot:'view'};
  expect(()=>checkNativeReply(job,task,{action:'open_url',url:'https://other.example.org/'})).toThrow();
  expect(()=>checkNativeReply(job,task,type)).toThrow();
  job.openedReply=true;
  job.replySnapshot='view';
  checkNativeReply(job,task,type);
  expect(()=>checkNativeReply(job,task,{...type,text:'Other'})).toThrow();
  expect(()=>checkNativeReply(job,task,{...type,snapshot:'old'})).toThrow();
  job.typedReply=true;
  expect(()=>checkNativeReply(job,task,type)).toThrow();
});

test('cross-app references preserve reply destinations, detect gaps and resolve overdue follow-ups',()=>{
  const requiredSources=['https://help.example.org/','https://chat.example.org/'];
  const schedule={requiredSources,intervalMinutes:60,followDays:2};
  const item={title:'Incident',caseId:'OPS-42',latestMessage:'Any update on OPS-42?',threadUrl:requiredSources[0]+'ticket/23',source:'ticket',commitment:'Check OPS-42',waitingSince:'2025-01-01T00:00:00Z'};
  const second={caseId:item.caseId,threadUrl:requiredSources[1]+'thread/4',source:'chat',latestMessage:'OPS-42 under review'};
  const run={sourceRead:true,checked:[requiredSources[0]]};
  expect(()=>processBriefing(schedule,run,{}, {items:[],checkedAllSources:true})).toThrow('Missing source');
  run.checked=requiredSources;
  const output={items:[item,{...item},second],checkedAllSources:true};
  const first={};
  processBriefing(schedule,run,first,output);
  expect(first.urgent).toBe(true);
  expect(schedule.commitments[0].dueAt).toBe('2025-01-03T00:00:00.000Z');
  expect(output.items.map(row=>row.threadUrl)).toEqual([item.threadUrl,second.threadUrl]);
  expect(item.relatedSources).toEqual(['chat']);
  const repeat={};
  processBriefing(schedule,run,repeat,output);
  expect(repeat.quietBriefing).toBe(true);
  const resolved={items:[],checkedAllSources:true,resolved:[{id:schedule.commitments[0].id,source:second.threadUrl,evidence:'Resolved in release 10'}]};
  processBriefing(schedule,run,{},resolved);
  expect(schedule.commitments[0].done).toBeUndefined();
  const quote='OPS-42 Status: Resolved in release 10';
  resolved.resolved[0].evidence=quote;
  observeSource(run,requiredSources[0],quote);
  processBriefing(schedule,run,{},resolved);
  expect(schedule.commitments[0].done).toBeUndefined();
  for(const wrong of ['X'+quote,'OPS-42 pending, OPS-43 Status: Resolved']){
    observeSource(run,second.threadUrl,wrong);
    resolved.resolved[0].evidence=wrong.slice(wrong.indexOf('OPS-42'));
    processBriefing(schedule,run,{},resolved);
    expect(schedule.commitments[0].done).toBeUndefined();
  }
  resolved.resolved[0].evidence=quote;
  observeSource(run,second.threadUrl,quote);
  processBriefing(schedule,run,{},resolved);
  expect(schedule.commitments[0].resolution.source).toBe(second.threadUrl);
  expect(schedule.commitments[0].done).toBe(true);
  processBriefing(schedule,run,{},output);
  expect(schedule.commitments).toHaveLength(1);
  processBriefing(schedule,run,{}, {items:[{...item,waitingSince:'2025-02-01T00:00:00Z'}]});
  expect(schedule.commitments).toHaveLength(2);
  expect(schedule.commitments[1].done).toBeUndefined();
});

test('cross-app similarity hints keep recipients separate and ignore supplied links',async()=>{
  const job={},items=['mail','chat','support'].map((host,i)=>({recipient:host,threadUrl:'https://'+host+'.example/thread',latestMessage:'A sufficiently long message '+i,possiblyRelated:'fake',relatedSources:['fake']}));
  await compareSources(job,items,async text=>text.endsWith('2')?[0,1]:[1,0]);
  processBriefing({}, {},job,{items});
  expect(items.map(i=>i.possiblyRelated)).toEqual(['chat.example','mail.example',undefined]);
  expect(items.map(i=>i.recipient)).toEqual(['mail','chat','support']);
  expect(items[2].relatedSources).toBeUndefined();
});
