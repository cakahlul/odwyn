import {EventEmitter} from 'node:events';
import {mkdtempSync,rmSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {createApp} from '../../server.js';
import {defaults} from '../../public/profile.js';
import {createJob} from '../../store.js';
import {newPageWithoutTutorials} from '../../tests/browser-page.js';
import assert from 'node:assert/strict';
const directory=mkdtempSync(join(tmpdir(),'odwyn-portrait-review-'));let app;
const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>app.fetch(req,srv)});
app=createApp({directory,user:'fixture',password:'synthetic-portrait-password',origin:server.url.origin,codex:Object.assign(new EventEmitter(),{stop(){},request:async()=>({account:null})}),browser:{close:async()=>{}}});
const state=app.runtime.state;state.customization=state.agents[0].customization={...defaults,name:'Marine Nori',character:'nori'};state.globalProvider.configured=state.agents[0].provider.configured=true;
const job=createJob(state,{prompt:'Portrait review fixture'});app.runtime.changed();
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
mkdirSync('artifacts/portrait-review',{recursive:true});
try{
 const context=await browser.newContext({httpCredentials:{username:'fixture',password:'synthetic-portrait-password'},viewport:{width:390,height:844}}),page=await newPageWithoutTutorials(context);
 await page.addInitScript(()=>localStorage.setItem('odwyn-graphics','{"quality":"battery"}'));
 await page.goto(server.url.href+'#chat/'+job.conversationId);await page.click('#chat-character');
 await page.waitForSelector('#model-host.character-live canvas');
 if(process.env.CREATION_PROMPT){await page.click('#character-create summary');await page.fill('#character-prompt',process.env.CREATION_PROMPT);await page.click('#character-generate');await page.waitForFunction(()=>!document.querySelector('#character-generate').disabled,{timeout:60000});console.log('Creation:',await page.locator('#character-create-status').textContent());await page.locator('#character-studio').scrollIntoViewIfNeeded();await page.waitForSelector('#model-host canvas[data-model*="/api/character-creations/"]',{timeout:15000});}
 if(process.env.CREATION_PROMPT){
  const path=await page.locator('#model-host canvas').getAttribute('data-model');
  const headers={authorization:'Basic '+Buffer.from('fixture:synthetic-portrait-password').toString('base64'),origin:server.url.origin,'content-type':'application/json'};
  assert.equal((await app.fetch(new Request(server.url.origin+'/api/character-creations',{method:'POST',body:'{}'}))).status,401);
  assert.equal((await app.fetch(new Request(server.url.origin+'/api/character-creations',{method:'POST',headers:{...headers,origin:'https://other.example'},body:'{}'}))).status,403);
  assert.equal((await app.fetch(new Request(server.url.origin+path,{headers}))).status,200);
  const other=await(await app.fetch(new Request(server.url.origin+'/api/workspaces',{method:'POST',headers,body:JSON.stringify({name:'Isolated portrait workspace'})}))).json();
  assert.equal((await app.fetch(new Request(server.url.origin+path+'?workspace='+other.id,{headers}))).status,404);
  assert.equal(await page.locator('#character-choices input:checked').inputValue(),'tavi');
 }
 await page.click('#model-style summary');await page.locator('[data-style=primary]').fill('#357aac');
 await page.selectOption('#camera-angle','42');await page.locator('#model-zoom').fill('1.1');
 await page.click('#customize-save');await page.waitForSelector('#customize-dialog',{state:'hidden'});
 await page.waitForFunction(async()=>{const cache=await caches.open('odwyn-agent-portraits-v1');return (await cache.keys()).length>0;});
 await page.click('#chat-back');await page.waitForSelector('.home');

 await page.waitForSelector('.home [data-agent-portrait] img[src^="blob:"]');await page.screenshot({path:'artifacts/portrait-review/home.png'});
 await page.click('#agents-open');await page.waitForSelector('#agents-dialog [data-agent-portrait] img[src^="blob:"]');await page.screenshot({path:'artifacts/portrait-review/agents.png'});
 await page.addInitScript(()=>{const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return /webgl/.test(type)?null:get.call(this,type,...args);};});
 await page.goto(server.url.href+'#chat/'+job.conversationId);await page.reload();
 await page.waitForSelector('[data-chat-portrait] img[src^="blob:"]',{state:'attached'});
 await page.waitForSelector('[data-chat-portrait] img[src^="blob:"]');
 assert.equal(await page.locator('#chat-character canvas').count(),0);await page.screenshot({path:'artifacts/portrait-review/no-webgl.png'});
 console.log('Saved color/camera portrait restored in Home, Agents and no-WebGL chat.');
}finally{await browser.close();server.stop(true);await app.close();rmSync(directory,{recursive:true,force:true});}
