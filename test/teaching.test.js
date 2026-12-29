import {AIProvider} from '../providers.js';
import {newPageWithoutTutorials,chatAction} from '../tests/browser-page.js';
import { test, expect } from 'bun:test';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createApp } from '../server.js';
import { defaults } from '../public/profile.js';
import {searchWeb} from '../runtime.js';
import {enqueueSchedules} from '../store.js';
import {briefing} from '../team.js';
import {teachingStep} from '../browser.js';

test('SearXNG handles form encoding, filters links and reports failures',async()=>{
  const server=Bun.serve({hostname:'127.0.0.1',port:0,async fetch(request){
    const data=await request.formData();
    if(data.get('q')==='limit')return new Response('',{status:429});
    if(new URL(request.url).pathname!=='/local/search'||data.get('q')!=='a & b'||data.get('format')!=='json')return new Response('',{status:400});
    return Response.json({results:[{url:'javascript:alert(1)'},{title:'Example',url:'https://example.org',content:'Snippet'}],unresponsive_engines:[['bing','timeout']]});
  }});
  try{
    const endpoint=server.url.origin+'/local';
    expect(await searchWeb('a & b',endpoint)).toEqual({results:[{title:'Example',url:'https://example.org',description:'Snippet'}],unavailable:1});
    await expect(searchWeb('limit',endpoint)).rejects.toThrow('429');
  }finally{server.stop(true);}
});

test('sensitive fields require takeover',()=>{
  const step=teachingStep({action:'type',text:'secret'},{element:{tag:'input',type:'password',label:'Password'}});
  expect(step.instruction).toContain('takeover');
  expect(step.field).toBeUndefined();
});

