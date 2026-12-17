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
      await page.setViewportSize(id===room.id ? {width:375,height:480} : {width:1200,height:700});
      await page.goto(`${server.url.href}#chat/${id}`);await page.reload();await page.locator('#prompt').waitFor();
      if(id===room.id)await page.locator('#room-label').filter({hasText:'Room'}).waitFor();
      else await page.locator('.message-user').filter({hasText:'Chat'}).waitFor();
      await page.locator('#chat-workspace-open').click();
      const newRoom=page.locator('#chat-workspace-menu #new-room-top');
      expect(await newRoom.getByText('New room',{exact:true}).isVisible()).toBe(true);
      expect(await newRoom.evaluate(node=>{
        const home=node.parentElement.querySelector('[data-view=home]');
        return getComputedStyle(node).color===getComputedStyle(home).color &&
          node.firstElementChild.getBoundingClientRect().left===home.firstElementChild.getBoundingClientRect().left;
      })).toBe(true);
      await newRoom.click();
      await page.locator('#room-dialog').waitFor();
      await page.keyboard.press('Escape');
      expect(await page.locator('#interaction-mode').inputValue()).toBe('confirm');
      await chatAction(page,'#composer-options');
      await page.waitForFunction(()=>{
        const menu=document.querySelector('#conversation-menu');
        const summary=menu.querySelector('#composer-options');
        const tools=menu.querySelector('#composer-tools');
        if(!tools) return false;
        const bounds=tools.getBoundingClientRect(), menuBounds=menu.getBoundingClientRect();
        return bounds.height>0 && bounds.top>=summary.getBoundingClientRect().bottom &&
          bounds.left>=menuBounds.left && bounds.right<=menuBounds.right && bounds.bottom<=menuBounds.bottom;
      });
      await page.locator('#interaction-mode').selectOption(mode);
      await page.waitForFunction(()=>!document.querySelector('#interaction-mode').disabled);
      expect(state.conversations.find(c=>c.id===id).interactionMode).toBe(mode);
      await page.keyboard.press('Escape');
      expect(await page.locator('#composer-tools').isVisible()).toBe(false);
      await chatAction(page,'#composer-options');
      await page.locator('#schedule-open').click();
      await page.locator('#schedule-dialog').waitFor();
      await page.keyboard.press('Escape');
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
