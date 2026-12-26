import {newPageWithoutTutorials,chatAction} from '../tests/browser-page.js';
import {chromium} from 'playwright';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {EventEmitter} from 'node:events';
import {createApp} from '../server.js';
import {defaults} from '../public/profile.js';
  const directory=mkdtempSync(join(tmpdir(),'odwyn-visual-'));
  const codex=new EventEmitter();codex.request=async()=>({account:null});codex.stop=()=>{};
  const options={directory,user:'owner',password:'test-password-long-enough',providerOptions:{codex}};
  let app;const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>app.fetch(req,srv)});
  app=createApp({...options,origin:server.url.origin});
  app.runtime.state.globalProvider.configured=true;
  app.runtime.state.customization={...defaults,name:'Moro',character:'moro'};app.runtime.state.agents[0].customization=app.runtime.state.customization;app.runtime.changed();
  const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']}),context=await browser.newContext({httpCredentials:{username:options.user,password:options.password}}),page=await newPageWithoutTutorials(context),errors=[];
page.on('pageerror',e=>errors.push(e.message));
page.setDefaultTimeout(6000);
const output=process.env.VISUAL_OUTPUT||'artifacts/redesign';
mkdirSync(output,{recursive:true});
const shot=async name=>{
 await page.waitForTimeout(400);
 await page.screenshot({timeout:30000,path:`${output}/${process.argv[2]||'after'}-${name}.png`});
};
try{
 await page.goto(server.url.href);
 await page.locator('#workspace-home:not([disabled])').waitFor();
 console.log(await page.evaluate(()=>performance.now()));
 for(const name of ['Nori','Tavi']) await page.evaluate(async profile=>fetch('/api/agents',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(profile)}).then(r=>r.ok),{...defaults,name,character:name.toLowerCase()});
 const at=new Date().toISOString(), agentId=app.runtime.state.agents[0].id;
 app.runtime.state.conversations.push({
   id:'coastal-field-guide',title:'Coastal forest field guide',agentId,createdAt:at,
   messages:[
     {id:'field-request',role:'user',agentId,at,text:'Can you plan a short walk through the coastal forest?'},
     {id:'field-reply',role:'assistant',agentId,at,text:'## A quiet morning on the coast\nStart at the estuary, then follow the sheltered trail inland. Take binoculars for the open sections.\n\n| Stop | Look for |\n| --- | --- |\n| Estuary | Herons and tidal pools |\n| Forest | Ferns, spruce, and woodpeckers |\n\nBring a rain layer and leave time for the tide to turn.'}
   ]
 });app.runtime.changed();
 await page.locator('.home [data-conversation="coastal-field-guide"]').waitFor();
 for(const width of [1280,390]){
 await page.setViewportSize({width,height:844});await shot(width);
 }
 await page.locator('.home [data-conversation="coastal-field-guide"]').click();
 await page.locator('.message-assistant').waitFor();await shot('transcript-390');
 await page.setViewportSize({width:1280,height:844});await shot('transcript-1280');
 await page.goBack();await page.waitForSelector('.home');await page.setViewportSize({width:390,height:844});
 await chatAction(page,'#new-chat');await page.fill('#prompt','Draft a field guide to the coastal forest.');await shot('chat');
 await page.goBack();await page.waitForSelector('.home');
 for(const width of [320,360,375,390,393,402,430,768,820,1024,1280,1440,1920,844]){
  await page.setViewportSize({width,height:width===844?390:844});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const failures=await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('.home,#workspace-navigation,.dock-tooltip')].filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.className));
  if(failures.length)errors.push(width+' overflow '+failures);
  if([320,820,844].includes(width))await shot(width);
 }
 await page.setViewportSize({width:390,height:844});
 for(const id of ['agents-open','menu-button','settings-open','tools-open']){
   await page.click('#'+id);await shot(id);
   if(id==='settings-open'){
    await page.click('[data-settings-section=appearance]');await shot('appearance');
    await page.locator('.theme-presets label').filter({has:page.locator('input[value=custom]')}).click();
    await page.locator('#theme-studio[open]').waitFor();await shot('theme');
    await page.selectOption('#ts-mode','Dark');
    await page.selectOption('#ts-glass','Liquid glass');
    await page.click('#theme-studio [data-action="Midnight"]');
    await page.click('#theme-studio [data-action="Save"]');
   }
   if(id!=='tools-open'){
    while(await page.locator('dialog.workspace-page[open],#theme-studio[open]').count()){await page.keyboard.press('Escape');await page.waitForTimeout(100);}
   }
   if(id==='settings-open'){
    await shot('dark');
    await page.locator('.home [data-conversation="coastal-field-guide"]').click();
    await page.locator('.message-assistant').waitFor();await shot('dark-chat');
    await page.locator('#chat-back').click();await page.locator('.home').waitFor();
   }
 }
 await page.click('#tools-dialog [data-view="workflows"]');
 await page.click('[data-workflow-new]');await shot('canvas');
 await page.click('[data-wf-add]');await page.click('[data-wf-add-type="agent"]');await shot('node');
 await page.click('[data-wf-panel-close]');await page.click('[data-undo]');await page.waitForSelector('.workflow-first-step');
 await page.click('[data-redo]');await page.waitForSelector('[data-wf-select]');
 page.on('dialog',d=>d.accept());await page.click('[data-wf-close]');
 await page.click('[data-view="home"]:visible');
 await page.emulateMedia({contrast:'more',reducedMotion:'reduce'});
 const cdp=await context.newCDPSession(page);
 await cdp.send('Emulation.setEmulatedMedia',{features:['prefers-contrast','prefers-reduced-motion','prefers-reduced-transparency'].map((name,i)=>({name,value:i?'reduce':'more'}))});
 await shot('contrast');
 await chatAction(page,'#new-chat');
 if(!(await page.inputValue('#prompt')).includes('field guide'))errors.push('Lost draft');
 await page.click('#chat-character');await shot('studio');
 if(errors.length)throw Error(errors.join());
} catch(error){
 await page.screenshot({path:output+'/review-error.png'}).catch(()=>{});
 console.log(await page.evaluate(()=>({hash:location.hash,destination:document.documentElement.dataset.destination,screen:document.documentElement.dataset.screen,open:[...document.querySelectorAll('dialog[open]')].map(n=>({id:n.id,modal:n.matches(':modal')}))})).catch(()=>({closed:true})));
 throw error;
} finally {await browser.close();server.stop(true);await app.close();rmSync(directory,{recursive:true,force:true});}
