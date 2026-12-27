import {inbox} from '../state-view.js';
import {test,expect} from 'bun:test';
import {teamDecision,guidance,briefing,suggestRepair} from '../team.js';
import {newPageWithoutTutorials} from '../tests/browser-page.js';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {EventEmitter} from 'node:events';
import {createApp} from '../server.js';
import {defaults} from '../public/profile.js';

test('owner reviews repeated corrections, scopes them to one routine, and can forget them',()=>{
  const job={id:'a',status:'completed',agentId:'m',scheduleId:'coffee'};
  const state={agents:[{id:'m'}],jobs:[job,{...job,id:'b'}],schedules:[{id:'coffee',agentId:'m'}],workflowRuns:[]};
  for(const jobId of ['a','b','a'])teamDecision(state,{action:'feedback',text:'List prices first.',jobId,routine:true});
  expect(briefing(state).lessons[0].count).toBe(2);
  expect(guidance(state,job)).toBe('');
  const {id}=state.lessons[0];
  teamDecision(state,{action:'approve',status:'pending',id});
  expect(guidance(state,job)).toContain('List prices first.');
  expect(guidance(state,{...job,scheduleId:'other'})).toBe('');
  expect(()=>teamDecision(state,{action:'approve',status:'pending',id})).toThrow();
  teamDecision(state,{action:'remove',status:'approved',id});
  expect(guidance(state,job)).toBe('');
});

test('a repair never changes the current run and a stale proposal cannot overwrite newer work',()=>{
  const step={id:'click',name:'Click Find',action:{action:'click',label:'Find',origin:'https://example.org'}};
  const workflow={id:'w',updatedAt:'before',name:'Prices',steps:[step]};
  const job={id:'j',agentId:'m',workflowStep:step,workflowRunId:'r'};
  const state={workflowRuns:[{id:'r',workflow}],workflows:[structuredClone(workflow)]};
  suggestRepair(state,job,'Search');
  const {id}=state.lessons[0];
  expect(state.workflows[0].steps[0].action.label).toBe('Find');
  teamDecision(state,{id,status:'pending',action:'approve'});
  expect(step.action.label).toBe('Find');
  expect(state.workflows[0].steps[0].action.label).toBe('Search');
  teamDecision(state,{id,status:'approved',action:'undo'});
  expect(state.workflows[0].steps[0].action.label).toBe('Find');
  state.workflows[0].updatedAt='before';
  suggestRepair(state,job,'Go');
  state.workflows[0].updatedAt='after';
  expect(()=>teamDecision(state,{id:state.lessons[0].id,status:'pending',action:'approve'})).toThrow('changed');
});

test('estimates count each completed routine once and exclude failed or old work',()=>{
  const job={agentId:'m',scheduleId:'s',conversationId:'c',status:'completed',savedMinutes:15,endedAt:new Date().toISOString()};
  const state={agents:[{id:'m'}],jobs:[job,job,{...job,conversationId:'x',status:'failed'},{...job,conversationId:'y',endedAt:'2020-01-01'}],schedules:[{id:'s'}],workflowRuns:[]};
  const b=briefing(state);
  expect([b.completed,b.failed,b.minutes]).toEqual([1,1,15]);
  teamDecision(state,{action:'read',through:b.through});
  expect(briefing(state).results).toHaveLength(0);
});

