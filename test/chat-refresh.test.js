import {test,expect} from 'bun:test';
import {EventEmitter} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {createApp} from '../server.js';
import {defaults} from '../public/profile.js';
import {newPageWithoutTutorials,chatAction} from '../tests/browser-page.js';

test('accepted messages unlock while a stalled workspace refresh recovers without overlapping polls',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-chat-refresh-'));let app;
  const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>app.fetch(req,srv)});
  const codex=Object.assign(new EventEmitter(),{request:async()=>({account:null}),stop(){}});
  app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:server.url.origin,codex,browser:{close:async()=>{}}});
  app.runtime.state.customization={...defaults};app.runtime.state.globalProvider.configured=true;app.runtime.changed();
  const browser=await chromium.launch(),page=await newPageWithoutTutorials(browser,{httpCredentials:{username:'owner',password:'test-password-long-enough'}});
  page.setDefaultTimeout(3000);
  let release;const gate=new Promise(resolve=>{release=resolve;});
  try{
    await page.goto(server.url.href+'#chat');await page.locator('#prompt').fill('Persist this message');
    let requests=0;
    await page.route('**/api/state?*',async route=>{requests++;if(requests===1)await gate;await route.continue();});
    await page.locator('#send-button').click();
    await page.waitForFunction(()=>document.querySelector('#prompt').value==='');
    await page.waitForFunction(()=>document.querySelector('#composer').getAttribute('aria-busy')==='false');
    expect(await page.locator('#composer-status').textContent()).toBe('');
    expect(await page.locator('#prompt').evaluate(node=>node.readOnly)).toBe(false);
    await page.waitForTimeout(2200);
    expect(requests).toBe(1);
    expect(app.runtime.state.jobs).toHaveLength(1);
    await page.locator('.message-user').filter({hasText:'Persist this message'}).waitFor({timeout:12_000});
    for(let i=0;i<120 && requests<2;i++) await Bun.sleep(100);
    expect(requests).toBeGreaterThan(1);
    await page.waitForFunction(()=>!document.querySelector('.working-row')?.textContent.includes('Sending…'));
    expect(await page.locator('#composer').getAttribute('aria-busy')).toBe('false');
  }finally{release();await browser.close();await app.close();await server.stop(true);rmSync(directory,{recursive:true,force:true});}
},20_000);


test('messages appear before sending completes, failures keep drafts, and progress remains available',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-instant-chat-'));let app;
  const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:req=>app.fetch(req)});
  const codex=Object.assign(new EventEmitter(),{stop(){},request:async method=>method==='account/read' ? {account:{type:'chatgpt'}} : method.startsWith('thread/') ? {thread:{id:'thread-test'}} : {turn:{id:'turn-test'}}});
  app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:server.url.origin,codex,browser:{close:async()=>{}}});
  app.runtime.state.customization={...defaults};app.runtime.state.globalProvider.configured=true;await app.runtime.refreshAccount();
  const browser=await chromium.launch(),page=await newPageWithoutTutorials(browser,{httpCredentials:{username:'owner',password:'test-password-long-enough'}});
  page.setDefaultTimeout(5000);let release;const gate=new Promise(resolve=>{release=resolve;});
  try{
    await page.goto(server.url.href+'#chat');
    await page.route('**/api/jobs',async route=>{await gate;await route.fulfill({status:400,json:{error:'Try again.'}});});
    await page.locator('#prompt').fill('Hello immediately');await page.locator('#send-button').click();
    await page.locator('.message-user').filter({hasText:'Hello immediately'}).waitFor();
    expect(await page.locator('.working-row').count()).toBe(0);
    expect(await page.locator('#composer-status').textContent()).toBe('Sending…');
    expect(await page.locator('#request-status:popover-open').count()).toBe(0);
    expect(app.runtime.state.jobs).toHaveLength(0);
    expect(await page.evaluate(()=>{window.dispatchEvent(new Event('pagehide'));return JSON.parse(sessionStorage.getItem('odwyn-outbox')).draftPrompt;})).toBe('Hello immediately');
    release();await page.waitForFunction(()=>document.querySelector('#composer').getAttribute('aria-busy')==='false');
    expect(await page.locator('#prompt').inputValue()).toBe('Hello immediately');
    expect(await page.locator('.message-user').count()).toBe(0);
    await page.unroute('**/api/jobs');await page.locator('#send-button').click();
    await page.locator('.working-row strong').filter({hasText:'is waiting for a response'}).waitFor();
    expect(await page.locator('.working-row .typing-dots i').count()).toBe(3);
    expect(await page.locator('.message-user').count()).toBe(1);
    await page.getByRole('button',{name:'View progress'}).click();
    await page.locator('#activity-content:not([hidden])').waitFor();
    expect(await page.locator('#activity-list').textContent()).toContain('Starting');
    const job=app.runtime.state.jobs[0];app.runtime.finish(job,'completed');
    await page.waitForFunction(()=>!document.querySelector('.working-row .typing-dots'));
  }finally{release();await browser.close();await app.close();await server.stop(true);rmSync(directory,{recursive:true,force:true});}
},20_000);

