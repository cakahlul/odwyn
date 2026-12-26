import {test,expect} from 'bun:test';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {EventEmitter} from 'node:events';
import {chromium} from 'playwright';
import {createApp} from '../server.js';
import {createJob,createRoom} from '../store.js';
import {defaults,validateProfile} from '../public/profile.js';
import {characters} from '../public/characters.js';
import {newPageWithoutTutorials} from '../tests/browser-page.js';
import {owl} from '../scripts/characters/owl.js';
import {rabbit} from '../scripts/characters/rabbit.js';
import {clips} from '../scripts/characters/animation.js';
import {joint,sculpt,sides} from '../scripts/characters/sculpt.js';

test('owl facial surfaces face the camera',()=>{
 const root=joint(null,'owl'),body=joint(root,'owl-body',0,.211),head=joint(body,'owl-head',0,.877);
 const arms=sides.map((s,i)=>joint(body,`owl-arm-${i}`,.505*s,.641)),eyes=sides.map((_,i)=>joint(head,`owl-eye-${i}`));
 const rig={id:'owl',root,body,head,arms,eyes,...sculpt(.49)};owl(rig);rig.bake();
 const normals=head.children.find(mesh=>mesh.name==='owl-head-secondary').geometry.attributes.normal;
 let forward=0;for(let i=0;i<normals.count;i++)forward+=normals.getZ(i);
 expect(forward/normals.count).toBeGreaterThan(.8);
});

test('rabbit ears and owl tail have independent anchored animation tracks at both LODs',()=>{
 for(const [id,build,parts] of [['rabbit',rabbit,['rabbit-ear-0','rabbit-ear-1']],['owl',owl,['owl-tail']]])for(const detail of [.49,1]){
  const root=joint(null,id),body=joint(root,id+'-body',0,.211),head=joint(body,id+'-head',0,.877);
  const arms=sides.map((s,i)=>joint(body,id+'-arm-'+i,.505*s,.641)),eyes=sides.map((_,i)=>joint(head,id+'-eye-'+i));
  const rig={id,root,body,head,arms,eyes,...sculpt(detail)};build(rig);rig.bake();
  for(const name of parts){
   const part=root.getObjectByName(name);
   expect(part.parent===head||part.parent===body).toBe(true);
   expect(part.children.some(child=>child.isMesh)).toBe(true);
   for(const clip of clips(rig)){
    const track=clip.tracks.find(track=>track.name===name+'.quaternion');
    expect(track.times[0]).toBe(0);expect(track.times.at(-1)).toBeCloseTo(clip.duration);
    expect([...track.values].every(Number.isFinite)).toBe(true);
    expect([...track.values].some(value=>Math.abs(value)>.01&&Math.abs(value)<.9)).toBe(true);
   }
  }
 }
},15000);

test('original GLBs contain five authored states and matching static portraits',()=>{
 for(const [id,character] of Object.entries(characters)){
  const bytes=readFileSync(join(import.meta.dir,'../public',character.model));
  expect(bytes.readUInt32LE(0)).toBe(0x46546c67);expect(bytes.readUInt32LE(4)).toBe(2);
  const json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
  expect(json.animations.map(clip=>clip.name)).toEqual(['idle','acknowledge','working','waiting','completion']);
  expect(json.animations.every(clip=>clip.channels.length>0)).toBe(true);
  const idle=json.animations[0].channels.map(({target})=>[json.nodes[target.node].name,target.path]);
  const signature={owl:['owl-body','rotation'],rabbit:['rabbit-body','rotation'],classic:['classic-body','rotation'],moro:['moro-body','scale'],nori:['nori-head','rotation'],tavi:['tavi-body','rotation']};
  expect(idle).toContainEqual(signature[id]);
  expect(idle.some(([name,path])=>name.startsWith(id+'-eye-')&&path==='scale')).toBe(true);
  expect(json.materials.every(material=>material.pbrMetallicRoughness)).toBe(true);
  expect(readFileSync(join(import.meta.dir,'../public',character.portrait)).subarray(1,4).toString()).toBe('PNG');
  expect(validateProfile({...defaults,character:id}).character).toBe(id);
 }
 expect(readFileSync(join(import.meta.dir,'../public/character-renderer.bundle.js'),'utf8')).toContain('Permission is hereby granted');
 expect(()=>validateProfile({...defaults,character:'unknown'})).toThrow('Invalid character');
});

