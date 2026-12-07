import {test,expect} from 'bun:test';
import {EventEmitter} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createApp} from '../server.js';
import {createJob} from '../store.js';

test('100,000 historical messages do not enter bootstrap or unrelated preference writes',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'odwyn-storage-api-'));
 const codex=Object.assign(new EventEmitter(),{request:async()=>({account:null}),stop(){}});
 let app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:'https://odwyn.test',codex,browser:{close:async()=>{}}});
 const headers={authorization:'Basic '+Buffer.from('owner:test-password-long-enough').toString('base64'),origin:'https://odwyn.test','content-type':'application/json'};
 const request=(path,body)=>app.fetch(new Request('https://odwyn.test'+path,{headers,method:body?'PUT':'GET',...(body?{body:JSON.stringify(body)}:{})}));
 try{
  const job=createJob(app.runtime.state,{prompt:'Current conversation'});job.status='completed';app.runtime.changed();
  const insert=app.runtime.store.db.query("INSERT INTO messages(id,conversationId,role,text,at,position,version,complete,data) VALUES(?,?,'assistant',?,'2026-01-01T00:00:00Z',?,1,1,'{}')");
  app.runtime.store.db.transaction(()=>{for(let n=0;n<100000;n++)insert.run('history-'+n,job.conversationId,'Historical record '+n,n+1);})();
  const started=performance.now(),response=await request('/api/state'),text=await response.text(),bootstrap=JSON.parse(text);
  expect(Buffer.byteLength(text)).toBeLessThan(100000);expect(bootstrap.conversations[0].messages).toEqual([]);expect(bootstrap.conversations[0].messageCount).toBe(100001);
  const selected=await (await request('/api/state?view=chat&conversationId='+job.conversationId)).json();expect(selected.conversations[0].messages).toHaveLength(50);expect(selected.conversations[0].messagesCursor).toBeTruthy();
  const versions=app.runtime.store.db.query('SELECT sum(version) AS total FROM messages').get().total;
  const timings=[];for(let n=0;n<10;n++){const start=performance.now();expect((await request('/api/preferences',{text:'Preference '+n})).ok).toBe(true);timings.push(performance.now()-start);}
  expect(app.runtime.store.db.query('SELECT sum(version) AS total FROM messages').get().total).toBe(versions);
  timings.sort((a,b)=>a-b);expect(timings[9]).toBeLessThan(200);
  console.log(JSON.stringify({bootstrapBytes:Buffer.byteLength(text),historyMessages:100001,preferenceP95Ms:timings[9],elapsedMs:performance.now()-started}));
 }finally{await app.close();rmSync(directory,{recursive:true,force:true});}
},10000);

test('durable message request IDs prevent duplicates and reject different content',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'odwyn-idempotency-')),codex=Object.assign(new EventEmitter(),{request:async()=>({account:null}),stop(){}});
 let app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:'https://odwyn.test',codex,browser:{close:async()=>{}}});
 const headers={authorization:'Basic '+Buffer.from('owner:test-password-long-enough').toString('base64'),origin:'https://odwyn.test','content-type':'application/json'};
 const request=body=>app.fetch(new Request('https://odwyn.test/api/jobs',{method:'POST',headers,body:JSON.stringify(body)}));
 try{
  const body={prompt:'One accepted message',requestId:crypto.randomUUID()};const a=await request(body),b=await request(body);
  expect(a.status).toBe(201);expect(b.status).toBe(201);expect((await a.json()).id).toBe((await b.json()).id);expect(app.runtime.state.jobs).toHaveLength(1);
  expect((await request({...body,prompt:'Different content'})).status).toBe(400);
  const conversation=app.runtime.state.conversations[0];
  expect(conversation.messages.filter(message=>message.role==='user')).toHaveLength(1);
  expect(conversation.messages[0].requestId).toBe(body.requestId);
  await app.close();
  app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:'https://odwyn.test',codex,browser:{close:async()=>{}}});
  expect((await request(body)).status).toBe(201);expect(app.runtime.state.jobs).toHaveLength(1);
  expect(app.runtime.state.conversations[0].messages[0].requestId).toBe(body.requestId);
 }finally{await app.close();rmSync(directory,{recursive:true,force:true});}
});

test('a scoped snapshot includes streamed text before the batched message save',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'odwyn-stream-snapshot-'));
 const codex=Object.assign(new EventEmitter(),{request:async()=>({account:null}),stop(){}});
 const app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:'https://odwyn.test',codex,browser:{close:async()=>{}}});
 try{
  const job=createJob(app.runtime.state,{prompt:'First reply'});Object.assign(job,{status:'running',threadId:'snapshot-thread',turnId:'snapshot-turn'});app.runtime.conversation(job);app.runtime.active=job;app.runtime.changed();
  codex.emit('notification',{method:'item/agentMessage/delta',params:{threadId:job.threadId,turnId:job.turnId,itemId:'snapshot-item',delta:'Visible before the save timer.'}});
  expect(app.runtime.saveTimer).toBeTruthy();
  const response=await app.fetch(new Request('https://odwyn.test/api/state?view=chat&conversationId='+job.conversationId,{headers:{authorization:'Basic '+Buffer.from('owner:test-password-long-enough').toString('base64')}}));
  const snapshot=await response.json();expect(snapshot.revision).toBe(app.runtime.revision);
  expect(snapshot.conversations.find(row=>row.id===job.conversationId).messages.at(-1).text).toBe('Visible before the save timer.');
 }finally{await app.close();rmSync(directory,{recursive:true,force:true});}
});