test('question answers appear immediately, prevent duplicate submits, and restore failed answers',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-instant-answer-'));let app;
  const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:req=>app.fetch(req)});
  const codex=Object.assign(new EventEmitter(),{child:{},stop(){},respond(){},reject(){},request:async method=>method==='account/read' ? {account:{type:'chatgpt'}} : method.startsWith('thread/') ? {thread:{id:'thread-answer'}} : {turn:{id:'turn-answer'}}});
  app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:server.url.origin,codex,browser:{close:async()=>{}}});
  app.runtime.state.customization={...defaults};app.runtime.state.globalProvider.configured=true;await app.runtime.refreshAccount();
  const job=app.runtime.submit({prompt:'Prepare the change'});await app.runtime.drain();
  const question=app.runtime.handleRequest({id:1,method:'item/tool/call',params:{threadId:job.threadId,turnId:job.turnId,tool:'odwyn_ask',arguments:{question:'Which project?'}}});
  while(!job.pending)await Bun.sleep(1);
  const requestId=job.pending.id;
  const browser=await chromium.launch(),page=await newPageWithoutTutorials(browser,{httpCredentials:{username:'owner',password:'test-password-long-enough'}});
  page.setDefaultTimeout(5000);let release;const gate=new Promise(resolve=>{release=resolve;});let requests=0;
  try{
    await page.goto(server.url.href+'#chat/'+job.conversationId);
    await page.locator('#owner-answer').fill('Use the existing project.');
    await page.route('**/api/jobs/*/answer',async route=>{requests++;await gate;await route.fulfill({status:400,json:{error:'Try again.'}});});
    await page.locator('.answer-form button').click();
    await page.locator('.message-user').filter({hasText:'Use the existing project.'}).waitFor();
    expect(await page.locator('.answer-form').count()).toBe(0);
    expect(await page.locator('.working-row').count()).toBe(0);
    expect(await page.locator('#composer-status').textContent()).toBe('Sending…');
    expect(await page.locator('#request-status:popover-open').count()).toBe(0);
    expect(job.pending.id).toBe(requestId);
    release();await page.locator('.answer-form').waitFor();
    expect(await page.locator('#owner-answer').inputValue()).toBe('Use the existing project.');
    expect(await page.locator('.message-user').filter({hasText:'Use the existing project.'}).count()).toBe(0);
    expect(requests).toBe(1);
    await page.unroute('**/api/jobs/*/answer');
    let releaseState;const stateGate=new Promise(resolve=>{releaseState=resolve;});
    await page.route('**/api/state?*',async route=>{await stateGate;await route.continue();});
    try{
      await page.locator('.answer-form button').click();
      await page.waitForFunction(()=>document.querySelector('#composer').getAttribute('aria-busy')==='false');
      expect(await page.locator('.answer-form').count()).toBe(0);
      expect(await page.locator('.message-user').filter({hasText:'Use the existing project.'}).count()).toBe(1);
    }finally{releaseState();}
    await question;
    await page.waitForFunction(()=>!document.querySelector('.working-row')?.textContent.includes('Sending…'));
    expect(await page.locator('.message-user').filter({hasText:'Use the existing project.'}).count()).toBe(1);
    expect(await page.locator('.answer-form').count()).toBe(0);
  }finally{release();await browser.close();await app.close();server.stop(true);rmSync(directory,{recursive:true,force:true});}
},20_000);

