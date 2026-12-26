import {test,expect} from 'bun:test';
import {EventEmitter} from 'node:events';
import {mkdtempSync,rmSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium,webkit} from 'playwright';
import {createApp} from '../server.js';
import {createRoom,createJob} from '../store.js';
import {defaults} from '../public/profile.js';
import {newPageWithoutTutorials,chatAction} from '../tests/browser-page.js';

for(const engine of [chromium,webkit])test(engine.name()+' mobile shell keeps conversations, actions and sheets within thumb reach',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-mobile-'));let app;
  const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>app.fetch(req,srv)});
  app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:server.url.origin,codex:Object.assign(new EventEmitter(),{request:async()=>({account:null}),stop(){}}),browser:{close:async()=>{}}});
  app.runtime.state.customization={...defaults,name:'Odwyn'};app.runtime.state.globalProvider.configured=true;app.runtime.state.agents[0].provider.configured=true;app.runtime.changed();
  const primary=app.runtime.state.agents[0];
  app.runtime.state.agents.push({id:'peer',customization:{...defaults,name:'Peer'},provider:{...primary.provider}});
  const room=createRoom(app.runtime.state,{title:'Planning room',memberIds:[primary.id,'peer']});
  const run=createJob(app.runtime.state,{conversationId:room.id,prompt:'Planning run'});run.status='running';app.runtime.changed();
  const browser=await engine.launch(),page=await newPageWithoutTutorials(browser,{httpCredentials:{username:'owner',password:'test-password-long-enough'},viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(5000);const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const artifacts=join(import.meta.dir,'../artifacts');mkdirSync(artifacts,{recursive:true});
  async function checkCenter(){
    const delta=await page.locator('.topbar').evaluate(node=>{
      const pane=node.getBoundingClientRect(),identity=node.querySelector('#chat-character').getBoundingClientRect();
      return Math.abs(pane.x+pane.width/2-identity.x-identity.width/2);
    });
    expect(delta).toBeLessThan(1);
  }
  try {
    await page.goto(server.url.href);await page.locator('.home .home-agent').first().waitFor();
    expect(await page.locator('.home .home-agent').count()).toBe(2);
    await page.screenshot({path:join(artifacts,'mobile-home.png'),animations:'disabled'});
    await page.locator('.home .home-agent').first().tap();await page.locator('.library-actions [data-new-chat]').tap();await page.locator('#prompt').waitFor({state:'visible'});
    for(const width of [320,390,760]) {
      await page.locator('#prompt').fill('');
      await page.setViewportSize({width,height:844});
      expect(await page.locator('#view').evaluate(node=>node.getBoundingClientRect().left)).toBe(0);
      expect(await page.locator('.shell').evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true);
      expect(await page.locator('.workspace-dock').isVisible()).toBe(false);
      expect((await page.locator('.topbar').boundingBox()).height).toBe(84);
      expect((await page.locator('#composer').boundingBox()).height).toBe(52);
      expect(await page.locator('#prompt').getAttribute('placeholder')).toBe('Message…');
      await page.locator('#prompt').fill('Plan a quiet weekend.\nInclude the train journey.');
      await page.locator('#conversation-menu-open').tap();
      for(const id of ['reply-agent','minimize-agent','close-conversation','browser-toggle','chat-character-settings','chat-character-motion']) expect(await page.locator('#'+id).isVisible()).toBe(true);
      expect(await page.locator('#settings-open').isVisible()).toBe(false);
      await page.locator('#conversation-menu-open').tap();
      await chatAction(page,'#browser-toggle');
      expect(await page.locator('#conversation-menu').evaluate(node=>node.matches(':popover-open'))).toBe(false);
      await page.locator('#browser-close').tap();
      expect(await page.locator('#conversation-menu-open').evaluate(node=>node===document.activeElement)).toBe(true);
      expect(await page.locator('#prompt').inputValue()).toContain('quiet weekend');
      await chatAction(page,'#agents-open');
      await page.locator("#agents-dialog[open]").waitFor();
      await page.locator('#agents-dialog').evaluate(node=>Promise.all(node.getAnimations().map(animation=>animation.finished.catch(()=>{}))));
      await page.waitForFunction(()=>Math.abs(document.querySelector('#agents-dialog').getBoundingClientRect().bottom-innerHeight)<.1);
      expect(await page.locator('#agents-dialog').evaluate(node=>Math.round(node.getBoundingClientRect().bottom))).toBe(844);
      expect(await page.locator('#agents-dialog').evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true);
      expect(await page.locator('#agents-dialog .agent-menu summary').first().evaluate(node=>{const box=node.getBoundingClientRect();return box.width>=44&&box.height>=44;})).toBe(true);
      await page.getByRole('button',{name:'Close agents',exact:true}).tap();
      await page.waitForFunction(()=>document.documentElement.dataset.screen==="chat" && !document.documentElement.dataset.destination);
      for(const id of ['chat-back','chat-workspace-open','conversation-menu-open','attach-button','send-button']) expect(await page.locator('#'+id).evaluate(node=>{const box=node.getBoundingClientRect();return box.width>=44 && box.left>=0 && box.right<=innerWidth && node.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));})).toBe(true);
      await checkCenter();
      await page.screenshot({path:join(artifacts,`mobile-chat-${width}.png`),animations:'disabled'});
    }
    await page.setViewportSize({width:390,height:480});
    await page.locator('#prompt').focus();
    expect(await page.locator('#composer').evaluate(node=>node.getBoundingClientRect().bottom<=innerHeight)).toBe(true);
    await page.setViewportSize({width:1024,height:800});
    expect(await page.locator('#conversation-menu').getAttribute('popover')).toBe('auto');
    expect(await page.locator('#browser-toggle').isVisible()).toBe(false);
    await checkCenter();
    await page.locator('#sidebar-collapse').click();await checkCenter();
    await page.locator('#chat-back').click();
    await page.locator('.home').waitFor();expect(await page.locator('#search-dialog').evaluate(node=>node.open)).toBe(false);
    await page.locator('.home .home-agent').first().click();await page.locator('.library-actions [data-new-chat]').click();
    await page.locator('#prompt').waitFor();
    expect(await page.locator('#prompt').inputValue()).toContain('quiet weekend');

    await page.setViewportSize({width:390,height:844});await page.goto(server.url.href+'?fixture=room#chat/'+room.id);
    await page.getByRole('button',{name:'Workspace menu'}).tap();
    const sheet=page.locator('#chat-workspace-menu');
    for(const label of ['Home','Conversations','Agents','Tools','Settings'])await sheet.getByRole('button',{name:label,exact:true}).waitFor();
    await sheet.getByRole('button',{name:'Conversations',exact:true}).tap();await page.locator('#search-dialog[open]').waitFor();await page.keyboard.press('Escape');
    await page.locator('#prompt').fill('Keep this room draft');
    await page.getByRole('button',{name:'Back to workspace'}).tap();await page.locator('.home').waitFor();
    expect(run.status).toBe('running');
    await page.goto(server.url.href+'#chat/'+room.id);
    await page.waitForFunction(()=>document.querySelector('#prompt').value==='Keep this room draft');
    await checkCenter();
    expect(errors).toEqual([]);
  } finally {await browser.close();server.stop(true);await app.close();rmSync(directory,{recursive:true,force:true});}
},engine===webkit?90000:30000);
