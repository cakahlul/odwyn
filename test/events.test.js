import {test,expect} from 'bun:test';
import {EventEmitter} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from '../server.js';

test('workspace SSE authenticates, reports changes and reconnects with current revision',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-events-'));
  const codex=Object.assign(new EventEmitter(),{request:async()=>({account:null}),stop(){}});
  const app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:'https://assistant.test',codex,browser:{close:async()=>{}}});
  const headers={authorization:'Basic '+Buffer.from('owner:test-password-long-enough').toString('base64')};
  const revision=bytes=>JSON.parse(new TextDecoder().decode(bytes).split('\n').find(line=>line.startsWith('data: ')).slice(6)).revision;
  const request=extra=>app.fetch(new Request('https://assistant.test/api/events',{headers:{...headers,...extra}}));
  let reader,closed=false;
  try{
    expect((await app.fetch(new Request('https://assistant.test/api/events'))).status).toBe(401);
    expect((await request({'sec-fetch-site':'cross-site'})).status).toBe(403);
    const response=await request();expect(response.headers.get('content-type')).toContain('text/event-stream');
    reader=response.body.getReader();
    expect(new TextDecoder().decode((await reader.read()).value)).toContain('data:');
    app.runtime.changed();
    const next=await reader.read();expect(revision(next.value)).toBe(app.runtime.revision);
    await reader.cancel();reader=(await request()).body.getReader();
    expect(revision((await reader.read()).value)).toBe(app.runtime.revision);
    await app.close();closed=true;expect((await reader.read()).done).toBe(true);
  }finally{await reader?.cancel();if(!closed)await app.close();rmSync(directory,{recursive:true,force:true});}
},5000);

test('SSE routes workspace and Oddy streams over HTTP and closes on abort',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-events-http-'));let app;
  const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>app.fetch(req,srv)});
  const codex=Object.assign(new EventEmitter(),{request:async()=>({account:null}),stop(){}});
  app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:server.url.origin,codex,providerOptions:{codex},browser:{close:async()=>{}}});
  const headers={authorization:'Basic '+Buffer.from('owner:test-password-long-enough').toString('base64'),origin:server.url.origin,'content-type':'application/json'};
  const controllers=[];
  try{
    const created=await fetch(new URL('/api/workspaces',server.url),{method:'POST',headers,body:JSON.stringify({name:'Separate workspace'})});
    expect(created.status).toBe(201);const {id}=await created.json();
    for(const path of ['/api/events','/api/events?workspace='+id,'/api/oddy/events']){
      const controller=new AbortController();controllers.push(controller);
      const response=await fetch(new URL(path,server.url),{headers,signal:controller.signal});
      expect(response.status).toBe(200);expect(response.headers.get('content-type')).toContain('text/event-stream');
      const reader=response.body.getReader();expect(new TextDecoder().decode((await reader.read()).value)).toContain('data:');
      controller.abort();await reader.cancel().catch(()=>{});
    }
  }finally{for(const controller of controllers)controller.abort();await app.close();await server.stop(true);rmSync(directory,{recursive:true,force:true});}
},5000);

test('SSE replays retained events and resets an unknown server epoch',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'odwyn-replay-'));
 const codex=Object.assign(new EventEmitter(),{request:async()=>({account:null}),stop(){}});
 const app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:'https://assistant.test',codex,browser:{close:async()=>{}}});
 const headers={authorization:'Basic '+Buffer.from('owner:test-password-long-enough').toString('base64')};
 let reader;
 const connect=async last=>{const response=await app.fetch(new Request('https://assistant.test/api/events',{headers:{...headers,...(last?{'last-event-id':last}:{})}}));return response.body.getReader();};
 try{
  reader=await connect();const first=new TextDecoder().decode((await reader.read()).value),id=first.split('\n').find(line=>line.startsWith('id: ')).slice(4);
  await reader.cancel();app.runtime.changed();await Bun.sleep(80);
  reader=await connect(id);const replay=new TextDecoder().decode((await reader.read()).value);expect(replay).toContain('id: ');expect(replay).not.toContain('"reset":true');await reader.cancel();
  reader=await connect('old-server:0');expect(new TextDecoder().decode((await reader.read()).value)).toContain('"reset":true');
 }finally{await reader?.cancel();await app.close();rmSync(directory,{recursive:true,force:true});}
},5000);

test('message acceptance reaches SSE with its persisted request ID before provider work',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-receipt-'));
  const codex=Object.assign(new EventEmitter(),{request:async()=>({account:null}),stop(){}});
  const origin='https://assistant.test';
  const app=createApp({directory,user:'owner',password:'test-password-long-enough',origin,codex,browser:{close:async()=>{}}});
  const headers={authorization:'Basic '+Buffer.from('owner:test-password-long-enough').toString('base64'),origin,'content-type':'application/json'};
  const requestId=crypto.randomUUID();
  const post=()=>app.fetch(new Request(origin+'/api/jobs',{method:'POST',headers,body:JSON.stringify({requestId,prompt:'Receipt fixture'})}));
  let reader;
  try {
    await Bun.sleep(60);
    reader=(await app.fetch(new Request(origin+'/api/events',{headers}))).body.getReader();
    await reader.read();
    const responsePromise=post();
    const {value}=await reader.read();
    const frame=new TextDecoder().decode(value);
    expect(frame).toContain('event: accepted');
    const payload=JSON.parse(frame.split('\n').find(line=>line.startsWith('data: ')).slice(6));
    const response=await responsePromise;
    expect(response.status).toBe(201);
    const job=await response.json();
    expect(payload).toMatchObject({requestId,job:{id:job.id,conversationId:job.conversationId,status:'queued'}});
    expect(await (await post()).json()).toMatchObject({id:job.id});
    expect(app.runtime.state.jobs).toHaveLength(1);
  } finally {
    await reader?.cancel();await app.close();rmSync(directory,{recursive:true,force:true});
  }
},5000);
