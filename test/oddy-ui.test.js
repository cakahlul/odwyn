import { test, expect } from 'bun:test';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { createApp } from '../server.js';
import {newPageWithoutTutorials,chatAction} from '../tests/browser-page.js';
import { defaults } from '../public/profile.js';
import { createJob } from '../store.js';

test('Oddy stays reachable in Settings and renders chat, questions and deletion controls on desktop and mobile',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-oddy-ui-'));
  const codex=Object.assign(new EventEmitter(),{request:async method=>method==='account/read'?{account:{type:'chatgpt'}}:{},stop(){}});
  let app;
  const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(request,server)=>app.fetch(request,server)});
  app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:server.url.origin,codex,browser:{close:async()=>{}}});
  app.runtime.state.globalProvider.configured=true;app.runtime.state.customization={...defaults};app.runtime.changed();
  const browser=await chromium.launch();
  const context=await browser.newContext({httpCredentials:{username:'owner',password:'test-password-long-enough'},viewport:{width:1100,height:800}});
  const page=await newPageWithoutTutorials(context);page.setDefaultTimeout(5000);
  const errors=[],requests=[];page.on('pageerror',error=>errors.push(error.message));
  let oddyProvider={inherit:true,provider:{type:'codex',model:'oddy-model',baseUrl:'https://api.openai.com/v1',configured:true},runtime:{account:{type:'chatgpt'}}};
  let state={connected:true,messages:[],job:null,conversations:[],conversationId:null},failNext=false;const chats=new Map();
  await page.route('**/api/oddy**',async route=>{
    if(new URL(route.request().url()).pathname==='/api/oddy/provider'){
      if(!['GET','PUT'].includes(route.request().method())){await route.fulfill({status:405,json:{error:'Method not allowed.'}});return;}
      if(route.request().method()==='PUT'){const body=route.request().postDataJSON();oddyProvider={...oddyProvider,inherit:body.inherit,provider:body.provider};}
      await route.fulfill({json:oddyProvider});return;
    }
    if(new URL(route.request().url()).pathname==='/api/oddy/provider/models'){await route.fulfill({json:{models:[]}});return;}
    if(new URL(route.request().url()).pathname==='/api/oddy/files'){
      await route.fulfill({json:{id:'11111111-1111-1111-1111-111111111111',name:'brief.txt',size:10,mimeType:'application/octet-stream'}});return;
    }
    const request=route.request(),body=request.postDataJSON();
    if(request.method()==='POST'){
      requests.push({path:new URL(request.url()).pathname,body});
      if(failNext){failNext=false;await route.fulfill({status:400,json:{error:'Stop the current task first.'}});return;}
      const path=new URL(request.url()).pathname;
      if(path==='/api/oddy'){
        const id=state.conversationId||'chat-'+(chats.size+1),messages=[{id:'owner',role:'user',text:body.prompt},{id:'reply',role:'assistant',text:'Ready. **Workspace created.** <script>bad()</script>'}];
        chats.set(id,{id,title:body.prompt||'Attached file',messages});state={...state,conversationId:id,conversations:[...chats.values()].map(({id,title})=>({id,title})),messages,job:{id:'job',status:'completed'}};
      }else if(path==='/api/oddy/new')state={...state,conversationId:null,messages:[],job:null};
      else if(path==='/api/oddy/select')state={...state,conversationId:body.conversationId,messages:chats.get(body.conversationId).messages,job:null};
      else if(path==='/api/oddy/clear'){chats.delete(state.conversationId);state={...state,conversationId:null,conversations:[...chats.values()].map(({id,title})=>({id,title})),messages:[],job:null};}
      else state={...state,job:{id:'job',status:'completed'}};
    }
    await route.fulfill({json:state});
  });
  try{
    await page.goto(server.url.href);
    if(!await page.getByRole('button',{name:'Ask Oddy',exact:true}).isVisible()) await page.locator(await page.locator('#chat-workspace-open').isVisible()?'#chat-workspace-open':'#conversation-menu-open').click();
    await page.getByRole('button',{name:'Ask Oddy',exact:true}).click();
    await page.getByRole('heading',{name:'What needs doing?',exact:true}).waitFor();
    expect(await page.locator('#oddy-open').evaluate(node=>!!node.closest('.header-actions,#chat-workspace-menu'))).toBe(true);
    expect(await page.locator('#oddy-send').isDisabled()).toBe(true);
    await page.locator('#oddy-prompt').fill('Create');
    await page.locator('#oddy-prompt').press('Shift+Enter');
    expect(await page.locator('#oddy-prompt').inputValue()).toBe('Create\n');
    expect(requests).toHaveLength(0);
    await page.locator('#oddy-prompt').dispatchEvent('keydown',{key:'Enter',isComposing:true});
    await page.locator('#oddy-prompt').dispatchEvent('keydown',{key:'Enter',repeat:true});
    expect(requests).toHaveLength(0);
    await page.locator('#oddy-prompt').fill('Create a workspace');
    await page.locator('#oddy-prompt').press('Enter');
    await page.locator('#oddy-messages strong').filter({hasText:'Oddy'}).waitFor();
    expect(requests[0]).toMatchObject({path:'/api/oddy',body:{prompt:'Create a workspace',workspaceId:'default',screen:{view:'home'},attachments:[]}});
    expect(await page.locator('#oddy-messages script').count()).toBe(0);
    await page.locator('#oddy-prompt').fill('Try again');failNext=true;
    await page.locator('#oddy-send').click();await page.getByText('Stop the current task first.').waitFor();
    expect(await page.locator('#oddy-prompt').inputValue()).toBe('Try again');
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>document.activeElement.matches('#chat-workspace-open,#conversation-menu-open'));
    await page.locator('#main-tutorial').click();await page.locator('#tutorial-oddy').click();
    await page.locator('#oddy-dialog').waitFor({state:'visible'});
    await page.locator('#oddy-prompt').fill('');
    await page.locator('#oddy-file-input').setInputFiles({name:'brief.txt',mimeType:'text/plain',buffer:Buffer.from('Reference')});
    await page.locator('[data-oddy-remove]').waitFor();
    await page.waitForFunction(()=>!document.querySelector('#oddy-send').disabled);
    await page.locator('#oddy-send').click();await page.waitForFunction(()=>!document.querySelector('[data-oddy-remove]'));
    expect(requests.at(-1).body.attachments).toEqual(['11111111-1111-1111-1111-111111111111']);
    for(const type of ['paste','drop']){
      await page.locator('#oddy-form').evaluate((node,type)=>{
        const data=new DataTransfer();data.items.add(new File(['pasted'],'pasted.txt',{type:'text/plain'}));
        const target=type==='paste'?node.querySelector('textarea'):node;
        target.dispatchEvent(type==='paste'?new ClipboardEvent(type,{bubbles:true,cancelable:true,clipboardData:data}):new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:data}));
      },type);
      await page.locator('[data-oddy-remove]').waitFor();await page.waitForFunction(()=>!document.querySelector('#oddy-attach').disabled);
      await page.locator('[data-oddy-remove]').click();
    }
    await page.locator('#oddy-close').click();
    await chatAction(page,'#settings-open');
    await page.locator('#settings-dialog #oddy-open').waitFor({state:'visible'});
    await page.getByRole('button',{name:'Ask Oddy',exact:true}).click();
    expect(await page.locator('#settings-dialog').evaluate(node=>node.open)).toBe(true);
    expect(await page.locator('#oddy-dialog').evaluate(node=>node.open)).toBe(true);
    await page.waitForFunction(()=>document.querySelector('#oddy-context').textContent.includes('Appearance'));
    mkdirSync(join(import.meta.dir,'../artifacts'),{recursive:true});
    await page.screenshot({path:join(import.meta.dir,'../artifacts/oddy-desktop.png')});
    expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze()).violations).toEqual([]);
    await page.locator('#oddy-close').click();
    state={...state,job:{id:'job',status:'waiting',pending:{id:'request',type:'oddy-confirmation',destructive:true,title:'Confirm deletion',detail:'Delete Research workspace?'}}};
    await page.setViewportSize({width:320,height:568});
    if(!await page.getByRole('button',{name:'Ask Oddy',exact:true}).isVisible()) await page.locator(await page.locator('#chat-workspace-open').isVisible()?'#chat-workspace-open':'#conversation-menu-open').click();
    await page.getByRole('button',{name:'Ask Oddy',exact:true}).click();
    await page.getByRole('button',{name:'Confirm deletion',exact:true}).waitFor();
    expect(await page.locator('#oddy-send').isDisabled()).toBe(true);
    expect(await page.locator('#oddy-dialog').evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true);
    const bounds=await page.locator('#oddy-dialog').boundingBox();expect(bounds.x).toBeGreaterThanOrEqual(0);expect(bounds.y+bounds.height).toBeLessThanOrEqual(568);
    expect((await page.locator('#oddy-close').boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect(await page.locator('#oddy-prompt').evaluate(node=>getComputedStyle(node).fontSize)).toBe('16px');
    await page.screenshot({path:join(import.meta.dir,'../artifacts/oddy-mobile.png')});
    expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze()).violations).toEqual([]);
    await page.getByRole('button',{name:'Reject',exact:true}).click();
    await page.waitForFunction(()=>!document.querySelector('#oddy-prompt').disabled);
    expect(requests.at(-1).body).toEqual({jobId:'job',requestId:'request',decision:'deny'});
    await page.locator('#oddy-close').click();
    state={...state,job:{id:'job',status:'waiting',pending:{id:'question',type:'question',title:'Your input, please',detail:'Which workspace?'}}};
    if(!await page.getByRole('button',{name:'Ask Oddy',exact:true}).isVisible()) await page.locator(await page.locator('#chat-workspace-open').isVisible()?'#chat-workspace-open':'#conversation-menu-open').click();
    await page.getByRole('button',{name:'Ask Oddy',exact:true}).click();
    await page.getByText('Which workspace?',{exact:true}).waitFor();
    await page.locator('#oddy-prompt').fill('Research');await page.locator('#oddy-prompt').press('Enter');
    await page.waitForFunction(()=>document.querySelector('#oddy-prompt').value==='');
    expect(requests.at(-1).body).toMatchObject({jobId:'job',requestId:'question',answer:'Research',screen:{dialog:'settings-dialog'}});
    const previous=state.conversationId;
    await page.locator('#oddy-menu summary').click();await page.locator('#oddy-new').click();
    await page.getByRole('heading',{name:'What needs doing?',exact:true}).waitFor();expect(state.conversations.length).toBeGreaterThan(0);
    await page.locator('#oddy-menu summary').click();await page.locator('#oddy-history').selectOption(previous);
    await page.locator('#oddy-messages article').first().waitFor();
    await page.locator('#oddy-menu summary').click();page.once('dialog',dialog=>dialog.accept());await page.locator('#oddy-clear').click();
    await page.getByRole('heading',{name:'What needs doing?',exact:true}).waitFor();expect(state.messages).toEqual([]);
    await page.locator('#oddy-menu summary').click();await page.locator('#oddy-new-room').click();
    await page.locator('#room-dialog').waitFor({state:'visible'});await page.locator('#room-dialog').evaluate(node=>node.close());
    await page.goto(server.url.href+'?settings=provider');
    await page.locator('#settings-provider-controls').waitFor({state:'visible'});
    await page.locator('#settings-provider-target').selectOption('oddy');
    await page.locator('#oddy-provider-inherit-row').waitFor({state:'visible'});
    await page.locator('#oddy-provider-inherit').uncheck();
    await page.locator('#provider-model').fill('my-oddy-model');
    const originalProvider=app.runtime.state.globalProvider.model;
    await page.locator('#preferences-form > .form-footer .primary-button').click();
    await page.locator('#settings-dialog').waitFor({state:'hidden'});
    expect(oddyProvider).toMatchObject({inherit:false,provider:{model:'my-oddy-model'}});
    expect(app.runtime.state.globalProvider.model).toBe(originalProvider);
    await page.setViewportSize({width:1100,height:800});
    await chatAction(page,'#new-chat');
    const sent=[];
    await page.route('**/api/jobs',async route=>{
      const body=route.request().postDataJSON();sent.push(body);
      const job=createJob(app.runtime.state,body);job.status='completed';app.runtime.changed();
      await route.fulfill({json:job});
    });
    expect(await page.locator('#send-button').isDisabled()).toBe(true);
    await page.locator('#prompt').fill('First line');await page.locator('#prompt').press('Shift+Enter');
    expect(await page.locator('#prompt').inputValue()).toBe('First line\n');expect(sent).toHaveLength(0);
    await page.locator('#prompt').dispatchEvent('keydown',{key:'Enter',isComposing:true});
    await page.locator('#prompt').dispatchEvent('keydown',{key:'Enter',repeat:true});
    expect(sent).toHaveLength(0);
    await page.locator('#prompt').press('Enter');
    await page.waitForFunction(()=>document.querySelector('#prompt').value==='');
    expect(sent).toHaveLength(1);expect(sent[0].prompt).toBe('First line');
    await page.locator('#prompt').fill(Array(20).fill('A longer message').join('\n'));
    expect(await page.locator('#prompt').evaluate(node=>node.clientHeight)).toBeGreaterThan(40);
    await page.locator('#prompt').fill('');
    await page.screenshot({path:join(import.meta.dir,'../artifacts/oddy-navigation.png')});
    await page.setViewportSize({width:320,height:568});
    await page.locator('#chat-workspace-open').click();
    const launcherBounds=await page.locator('#oddy-open').boundingBox();
    expect(launcherBounds.x).toBeGreaterThanOrEqual(0);expect(launcherBounds.x+launcherBounds.width).toBeLessThanOrEqual(320);
    expect(await page.locator('#conversation-menu-open').isVisible()).toBe(true);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.screenshot({path:join(import.meta.dir,'../artifacts/oddy-navigation-mobile.png')});
    await page.locator('#oddy-open').click();
    await page.evaluate(()=>document.querySelector('#workspace-current-name').textContent='E-studio · Tere Long Page Theme · Execution configuration');
    await page.waitForFunction(()=>document.querySelector('#oddy-context').textContent.includes('E-studio'));
    expect(await page.locator('#oddy-dialog').evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true);
    expect(await page.locator('#oddy-context').evaluate(node=>getComputedStyle(node).whiteSpace)).toBe('nowrap');
    await page.screenshot({path:join(import.meta.dir,'../artifacts/oddy-header-mobile.png')});
    expect(errors).toEqual([]);
  }finally{await browser.close();server.stop(true);await app.close();rmSync(directory,{recursive:true,force:true});}
},45000);