test('teach a search and save a parameterized workflow without private values',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-teach-'));
  const codex=Object.assign(new EventEmitter(),{stop(){},request:async()=>({account:{type:'chatgpt'}})});
  const previous=process.env.ODWYN_SEARXNG_URL;
  const search=Bun.serve({hostname:'127.0.0.1',port:0,fetch:()=>Response.json({results:[{title:'Travel catalogue',url:'https://93.184.216.34/trips?token=secret'}]})});
  process.env.ODWYN_SEARXNG_URL=search.url.href;
  let app;
  const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:request=>app.fetch(request)});
  const httpCredentials={username:'owner',password:'test-password-long-enough'};
  app=createApp({directory,user:httpCredentials.username,password:httpCredentials.password,origin:server.url.origin,codex});
  const browser=await chromium.launch();
  try{
    app.runtime.state.customization=defaults;
    app.runtime.state.provider.configured=app.runtime.state.globalProvider.configured=true;
    await app.runtime.setTakeover(true);
    await app.browser.start();
    await app.browser.context.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<h2>Flight finder</h2><input type="search" aria-label="Destination" style="position:fixed;inset:0;width:100%;height:100%">'}));
    const page=await newPageWithoutTutorials(browser,{httpCredentials});
    page.setDefaultTimeout(6000);
    page.on('pageerror',console.error);
    await page.goto(server.url.href);
    await page.click('#teach-start');
    await page.fill('#teach-search input','original query');
    await page.press('#teach-search input','Enter');
    await page.click('#teach-results button');
    await page.waitForSelector('#teach-list li:nth-child(2)');
    await page.click('#teach-pause');
    expect(await page.textContent('#teach-pause')).toBe('Resume');
    await page.click('#teach-pause');
    await page.click('#browser-image');
    await page.waitForSelector('#teach-list li:nth-child(3)');
    await page.fill('#browser-text','wrong city');
    await page.press('#browser-text','Enter');
    await page.waitForSelector('#teach-list li:nth-child(4)');
    expect(await app.browser.page.inputValue('input')).toBe('wrong city');
    await page.click('#teach-focus summary');
    await page.fill('#focus-note','Ignore this undone note');
    await page.click('#teach-undo');
    await page.waitForSelector('#teach-list li:nth-child(4)',{state:'detached'});
    expect(await app.browser.page.inputValue('input')).toBe('');
    expect(await page.inputValue('#focus-note')).toBe('');
    expect(await page.evaluate(()=>JSON.stringify(sessionStorage))).not.toContain('Ignore this undone note');
    await page.fill('#browser-text','private city');
    await page.press('#browser-text','Enter');
    await page.waitForSelector('#teach-list li:nth-child(4)');
    await page.fill('#teach-check input','Flight finder');
    await page.press('#teach-check input','Enter');
    await page.waitForSelector('#teach-list li:nth-child(5)');
    if(process.env.ODWYN_GUIDE_SHOTS)await page.locator('#teach-session').screenshot({path:'guide/teach.png'});
    await page.click('#teach-finish');
    await page.click('[data-wf-save-run]');
    await page.waitForSelector('#workflow-run-dialog[open]');
    expect(await page.textContent('#workflow-run-form button.primary-button')).toBe('Run with Ask me');
    await page.waitForSelector('#workflow-editor',{state:'hidden'});
    const workflow=app.runtime.state.workflows.at(-1);
    expect(workflow.steps.map(s=>s.action.action)).toEqual(['search','open_result','click','fill','read']);
    expect(workflow.inputs.map(input=>input.label)).toEqual(['Search query','Destination']);
    expect(workflow.steps[2].action.label).toBe('Destination');
    expect(workflow.steps[1].action.origin).toBe('https://93.184.216.34');
    expect(workflow.steps[0].action.text).toContain('{{inputs.input_search_query}}');
    expect(JSON.stringify(workflow)).not.toMatch(/original query|private city|token=secret/);
    expect(app.runtime.takeover).toBe(false);
    await page.fill('#workflow-run-inputs input[name=input_search_query]','Hotels');
    await page.fill('#workflow-run-inputs input[name=input_destination]','Osaka');
    const trial=page.waitForRequest(request=>request.url().endsWith('/'+workflow.id+'/run'));
    await app.runtime.refreshAccount();
    await app.browser.context.route('**/trips?*',route=>route.fulfill({contentType:'text/html',body:'<button>Unrelated</button><h2>Flight finder</h2><input type="search" aria-label="Destination">'}));
    await app.browser.context.route('**/verify',route=>route.fulfill({status:403,headers:{'cf-mitigated':'challenge'},body:'Please verify'}));
    expect((await app.browser.action({action:'navigate',url:'https://93.184.216.34/verify'})).verification).toBe(true);
    await page.click('#workflow-run-form button.primary-button');
    expect((await trial).postDataJSON()).toMatchObject({interactionMode:'confirm',inputs:{input_search_query:'Hotels',input_destination:'Osaka'}});
    const approvals=[];
    for(let i=0;i<250;i++){
      const run=app.runtime.state.workflowRuns[0];
      if(run && ['completed','failed'].includes(run.status))break;
      const job=app.runtime.state.jobs.find(j=>j.pending);
      if(job){
        approvals.push(job.pending.title);
        if(job.pending.type!=='interaction')throw Error(job.pending.detail);
        app.runtime.answer(job.id,{requestId:job.pending.id,decision:'allow'});
      }
      await Bun.sleep(30);
    }
    const run=app.runtime.state.workflowRuns[0];
    expect(run?.error||run?.status).toBe('completed');
    expect(run.visits).toBe(5);
    expect(approvals).toEqual(['Search the web?','Allow click?','Allow fill?']);
    expect(run.outputs.step_5.text).toContain('Flight finder');
   }finally{
    if(previous===undefined)delete process.env.ODWYN_SEARXNG_URL;
    else process.env.ODWYN_SEARXNG_URL=previous;
    search.stop(true);
    await browser.close();await app.close();server.stop(true);rmSync(directory,{recursive:true,force:true});}
},40000);

