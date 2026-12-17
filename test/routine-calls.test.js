import {newPageWithoutTutorials} from '../tests/browser-page.js';
import { test, expect } from 'bun:test';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createApp } from '../server.js';
import { defaults } from '../public/profile.js';
import { createJob, enqueueSchedules } from '../store.js';

test('routines select agents and execute skill or workflow calls with inputs',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-routine-calls-'));let app;
  const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>app.fetch(req,srv)});
  const provider=Object.assign(new EventEmitter(),{request:async()=>({account:null}),stop(){}});
  app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:server.url.origin,codex:provider,browser:{close:async()=>{}}});
  const state=app.runtime.state,first=state.agents[0];
  state.customization={...defaults,name:'Oddy'};state.globalProvider.configured=true;first.provider.configured=true;
  state.agents.push({id:'rei',customization:{...defaults,name:'Rei'},provider:{...first.provider,configured:false}});
  state.skills=[{id:'skill',name:'Review code',command:'review-code',description:'Review code.',instructions:'Check code carefully.'}];
  state.skills.push({id:'summarize',name:'Summarize',command:'summarize',description:'Write a summary.',instructions:'Summarize the findings.'});
  state.workflows=[{id:'workflow',name:'PR Review',command:'pr-review',inputs:[{name:'url',label:'PR URL',required:true},{name:'focus',label:'Focus',default:'Frontend'}],steps:[{id:'review',type:'agent',name:'Review',prompt:'Review {{inputs.url}} for {{inputs.focus}}',tools:[],skills:[]}],start:'review',maxSteps:10}];app.runtime.changed();
  const browser=await chromium.launch(),context=await browser.newContext({httpCredentials:{username:'owner',password:'test-password-long-enough'}}),page=await newPageWithoutTutorials(context),errors=[];
  page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(10000);
  const step=page.locator('.schedule-action').first(), save=page.locator('#schedule-form button[type=submit]');
  try {
    await page.goto(server.url.href+'#routines');await page.getByRole('button',{name:'New routine',exact:true}).click();
    expect(await page.locator('#schedule-agent option').count()).toBe(2);
    await page.locator('#schedule-agent').selectOption('rei');await step.locator('select').selectOption('review-code');await step.locator('textarea').fill('Check security');
    expect(await page.locator('#schedule-custom-repeat').isVisible()).toBe(false);
    await page.locator('#schedule-interval').selectOption('custom');
    expect(await page.locator('#schedule-custom-repeat').isVisible()).toBe(true);
    for (const [unit,min,max] of [['1','15','525600'],['60','1','8760'],['1440','1','365'],['10080','1','52']]) {
      await page.locator('#schedule-repeat-unit').selectOption(unit);
      for (const value of [String(Number(min)-1),String(Number(max)+1),'1.5']) {
        await page.locator('#schedule-repeat-count').fill(value);
        expect(await page.locator('#schedule-repeat-count').evaluate(el=>el.checkValidity())).toBe(false);
      }
      for (const value of [min,max]) {
        await page.locator('#schedule-repeat-count').fill(value);
        expect(await page.locator('#schedule-repeat-count').evaluate(el=>el.checkValidity())).toBe(true);
      }
    }
    await page.locator('#schedule-repeat-unit').selectOption('1');await page.locator('#schedule-repeat-count').fill('14');
    await save.click();expect(state.schedules.length).toBe(0);
    await page.locator('#schedule-repeat-count').fill('45');
    await save.click();await page.waitForFunction(()=>location.hash==='#routines' && document.querySelector('#agent-name').textContent==='Rei' && !document.querySelector('#schedule-dialog').open);
    expect(state.schedules[0].agentId).toBe('rei');expect(state.schedules[0].prompt).toBe('/review-code Check security');
    expect(state.schedules[0].intervalMinutes).toBe(45);expect(state.schedules[0].interactionMode).toBe('confirm');
    expect(await page.locator('.routine-frequency').textContent()).toBe('EVERY 45 MINUTES');
    await page.getByRole('button',{name:'New routine',exact:true}).click();await step.locator('select').selectOption('pr-review');
    await page.locator('#schedule-interval').selectOption('custom');await page.locator('#schedule-repeat-count').fill('1');await page.locator('#schedule-interval').selectOption('0');
    expect(await page.locator('#schedule-custom-repeat').isVisible()).toBe(false);
    expect(await page.locator('#schedule-repeat-count').isDisabled()).toBe(true);
    expect(await step.locator('.schedule-task-field').isVisible()).toBe(false);
    expect(await step.locator('.schedule-inputs [name=focus]').inputValue()).toBe('Frontend');
    await save.click();expect(state.schedules.length).toBe(1);
    await page.locator('#schedule-interval').selectOption('custom');await page.locator('#schedule-repeat-unit').selectOption('60');await page.locator('#schedule-repeat-count').fill('2');
    await step.locator('.schedule-inputs [name=url]').fill('https://example.com/pr/1');await save.click();await page.waitForFunction(()=>!document.querySelector('#schedule-dialog').open);
    expect(state.schedules[0].prompt).toBe('/pr-review {"url":"https://example.com/pr/1","focus":"Frontend"}');
    expect(state.schedules[0].intervalMinutes).toBe(120);
    const workflowSchedule=state.schedules[0], skillSchedule=state.schedules[1];
    await page.locator(`[data-schedule-edit="${workflowSchedule.id}"]`).click();
    expect(await step.locator('select').inputValue()).toBe('pr-review');
    expect(await step.locator('.schedule-inputs [name=url]').inputValue()).toBe('https://example.com/pr/1');
    expect(await page.locator('#schedule-repeat-count').inputValue()).toBe('120');
    await step.locator('.schedule-inputs [name=focus]').fill('Security');
    await save.click();await page.waitForFunction(()=>!document.querySelector('#schedule-dialog').open);
    expect(state.schedules).toHaveLength(2);expect(workflowSchedule.prompt).toContain('Security');
    delete skillSchedule.actions; delete skillSchedule.title;
    app.runtime.changed();
    await page.reload();
    await page.locator(`[data-schedule-edit="${skillSchedule.id}"]`).click();
    expect(await step.locator('select').inputValue()).toBe('review-code');
    expect(await step.locator('textarea').inputValue()).toBe('Check security');
    await step.locator('textarea').fill('Check privacy');
    await save.click();await page.waitForFunction(()=>!document.querySelector('#schedule-dialog').open);
    expect(skillSchedule.prompt).toBe('/review-code Check privacy');

    expect(()=>app.runtime.schedule({agentId:'rei',prompt:'/missing',at:new Date(Date.now()+3600000).toISOString()})).toThrow('Unknown command');
    state.schedules.forEach(s=>s.nextAt='2020-01-01T00:00:00Z');
    enqueueSchedules(state,new Date(),input=>app.runtime.submitRoutine(input));
    const skillJob=state.jobs.find(j=>j.scheduleId===state.schedules[1].id),workflowJob=state.jobs.find(j=>j.scheduleId===state.schedules[0].id);
    expect(skillJob.agentId).toBe('rei');expect(skillJob.prompt).toContain('Check code carefully.');expect(skillJob.prompt).toContain('Check privacy');
    expect(workflowJob.agentId).toBe('rei');expect(workflowJob.prompt).toContain('https://example.com/pr/1');expect(state.workflowRuns[0].inputs.focus).toBe('Security');
    createJob(state,{agentId:'rei',prompt:'Unscheduled task'});
    skillJob.status='completed';
    state.conversations.find(c=>c.id===skillJob.conversationId).messages.push({id:'routine-result',role:'assistant',text:'Scheduled check complete.',at:new Date().toISOString(),jobId:skillJob.id,agentId:'rei'});
    app.runtime.changed();
    await page.waitForFunction(()=>document.querySelectorAll('.run-row').length===2);
    expect(await page.locator('.run-list').textContent()).not.toContain('Unscheduled task');
    await page.getByRole('button',{name:/In motion/}).click();
    await page.waitForFunction(()=>document.querySelectorAll('.run-row').length===1);
    await page.getByRole('button',{name:/All runs/}).click();
    await page.waitForFunction(()=>document.querySelectorAll('.run-row').length===2);
    await page.locator(`.run-list [data-conversation="${skillJob.conversationId}"]`).last().click();
    await page.waitForFunction(()=>location.hash.startsWith('#chat/'));
    expect(page.url()).toContain(skillJob.conversationId);
    await page.locator('#view').getByText('Scheduled check complete.').waitFor();

    await page.setViewportSize({width:390,height:760});
    await page.goto(server.url.href+'#routines');
    await page.reload();
    await page.getByRole('button',{name:'New routine',exact:true}).click();
    await page.getByLabel('Routine title (optional)').fill('Daily review');
    await page.getByLabel('Tool approvals').selectOption('allow');
    const rows=page.locator('.schedule-action'), add=page.getByRole('button',{name:'Add action',exact:true});
    await rows.nth(0).locator('textarea').fill('Collect findings');
    await add.click();
    await rows.nth(1).locator('select').selectOption('review-code');
    await rows.nth(1).locator('textarea').fill('Check results');
    await add.click();
    await rows.nth(2).locator('textarea').fill('List follow-ups');
    await add.click();
    await rows.nth(3).locator('select').selectOption('summarize');
    await rows.nth(3).getByRole('button',{name:'Move up'}).click();
    await add.click();
    await rows.nth(4).getByRole('button',{name:'Remove'}).click();
    await save.click();
    await page.locator('.routine-row h2').filter({hasText:'Daily review'}).waitFor();
    const mixed=state.schedules.find(schedule=>schedule.title==='Daily review');
    expect(mixed).toMatchObject({
      interactionMode:'allow',
      intervalMinutes:1440,
      actions:['Collect findings','/review-code Check results','/summarize','List follow-ups']
    });
    await page.reload();
    await page.locator(`[data-schedule-edit="${mixed.id}"]`).click();
    expect(await page.getByLabel('Tool approvals').inputValue()).toBe('allow');
    expect(await rows.nth(2).locator('select').inputValue()).toBe('summarize');
    expect(await rows.nth(3).locator('textarea').inputValue()).toBe('List follow-ups');
    await page.getByLabel('Routine title (optional)').fill('Daily results');
    await save.click();
    await page.locator('.routine-row h2').filter({hasText:'Daily results'}).waitFor();

    mixed.nextAt='2020-01-01T00:00:00Z';
    expect(enqueueSchedules(state,new Date(),input=>app.runtime.submitRoutine(input))).toBe(1);
    const mixedJobs=state.jobs.filter(job=>job.scheduleId===mixed.id).reverse();
    expect(mixedJobs).toHaveLength(4);
    expect(mixedJobs.map(job=>job.skill?.command || job.prompt)).toEqual(['Collect findings','review-code','summarize','List follow-ups']);
    expect(mixedJobs.every(job=>job.interactionMode==='allow' && job.scheduleTitle==='Daily results')).toBe(true);
    expect(new Set(mixedJobs.map(job=>job.conversationId)).size).toBe(1);
    const run=state.conversations.find(chat=>chat.id===mixedJobs[0].conversationId);
    expect(run.title).toBe('Daily results');
    expect(run.messages.map(message=>message.text)).toEqual(mixed.actions);
    mixed.nextAt='2020-01-01T00:00:00Z';
    expect(enqueueSchedules(state,new Date(),input=>app.runtime.submitRoutine(input))).toBe(0);
    mixed.nextAt=new Date(Date.now()+3_600_000).toISOString();
    await app.runtime.cancel(mixedJobs[0].id);
    expect(mixedJobs.every(job=>job.status==='cancelled')).toBe(true);
    const at=new Date(Date.now()+3_600_000).toISOString();
    expect(()=>app.runtime.schedule({actions:['/pr-review','Other task'],at})).toThrow('Schedule a workflow on its own');
    const deletedSkill=app.runtime.schedule({actions:['Prepare notes','/summarize'],at});
    state.skills.pop();
    deletedSkill.nextAt='2020-01-01T00:00:00Z';
    expect(enqueueSchedules(state,new Date(),input=>app.runtime.submitRoutine(input))).toBe(1);
    expect(deletedSkill).toMatchObject({enabled:false,error:expect.stringContaining('Unknown command')});
    expect(state.jobs.some(job=>job.scheduleId===deletedSkill.id)).toBe(false);
    expect(errors).toEqual([]);
  } finally {await browser.close();server.stop(true);await app.close();rmSync(directory,{recursive:true,force:true});}
},20000);
