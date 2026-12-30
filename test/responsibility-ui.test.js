import {guidance,teamDecision,inboxRows} from '../team.js';
import {replyChannel,validateReplyApps} from '../public/replies.js';
import {newPageWithoutTutorials} from '../tests/browser-page.js';
import {test,expect} from 'bun:test';
import {EventEmitter} from 'node:events';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {createApp} from '../server.js';
import {validateConnection} from '../connections.js';
import {validateWorkflow} from '../workflows.js';
import {defaults} from '../public/profile.js';

class Provider extends EventEmitter{child={};async request(method,params){return method==='account/read'?{account:{type:'chatgpt'}}:method.startsWith('thread/')?{thread:{id:params.threadId||randomUUID()}}:{turn:{id:randomUUID()}};}stop(){}respond(){}reject(){}}

test('assign responsibility from home',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'odwyn-responsibility-')),password='test-workflow-password';let app,browser;
 const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(request,srv)=>app.fetch(request,srv)});
 try{
  app=createApp({directory,user:'owner',password,origin:server.url.origin,codex:new Provider(),browser:{close:async()=>{}}});
  const runtime=app.runtime,state=runtime.state,first=state.agents[0];state.customization=first.customization={...defaults,name:'Lead'};first.provider.configured=true;state.globalProvider.configured=true;
  const peer={...structuredClone(first),id:randomUUID(),customization:{...defaults,name:'Engineer'}};state.agents.push(peer);runtime.addProvider(peer.id,new Provider());
  const conn=validateConnection({name:'Support',type:'rest',url:'https://support.example.org/open'});
  state.connections.push(conn);
  const wf=validateWorkflow({name:'Check stock',command:'stock',steps:[{id:'stock',type:'agent',prompt:'Check stock levels.'}]},state);
  state.workflows.push(wf);
  browser=await chromium.launch();const context=await browser.newContext({httpCredentials:{username:'owner',password}}),page=await newPageWithoutTutorials(context),errors=[];page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(7000);
  await page.goto(server.url.href+'#home');
  await page.click('#team-briefing [data-responsibility]');
  expect(await page.isVisible('#assignment-delete')).toBe(false);
  expect(await page.inputValue('#responsibility-mode')).toBe('task');
  expect(await page.inputValue('#responsibility-task')).toBe('');
  expect(await page.isVisible('#responsibility-apps')).toBe(false);
  await page.fill('#responsibility-task','Check pending support requests and draft replies.');
  await page.click('#assignment-sources > summary');
  await page.check('#assignment-connections input');
  await page.selectOption('#responsibility-workflow',wf.id);
  await page.fill('#assignment-sites','https://support.example.org/open');
  await page.selectOption('#responsibility-mode','approve');
  await page.fill('#responsibility-apps','https://support.example.org/tickets/');
  await page.click('#assignment-notifications > summary');
  await page.click('#assignment-team > summary');
  await page.selectOption('#responsibility-notify','all');
  await page.check('#responsibility-team input:visible');
  await page.click('#schedule-form button[type=submit]');
  await page.waitForURL('**/#routines');
  expect(state.schedules[0].collaboratorIds).toEqual([peer.id]);
  const schedule=state.schedules[0];
  expect(schedule.replyApps).toEqual(['https://support.example.org/tickets/']);
  expect(schedule.sites).toEqual(['https://support.example.org/open']);
  expect(schedule.notify).toBe('all');
  expect(schedule.connectionIds).toEqual([conn.id]);
  await page.click('[data-schedule-edit="'+schedule.id+'"]');
  expect(await page.inputValue('#responsibility-workflow')).toBe(wf.id);
  expect(await page.isChecked('#assignment-connections input')).toBe(true);
  expect(await page.inputValue('#assignment-sites')).toBe('https://support.example.org/open');
  expect(await page.inputValue('#responsibility-mode')).toBe('approve');
  await page.keyboard.press('Escape');
  const job=runtime.submitRoutine({...schedule,scheduleId:schedule.id});
  const conversation=runtime.conversation(job);
  function complete(source,text){
    conversation.messages.push({id:randomUUID(),at:new Date().toISOString(),jobId:source.id,agentId:source.agentId,role:'assistant',text});
    source.status='completed';
    runtime.advanceWorkflow(source,'completed');
  }
  complete(job,'Checked');
  complete(state.jobs[0],'{"workflowInputs":null}');
  const owner=state.jobs[0],item={title:'Status',threadUrl:'https://support.example.org/tickets/abc',recipient:'alex@example.org',latestMessage:'Ready?',draft:'Yes! 🙂',commitment:'Share results',source:'Alex thread',dueAt:new Date(Date.now()+60000).toISOString()};
  runtime.recordReviewRead(owner,item.threadUrl,item.latestMessage);
  complete(owner,JSON.stringify({items:[item,{...item,threadUrl:'https://mail.google.com.example.org/#inbox/abc'}]}));
  runtime.changed();
  expect(schedule.commitments).toHaveLength(1);
  expect([...inboxRows(state)][0].kind).toBe('attention');
  await page.goto(server.url.href+'?review=1#home');
  await page.locator('[data-finish-commitment]').waitFor();
  await page.click('[data-inbox-open]');
  await page.getByText(/Unread · Urgent/).waitFor();
  await page.keyboard.press('Escape');
  await page.click('[data-finish-commitment]');
  await page.locator('[data-finish-commitment]').waitFor({state:'detached'});
  expect(schedule.commitments[0].done).toBe(true);
  const request={action:'send',selected:['0'],messageId:conversation.messages.at(-1).id,...item};
  expect(()=>runtime.respondToResult(owner.id,{...request,recipient:'other@example.org'})).toThrow();
  expect(()=>runtime.respondToResult(owner.id,{...request,selected:['1']})).toThrow();
  await page.goto(server.url.href+'?review=2#chat/'+conversation.id);
  const approve=page.getByRole('button',{name:'Approve and send'});
  await page.locator('textarea[name=draft]').fill('Yes, checked today.');
  expect(await approve.count()).toBe(1);
  page.once('dialog',dialog=>dialog.accept());
  const result=page.waitForResponse(r=>r.url().endsWith('/respond'));
  await approve.click();
  expect((await result).status()).toBe(201);
  const lesson=state.lessons.find(l=>l.text==='Avoid emoji in support.example.org replies.');
  expect(lesson).toMatchObject({status:'pending',agentId:first.id,scheduleId:schedule.id});
  expect(guidance(state,owner)).not.toContain(lesson.text);
  teamDecision(state,{action:'approve',id:lesson.id,status:'pending'});
  expect(guidance(state,owner)).toContain(lesson.text);
  expect(guidance(state,job)).not.toContain(lesson.text);
  const reply=state.jobs[0];
  expect(runtime.workflowRun(reply).inputs.task).toEqual({threadUrl:item.threadUrl,recipient:item.recipient,latestMessage:item.latestMessage,draft:'Yes, checked today.'});
  expect(reply.workflowStep.tools).toEqual(['browser','ask']);
  reply.status='interrupted';
  expect(()=>runtime.retry(reply.id)).toThrow(/delivery/);
  expect(()=>runtime.respondToResult(owner.id,request)).toThrow(/open item/);
  const revised=runtime.respondToResult(owner.id,{...request,action:'revise',selected:['1'],answer:'Check first'});
  expect(revised.workflowStep.briefing).toBe(true);
  expect(runtime.workflowRun(revised).inputs.task.notes).toBe('Check first');
  await page.setViewportSize({width:402,height:760});
  await page.goto(server.url.href+'?review=3#home');
  await page.click('[data-room-disclosure="team-growth"] > summary');
  await page.click('[data-schedule-edit="'+schedule.id+'"]');
  page.once('dialog',dialog=>dialog.dismiss());
  await page.click('#assignment-delete');
  expect(state.schedules).toContain(schedule);
  page.once('dialog',dialog=>dialog.accept());
  await page.click('#assignment-delete');
  await page.locator('#schedule-dialog').waitFor({state:'hidden'});
  expect(state.schedules).toHaveLength(0);
  expect(state.jobs).toContain(owner);
  expect(errors).toEqual([]);
 }finally{await browser?.close();server.stop(true);await app?.close();rmSync(directory,{recursive:true,force:true});}
},30000);