test('SSE updates streamed text without idle workspace polling',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-sse-chat-'));let app;
  const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>app.fetch(req,srv)});
  const codex=Object.assign(new EventEmitter(),{stop(){},request:async method=>method==='account/read'?{account:{type:'chatgpt'}}:method.startsWith('thread/')?{thread:{id:'stream-thread'}}:{turn:{id:'stream-turn'}}});
  app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:server.url.origin,codex,browser:{close:async()=>{}}});
  app.runtime.state.customization={...defaults};app.runtime.state.globalProvider.configured=true;await app.runtime.refreshAccount();
  const job=app.runtime.submit({prompt:'Stream a response'});await app.runtime.drain();
  const browser=await chromium.launch(),page=await newPageWithoutTutorials(browser,{httpCredentials:{username:'owner',password:'test-password-long-enough'}});
  let reads=0;page.on('request',req=>{if(new URL(req.url()).pathname==='/api/state')reads++;});
  try{
    const events=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/events');
    await page.goto(server.url.href+'#chat/'+job.conversationId);
    await events;
    await page.waitForTimeout(300);const idleReads=reads;
    await page.waitForTimeout(1300);expect(reads).toBe(idleReads);
    await page.locator('.working-row strong').filter({hasText:'is waiting for a response'}).waitFor();
    codex.emit('notification',{method:'item/started',params:{threadId:job.threadId,turnId:job.turnId,item:{id:'reason',type:'reasoning'}}});
    await page.locator('.working-row strong').filter({hasText:'is thinking'}).waitFor({timeout:800});
    expect(await page.locator('.working-row small').textContent()).toBe('Waiting for the next response…');
    await page.locator('.message-user').evaluate(node=>{window.originalUserRow=node;});
    await page.waitForTimeout(300);const streamingReads=reads;
    await page.locator('.working-row .working-avatar').evaluate(node=>{window.workingAvatar=node;window.avatarTime=node.getAnimations()[0]?.currentTime;});
    codex.emit('notification',{method:'item/agentMessage/delta',params:{threadId:job.threadId,turnId:job.turnId,itemId:'stream-item',delta:'Live streamed text'}});
    await page.locator('.message-assistant').filter({hasText:'Live streamed text'}).waitFor({timeout:800});
    expect(await page.locator('.message-user').evaluate(node=>node===window.originalUserRow)).toBe(true);
    expect(await page.locator('.working-row small').textContent()).toBe('Reply arriving live…');
    expect(await page.locator('.working-row .working-avatar').evaluate(node=>node===window.workingAvatar)).toBe(true);
    expect(await page.locator('.working-row .typing-dots i').first().evaluate(node=>getComputedStyle(node).animationName)).not.toBe('none');
    await page.locator('.message-assistant .message-text p').first().evaluate(node=>{const range=document.createRange();range.setStart(node.firstChild,0);range.setEnd(node.firstChild,4);getSelection().removeAllRanges();getSelection().addRange(range);});
    codex.emit('notification',{method:'item/agentMessage/delta',params:{threadId:job.threadId,turnId:job.turnId,itemId:'stream-item',delta:' continues'}});
    await page.locator('.message-assistant').filter({hasText:'Live streamed text continues'}).waitFor({timeout:800});
    expect(await page.evaluate(()=>getSelection().toString())).toBe('Live');
    await page.waitForTimeout(300);expect(reads).toBe(streamingReads);
    const snapshot=await (await app.fetch(new Request(new URL('/api/state?view=chat&conversationId='+job.conversationId,server.url),{headers:{authorization:'Basic '+Buffer.from('owner:test-password-long-enough').toString('base64')}}))).json();
    let releaseSnapshot;const snapshotGate=new Promise(resolve=>{releaseSnapshot=resolve;});
    await page.route('**/api/state?*',async route=>{await snapshotGate;await route.fulfill({json:snapshot});});
    try{
      const fetching=page.waitForRequest(request=>new URL(request.url()).pathname==='/api/state');
      app.runtime.changed();await fetching;
      codex.emit('notification',{method:'item/agentMessage/delta',params:{threadId:job.threadId,turnId:job.turnId,itemId:'stream-item',delta:' newer'}});
      await page.locator('.message-assistant').filter({hasText:'Live streamed text continues newer'}).waitFor({timeout:800});
      releaseSnapshot();await page.waitForTimeout(200);
      expect(await page.locator('.message-assistant').textContent()).toContain('Live streamed text continues newer');
    }finally{releaseSnapshot();await page.unroute('**/api/state?*');}

    await page.context().setOffline(true);
    codex.emit('notification',{method:'item/agentMessage/delta',params:{threadId:job.threadId,turnId:job.turnId,itemId:'stream-item',delta:' after reconnect'}});
    await page.waitForTimeout(100);await page.context().setOffline(false);
    await page.locator('.message-assistant').filter({hasText:'Live streamed text continues newer after reconnect'}).waitFor({timeout:5000});
  }finally{await browser.close();await app.close();await server.stop(true);rmSync(directory,{recursive:true,force:true});}
},10000);