test('character motion is lazy, optional and static without WebGL or with reduced motion',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'odwyn-character-'));let app;
 const server=Bun.serve({hostname:'127.0.0.1',port:0,idleTimeout:120,fetch:(req,srv)=>app.fetch(req,srv)});
 app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:server.url.origin,codex:Object.assign(new EventEmitter(),{stop(){},request:async()=>({account:null})}),browser:{close:async()=>{}}});
 app.runtime.state.customization={...defaults,character:'moro'};app.runtime.state.globalProvider.configured=true;
 const job=createJob(app.runtime.state,{prompt:'Character fixture'});job.status='running';app.runtime.conversation(job);app.runtime.changed();
 const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
 try{
  for(const mode of ['off','reduced','no-webgl','on']){
   const page=await newPageWithoutTutorials(browser,{httpCredentials:{username:'owner',password:'test-password-long-enough'},viewport:{width:390,height:844}});page.setDefaultTimeout(7000);
   const errors=[],requests=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>requests.push(new URL(request.url()).pathname));
   await page.addInitScript(mode=>{
    if(window!==window.top)return;
    localStorage.setItem('odwyn-character-motion',String(mode!=='off'));
    if(mode==='no-webgl'){const native=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return type.startsWith('webgl')?null:native.call(this,type,...args);};}
   },mode);
   if(mode==='reduced')await page.emulateMedia({reducedMotion:'reduce'});
   await page.goto(server.url.href+'#chat/'+job.conversationId);await page.locator('.working-portrait img').waitFor();
   if(mode==='on'){
    await page.locator('#chat-character.character-live canvas').waitFor();
    const canvas=await page.locator('.character-canvas').elementHandle();
    for(let n=0;n<4;n++)app.runtime.event(job,'Progress','Working '+n);
    await page.waitForTimeout(150);
    expect(await canvas.evaluate(node=>node.parentElement.id)).toBe('chat-character');expect(await page.locator('.character-canvas').count()).toBe(1);
    await page.locator('#prompt').fill('Unsent while working');
    expect(await page.locator('#prompt').inputValue()).toBe('Unsent while working');
    await page.waitForFunction(()=>document.querySelector('.character-canvas')?.dataset.state==='working');
    job.pending={id:'character-input',type:'question',title:'Choose a path',detail:'Review first'};job.status='waiting';app.runtime.changed();
    await page.waitForFunction(()=>document.querySelector('.character-canvas')?.dataset.state==='waiting');
    job.pending=null;job.status='completed';app.runtime.changed();
    await page.waitForFunction(()=>document.querySelector('.character-canvas')?.dataset.state==='completion');
    await page.waitForTimeout(1200);await page.waitForFunction(()=>document.querySelector('.character-canvas')?.dataset.state==='idle');
    await page.evaluate(()=>{document.dispatchEvent(new CustomEvent('chat-connection',{detail:false}));document.dispatchEvent(new CustomEvent('chat-connection',{detail:true}));document.dispatchEvent(new Event('visibilitychange'));});
    await page.waitForTimeout(100);expect(await page.locator('.character-canvas').getAttribute('data-state')).toBe('idle');
    let accept;
    const gate=new Promise(resolve=>{accept=resolve;});
    await page.route('**/api/jobs',async route=>{await gate;await route.continue();});
    try {
      await page.evaluate(()=>{window.acknowledgements=0;new MutationObserver(()=>{
        if(document.querySelector('#chat-character canvas')?.dataset.state==='acknowledge')window.acknowledgements++;
      }).observe(document.querySelector('#chat-character canvas'),{attributeFilter:['data-state']});});
      await page.locator('#prompt').fill('Acknowledge accepted messages');
      await page.locator('#send-button').click();
      await page.locator('.message-user').filter({hasText:'Acknowledge accepted messages'}).waitFor();
      expect(await page.evaluate(()=>window.acknowledgements)).toBe(0);
      accept();
      await page.waitForFunction(()=>window.acknowledgements===1);
      await page.waitForFunction(()=>document.querySelector('#chat-character canvas')?.dataset.state==='idle');
      expect(await canvas.evaluate(node=>node.parentElement.id)).toBe('chat-character');
      expect(await page.evaluate(()=>window.acknowledgements)).toBe(1);
    }finally{accept();}
    await page.emulateMedia({reducedMotion:'reduce'});await page.locator('.character-canvas').waitFor({state:'detached'});
   }else{
    if(mode==='no-webgl')await page.waitForFunction(()=>document.querySelector('#character-motion-status').textContent.startsWith('Using a static portrait'));
    else await page.waitForTimeout(100);
    expect(await page.locator('.character-canvas').count()).toBe(0);
    if(mode!=='no-webgl')expect(requests.includes('/character-renderer.bundle.js')).toBe(false);
   }
   expect(errors).toEqual([]);await page.close();
  }
  const primary=app.runtime.state.agents[0];app.runtime.state.agents.push({id:'peer',customization:{...defaults,name:'Peer',character:'tavi'},provider:{...primary.provider}});
  const room=createRoom(app.runtime.state,{title:'Portrait identity',memberIds:[primary.id,'peer']});
  const active=createJob(app.runtime.state,{prompt:'Active peer',conversationId:room.id,agentId:'peer'});active.status='running';
  createJob(app.runtime.state,{prompt:'Queued primary',conversationId:room.id,agentId:primary.id});app.runtime.changed();
  const roomPage=await newPageWithoutTutorials(browser,{httpCredentials:{username:'owner',password:'test-password-long-enough'}});
  await roomPage.addInitScript(()=>{if(window===window.top)localStorage.setItem('odwyn-character-motion','true');});
  await roomPage.goto(server.url.href+'#chat/'+room.id);await roomPage.locator('.working-row strong').filter({hasText:'Peer'}).waitFor();
  await roomPage.waitForFunction(()=>document.querySelector('.character-canvas')?.dataset.model==='/characters/tavi-low.glb');
  expect(await roomPage.locator('.character-canvas').count()).toBe(1);await roomPage.close();
  const response=await app.fetch(new Request(new URL('/characters/moro.glb',server.url),{headers:{authorization:'Basic '+Buffer.from('owner:test-password-long-enough').toString('base64')}}));
  expect(response.status).toBe(200);expect(response.headers.get('cache-control')).toBe('no-store');
 }finally{await browser.close();server.stop(true);await app.close();rmSync(directory,{recursive:true,force:true});}
},30000);