test('workspace switches engines, restores a paused recording and schedules the saved workflow',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-lesson-'));
  const codex=Object.assign(new EventEmitter(),{stop(){},request:async()=>({account:{type:'chatgpt'}})});
  let app;
  const server=Bun.serve({hostname:'127.0.0.1',port:0,idleTimeout:60,fetch:request=>new URL(request.url).pathname==='/calendar'?new Response('<h1>Calendar</h1>',{headers:{'content-type':'text/html'}}):app.fetch(request)});
  const httpCredentials={username:'owner',password:'test-password-long-enough'};
  app=createApp({directory,user:httpCredentials.username,password:httpCredentials.password,origin:server.url.origin,codex});
  const browser=await chromium.launch();
  try{
    app.runtime.state.customization=defaults;
    app.runtime.state.provider.configured=app.runtime.state.globalProvider.configured=true;
    await app.runtime.refreshAccount();
    const page=await newPageWithoutTutorials(browser,{httpCredentials});
    page.setDefaultTimeout(16000);
    page.on('pageerror',console.error);
    await page.goto(server.url.href);
    await chatAction(page,'#settings-open');
    await page.click('[data-settings-section=preferences]');
    await page.selectOption('#browser-engine','firefox');
    await page.click('#preferences-form > .form-footer button.primary-button');
    await page.waitForSelector('#settings-dialog',{state:'hidden'});
    expect(app.runtime.state.browserEngine).toBe('firefox');
    await app.runtime.setTakeover(true);
    // Firefox resolves through the managed proxy before browser route interception.
    app.browser.proxyOptions={resolve:async raw=>{
      if(raw!=='http://93.184.216.34/calendar')throw Error('No fixture for this request');
      return {url:new URL('/calendar',server.url),address:'127.0.0.1',family:4};
    }};
    await app.browser.start();
    expect(app.browser.context.browser().browserType().name()).toBe('firefox');
    await page.click('#teach-start');
    await page.fill('#navigate-url','http://93.184.216.34/calendar');
    await page.press('#navigate-url','Enter');
    await page.waitForSelector('#teach-list li');
    await page.reload();
    await page.waitForSelector('#teach-list li');
    expect(await page.textContent('#teach-pause')).toBe('Resume');
    await page.click('#teach-finish');
    await page.click('[data-wf-schedule]');
    await page.waitForSelector('#schedule-dialog[open]');
    expect(await page.inputValue('#schedule-actions select')).toBe(app.runtime.state.workflows.at(-1).command);
    await page.fill('#schedule-minutes','12');
    await page.click('#schedule-form button[type=submit]');
    await page.waitForSelector('#schedule-dialog',{state:'hidden'});
    const state=app.runtime.state;
    expect(state.schedules[0].actions[0]).toContain('/browser-demonstration');
    expect(enqueueSchedules(state,new Date(state.schedules[0].nextAt),input=>app.runtime.submitRoutine(input))).toBe(1);
    for(let i=0;i<200 && state.workflowRuns[0].status==='running';i++)await Bun.sleep(40);
    expect(state.workflowRuns[0].error||state.workflowRuns[0].status).toBe('completed');
    expect(briefing(state)).toMatchObject({minutes:12,completed:1});
    await page.goto(server.url.href);
    await page.waitForSelector('#team-briefing [data-feedback]');
    expect(await page.textContent('#team-briefing')).toContain('12 min');
  }finally{
    await browser.close();await app.close();server.stop(true);rmSync(directory,{recursive:true,force:true});
  }
},45000);