test('Oddy streams replies directly without refreshing its conversation or workspace',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-oddy-stream-'));let app;
  const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>app.fetch(req,srv)});
  const codex=Object.assign(new EventEmitter(),{stop(){},request:async method=>method==='account/read'?{account:{type:'chatgpt'}}:method.startsWith('thread/')?{thread:{id:'oddy-thread'}}:{turn:{id:'oddy-turn'}}});
  app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:server.url.origin,codex,providerOptions:{codex},browser:{close:async()=>{}}});
  app.runtime.state.customization={...defaults};app.runtime.state.globalProvider.configured=true;await app.runtime.refreshAccount();
  const browser=await chromium.launch(),page=await newPageWithoutTutorials(browser,{httpCredentials:{username:'owner',password:'test-password-long-enough'}});
  let reads=0;page.on('request',request=>{if(request.method()==='GET'&&['/api/state','/api/oddy'].includes(new URL(request.url()).pathname))reads++;});
  try{
    await page.goto(server.url.href);
    await page.locator('.home').waitFor();
    if(!await page.locator('#oddy-open').isVisible())await page.locator('#conversation-menu-open').click();
    await page.locator('#oddy-open').click();await page.locator('#oddy-prompt').fill('Stream this reply');
    await page.waitForFunction(()=>!document.querySelector('#oddy-send').disabled);await page.locator('#oddy-send').click();
    await page.waitForFunction(()=>document.querySelector('#oddy-prompt').value==='');
    await page.locator('#oddy-working:not([hidden])').waitFor();
    expect(await page.locator('#oddy-working .typing-dots i').count()).toBe(3);
    await page.waitForTimeout(300);const baseline=reads;
    codex.emit('notification',{method:'item/agentMessage/delta',params:{threadId:'oddy-thread',turnId:'oddy-turn',itemId:'oddy-reply',delta:'An immediate reply'}});
    await page.locator('#oddy-messages').filter({hasText:'An immediate reply'}).waitFor({timeout:800});
    codex.emit('notification',{method:'item/agentMessage/delta',params:{threadId:'oddy-thread',turnId:'oddy-turn',itemId:'oddy-reply',delta:' keeps streaming'}});
    await page.locator('#oddy-messages').filter({hasText:'An immediate reply keeps streaming'}).waitFor({timeout:800});
    await page.waitForTimeout(300);expect(reads).toBe(baseline);
  }finally{await browser.close();await app.close();await server.stop(true);rmSync(directory,{recursive:true,force:true});}
},10000);

for(const roomMode of [false,true,'broadcast'])for(const sseFirst of [false,true])test(`${roomMode==='broadcast'?'broadcast room':roomMode?'targeted room':'private'} delivery ${sseFirst?'SSE acceptance before lost response':'Retry after lost HTTP response'} creates one message and one run`,async()=>{
  const {createRoom}=await import('../store.js');
  const directory=mkdtempSync(join(tmpdir(),'odwyn-delivery-'));let app;
  const provider=()=>Object.assign(new EventEmitter(),{stop(){},request:async method=>method==='account/read'?{account:{type:'chatgpt'}}:method.startsWith('thread/')?{thread:{id:crypto.randomUUID()}}:{turn:{id:crypto.randomUUID()}}});
  const codex=provider(),server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>app.fetch(req,srv)});
  app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:server.url.origin,codex,browser:{close:async()=>{}}});
  app.runtime.state.customization={...defaults};app.runtime.state.globalProvider.configured=true;await app.runtime.refreshAccount();
  const primary=app.runtime.state.agents[0].id;let room;
  if(roomMode){app.runtime.state.agents.push({id:'peer',customization:{...defaults,name:'Peer'},provider:{...app.runtime.state.agents[0].provider}});app.runtime.addProvider('peer',provider());await app.runtime.refreshAccount('peer');room=createRoom(app.runtime.state,{title:'Delivery room',memberIds:[primary,'peer']});app.runtime.changed();}
  const browser=await chromium.launch(),page=await newPageWithoutTutorials(browser,{httpCredentials:{username:'owner',password:'test-password-long-enough'},viewport:{width:390,height:844}});page.setDefaultTimeout(4000);
  let requests=[],release;const gate=new Promise(resolve=>{release=resolve;});
  try{
    await page.goto(server.url.href+(room?`#chat/${room.id}`:'#chat'));
    if(roomMode===true){await page.locator('#conversation-menu-open').click();await page.locator('#reply-agent').selectOption(primary);await page.keyboard.press('Escape');}
    if(!sseFirst){
      await page.addInitScript(()=>{window.EventSource=class extends EventSource{
        addEventListener(type,...rest){if(type!=='accepted')super.addEventListener(type,...rest);}
      };});
      await page.reload();await page.locator('#prompt').waitFor();
      if(roomMode===true){await page.locator('#conversation-menu-open').click();await page.locator('#reply-agent').selectOption(primary);await page.keyboard.press('Escape');}
      await page.route('**/api/state?*',route=>route.fulfill({status:204}));
    }
    const path=room?`**/api/rooms/${room.id}/messages`:'**/api/jobs';
    await page.route(path,async route=>{requests.push(route.request().postDataJSON());if(requests.length===1){await route.fetch();await gate;await route.abort('failed');}else await route.continue();});
    await page.locator('#prompt').fill('Exactly once');await page.locator('#send-button').click();
    await page.locator('.message-user').filter({hasText:'Exactly once'}).waitFor();
    // A newer draft must remain editable while acceptance is uncertain.
    await page.locator('#prompt').fill('My next message');
    if(sseFirst)await page.waitForFunction(()=>document.querySelector('#composer').getAttribute('aria-busy')==='false');
    release();
    if(!sseFirst)await page.getByRole('button',{name:'Retry',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#composer').getAttribute('aria-busy')==='false');
    expect(requests).toHaveLength(sseFirst?1:2);if(!sseFirst)expect(requests[1]).toEqual(requests[0]);
    expect(app.runtime.state.jobs).toHaveLength(roomMode==='broadcast'?2:1);
    if(roomMode==='broadcast')expect([...new Set(app.runtime.state.jobs.map(job=>job.roomRoundId))]).toEqual([room.discussion.id]);
    expect(app.runtime.state.conversations.find(row=>row.id===app.runtime.state.jobs[0].conversationId).messages.filter(row=>row.role==='user')).toHaveLength(1);
    expect(await page.locator('#prompt').inputValue()).toBe('My next message');
    await page.unroute('**/api/state?*');await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForFunction(()=>document.querySelectorAll('.message-user').length===1 && !document.querySelector('[data-retry-delivery]'));
  }finally{release();await browser.close();await app.close();await server.stop(true);rmSync(directory,{recursive:true,force:true});}
},20000);

