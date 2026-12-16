import {test,expect} from 'bun:test';
import {EventEmitter} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {createApp} from '../server.js';
import {createJob,createRoom} from '../store.js';
import {defaults} from '../public/profile.js';
import {newPageWithoutTutorials,chatAction} from '../tests/browser-page.js';

test('message permissions survive navigation and reload independently for chats and rooms',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-permissions-ui-'));let app,browser;
  const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>app.fetch(req,srv)});
  try {
    app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:server.url.origin,codex:Object.assign(new EventEmitter(),{request:async()=>({account:null}),stop(){}}),browser:{close:async()=>{}}});
    const state=app.runtime.state,agentId=state.agents[0].id;
    state.customization={...defaults};state.globalProvider.configured=true;state.agents[0].provider.configured=true;
    state.agents.push({id:'scout',customization:{...defaults,name:'Scout'},provider:{...state.provider}});
    const chat=createJob(state,{prompt:'Chat'}).conversationId;
    state.jobs[0].status='completed';
    const room=createRoom(state,{spaceId:'legacy',title:'Room',memberIds:[agentId,'scout']});
    app.runtime.changed();
    browser=await chromium.launch();
    const page=await newPageWithoutTutorials(browser,{httpCredentials:{username:'owner',password:'test-password-long-enough'}});
    page.setDefaultTimeout(5000);
    for(const [id,mode] of [[chat,'allow'],[room.id,'safe']]) {
      await page.goto(`${server.url.href}#chat/${id}`);await page.reload();await page.locator('#prompt').waitFor();
      if(id===room.id)await page.locator('#room-label').filter({hasText:'Room'}).waitFor();
      else await page.locator('.message-user').filter({hasText:'Chat'}).waitFor();
      expect(await page.locator('#interaction-mode').inputValue()).toBe('confirm');
      await chatAction(page,'#composer-options');await page.locator('#interaction-mode').selectOption(mode);
      await page.waitForFunction(()=>!document.querySelector('#interaction-mode').disabled);
      expect(state.conversations.find(c=>c.id===id).interactionMode).toBe(mode);
    }
    for(const [id,mode] of [[chat,'allow'],[room.id,'safe']]) {
      await page.goto(`${server.url.href}#chat/${id}`);await page.reload();await page.locator('#prompt').waitFor();
      if(id===room.id)await page.locator('#room-label').filter({hasText:'Room'}).waitFor();
      else await page.locator('.message-user').filter({hasText:'Chat'}).waitFor();
      expect(await page.locator('#interaction-mode').inputValue()).toBe(mode);
      await page.reload();await page.locator('#prompt').waitFor();
      if(id===room.id)await page.locator('#room-label').filter({hasText:'Room'}).waitFor();
      else await page.locator('.message-user').filter({hasText:'Chat'}).waitFor();
      expect(await page.locator('#interaction-mode').inputValue()).toBe(mode);
    }
  } finally {await browser?.close();server.stop(true);await app?.close();rmSync(directory,{recursive:true,force:true});}
},30000);
