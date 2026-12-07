import { test, expect } from 'bun:test';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.js';
import { enqueueSchedules } from '../store.js';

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
  const session=randomUUID(), other=randomUUID(), client=randomUUID();
  const request=(path, body, overrides={})=>app.fetch(new Request(origin+path,{
    method:'POST', headers:{authorization:'Basic '+Buffer.from('owner:'+password).toString('base64'),origin,
      'content-type':'application/json','user-agent':'OdwynDesktop/'+client,...overrides},body:JSON.stringify(body),
  }));
  const post=(body, overrides)=>request('/api/desktop',{session,...body},overrides);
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
    const otherMac = {'user-agent':'OdwynDesktop/'+other};
    expect((await post({phase:'poll',session:other},otherMac)).status).toBe(200);
    await app.runtime.refreshAccount();
    const web=await request('/api/jobs',{prompt:'Browser task',desktopClient:client},{'user-agent':'Mozilla/5.0'});
    expect(web.status).toBe(201);
    const {id:webId}=await web.json();
    await app.runtime.drain();
    const webJob=app.runtime.state.jobs.find(job=>job.id===webId);
    expect(webJob.desktopClient).toBeUndefined();
    const webTools=calls.find(call=>call.method==='thread/start').params.dynamicTools.map(tool=>tool.name);
    expect(webTools).toContain('odwyn_browser');
    expect(webTools).not.toContain('odwyn_desktop');
    await app.runtime.cancel(webJob.id);

    const response=await request('/api/jobs',{prompt:'Open example.com and check files',interactionMode:'allow'});
    expect(response.status).toBe(201);
    const {id:jobId}=await response.json();
    const job=app.runtime.state.jobs.find(job=>job.id===jobId);
    await app.runtime.drain();
    const desktopThread=calls.findLast(call=>call.method==='thread/start').params;
    expect(desktopThread.dynamicTools.map(tool=>tool.name)).toContain('odwyn_desktop');
    expect(desktopThread.dynamicTools.map(tool=>tool.name)).not.toContain('odwyn_browser');
    expect(desktopThread.config.features).toMatchObject({shell_tool:false,unified_exec:false});
    const invoke=(id, args, tool='odwyn_desktop')=>app.runtime.handleRequest({id,method:'item/tool/call',params:{threadId:job.threadId,turnId:job.turnId,tool,arguments:args}});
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
    const otherPoll = await post({phase:'poll',session:other},otherMac);
    expect(await otherPoll.json()).toEqual({});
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

    const terminal=invoke(4,{command:'pwd',reason:'Check the working folder.',cwd:'/Users/owner'},'odwyn_terminal');
    const local=await poll();
    expect(local.action).toMatchObject({action:'terminal',command:'pwd',cwd:'/Users/owner'});
    const output={stdout:'/Users/owner\n',stderr:'',exitCode:0,signal:null,timedOut:false,cancelled:false,truncated:false};
    expect((await post({phase:'result',id:local.id,...output})).status).toBe(400);
    expect((await post({phase:'start',id:local.id},{'user-agent':'OdwynDesktop/'+other})).status).toBe(400);
    await relay({phase:'start',id:local.id});
    expect(await relay({phase:'status',id:local.id})).toEqual({ok:true});
    await relay({phase:'result',id:local.id,...output});
    await terminal;
    expect(JSON.parse(replies.at(-1).result.contentItems[0].text)).toEqual(output);

    const exportFile=invoke(5,{path:'/Users/owner/result.txt'},'odwyn_send_file');
    const exported=await poll();
    expect(exported.action).toMatchObject({action:'send_file',path:'/Users/owner/result.txt'});
    await relay({phase:'start',id:exported.id});
    await relay({phase:'result',id:exported.id,data:Buffer.from('local result').toString('base64')});
    await exportFile;
    const {url}=JSON.parse(replies.at(-1).result.contentItems[0].text);
    const download=await app.fetch(new Request(origin+url,{headers:{authorization:'Basic '+Buffer.from('owner:'+password).toString('base64')}}));
    expect(await download.text()).toBe('local result');

    await relay({phase:'disconnect'});
    await invoke(6,{command:'pwd',reason:'Check the folder.'},'odwyn_terminal');
    expect(replies.at(-1).result).toMatchObject({success:false,contentItems:[{text:expect.stringContaining('local tools are disconnected')}]});
    await invoke(7,{action:'navigate',url:'https://example.com',reason:'Check routing.'},'odwyn_browser');
    expect(replies.at(-1).result).toMatchObject({success:false,contentItems:[{text:expect.stringContaining('Use the Mac browser')}]});
    await relay({phase:'poll'});

    const next=invoke(8,{action:'screenshot',reason:'Read the updated window.'});
    const screenshot=await poll();
    await app.runtime.cancel(job.id);
    expect((await post({phase:'start',id:screenshot.id})).status).toBe(400);
    expect((await post({phase:'result',id:screenshot.id,image:'image'})).status).toBe(400);
    await next;
    expect(await relay({phase:'disconnect'})).toEqual({});

    const at=new Date(Date.now()+60_000);
    const scheduled=await request('/api/schedules',{prompt:'Check a Mac folder later',at:at.toISOString()});
    expect(scheduled.status).toBe(201);
    const schedule=await scheduled.json();
    expect(enqueueSchedules(app.runtime.state,at)).toBe(1);
    expect(app.runtime.state.jobs.find(task=>task.scheduleId===schedule.id).desktopClient).toBe(client);
  } finally {await app.close();rmSync(directory,{recursive:true,force:true});}
});