for(const roomMode of [false,true])test(`${roomMode?'room':'private'} transcript preserves scroll, selection, mobile drafts, owner forms and paginated history`,async()=>{
  const {createJob,createRoom}=await import('../store.js');
  const directory=mkdtempSync(join(tmpdir(),'odwyn-continuity-'));let app;
  const provider=()=>Object.assign(new EventEmitter(),{stop(){},request:async method=>method==='account/read'?{account:{type:'chatgpt'}}:method.startsWith('thread/')?{thread:{id:crypto.randomUUID()}}:{turn:{id:crypto.randomUUID()}}});
  const codex=provider(),server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>app.fetch(req,srv)});
  app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:server.url.origin,codex,browser:{close:async()=>{}}});
  app.runtime.state.customization={...defaults};app.runtime.state.globalProvider.configured=true;await app.runtime.refreshAccount();
  const primary=app.runtime.state.agents[0].id;let conversation;
  if(roomMode){app.runtime.state.agents.push({id:'peer',customization:{...defaults,name:'Peer'},provider:{...app.runtime.state.agents[0].provider}});app.runtime.addProvider('peer',provider());await app.runtime.refreshAccount('peer');conversation=createRoom(app.runtime.state,{title:'Continuity room',memberIds:[primary,'peer']});}
  else{const seed=createJob(app.runtime.state,{prompt:'History'});seed.status='completed';conversation=app.runtime.conversation(seed);}
  for(let n=0;n<120;n++)conversation.messages.push({id:'history-'+n,role:'assistant',agentId:roomMode&&n%2?'peer':primary,text:`History ${n}. A calm thread retains its place.\n\n`+'A useful detail. '.repeat(12),at:new Date(Date.UTC(2026,0,1,0,n)).toISOString()});
  for(let n=0;n<51;n++){const body=new FormData();body.append('file',new File(['Other attachment.'],`other-${n}.txt`,{type:'text/plain'}));await app.fetch(new Request(new URL('/api/files',server.url),{method:'POST',headers:{authorization:'Basic '+Buffer.from('owner:test-password-long-enough').toString('base64'),origin:server.url.origin},body}));}
  const upload=new FormData();upload.append('file',new File(['Older attachment content.'],'older-notes.txt',{type:'text/plain'}));
  const olderFile=await (await app.fetch(new Request(new URL('/api/files',server.url),{method:'POST',headers:{authorization:'Basic '+Buffer.from('owner:test-password-long-enough').toString('base64'),origin:server.url.origin},body:upload}))).json();
  const olderFileId=olderFile.id;
  Object.assign(conversation.messages.find(row=>row.id==='history-30'),{role:'user',attachments:[olderFileId]});
  app.runtime.changed();const job=app.runtime.submit({conversationId:conversation.id,agentId:primary,prompt:'Keep working'});await app.runtime.drain();
  job.memory={mode:'keyword',references:[{conversationId:conversation.id,author:'Peer',text:'An older note.',at:new Date().toISOString(),title:'Earlier context'}]};app.runtime.changed();
  const browser=await chromium.launch(),page=await newPageWithoutTutorials(browser,{httpCredentials:{username:'owner',password:'test-password-long-enough'},viewport:{width:390,height:844},isMobile:true,hasTouch:true});page.setDefaultTimeout(5000);
  const delta=text=>codex.emit('notification',{method:'item/agentMessage/delta',params:{threadId:job.threadId,turnId:job.turnId,itemId:'continuity-reply',delta:text}});
  try{
    await page.goto(server.url.href+'#chat/'+conversation.id);await page.locator('.working-row').waitFor();
    delta('First live sentence.');await page.locator('.message-assistant').filter({hasText:'First live sentence.'}).waitFor();
    await page.locator('#view').evaluate(node=>node.scrollTop=800);await page.waitForTimeout(80);
    const anchor=await page.evaluate(()=>{const feed=document.querySelector('#view'),top=feed.getBoundingClientRect().top,row=[...document.querySelectorAll('[data-message-id]')].find(row=>row.getBoundingClientRect().bottom>top);window.anchorRow=row;const text=row.querySelector('.message-text p').firstChild,range=document.createRange();range.setStart(text,0);range.setEnd(text,10);getSelection().removeAllRanges();getSelection().addRange(range);return {id:row.dataset.messageId,offset:row.getBoundingClientRect().top-top,selection:getSelection().toString()};});
    delta(' More live text.');await page.getByText('First live sentence. More live text.',{exact:true}).waitFor();
    expect(await page.evaluate(()=>document.querySelector(`[data-message-id="${window.anchorRow.dataset.messageId}"]`)===window.anchorRow)).toBe(true);
    expect(await page.evaluate(()=>getSelection().toString())).toBe(anchor.selection);
    expect(await page.locator(`[data-message-id="${anchor.id}"]`).evaluate(node=>node.getBoundingClientRect().top-document.querySelector('#view').getBoundingClientRect().top)).toBeCloseTo(anchor.offset,0);
    expect(await page.locator('#jump-latest').isVisible()).toBe(true);
    await page.locator('#prompt').fill('Draft while agents work');await page.locator('#prompt').evaluate(node=>{node.focus();node.setSelectionRange(6,11);});
    delta(' Still working.');await page.getByText('First live sentence. More live text. Still working.',{exact:true}).waitFor();
    expect(await page.locator('#prompt').evaluate(node=>node===document.activeElement && node.selectionStart===6 && node.selectionEnd===11)).toBe(true);
    expect(await page.locator('#prompt').inputValue()).toBe('Draft while agents work');
    await page.setViewportSize({width:390,height:480});expect(await page.locator('#composer').evaluate(node=>node.getBoundingClientRect().bottom<=innerHeight)).toBe(true);
    await page.locator('#jump-latest').click();await page.waitForTimeout(50);
    expect(await page.locator('#view').evaluate(node=>node.scrollHeight-node.scrollTop-node.clientHeight)).toBeLessThan(5);
    delta(' Follow the latest.');await page.getByText(/Still working\. Follow the latest\./).waitFor();
    expect(await page.locator('#view').evaluate(node=>node.scrollHeight-node.scrollTop-node.clientHeight)).toBeLessThan(5);
    await page.locator('#view').evaluate(node=>node.scrollTop=0);await page.waitForTimeout(50);
    const first=await page.locator('[data-message-id]').first().getAttribute('data-message-id');
    const before=await page.locator(`[data-message-id="${first}"]`).evaluate(node=>node.getBoundingClientRect().top-document.querySelector('#view').getBoundingClientRect().top);
    let releaseHistory;const historyGate=new Promise(resolve=>{releaseHistory=resolve;});
    await page.route('**/api/conversations/*/messages?*',async route=>{const response=await route.fetch();await historyGate;await route.fulfill({response});});
    try{
      await page.locator('[data-load-messages]').click();
      const updated=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/state');
      app.runtime.event(job,'Progress','Unrelated update while history loads');await updated;
      expect(await page.locator('[data-load-messages]').isDisabled()).toBe(true);
    }finally{releaseHistory();}
    await page.waitForFunction(()=>document.querySelectorAll('[data-message-id]').length>50);
    await page.unroute('**/api/conversations/*/messages?*');
    expect(await page.locator(`[data-message-id="${first}"]`).evaluate(node=>node.getBoundingClientRect().top-document.querySelector('#view').getBoundingClientRect().top)).toBeCloseTo(before,0);
    expect(await page.locator('.file-chip').filter({hasText:'older-notes.txt'}).count()).toBe(1);
    const count=await page.locator('[data-message-id]').count();
    job.pending={id:'owner-continuity',type:'question',title:'Choose a route',detail:'Keep this answer draft.'};job.status='waiting';app.runtime.changed();
    await page.locator('#owner-answer').fill('My unsent answer');await page.locator('#owner-answer').evaluate(node=>node.setSelectionRange(3,8));
    job.events.push({id:crypto.randomUUID(),at:new Date().toISOString(),label:'Waiting',detail:'Unrelated update'});app.runtime.changed();
    await page.waitForTimeout(200);
    expect(await page.locator('#owner-answer').evaluate(node=>node===document.activeElement && node.value==='My unsent answer' && node.selectionStart===3 && node.selectionEnd===8)).toBe(true);
    expect(await page.locator('[data-message-id]').count()).toBe(count);
    expect(await page.locator('.file-chip').filter({hasText:'older-notes.txt'}).count()).toBe(1);
    expect(await page.locator('.memory-recall').count()).toBe(0);
  }finally{await browser.close();await app.close();await server.stop(true);rmSync(directory,{recursive:true,force:true});}
},20000);