test('Home shows results, collects a suggestion, approves and forgets it, and starts teaching',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-team-'));
  const httpCredentials={username:'test',password:'test-password-long-enough'};
  let app;
  const server=Bun.serve({hostname:'127.0.0.1',port:0,idleTimeout:60,fetch:req=>app.fetch(req)});
  const codex=Object.assign(new EventEmitter(),{request:async()=>({account:{type:'chatgpt'}}),stop(){}});
  app=createApp({directory,user:httpCredentials.username,password:httpCredentials.password,origin:server.url.origin,codex});
  const browser=await chromium.launch();
  try{
    const s=app.runtime.state;
    s.customization=s.agents[0].customization={...defaults,name:'Oliver'};
    s.provider.configured=s.globalProvider.configured=true;
    await app.runtime.refreshAccount();
    const agentId=s.agents[0].id,now=new Date().toISOString();
    const routine=app.runtime.schedule({title:'Weekend train fares',prompt:'Check train fares',goal:'Flag trips below $40',savedMinutes:25,at:new Date(Date.now()+86400000).toISOString(),intervalMinutes:1440});
    const job={id:'fare',conversationId:'fares',agentId,prompt:'Check fares',scheduleId:routine.id,status:'completed',createdAt:now,endedAt:now,files:[],events:[],savedMinutes:25};
    s.jobs.unshift(job);
    s.conversations.unshift({id:'fares',agentId,title:routine.title,createdAt:now,messages:[{id:'answer',role:'assistant',agentId,jobId:'fare',text:'The 9:15 train is $32. The next cheapest departure is $45.',at:now}]});
    app.runtime.changed();
    const page=await newPageWithoutTutorials(browser,{httpCredentials,viewport:{width:1350,height:940}});
    page.setDefaultTimeout(12000);
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(server.url.href);
    await page.waitForSelector('[data-feedback]');
    expect(await page.textContent('#team-briefing')).toContain('25 min');
    await page.click('[data-feedback]');
    await page.fill('#feedback-note','Show the cheapest fare first and include the return time.');
    await page.click('#feedback-form .primary-button');
    await page.waitForSelector('[data-decision=approve]');
    if(process.env.ODWYN_GUIDE_SHOTS)await page.locator('#team-briefing').screenshot({path:'guide/briefing.png'});
    expect(guidance(s,job)).not.toContain('cheapest');
    await page.click('[data-decision=approve]');
    await page.waitForSelector('[data-decision=approve]',{state:'detached'});
    expect(guidance(s,job)).toContain('cheapest');
    await page.click('#team-briefing summary');
    await page.click('[data-decision=remove]');
    await page.waitForSelector('[data-decision=remove]',{state:'detached'});
    expect(guidance(s,job)).not.toContain('cheapest');
    await page.setViewportSize({width:375,height:800});
    expect(await page.locator('#team-briefing').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    await page.click('[data-inbox-open]');
    await page.selectOption('#inbox-filter','reports');
    await page.waitForSelector('[data-inbox-read="fare"]');
    expect(await page.textContent('#inbox-items')).toContain('The 9:15 train');
    expect(await page.locator('#inbox').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    await page.click('[data-inbox-read="fare"]');
    await page.waitForSelector('[data-inbox-read="fare"][data-read=false]');
    expect(job.inboxRead).toBe(true);
    await page.selectOption('#inbox-filter','unread');
    await page.getByText('No updates here yet.').waitFor();
    await page.selectOption('#inbox-filter','reports');
    await page.click('[data-inbox-read="fare"]');
    await page.waitForSelector('[data-inbox-read="fare"][data-read=true]');
    await page.click('#inbox form button');
    await page.click('[data-start-teaching]');
    await page.waitForSelector('#teach-session');
    expect(await page.textContent('#teach-count')).toContain('Recording');
    expect(errors).toEqual([]);
  }finally{await browser.close();await app.close();server.stop(true);rmSync(directory,{recursive:true,force:true});}
},45000);

test('marking a batch read preserves newer results and keeps tied times together',()=>{
  const now=Date.now();
  const jobs=Array.from({length:12},(_,i)=>({agentId:'m',scheduleId:'s',conversationId:String(i),status:'completed',endedAt:new Date(now-(i===1?2:i)).toISOString()}));
  const state={agents:[{id:'m'}],jobs,schedules:[{id:'s'}],workflowRuns:[]};
  const first=briefing(state,now);
  expect(first.results.length).toBe(11);
  teamDecision(state,{action:'read',through:first.through});
  expect(briefing(state,now).results.map(r=>r.conversationId)).toEqual(['0']);
});

test('Inbox groups scheduled steps, separates agent replies and keeps open questions actionable',()=>{
  const task={agentId:'a',conversationId:'c',createdAt:'2026-01-01',status:'completed'};
  const jobs=[{...task,id:'question',scheduleId:'s',pending:{title:'Approve?'},status:'waiting'},{...task,id:'step',scheduleId:'s'},
    {...task,id:'reply',conversationId:'d',agentId:'b'}];
  const store={state:{jobs,conversations:[{id:'c'},{id:'d'}],workflowRuns:[]},db:{query:()=>({get:()=>({preview:'Reply'})})}};
  expect(inbox(store,'',null,0).items.map(i=>i.id)).toEqual(['question','reply']);
  expect(inbox(store,'messages','b',0).total).toBe(1);
  expect(inbox(store,'attention',null,0).items[0].preview).toBe('Approve?');
  expect(()=>teamDecision(store.state,{action:'inbox',jobId:'question',read:true})).toThrow();
  Object.assign(jobs[0],{pending:null,status:'completed'});
  expect(inbox(store,'reports',null,0).total).toBe(1);
  expect(inbox(store,'reports',null,20).items).toHaveLength(0);
});
