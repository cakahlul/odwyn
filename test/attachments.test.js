import {newPageWithoutTutorials,chatAction} from '../tests/browser-page.js';
import { test, expect } from 'bun:test';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createApp } from '../server.js';
import { createRoom } from '../store.js';
import { defaults } from '../public/profile.js';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXioAAAAASUVORK5CYII=','base64');
const imageUrl = `data:image/png;base64,${png.toString('base64')}`;
const wait = async predicate => { for (let i=0;i<500;i++) { if (predicate()) return; await Bun.sleep(10); } throw new Error('Timed out'); };
function fakeCodex(inputs) {
  const codex = Object.assign(new EventEmitter(),{stop(){},child:{},request:async(method,params)=>{
    if (method === 'account/read') return {account:{type:'chatgpt'}};
    if (method.startsWith('thread/')) return {thread:{id:params.threadId || crypto.randomUUID()}};
    if (method === 'turn/start') {
      inputs.push(params.input);
      const id = crypto.randomUUID();
      setTimeout(()=>codex.emit('notification',{method:'turn/completed',params:{threadId:params.threadId,turn:{id,status:'completed'}}}),5);
      return {turn:{id}};
    }
    return {};
  }});
  return codex;
}

for (const type of ['codex','claude','openai']) test(`${type} receives attachment bytes; previews, history, rooms and isolation survive`,async()=>{
  const directory = mkdtempSync(join(tmpdir(),'odwyn-attachments-')), inputs = [];
  const origin = 'https://assistant.test';
  const app = createApp({directory,origin,user:'owner',password:'test-password-long-enough',codex:fakeCodex(inputs),browser:{close:async()=>{}},providerOptions:{
    claudeAuth:async()=>({loggedIn:true}),
    query:({prompt})=>(async function*(){
      inputs.push((await prompt[Symbol.asyncIterator]().next()).value.message.content);
      yield {type:'assistant',message:{content:[{type:'text',text:'Seen.'}]}};
      yield {type:'result',subtype:'success'};
    })(),
    fetch:async(url,options)=>{ inputs.push(JSON.parse(options.body).messages.at(-1).content); return Response.json({choices:[{finish_reason:'stop',message:{role:'assistant',content:'Seen.'}}]}); },
  }});
  const headers = {authorization:'Basic '+Buffer.from('owner:test-password-long-enough').toString('base64'),origin};
  const request = (path,method='GET',body)=>app.fetch(new Request(origin+path,{method,headers:{...headers,...(body && !(body instanceof FormData) ? {'content-type':'application/json'} : {})},...(body ? {body:body instanceof FormData ? body : JSON.stringify(body)} : {})}));
  const upload = async(name,bytes)=>{
    const form = new FormData(); form.append('file',new File([bytes],name,{type:'text/plain'}));
    const response = await request('/api/files','POST',form); expect(response.status).toBe(201); return response.json();
  };
  const expectImage = content=>{
    expect(Array.isArray(content)).toBe(true);
    if (type === 'codex') expect(content.find(p=>p.type==='image').url).toBe(imageUrl);
    if (type === 'claude') expect(content.find(p=>p.type==='image').source).toEqual({type:'base64',media_type:'image/png',data:png.toString('base64')});
    if (type === 'openai') expect(content.find(p=>p.type==='image_url').image_url.url).toBe(imageUrl);
  };
  try {
    expect((await request('/api/provider','PUT',{type,model:type==='claude' ? 'sonnet' : 'vision-model'})).status).toBe(200);
    await app.runtime.refreshAccount();
    const image = await upload('photo-with-wrong-mime',png), notes = await upload('notes.txt',Buffer.from('Attachment-specific evidence.'));
    const documents = [];
    for (const extension of ['pdf','docx','xlsx']) documents.push(await upload(`report.${extension}`,readFileSync(new URL(`./fixtures/documents/report.${extension}`,import.meta.url))));
    expect(image.mimeType).toBe('image/png'); expect(image.size).toBe(png.length);
    const preview = await request(`/api/files/${image.id}/preview`);
    expect(preview.headers.get('content-type')).toBe('image/png'); expect(Buffer.from(await preview.arrayBuffer())).toEqual(png);
    const first = app.runtime.submit({prompt:'Inspect these',attachments:[image.id,notes.id,image.id,...documents.map(file=>file.id)]});
    await wait(()=>first.status==='completed');
    expectImage(inputs[0]); expect(inputs[0].some(p=>p.text?.includes('Attachment-specific evidence.'))).toBe(true);
    expect(inputs[0].filter(p=>p.text?.includes('Apples'))).toHaveLength(3);
    expect(first.attachments).toEqual([image.id,notes.id,...documents.map(file=>file.id)]); expect(app.runtime.conversation(first).messages[0].attachments).toEqual(first.attachments);
    const follow = app.runtime.submit({conversationId:first.conversationId,prompt:'What about that image?'});
    await wait(()=>follow.status==='completed'); expectImage(inputs[1]);
    expect(inputs[1].filter(p=>p.text?.includes('Apples'))).toHaveLength(3);
    const separate = app.runtime.submit({prompt:'Separate conversation'});
    await wait(()=>separate.status==='completed'); expect(JSON.stringify(inputs[2])).not.toContain(png.toString('base64'));
    const second = {id:crypto.randomUUID(),customization:{...defaults,name:'Second'}};
    app.runtime.state.agents.push(second);
    const room = createRoom(app.runtime.state,{spaceId:'legacy',title:'Attachment room',memberIds:[first.agentId,second.id]});
    const roomJob = app.runtime.submitRoom(room.id,{prompt:'',agentId:first.agentId,attachments:[image.id]})[0];
    await wait(()=>inputs.length===4); expectImage(inputs[3]); await app.runtime.cancelRoom(room.id);
    const count = app.runtime.state.jobs.length;
    for (const attachments of [['../../etc/passwd'],[null],null,'bad',Array(21).fill(image.id)]) expect(()=>app.runtime.submit({prompt:'Invalid',attachments})).toThrow('uploaded files');
    expect(app.runtime.state.jobs.length).toBe(count);
    expect((await request('/api/jobs','POST',{prompt:'Invalid',attachments:['missing']})).status).toBe(400);
  } finally {await app.close();rmSync(directory,{recursive:true,force:true});}
},20_000);