test('reload reconciles an uncertain new conversation and retains its newer draft',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-outbox-reload-'));let app;
  const codex=Object.assign(new EventEmitter(),{stop(){},request:async method=>method==='account/read'?{account:{type:'chatgpt'}}:method.startsWith('thread/')?{thread:{id:crypto.randomUUID()}}:{turn:{id:crypto.randomUUID()}}});
  const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>app.fetch(req,srv)});
  app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:server.url.origin,codex,browser:{close:async()=>{}}});
  app.runtime.state.customization={...defaults};app.runtime.state.globalProvider.configured=true;await app.runtime.refreshAccount();
  const browser=await chromium.launch(),page=await newPageWithoutTutorials(browser,{httpCredentials:{username:'owner',password:'test-password-long-enough'}});page.setDefaultTimeout(5000);
  try{
    // Lose both acknowledgement channels until reload. An accepted SSE event would resolve delivery.
    await page.addInitScript(()=>{window.EventSource=class extends EventSource{
      addEventListener(type,...rest){if(type!=='accepted')super.addEventListener(type,...rest);}
    };});
    await page.goto(server.url.href+'#chat');await page.locator('#prompt').fill('An accepted message');
    await page.route('**/api/state?*',route=>route.fulfill({status:204}));
    await page.route('**/api/jobs',async route=>{await route.fetch();await route.abort('failed');});
    await page.locator('#send-button').click();await page.getByRole('button',{name:'Retry',exact:true}).waitFor();
    await page.locator('#prompt').fill('A newer unsent draft');
    const id=app.runtime.state.jobs[0].conversationId;
    await page.unroute('**/api/state?*');await page.reload();
    await page.locator('.working-row').waitFor();
    expect(new URL(page.url()).hash).toBe('#chat/'+id);
    expect(await page.locator('#prompt').inputValue()).toBe('A newer unsent draft');
    expect(await page.locator('.message-user').count()).toBe(1);expect(app.runtime.state.jobs).toHaveLength(1);
    expect(await page.locator('[data-retry-delivery]').count()).toBe(0);
  }finally{await browser.close();await app.close();await server.stop(true);rmSync(directory,{recursive:true,force:true});}
},15000);

