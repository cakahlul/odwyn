import { test, expect } from 'bun:test';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.js';

test('desktop relay authenticates, claims and approves one native action, and revokes cancelled requests', async () => {
  const directory=mkdtempSync(join(tmpdir(),'odwyn-desktop-test-'));
  const calls=[], replies=[];
  const codex=Object.assign(new EventEmitter(),{
    async request(method, params) {
      calls.push({method,params});
      if (method === 'account/read') return { account:{type:'chatgpt'} };
      if (method.startsWith('thread/')) return { thread:{id:'thread-test'} };
      if (method === 'turn/start') return { turn:{id:'turn-test'} };
      return {};
    },
    respond(id,result){replies.push({id,result});},
    reject(){},
    stop(){},
  });
  const origin='https://odwyn.test', password='fixture-password-long-enough';
  const app=createApp({directory,user:'owner',password,origin,codex,browser:{close:async()=>{}}});
  const session=randomUUID(), other=randomUUID();
  const post=(body, overrides={})=>app.fetch(new Request(origin+'/api/desktop',{
    method:'POST', headers:{authorization:'Basic '+Buffer.from('owner:'+password).toString('base64'),origin,
      'content-type':'application/json',...overrides},body:JSON.stringify({session,...body}),
  }));
  const relay=async body=>{
    const response=await post(body);
    expect(response.status).toBe(200);
    return response.json();
  };
  try {
    expect((await post({phase:'poll'},{authorization:''})).status).toBe(401);
    expect((await post({phase:'poll'},{origin:'https://wrong.test'})).status).toBe(403);
    expect(await relay({phase:'poll'})).toEqual({});
    expect((await post({phase:'poll',session:other})).status).toBe(400);
    await app.runtime.refreshAccount();
    const job=app.runtime.submit({prompt:'Open example.com in my Mac browser'});
    await app.runtime.drain();
    expect(calls.find(call=>call.method==='thread/start').params.dynamicTools).toContainEqual(expect.objectContaining({name:'odwyn_desktop'}));
    const invoke=(id, args)=>app.runtime.handleRequest({id,method:'item/tool/call',params:{threadId:job.threadId,turnId:job.turnId,tool:'odwyn_desktop',arguments:args}});
    const poll=async()=>{
      for(let attempt=0;attempt<10;attempt++){
        const result=await relay({phase:'poll'});
        if (result.id) return result;
        await Bun.sleep(5);
      }
      throw Error('Desktop action never reached the native relay.');
    };
    await invoke(1,{action:'open_url',url:'file:///etc/passwd',reason:'Invalid scheme'});
    expect(replies.at(-1).result.success).toBe(false);

    const openAction={action:'open_url',url:'https://example.com',reason:'Open the requested page.'};
    const open=invoke(2,openAction);
    const opened=await poll();
    expect(opened).toMatchObject({jobId:job.id,action:openAction});
    expect(await relay({phase:'poll'})).toEqual({});
    expect((await post({phase:'result',id:opened.id})).status).toBe(400);
    expect((await post({phase:'start',id:opened.id,session:other})).status).toBe(400);
    expect(await relay({phase:'start',id:opened.id})).toEqual({ok:true});
    expect((await post({phase:'start',id:opened.id})).status).toBe(400);
    await relay({phase:'result',id:opened.id});
    await open;
    expect(replies.at(-1).result.success).toBe(true);

    const capture=invoke(3,{action:'screenshot',reason:'Verify the browser window.'});
    const captured=await poll();
    await relay({phase:'start',id:captured.id});
    expect((await post({phase:'result',id:captured.id,image:'invalid image'})).status).toBe(400);
    const image=Buffer.from([255,216,255]).toString('base64');
    await relay({phase:'result',id:captured.id,image,snapshot:randomUUID(),width:800,height:600,app:'Safari'});
    await capture;
    expect(replies.at(-1).result.contentItems[1]).toEqual({type:'inputImage',imageUrl:'data:image/jpeg;base64,'+image});

    const next=invoke(4,{action:'screenshot',reason:'Read the updated window.'});
    const screenshot=await poll();
    await app.runtime.cancel(job.id);
    expect((await post({phase:'start',id:screenshot.id})).status).toBe(400);
    expect((await post({phase:'result',id:screenshot.id,image:'image'})).status).toBe(400);
    await next;
    expect(await relay({phase:'disconnect'})).toEqual({});
  } finally {await app.close();rmSync(directory,{recursive:true,force:true});}
});