test('image picker and paste show removable previews; image-only sends persist in chat',async()=>{
  const directory = mkdtempSync(join(tmpdir(),'odwyn-attachment-ui-')), inputs = []; let app;
  const server = Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>app.fetch(req,srv)});
  app = createApp({directory,origin:server.url.origin,user:'owner',password:'test-password-long-enough',codex:fakeCodex(inputs),browser:{close:async()=>{}}});
  app.runtime.state.customization={...defaults};app.runtime.state.agents[0].customization={...defaults};
  app.runtime.state.globalProvider.configured=true;app.runtime.state.agents[0].provider.configured=true;await app.runtime.refreshAccount();app.runtime.changed();
  const browser = await chromium.launch(), page = await newPageWithoutTutorials(browser,{httpCredentials:{username:'owner',password:'test-password-long-enough'}});
  page.setDefaultTimeout(5000); const errors=[];page.on('pageerror',error=>errors.push(error.message));
  try {
    await page.goto(server.url.href+'#chat');await page.locator('#prompt').waitFor();
    await page.locator('#file-input').setInputFiles([{name:'photo.png',mimeType:'image/png',buffer:png},{name:'notes.txt',mimeType:'text/plain',buffer:Buffer.from('Notes')}]);
    await page.waitForFunction(()=>document.querySelectorAll('.attachment-chip').length===2 && !document.querySelector('#send-button').disabled);
    expect(await page.locator('.attachment-chip img').evaluate(img=>img.complete && img.naturalWidth===1)).toBe(true);
    const photoPreview = page.locator('.attachment-preview[aria-label="Preview photo.png"]');
    await photoPreview.focus();await page.keyboard.press('Enter');
    await page.locator('#image-preview[open]').waitFor();
    expect(await page.locator('#image-preview-title').textContent()).toBe('photo.png');
    await page.waitForFunction(()=>document.querySelector('#image-preview-image').complete && document.querySelector('#image-preview-image').naturalWidth===1);
    expect(await page.locator('#image-preview [download]').count()).toBe(0);
    await page.keyboard.press('Escape');expect(await page.locator('#image-preview').evaluate(dialog=>dialog.open)).toBe(false);
    expect(await photoPreview.evaluate(node=>document.activeElement===node)).toBe(true);
    await photoPreview.click();await page.locator('[aria-label="Close file preview"]').click();
    const artifacts = join(import.meta.dir,'../artifacts');mkdirSync(artifacts,{recursive:true});
    for (const width of [320,768,1024,1440]) {
      await page.setViewportSize({width,height:900});
      await page.waitForFunction(()=>innerWidth>760 || !document.querySelector('#search-dialog').open);
      expect(await page.locator('.attachment-chip').evaluateAll(nodes=>nodes.every(node=>node.getBoundingClientRect().right<=innerWidth))).toBe(true);
      await photoPreview.click();
      expect(await page.locator('#image-preview').evaluate(node=>node.getBoundingClientRect().width<=innerWidth)).toBe(true);
      await page.keyboard.press('Escape');
    }
    await page.screenshot({path:join(artifacts,'attachments-desktop.png')});
    await page.setViewportSize({width:320,height:900});
    await page.waitForFunction(()=>innerWidth>760 || !document.querySelector('#search-dialog').open);
    await page.screenshot({path:join(artifacts,'attachments-mobile.png')});
    await page.setViewportSize({width:1440,height:900});
    let releaseUpload, uploadContinued;
    const continued = new Promise(resolve=>{uploadContinued=resolve;});
    await page.route('**/api/files',async route=>{ await new Promise(resolve=>{releaseUpload=resolve;}); await route.continue();uploadContinued(); });
    await page.locator('#prompt').evaluate((node,data)=>{
      const clipboard = new DataTransfer();clipboard.items.add(new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],'pasted.png',{type:'image/png'}));
      node.dispatchEvent(new ClipboardEvent('paste',{clipboardData:clipboard,bubbles:true,cancelable:true}));
    },png.toString('base64'));
    await page.locator('.attachment-loading[aria-label="Uploading pasted.png"]').waitFor();
    expect(await page.locator('#attachments').getAttribute('aria-busy')).toBe('true');
    expect(await page.locator('#send-button').isDisabled()).toBe(true);
    expect(await page.locator('.attachment-chip').count()).toBe(3);
    await wait(()=>!!releaseUpload);releaseUpload();await continued;await page.unroute('**/api/files');
    await page.waitForFunction(()=>document.querySelectorAll('.attachment-chip').length===3 && !document.querySelector('#send-button').disabled);
    expect(await page.locator('.attachment-chip img').count()).toBe(2);
    expect(await page.locator('.attachment-loading').count()).toBe(0);
    expect(await page.locator('#attachments').getAttribute('aria-busy')).toBe('false');
    await page.route('**/api/files',route=>route.fulfill({status:400,json:{error:'Upload failed.'}}));
    const failedUpload = page.waitForResponse(response=>new URL(response.url()).pathname==='/api/files' && response.status()===400);
    await page.locator('#file-input').setInputFiles({name:'failed.png',mimeType:'image/png',buffer:png});
    await failedUpload;await page.waitForFunction(()=>!document.querySelector('#send-button').disabled);
    expect(await page.locator('.attachment-loading').count()).toBe(0);
    expect(await page.locator('.attachment-chip').count()).toBe(3);
    await page.unroute('**/api/files');
    expect(await page.locator('#prompt').evaluate(node=>{
      const clipboard = new DataTransfer();clipboard.setData('text/plain','normal text');
      return node.dispatchEvent(new ClipboardEvent('paste',{clipboardData:clipboard,bubbles:true,cancelable:true}));
    })).toBe(true);
    await page.locator('[aria-label="Remove photo.png"]').click();
    expect(await page.locator('.attachment-chip').count()).toBe(2);
    let releaseSend;
    const sendGate = new Promise(resolve=>{releaseSend=resolve;});
    let sendCount = 0;
    await page.route('**/api/jobs',async route=>{sendCount++;await sendGate;await route.fulfill({status:400,json:{error:'Try again.'}});});
    await page.locator('#prompt').fill('Keep this draft on failure');
    const rejected = page.waitForResponse(response=>new URL(response.url()).pathname==='/api/jobs' && response.status()===400);
    await page.locator('#send-button').click();
    await page.waitForFunction(()=>document.querySelector('#composer-status').textContent==='Sending…');
    expect(await page.locator('#prompt').evaluate(node=>node.readOnly)).toBe(false);
    expect(await page.locator('#composer').getAttribute('aria-busy')).toBe('true');
    await page.locator('#composer').evaluate(form=>form.requestSubmit());
    expect(sendCount).toBe(1);
    await page.locator('#prompt').fill('A newer draft');
    releaseSend();await rejected;
    await page.waitForFunction(()=>!document.querySelector('#send-button').disabled);
    expect(await page.locator('#prompt').inputValue()).toBe('A newer draft');
    await page.reload();await page.locator('#prompt').waitFor();
    expect(await page.locator('#prompt').inputValue()).toBe('A newer draft');
    expect(await page.locator('#restore-unsent').isVisible()).toBe(true);
    await page.locator('#prompt').fill('');await page.locator('#restore-unsent').click();
    expect(await page.locator('#prompt').inputValue()).toBe('Keep this draft on failure');
    expect(await page.locator('#prompt').evaluate(node=>node.readOnly)).toBe(false);
    expect(await page.locator('#composer-status').textContent()).toBe('');
    await page.locator('#prompt').fill('');
    expect(await page.locator('.attachment-chip').count()).toBe(2);expect(app.runtime.state.jobs).toHaveLength(0);
    await page.unroute('**/api/jobs');
    const submitted = page.waitForRequest(req=>new URL(req.url()).pathname==='/api/jobs' && req.method()==='POST');
    await page.locator('#send-button').click();
    const body = (await submitted).postDataJSON();expect(body.prompt).toBe('');expect(body.attachments).toHaveLength(2);
    await page.locator('.message-user .answer-file img').waitFor();
    expect(await page.locator('.message-user .answer-file img').evaluate(img=>img.complete && img.naturalWidth===1)).toBe(true);
    expect(await page.locator('.attachment-chip').count()).toBe(0);
    await page.waitForFunction(()=>document.querySelector('#composer').getAttribute('aria-busy')==='false');
    expect(await page.locator('.message-user [download]').count()).toBe(0);
    expect(await page.locator('.message-user .file-chip').allTextContents()).toEqual(['notes.txt','pasted.png']);
    const job = app.runtime.state.jobs[0];await wait(()=>job.status==='completed');
    const agentFile = {id:crypto.randomUUID(),name:'agent-result.md',kind:'generated',jobId:job.id,mimeType:'application/octet-stream',createdAt:new Date().toISOString()};
    writeFileSync(join(directory,'files',agentFile.id),'# Agent result');
    app.runtime.state.files.push(agentFile);job.files.push(agentFile.id);
    app.runtime.conversation(job).messages.push({id:crypto.randomUUID(),role:'assistant',text:'Result attached.',agentId:job.agentId,jobId:job.id,at:agentFile.createdAt});app.runtime.changed();
    await page.reload();await page.locator('.message-user .answer-file img').waitFor();
    await page.locator('.message-user [data-preview-file]').click();
    await page.locator('#image-preview[open]').waitFor();
    expect(await page.locator('#image-preview-title').textContent()).toBe('pasted.png');
    await page.keyboard.press('Escape');
    await page.route('**/api/files/*/preview',route=>route.fulfill({status:404,body:'Missing'}));
    await page.locator('.message-user [data-preview-file]').click();
    await page.waitForFunction(()=>document.querySelector('#image-preview-status').textContent==='Image preview unavailable.');
    expect(await page.locator('#image-preview-image').isVisible()).toBe(false);
    await page.keyboard.press('Escape');await page.unroute('**/api/files/*/preview');
    await page.locator('.message-assistant .file-chip[download]').waitFor();
    expect(await page.locator('.message-user [download]').count()).toBe(0);
    expect(await page.locator('.message-assistant .file-chip[download]').getAttribute('download')).toBe('agent-result.md');
    await chatAction(page,'#tools-open');await page.locator('[data-view="files"]').first().click();
    await page.locator('.file-list').waitFor();
    expect(await page.locator('.file-row [download]').count()).toBe(app.runtime.state.files.length);
    await page.getByRole('button',{name:'View agent-result.md',exact:true}).click();
    await page.locator('#file-preview-text h2').waitFor();
    expect(await page.locator('#file-preview-text h2').textContent()).toBe('Agent result');
    expect(await page.locator('#file-preview-text').isVisible()).toBe(true);
    await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'View notes.txt',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#file-preview-text').textContent==='Notes');
    await page.keyboard.press('Escape');
    expect(inputs[0].find(p=>p.type==='image').url).toBe(imageUrl);expect(errors).toEqual([]);
  } finally {await browser.close();await app.close();await server.stop(true);rmSync(directory,{recursive:true,force:true});}
},20_000);