test('conversation drafts stay separate across rooms and a new chat',async()=>{
  const {createRoom}=await import('../store.js');
  const directory=mkdtempSync(join(tmpdir(),'odwyn-scoped-drafts-'));let app;
  const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>app.fetch(req,srv)});
  app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:server.url.origin,codex:Object.assign(new EventEmitter(),{request:async()=>({account:null}),stop(){}}),browser:{close:async()=>{}}});
  const primary=app.runtime.state.agents[0];app.runtime.state.customization={...defaults};app.runtime.state.globalProvider.configured=true;
  app.runtime.state.agents.push({id:'peer',customization:{...defaults,name:'Peer'},provider:{...primary.provider}});
  const rooms=['North','South'].map(title=>createRoom(app.runtime.state,{title,memberIds:[primary.id,'peer']}));
  for(const room of rooms)room.messages.push({id:crypto.randomUUID(),role:'user',text:'Room history',agentId:primary.id,at:new Date().toISOString()});app.runtime.changed();
  const browser=await chromium.launch(),page=await newPageWithoutTutorials(browser,{httpCredentials:{username:'owner',password:'test-password-long-enough'},viewport:{width:390,height:844}});page.setDefaultTimeout(5000);
  const openRoom=async id=>{
    if(!await page.locator('#search-open').isVisible())await page.locator('#chat-workspace-open').click();
    await page.locator('#search-open').click();await page.locator('#search-dialog [data-conversation="'+id+'"]:visible').first().click();
  };
  try{
    await page.goto(server.url.href+'#chat/'+rooms[0].id);await page.locator('#prompt').fill('North draft');
    await page.locator('[data-message-actions]').first().click();await page.locator('[data-quote]').first().click();
    await page.locator('#file-input').setInputFiles({name:'north.txt',mimeType:'text/plain',buffer:Buffer.from('North only')});await page.locator('.attachment-chip').waitFor();
    await page.locator('#conversation-menu-open').click();await page.locator('#reply-agent').selectOption('peer');await page.keyboard.press('Escape');
    await openRoom(rooms[1].id);expect(await page.locator('#prompt').inputValue()).toBe('');expect(await page.locator('#quoted-message').isVisible()).toBe(false);expect(await page.locator('.attachment-chip').count()).toBe(0);expect(await page.locator('#reply-agent').inputValue()).toBe('all');
    await page.locator('#prompt').fill('South draft');await openRoom(rooms[0].id);expect(await page.locator('#prompt').inputValue()).toBe('North draft');expect(await page.locator('#quoted-message').textContent()).toContain('Room history');expect(await page.locator('.attachment-chip').count()).toBe(1);expect(await page.locator('#reply-agent').inputValue()).toBe('peer');
    if(!await page.locator('#new-chat').isVisible())await page.locator('#conversation-menu-open').click();await chatAction(page,'#new-chat');
    expect(await page.locator('#prompt').inputValue()).toBe('');await page.locator('#prompt').fill('New chat draft');
    await openRoom(rooms[1].id);expect(await page.locator('#prompt').inputValue()).toBe('South draft');
    await page.reload();expect(await page.locator('#prompt').inputValue()).toBe('South draft');
  }finally{await browser.close();await app.close();await server.stop(true);rmSync(directory,{recursive:true,force:true});}
},20000);