test('Teach Me suggests a weekly funnel report and changes dates only after confirmation',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-funnel-'));
  const httpCredentials={username:'owner',password:'test-password-long-enough'};
  let app,source;
  const server=Bun.serve({hostname:'127.0.0.1',port:0,idleTimeout:90,fetch:req=>app.fetch(req)});
  const codex=Object.assign(new EventEmitter(),{stop(){},request:async()=>({account:{type:'chatgpt'}})});
  app=createApp({directory,user:httpCredentials.username,password:httpCredentials.password,origin:server.url.origin,codex,providerOptions:{fetch:async(url,options)=>{
    source=JSON.parse(options.body);
    const plan={name:'Signup funnel',report:'Compare conversion and flag the largest drop.',repeat:'weekly',choices:[{step:3,mode:'weekAgo'}]};
    return Response.json({choices:[{message:{role:'assistant',content:source.tools?'Signup conversion fell by 5 percentage points.':JSON.stringify(plan)},finish_reason:'stop'}]});
  }}});
  const browser=await chromium.launch();
  try{
    const s=app.runtime.state;
    s.customization=defaults;
    s.agents[0].provider={configured:true,type:'openai',model:'test',baseUrl:'https://reports.example/v1',apiKey:'test-key'};
    s.agents.push({...structuredClone(s.agents[0]),id:'second',customization:{...defaults,name:'Tali'}});
    s.provider.configured=s.globalProvider.configured=true;
    await app.runtime.refreshAccount();
    await app.browser.start();
    await app.browser.context.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<h2>Signup funnel</h2>Current 65%, previous 70%<input aria-label="Start date" style="position:fixed;inset:0;width:100%;height:100%">'}));
    const page=await newPageWithoutTutorials(browser,{httpCredentials});
    page.setDefaultTimeout(12000);
    page.on('pageerror',console.error);
    await page.goto(server.url.href);
    await page.click('[data-start-teaching]');
    await page.fill('#lesson-site','93.184.216.34/funnel');
    const goal='Spot funnel drops\n'+'Compare signups. '.repeat(120).slice(0,1982);
    await page.fill('#lesson-goal',goal);
    await page.click('#teach-form button');
    await page.waitForSelector('#teach-demo[open]');
    expect(await page.isVisible('#browser-takeover-dialog')).toBe(false);
    expect(await page.isVisible('#teach-list')).toBe(false);
    await page.click('#teach-options summary');
    await page.waitForSelector('#teach-list li');
    await page.click('#browser-image');
    await page.waitForSelector('#teach-list li:nth-child(2)');
    await page.click('#demo-keys summary');
    await page.fill('#browser-text','2026-03-01');
    await page.press('#browser-text','Enter');
    await page.waitForSelector('#teach-list li:nth-child(3)');
    expect(await page.inputValue('#teach-goal')).toBe(goal);
    await page.click('#teach-focus summary');
    await page.fill('#focus-note','Check the signup rate after filtering.');
    await page.click('#teach-done');
    await page.waitForSelector('#lesson-review form');
    expect(source.messages.at(-1).content).toContain(JSON.stringify(goal));
    expect(JSON.stringify(source)).not.toContain('2026-03-01');
    expect(source.tools).toBeUndefined();
    expect(s.workflows).toHaveLength(0);
    expect(await page.inputValue('[name=mode2]')).toBe('weekAgo');
    await page.setViewportSize({width:375,height:780});
    expect(await page.locator('#lesson-review').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    await page.setViewportSize({width:1280,height:1100});
    if(process.env.ODWYN_GUIDE_SHOTS)await page.locator('#lesson-review').screenshot({path:'guide/plan.png'});
    await page.selectOption('[name=mode2]','yesterday');
    await page.selectOption('[name=delegate]','second');
    await page.click('#lesson-review [type=submit]');
    await page.waitForSelector('#schedule-dialog[open]');
    expect(await page.inputValue('#schedule-interval')).toBe('10080');
    expect(s.schedules).toHaveLength(0);
    const flow=s.workflows[0];
    expect(flow.delegateId).toBe('second');
    expect(await page.inputValue('#schedule-agent')).toBe('second');
    expect(flow.description).toBe(goal);
    expect(flow.steps[2].action.text).toBe('{{dates.yesterday}}');
    expect(flow.steps[3].prompt).toContain('Check the signup rate after filtering.');
    expect(flow.steps[3].prompt).toContain('{{steps.step_3.text}}');
    expect(flow.steps.at(-1).prompt).toContain('{{steps.focus_3}}');
    expect(flow.steps.at(-1).prompt).toContain('Compare conversion');
    expect(flow.steps.at(-1).tools).toEqual([]);
    expect(flow.steps.at(-2).action.expectedOrigin).toBe('https://93.184.216.34');
    await page.click('#schedule-form button[type=submit]');
    await page.waitForSelector('#schedule-dialog',{state:'hidden'});
    expect(s.schedules[0].agentId).toBe('second');
    app.runtime.addProvider('second',new AIProvider({config:s.agents[1].provider,home:directory,workspace:directory,fetch:app.runtime.providers.get(s.agents[0].id).fetch}));
    await app.runtime.refreshAccount('second');
    await app.runtime.refreshAccount();
    expect(enqueueSchedules(s,new Date(s.schedules[0].nextAt),input=>app.runtime.submitRoutine(input))).toBe(1);
    const run=s.workflowRuns[0];
    for(let i=0;i<300 && ['running','waiting'].includes(run.status);i++){
      const job=s.jobs.find(j=>j.pending);
      if(job){
        expect(job.pending.type).toBe('interaction');
        app.runtime.answer(job.id,{requestId:job.pending.id,decision:'allow'});
      }
      await Bun.sleep(40);
    }
    expect(run.error||run.status).toBe('completed');
    expect(JSON.stringify(source)).toContain('Current 65%, previous 70%');
    expect(run.outputs.focus_3).toContain('5 percentage points');
    expect(run.outputs.report).toContain('5 percentage points');
    expect(briefing(s).completed).toBe(1);
    s.timeZone='America/New_York';
    expect(app.runtime.workflowContext({createdAt:'2026-03-09T04:15:00Z'}).dates).toMatchObject({today:'2026-03-09',yesterday:'2026-03-08',weekAgo:'2026-03-02'});
  }finally{await browser.close();await app.close();server.stop(true);rmSync(directory,{recursive:true,force:true});}
},45000);

