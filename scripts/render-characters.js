import {EventEmitter} from 'node:events';
import {mkdtempSync,rmSync,mkdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {chromium} from 'playwright';
import {createApp} from '../server.js';
import {defaults} from '../public/profile.js';
import {newPageWithoutTutorials} from '../tests/browser-page.js';

const directory=mkdtempSync(join(tmpdir(),'odwyn-character-studio-')),output=resolve('artifacts/chat-redesign');mkdirSync(output,{recursive:true});let app;
const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>app.fetch(req,srv)});
app=createApp({directory,user:'owner',password:'portrait-test-password',origin:server.url.origin,codex:Object.assign(new EventEmitter(),{request:async()=>({account:null}),stop(){}}),browser:{close:async()=>{}}});
app.runtime.state.customization={...defaults};app.runtime.state.globalProvider.configured=true;app.runtime.changed();
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
const page=await newPageWithoutTutorials(browser,{httpCredentials:{username:'owner',password:'portrait-test-password'},viewport:{width:800,height:600},recordVideo:{dir:output,size:{width:800,height:600}}});
try{
  const picker=await newPageWithoutTutorials(browser,{httpCredentials:{username:'owner',password:'portrait-test-password'},viewport:{width:1440,height:1000}});
  try{
    await picker.goto(server.url.href);await picker.locator('#agents-open').click();
    await picker.locator('[data-manage-agent] summary').first().click();await picker.locator('[data-agent-action=customize]').first().click();
    await picker.locator('[data-custom-step="0"]').click();await picker.locator('input[name=character][value=moro]').check();
    for(const width of [1440,390]){
      await picker.setViewportSize({width,height:1000});await picker.locator('#character-choices').scrollIntoViewIfNeeded();
      await picker.screenshot({path:join(output,'character-picker-'+width+'.png'),animations:'disabled'});
    }
  }finally{await picker.close();}
  await page.goto(server.url.href);
  await page.evaluate(async()=>{
    const {createCharacterStage}=await import('/character-renderer.bundle.js');
    document.body.replaceChildren();document.body.style.background='#f3f1ed';
    const title=document.createElement('h1');title.id='studio-title';title.style.cssText='position:absolute;left:36px;top:28px;font-size:24px';document.body.append(title);
    const host=document.createElement('div');host.style.cssText='position:absolute;width:440px;height:440px;left:180px;top:110px';document.body.append(host);
    window.studio=createCharacterStage(host);
  });
  for(const id of ['moro','nori','tavi']){
    await page.evaluate(async id=>{document.querySelector('#studio-title').textContent=id+' · idle';await window.studio.load('/characters/'+id+'.glb');},id);
    const png=await page.evaluate(()=>window.studio.snapshot());writeFileSync(resolve('public/characters',id+'.png'),Buffer.from(png.split(',')[1],'base64'));
    await page.evaluate(()=>window.studio.start());
    for(const state of ['idle','acknowledge','working','waiting','completion']){
      await page.evaluate(({id,state})=>{document.querySelector('#studio-title').textContent=id+' · '+state;window.studio.play(state,['acknowledge','completion'].includes(state));},{id,state});
      await page.waitForTimeout(1000);
    }
    await page.evaluate(()=>window.studio.stop());
  }
  await page.screenshot({path:join(output,'character-studio.png')});
}finally{
  await page.close();await page.video()?.saveAs(join(output,'character-states.webm'));await browser.close();await app.close();await server.stop(true);rmSync(directory,{recursive:true,force:true});
}