test('closing clients keeps accepted work running; reopening shows progress and restart requires review',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-remote-return-'));let app;
  const provider=()=>Object.assign(new EventEmitter(),{stop(){},request:async method=>method==='account/read'?{account:{type:'chatgpt'}}:method.startsWith('thread/')?{thread:{id:crypto.randomUUID()}}:{turn:{id:crypto.randomUUID()}}});
  const codex=provider(),server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>app.fetch(req,srv)});
  const make=driver=>createApp({directory,user:'owner',password:'test-password-long-enough',origin:server.url.origin,codex:driver,browser:{close:async()=>{}}});
  app=make(codex);app.runtime.state.customization={...defaults};app.runtime.state.globalProvider.configured=true;await app.runtime.refreshAccount();
  const browser=await chromium.launch(),options={httpCredentials:{username:'owner',password:'test-password-long-enough'}};let page;
  try{
    page=await newPageWithoutTutorials(browser,options);await page.goto(server.url.href+'#chat');await page.locator('#prompt').fill('Work on the remote server');await page.locator('#send-button').click();await page.locator('.working-row').waitFor();await app.runtime.drain();
    const job=app.runtime.state.jobs[0],id=job.id,conversation=job.conversationId;await page.close();
    expect(job.status).toBe('running');
    codex.emit('notification',{method:'item/agentMessage/delta',params:{threadId:job.threadId,turnId:job.turnId,itemId:'offline-result',delta:'Progress while every window was closed.'}});
    page=await newPageWithoutTutorials(browser,options);page.setDefaultTimeout(5000);await page.goto(server.url.href+'#chat/'+conversation);
    await page.locator('.message-assistant').filter({hasText:'Progress while every window was closed.'}).waitFor();expect(app.runtime.state.jobs).toHaveLength(1);
    job.pending={id:'return-question',type:'question',title:'Choose the next step',detail:'Review before continuing.'};job.status='waiting';app.runtime.changed();
    await page.locator('#owner-answer').waitFor();await page.reload();await page.locator('#owner-answer').waitFor();expect(app.runtime.state.jobs[0].id).toBe(id);
    job.pending=null;job.status='running';app.runtime.changed();await app.close();app=make(provider());
    await page.reload();await page.locator('#messages').waitFor();await page.waitForFunction(()=>document.querySelector('#chat-state').textContent==='Interrupted');
    expect(app.runtime.state.jobs[0].status).toBe('interrupted');expect(app.runtime.state.jobs).toHaveLength(1);
    await page.waitForTimeout(100);expect(app.runtime.state.jobs[0].status).toBe('interrupted');
  }finally{await browser.close();await app.close();await server.stop(true);rmSync(directory,{recursive:true,force:true});}
},20000);