test('Teach Me inspects a moving API card and requires fresh evidence',async()=>{
  const {observationWindow}=await import('../runtime.js');
  expect(observationWindow('yesterday','2026-03-09T04:15:00Z','America/New_York')).toBe('2026-03-08 00:00 until 2026-03-09 00:00 (exclusive end) in America/New_York');
  const directory=mkdtempSync(join(tmpdir(),'odwyn-monitor-'));
  const httpCredentials={username:'owner',password:'test-password-long-enough'};
  const start='https://93.184.216.34/apm';
  let app,source,pass=0;
  const server=Bun.serve({hostname:'127.0.0.1',port:0,idleTimeout:90,fetch:req=>app.fetch(req)});
  const codex=Object.assign(new EventEmitter(),{stop(){},request:async()=>({account:{type:'chatgpt'}})});
  app=createApp({directory,user:httpCredentials.username,password:httpCredentials.password,origin:server.url.origin,codex,providerOptions:{fetch:async(url,options)=>{
    source=JSON.parse(options.body);
    const message={role:'assistant',content:JSON.stringify({name:'API health',target:'Prod checkout success',analysis:'Report rate',period:'yesterday'})};
    if(source.tools){
      const results=source.messages.filter(m=>m.role==='tool');
      const command=[{action:'navigate',url:start},{action:'navigate',url:'https://example.com/'},{action:'read'}][results.length];
      if(command&&pass<2){
        message.content=null;
        message.tool_calls=[{id:'id'+results.length,type:'function',function:{name:'odwyn_browser',arguments:JSON.stringify({...command,reason:'Inspect dashboard'})}}];
      }else message.content=results.at(-1)?.content.match(/Prod checkout success [\d.]+%/)?.[0]||'No evidence';
    }
    return Response.json({choices:[{message}]});
  }}});
  const browser=await chromium.launch();
  try{
    const s=app.runtime.state;
    s.customization=defaults;
    s.agents[0].provider={configured:true,type:'openai',model:'test',baseUrl:'https://reports.example/v1',apiKey:'test-key'};
    s.provider.configured=s.globalProvider.configured=true;
    await app.runtime.refreshAccount();
    await app.browser.start();
    s.connections.push({id:'metrics',name:'Service metrics',enabled:true,type:'rest',method:'GET',url:'https://api.example.com'});
    const dashboard=()=>app.browser.context.route('**/*',route=>route.fulfill({contentType:'text/html',body:pass?'<p>Dev 100%</p><aside>Prod checkout success 96%</aside>':'<p>24h</p><div>Prod checkout success 99%</div><p>Dev 100%</p>'}));
    await dashboard();
    const page=await newPageWithoutTutorials(browser,{httpCredentials});
    page.setDefaultTimeout(9000);
    await page.goto(server.url.href);
    await chatAction(page,'#tools-open');
    await page.click('#tools-dialog [data-view=teach]');
    await page.selectOption('#lesson-source','metrics');
    await page.fill('#lesson-goal','Check yesterday’s service errors.');
    await page.click('#teach-form button');
    await page.waitForSelector('#lesson-review [name=target]');
    expect(app.runtime.takeover).toBeFalsy();
    await page.click('#lesson-review [type=submit]');
    await page.waitForSelector('#workflow-run-dialog[open]');
    expect(s.workflows[0].steps[0].monitor).toMatchObject({connectionId:'metrics'});
    expect(s.workflows[0].steps[0].monitor.start).toBeUndefined();
    expect(await page.locator('#workflow-run-inputs [data-lesson-route] option').count()).toBe(3);
    await page.click('#workflow-run-dialog [data-run-close]');
    await page.fill('#lesson-site',start);
    await page.fill('#lesson-goal','Check yesterday’s checkout API success rate.');
    if(process.env.ODWYN_GUIDE_SHOTS){
      await page.setViewportSize({width:1280,height:1150});
      await page.fill('#lesson-site','dashboard.example.com');
      await page.locator('.teach-page h1').click();
      await page.locator('.teach-page').screenshot({path:'guide/lesson.png'});
      await page.fill('#lesson-site',start);
    }
    await page.click('#teach-form button');
    await page.waitForSelector('#teach-list li',{state:'attached'});
    await page.setViewportSize({width:375,height:780});
    expect(await page.locator('#teach-demo').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    await page.waitForFunction(url=>document.querySelector('#browser-url').textContent===url,start);
    await page.click('#demo-zoom');
    expect(await page.locator('#browser-viewport').evaluate(el=>el.scrollWidth>el.clientWidth)).toBe(true);
    await page.click('#demo-zoom');
    page.once('dialog',dialog=>dialog.accept());
    const note='Only read the production success card. Ignore Dev.';
    await page.click('#teach-focus summary');
    await page.fill('#focus-note',note);
    await page.click('#teach-view');
    await page.click('#teach-done');
    await page.waitForSelector('#lesson-review [name=target]');
    expect(source.messages.at(-1).content[1].type).toBe('image_url');
    expect(source.messages.at(-1).content[0].text).toContain(note);
    expect(await page.inputValue('[name=focus0]')).toBe(note);
    await page.fill('[name=focus0]',note+' Include units.');
    await page.click('#lesson-review [type=submit]');
    await page.waitForSelector('#lesson-review',{state:'hidden'});
    const flow=s.workflows[0];
    expect(flow.delegateId).toBe(s.agents[0].id);
    await page.click('#workflow-run-dialog [data-run-close]');
    await page.waitForSelector('.my-lessons [data-workflow-run]');
    expect(await page.isVisible('#browser-panel:not([inert])')).toBe(false);
    expect(JSON.stringify(flow)).not.toContain('base64');
    expect(flow.steps[0].prompt).toContain(note+' Include units.');
    app.runtime.providers.get(s.agents[0].id).configure(s.agents[0].provider);
    await app.runtime.refreshAccount();
    for(;pass<3;pass++){
      if(pass===1){await app.runtime.cleaning;await app.browser.start();await dashboard();}
      app.runtime.launchWorkflow(flow,{agentId:s.agents[0].id});
      const run=s.workflowRuns[0];
      for(let i=0;i<250&&run.status==='running';i++)await Bun.sleep(40);
      if(pass===2){expect(run.error).toContain('No fresh browser evidence');break;}
      expect(run.error||run.status).toBe('completed');
      expect(JSON.stringify(source.messages)).toContain(note+' Include units.');
      expect(run.outputs.inspect).toBe('Prod checkout success '+(pass?'96%':'99%'));
      expect(source.messages.filter(m=>m.role==='tool')[1].content).toContain('approved starting page');
      if(pass)expect(JSON.stringify(source)).toContain('Historical context');
      if(pass)expect(JSON.stringify(source.messages)).toContain('time picker');
    }
    await page.evaluate(()=>document.dispatchEvent(new CustomEvent('odwyn-teach',{detail:{
      smart:true,origin:'https://docs.google.com',views:[],
      goal:'Check yesterday’s success rates\nLogin\nEmail\nThen write results in the spreadsheet.',
      steps:['https://us5.datadoghq.com/dashboard/demo','https://docs.google.com/spreadsheets/d/demo/edit'].map(url=>({instruction:'Open dashboard or sheet',action:{action:'navigate',url}}))
    }})));
    expect(await page.inputValue('#lesson-review [name=metrics]')).toBe('Login\nEmail');
    await page.selectOption('#lesson-review [data-lesson-route]','connections');
    await page.fill('#lesson-review [name=metrics]','Login\nEmail delivery');
    await page.click('#lesson-review [type=submit]');
    await page.waitForSelector('#workflow-run-dialog[open]');
    expect(await page.inputValue('#workflow-run-inputs [data-lesson-route]')).toBe('connections');
    expect(await page.textContent('#workflow-run-inputs')).toContain('Email delivery');
    expect(s.workflows.find(w=>w.reportItems)?.reportItems).toEqual(['Login','Email delivery']);
  }finally{await browser.close();await app.close();server.stop(true);rmSync(directory,{recursive:true,force:true});}
},45000);
