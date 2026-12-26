import {test,expect} from 'bun:test';
import {EventEmitter} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {createApp} from '../server.js';
import {createJob,createRoom} from '../store.js';
import {defaults} from '../public/profile.js';
import {newPageWithoutTutorials} from '../tests/browser-page.js';

test('opening chats and rooms prepares selected providers without starting turns',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-provider-prepare-'));let app,browser;
  const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>app.fetch(req,srv)});
  try {
    const requests=[],prepared=[];
    const codex=Object.assign(new EventEmitter(),{request:async (method,params)=>{requests.push(method);return method.startsWith('thread/') ? {thread:{id:params.threadId || crypto.randomUUID()}} : {account:null};},stop(){}});
    app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:server.url.origin,codex,browser:{close:async()=>{}}});
    const state=app.runtime.state,primary=state.agents[0];
    state.customization={...defaults};state.globalProvider.configured=true;primary.provider.configured=true;
    app.runtime.providers.get(primary.id).prepare=async()=>{prepared.push(primary.id);};
    for(const type of ['claude','openai','antigravity']) {
      const agent={id:type,customization:{...defaults,name:type},provider:{...primary.provider,type,configured:true}};
      state.agents.push(agent);
      app.runtime.addProvider(type,Object.assign(new EventEmitter(),{config:agent.provider,prepare:async()=>{prepared.push(type);},request:async(method,params)=>{requests.push(method);return {thread:{id:params.threadId || crypto.randomUUID()}};},stop(){}}));
    }
    const chat=createJob(state,{prompt:'Chat'}).conversationId;state.jobs[0].status='completed';
    const room=createRoom(state,{title:'Room',memberIds:state.agents.map(agent=>agent.id)});
    app.runtime.changed();
    const headers={authorization:'Basic '+Buffer.from('owner:test-password-long-enough').toString('base64'),origin:server.url.origin,'content-type':'application/json'};
    const request=(body,extra={})=>app.fetch(new Request(new URL('/api/providers/prepare',server.url),{method:'POST',headers:{...headers,...extra},body:JSON.stringify(body)}));
    expect((await request({agentId:primary.id},{origin:'https://evil.test'})).status).toBe(403);
    expect((await request({conversationId:'missing'})).status).toBe(404);
    expect((await request({agentId:'missing'})).status).toBe(400);
    for(const agent of state.agents) {
      prepared.length=0;
      expect((await request({agentId:agent.id})).status).toBe(200);
      expect(prepared).toEqual([agent.id]);
    }
    prepared.length=0;
    browser=await chromium.launch();
    const page=await newPageWithoutTutorials(browser,{httpCredentials:{username:'owner',password:'test-password-long-enough'}});
    page.setDefaultTimeout(5000);
    const chatReady=page.waitForResponse(response=>response.url().endsWith('/api/providers/prepare'));
    await page.goto(`${server.url.href}#chat/${chat}`);await page.locator('#prompt').waitFor();
    expect((await chatReady).ok()).toBe(true);
    expect(prepared).toEqual([primary.id]);
    prepared.length=0;
    const roomReady=page.waitForResponse(response=>response.url().endsWith('/api/providers/prepare'));
    await page.goto(`${server.url.href}#chat/${room.id}`);
    await page.locator('#room-label').filter({hasText:'Room'}).waitFor();
    expect((await roomReady).ok()).toBe(true);
    expect([...prepared].sort()).toEqual(state.agents.map(agent=>agent.id).sort());
    prepared.length=0;
    const reloaded=page.waitForResponse(response=>response.url().endsWith('/api/providers/prepare'));
    await page.reload();expect((await reloaded).ok()).toBe(true);
    expect([...prepared].sort()).toEqual(state.agents.map(agent=>agent.id).sort());
    expect(requests.some(method=>method==='turn/start')).toBe(false);
    expect(requests.some(method=>method==='thread/start')).toBe(true);
    expect(state.jobs).toHaveLength(1);
    app.runtime.providers.get('claude').prepare=async()=>{throw Error('Unavailable');};
    expect((await request({conversationId:room.id,agentId:primary.id})).status).toBe(200);
  } finally {await browser?.close();server.stop(true);await app?.close();rmSync(directory,{recursive:true,force:true});}
},30000);


test('an open chat prepares again after a server restart without a page reload',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-reprepare-'));let app,browser;
  const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>app.fetch(req,srv)});
  let sessions=0;
  const start=()=>createApp({directory,user:'owner',password:'test-password-long-enough',origin:server.url.origin,codex:Object.assign(new EventEmitter(),{
    request:async(method,params)=>method==='account/read'?{account:{type:'chatgpt'}}:method.startsWith('thread/')?(sessions++,{thread:{id:params.threadId || crypto.randomUUID()}}):{},stop(){}
  }),browser:{close:async()=>{}}});
  try {
    app=start();const state=app.runtime.state;
    state.customization={...defaults};state.globalProvider.configured=true;state.agents[0].provider.configured=true;
    const chat=createJob(state,{prompt:'Chat'}).conversationId;state.jobs[0].status='completed';app.runtime.changed();
    browser=await chromium.launch();
    const page=await newPageWithoutTutorials(browser,{httpCredentials:{username:'owner',password:'test-password-long-enough'}});
    page.setDefaultTimeout(8000);
    await page.addInitScript(()=>{
      const NativeEventSource=window.EventSource;
      window.EventSource=class extends NativeEventSource {
        constructor(...args){super(...args);this.addEventListener('message',()=>{window.streamMessages=(window.streamMessages||0)+1;});}
      };
    });
    const ready=page.waitForResponse(response=>response.url().endsWith('/api/providers/prepare'));
    await page.goto(`${server.url.href}#chat/${chat}`);expect((await ready).ok()).toBe(true);
    await page.waitForFunction(()=>window.streamMessages>0);
    expect(sessions).toBe(1);
    const restored=page.waitForResponse(response=>response.url().endsWith('/api/providers/prepare'));
    await app.close();app=start();
    expect((await restored).ok()).toBe(true);
    expect(sessions).toBe(2);expect(await page.locator('#prompt').isVisible()).toBe(true);
    expect(app.runtime.state.jobs).toHaveLength(1);
  } finally {await browser?.close();server.stop(true);await app?.close();rmSync(directory,{recursive:true,force:true});}
},30000);