test('studio reuses canvas across identities, keeps edited material on save and discards cancelled edits',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'odwyn-studio-'));let app;
 const server=Bun.serve({hostname:'127.0.0.1',port:0,idleTimeout:120,fetch:(req,srv)=>app.fetch(req,srv)});
 app=createApp({directory,user:'owner',password:'studio-test-password',origin:server.url.origin,codex:Object.assign(new EventEmitter(),{stop(){},request:async()=>({account:null})}),browser:{close:async()=>{}}});
 app.runtime.state.customization={...defaults,character:'moro'};app.runtime.state.globalProvider.configured=true;
 const job=createJob(app.runtime.state,{prompt:'Studio fixture'});app.runtime.conversation(job);app.runtime.changed();
 const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
 try{
  const page=await newPageWithoutTutorials(browser,{httpCredentials:{username:'owner',password:'studio-test-password'},viewport:{width:390,height:844}});
  await page.addInitScript(()=>localStorage.setItem('odwyn-graphics','{"quality":"battery"}'));
  await page.goto(server.url.href+'#chat/'+job.conversationId);await page.click('#chat-character');
  const canvas=await page.waitForSelector('#model-host.character-live canvas');
  await page.check('[name=character][value=nori]');
  await page.locator('#character-studio').scrollIntoViewIfNeeded();
  await page.waitForSelector('#model-host.character-live canvas[data-model="/characters/nori-low.glb"]');
  expect(await canvas.evaluate(node=>node.isConnected)).toBe(true);
  expect(await page.locator('#customize-dialog').evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true);
  const color=page.locator('[data-style=primary]');
  await page.click('#model-style summary');await color.fill('#669999');
  await page.locator('#character-studio').scrollIntoViewIfNeeded();
  await page.selectOption('#model-animation','working');
  await page.waitForSelector('#model-host canvas[data-state="working"]');
  if(process.env.STUDIO_OUTPUT){
    await page.locator('#character-studio').scrollIntoViewIfNeeded();
    await page.screenshot({path:join(process.env.STUDIO_OUTPUT,'appearance.png')});
  }
  await page.selectOption('#camera-angle','90');await page.locator('#model-zoom').fill('1.35');
  await page.click('#customize-save');await page.waitForSelector('#customize-dialog',{state:'hidden'});
  await page.reload();await page.waitForSelector('#chat-character.character-live canvas[data-model="/characters/nori-low.glb"]');
  await page.click('#chat-character');await page.waitForSelector('#model-host.character-live');
  expect(await color.inputValue()).toBe('#669999');
  expect(await page.locator('#camera-angle').inputValue()).toBe('90');
  expect(Number(await page.locator('#model-zoom').inputValue())).toBeCloseTo(1.35);
  await page.click('#model-style summary');await color.fill('#aabbcc');
  const confirmation=page.waitForEvent('dialog',{timeout:7000});
  const close=page.locator('#customize-close').click();
  const discard=await confirmation;
  expect(discard.message()).toContain('Discard unsaved agent changes');
  await discard.dismiss();await close;
  expect(await page.locator('#customize-dialog').evaluate(dialog=>dialog.open)).toBe(true);
  expect(await color.inputValue()).toBe('#aabbcc');
  await page.click('#customize-cancel');
  await page.click('#chat-character');await page.waitForSelector('#model-host.character-live');
  expect(await color.inputValue()).toBe('#669999');
  await page.click('#character-create summary');
  await page.fill('#character-prompt','A blue rabbit');await page.click('#character-generate');
  await page.locator('#character-studio').scrollIntoViewIfNeeded();
  const generated=page.locator('#model-host canvas[data-model^="/api/character-creations/"]');
  await generated.waitFor({timeout:60000});
  const model=await generated.getAttribute('data-model');
  expect(model).toMatch(/^\/api\/character-creations\/[a-f0-9]{32}\/model\.glb$/);
  expect(await page.locator('[name=character]:checked').inputValue()).toBe('rabbit');
  expect(await color.inputValue()).toBe('#558cb5');
  if(process.env.STUDIO_OUTPUT)await page.screenshot({path:join(process.env.STUDIO_OUTPUT,'rabbit-variation.png')});
  await page.fill('#character-prompt','A dragon');await page.click('#character-generate');
  await page.locator('#character-create-status').filter({hasText:'Supported anatomies:'}).waitFor();
  expect(await page.locator('#character-create-status').textContent()).toContain('Supported anatomies: rabbit');
  await page.click('#customize-save');await page.waitForSelector('#customize-dialog',{state:'hidden'});
  await page.reload();await page.click('#chat-character');
  await generated.waitFor();expect(await generated.getAttribute('data-model')).toBe(model);
  expect(await color.inputValue()).toBe('#558cb5');
 }finally{await browser.close();server.stop(true);await app.close();rmSync(directory,{recursive:true,force:true});}
},80000);