test('reply destinations require direct Google threads and the latest message',()=>{
  const item={threadUrl:'https://chat.google.com/space/AAAA123/thread',recipient:'Team',latestMessage:'Ready?',draft:'Yes! 🙂',commitment:'Share results',source:'Alex thread',dueAt:new Date(Date.now()+60000).toISOString()};
  expect(replyChannel(item)).toBe('Google Chat');
  expect(replyChannel({...item,threadUrl:'https://mail.google.com/mail/u/0/#inbox/abc'})).toBe('Gmail');
  expect(replyChannel({...item,threadUrl:'https://mail.google.com/chat/u/0/#dm/AAA'})).toBe('Google Chat');
  expect(replyChannel({...item,latestMessage:''})).toBeUndefined();
  expect(replyChannel({...item,threadUrl:'https://chat.google.com/space/../settings'})).toBeUndefined();
});

test('only owner-selected app paths can offer browser replies',()=>{
  const apps=validateReplyApps(['https://help.example.org/tickets/']);
  const item={recipient:'Team',latestMessage:'Ready?',draft:'Yes.',threadUrl:apps[0]+'42'};
  expect(replyChannel(item,apps)).toBe('help.example.org');
  expect(replyChannel(item,[])).toBeUndefined();
  for(const path of ['../admin','%2e%2e/admin','42?redirect=external','42\\admin','']){
    expect(replyChannel({...item,threadUrl:apps[0]+path},apps)).toBeUndefined();
  }
  for(const link of ['https://help.example.org/settings/42','https://help.example.org.test/tickets/42','https://chat.google.com/dm/42']){
    expect(replyChannel({...item,threadUrl:link},apps)).toBeUndefined();
  }
  for(const link of ['http://example.org/','https://user@example.org/','https://localhost/','https://127.0.0.1/','https://example.org/path']){
    expect(()=>validateReplyApps([link])).toThrow();
  }
});
