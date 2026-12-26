import {chromium} from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import {EventEmitter} from 'node:events';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {createApp} from '../server.js';
import {createJob} from '../store.js';
import {defaults} from '../public/profile.js';
import {characters} from '../public/characters.js';
import {newPageWithoutTutorials,chatAction} from '../tests/browser-page.js';

// Every record and credential in this capture belongs to this disposable fixture.
const modes=process.env.PRODUCT_MODE?[process.env.PRODUCT_MODE]:['light','dark'];
const widths=process.env.PRODUCT_WIDTH?[Number(process.env.PRODUCT_WIDTH)]:[390,1280];
assert(modes.every(mode=>['light','dark'].includes(mode)),'Choose light or dark');
assert(widths.every(width=>[390,1280].includes(width)),'Choose 390 or 1280');
const from=Number(process.env.PRODUCT_FROM||0),to=Number(process.env.PRODUCT_TO||200);
assert(Number.isSafeInteger(from)&&Number.isSafeInteger(to)&&from>=0&&to>from&&to<=200,'Choose a capture range within 0–200');
const directory=mkdtempSync(join(tmpdir(),'odwyn-product-'));
const output=resolve(process.env.PRODUCT_OUTPUT||'artifacts/product');mkdirSync(output,{recursive:true});
const codex=Object.assign(new EventEmitter(),{request:async()=>({account:null}),stop(){}});
let app;
const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>{
 const path=new URL(req.url).pathname;
 if(['/launcher/index.html','/launcher/style.css','/launcher/launcher.js','/launcher/mark.svg'].includes(path))return new Response(Bun.file(new URL('../desktop/ui/'+path.split('/').at(-1),import.meta.url)));
 return app.fetch(req,srv);
}});
app=createApp({directory,user:'fixture',password:'synthetic-product-password',origin:server.url.origin,providerOptions:{codex},browser:{close:async()=>{}}});
const state=app.runtime.state;
state.globalProvider.configured=state.agents[0].provider.configured=true;
state.customization=state.agents[0].customization={...defaults,name:'Moro',character:'moro'};
const job=createJob(state,{prompt:'Plan a coastal field visit'}),at=new Date().toISOString();
job.status='completed';job.startedAt=job.createdAt;job.endedAt=at;job.events.push({id:'fixture-complete',at,label:'Complete',detail:'The field guide is ready.'});
state.conversations[0].title='Coastal field guide';
state.conversations[0].messages.push({id:'fixture-answer',role:'assistant',agentId:job.agentId,jobId:job.id,at,text:'## A quiet morning by the coast\nStart at the estuary and follow the forest trail.\n\n| Stop | Look for |\n| --- | --- |\n| Estuary | Herons and tidal pools |\n| Forest | Ferns and woodpeckers |\n\nBring a rain layer. Keep notes in `field-guide.md`.'});
app.runtime.changed();
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
const context=await browser.newContext({httpCredentials:{username:'fixture',password:'synthetic-product-password'},viewport:{width:390,height:844},colorScheme:'light'});
const page=await newPageWithoutTutorials(context),consoleErrors=[],captures=[];
const scanAccessibility=process.argv.includes('--accessibility');
let completed=false,captureIndex=0;
const writeReport=()=>writeFileSync(join(output,'coverage.json'),JSON.stringify({synthetic:true,browser:'Headless Chromium',physicalDevice:false,completed,captureRange:[from,to],automatedAccessibility:scanAccessibility,captures,consoleErrors},null,2));
page.setDefaultTimeout(9000);page.on('pageerror',error=>consoleErrors.push(error.message));
page.on('dialog',dialog=>dialog.accept());
await page.addInitScript(()=>{if(window===window.top)localStorage.setItem('odwyn-graphics',JSON.stringify({quality:'battery'}));});
async function shot(name){
 const index=captureIndex++;if(index<from||index>=to)return;
 await page.evaluate(async()=>{await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});
 const layout=await page.evaluate(()=>({width:innerWidth,height:innerHeight,overflow:document.documentElement.scrollWidth>innerWidth+1,dialogs:[...document.querySelectorAll('dialog[open]')].map(node=>({id:node.id,overflow:node.scrollWidth>node.clientWidth+1})),unnamedButtons:[...document.querySelectorAll('button')].filter(node=>node.getClientRects().length&&!node.getAttribute('aria-label')&&!node.getAttribute('aria-labelledby')&&!node.textContent.trim()&&!node.title).map(node=>node.id||node.className)}));
 await page.screenshot({path:join(output,name+'.png'),animations:'disabled'});
 const accessibility=scanAccessibility?await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze():null;
 captures.push({name,...layout,...accessibility?{violations:accessibility.violations.map(({id,impact,help,helpUrl,nodes})=>({id,impact,help,helpUrl,nodes:nodes.map(({target,failureSummary})=>({target,failureSummary}))})),incomplete:accessibility.incomplete.map(({id})=>id)}:{}});
 writeReport();
 assert.equal(layout.overflow,false,name+' must fit the viewport');
 assert.deepEqual(layout.dialogs.filter(row=>row.overflow),[],name+' dialogs must fit their viewport');
}
async function route(name){
 await page.goto(server.url.href+'#'+name);await page.locator('#workspace-home:not([disabled])').waitFor({state:name.startsWith('chat/')?'attached':'visible'});
 if(name==='audit')await page.locator('#audit-results nav').waitFor();
 else if(name.startsWith('chat/'))await page.locator('#messages').waitFor();
 else await page.locator('#view h1').first().waitFor();
}
async function closeDialogs(){for(let i=0;i<5&&await page.locator('dialog[open]').count();i++)await page.keyboard.press('Escape');}
async function studio(mode){
 await closeDialogs();await chatAction(page,'#settings-open');
 await page.locator('#preferences-form > .form-footer button.primary-button:enabled').waitFor({state:'attached'});
 if(await page.locator('#settings-dialog[data-settings-overview]').count())await page.click('[data-settings-section=appearance]');
 await page.click('.theme-presets input[value=custom]');await page.locator('#theme-studio[open]').waitFor();
 await page.selectOption('#ts-mode',mode==='dark'?'Dark':'Light');await page.selectOption('#ts-glass','Liquid glass');
 await page.click('#theme-studio [data-action="'+(mode==='dark'?'Midnight':'Porcelain')+'"]');
 await page.click('#theme-studio [data-action=Save]');await closeDialogs();
}
try{
 await route('home');
 const seed=async(path,body)=>page.evaluate(async([path,body])=>{const response=await fetch(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});if(!response.ok)throw Error(await response.text());return response.json();},[path,body]);
 for(const [name,character] of [['Nori','nori'],['Tavi','tavi']])await seed('/api/agents',{...defaults,name,character});
 await seed('/api/knowledge',{name:'Field observation notes',summary:'A shared guide for recording observations.',content:'# Field notes\nRecord time, location, weather and observed species.'});
 await seed('/api/skills',{name:'Research checklist',command:'research-check',description:'Review evidence and list unanswered questions.',instructions:'Check evidence, summarize sources, and identify uncertainty.'});
 await seed('/api/connections',{name:'Example reference API',type:'rest',url:'https://example.invalid/reference/observations',httpMethod:'GET',enabled:false,headers:{},timeoutMs:10000});
 for(const mode of modes){
  await studio(mode);
  for(const width of widths){
   await page.setViewportSize({width,height:900});
   const label=mode+'-'+width;
   for(const destination of ['home','runs','routines','workflows','skills','connections','knowledge','files','audit','chat/'+job.conversationId]){await route(destination);await shot(label+'-'+destination.replace('/','-'));}
   await route('home');await page.click('#menu-button');await page.locator('#search-dialog[open]').waitFor();await shot(label+'-conversations');await closeDialogs();
   await page.click('#agents-open');await shot(label+'-agents');await closeDialogs();
   await page.click('#tools-open');await shot(label+'-tools');await closeDialogs();
   await page.click('#settings-open');await page.locator('#preferences-form > .form-footer button.primary-button:enabled').waitFor({state:'attached'});
   for(const section of await page.locator('[data-settings-section]').evaluateAll(nodes=>nodes.map(node=>node.dataset.settingsSection))){await page.locator('[data-settings-section="'+section+'"]').click();await shot(label+'-settings-'+section);if(width<=760){await page.click('#settings-dialog [data-page-back]');await page.waitForSelector('#settings-dialog[data-settings-overview]');}}
   await closeDialogs();
   for(const [destination,button,dialog] of [['connections','#connection-new','#connection-editor'],['connections','#connection-import','#connection-import-dialog'],['knowledge','#knowledge-new','#knowledge-editor'],['skills','[data-skill-new]','#skill-editor'],['routines','[data-schedule-open]','#schedule-dialog'],['workflows','[data-workflow-new]','#workflow-editor']]){
    await route(destination);await page.locator(button).first().click();await page.locator(dialog+'[open]').waitFor();await shot(label+'-'+dialog.slice(1));await closeDialogs();
   }
   await route('chat/'+job.conversationId);await page.click('#chat-character');await page.locator('#customize-dialog[open]').waitFor();
   for(const section of [1,0,2,3]){
    await page.locator('[data-custom-step="'+section+'"]').click();
    if(section===0){
     await page.locator('#model-host.character-live canvas').waitFor();
     if(width===390)for(const id of Object.keys(characters)){
      await page.check('#character-choices input[value="'+id+'"]');
      await page.locator('#model-host.character-live canvas[data-model*="/characters/'+id+'"]').waitFor();
      await shot(label+'-character-'+id);
     }
    }
    await shot(label+'-agent-section-'+section);
   }
   await closeDialogs();
  }
 }
 for(const mode of modes)for(const width of widths){
  await page.emulateMedia({colorScheme:mode});await page.setViewportSize({width,height:900});await page.goto(server.url.href+'launcher/index.html');
  await page.evaluate(()=>window.__TAURI__={core:{invoke:async()=>{throw Error('Unable to connect to the example server. Check its address.');}}});
  await shot(mode+'-'+width+'-launcher');await page.fill('#username','fixture');await page.fill('#password','synthetic-only');await page.locator('button[type=submit]').click();await page.locator('#error:not(:empty)').waitFor();await shot(mode+'-'+width+'-launcher-error');
 }
 assert.deepEqual(consoleErrors,[],'No application console errors');
 assert(captures.length>0,'The capture range must include product states');
 if(scanAccessibility)assert.deepEqual(captures.filter(row=>row.violations.length).map(({name,violations})=>({name,violations})),[],'No automated accessibility violations');
 completed=true;
 console.log('Captured '+captures.length+' synthetic product states in '+output);
}finally{
 writeReport();
 await browser.close();server.stop(true);await app.close();rmSync(directory,{recursive:true,force:true});
}
