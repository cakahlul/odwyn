import {newPageWithoutTutorials,chatAction} from '../tests/browser-page.js';
import {test,expect} from 'bun:test';
import {EventEmitter} from 'node:events';
import {mkdtempSync,rmSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {chromium} from 'playwright';
import {createApp} from '../server.js';
import {defaults} from '../public/profile.js';

test('Home prioritizes work across agents, updates live, preserves drafts and respects chat links',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-home-'));let app;
  const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>app.fetch(req,srv)});
  app=createApp({directory,origin:server.url.origin,user:'owner',password:'test-password-long-enough',codex:Object.assign(new EventEmitter(),{request:async()=>({account:null}),stop(){}}),browser:{close:async()=>{}}});
  app.runtime.state.customization={...defaults};app.runtime.state.globalProvider.configured=true;app.runtime.state.agents[0].provider.configured=true;
  const first=app.runtime.state.agents[0].id,second='second-agent',at=new Date().toISOString();
  app.runtime.state.agents.push({id:second,customization:{...defaults,name:'Rei'},provider:{...app.runtime.state.provider,configured:false}});
  const conversation=(id,title,agentId=first)=>({id,title,agentId,createdAt:at,messages:[]});
  const job=(id,conversationId,status,agentId=first)=>({id,conversationId,status,agentId,prompt:'Task',createdAt:at,events:[],files:[]});
  app.runtime.state.conversations=[conversation('waiting','Review weekend plans',second),conversation('running','Compare desk prices'),conversation('ready','Trip itinerary'),conversation('recent','A previous conversation')];
  app.runtime.state.conversations[2].messages.push({id:'result',jobId:'ready-job',role:'assistant',text:'The itinerary is ready.',agentId:first,at});
  app.runtime.state.jobs=[{...job('waiting-job','waiting','waiting',second),pending:{id:'question',type:'question',title:'Which dates work for you?',detail:'Choose travel dates.'}},job('running-job','running','running'),job('ready-job','ready','completed')];
  app.runtime.state.jobs.unshift(job('queued-job','waiting','queued',second));
  app.runtime.changed();
  const browser=await chromium.launch(),page=await newPageWithoutTutorials(browser,{httpCredentials:{username:'owner',password:'test-password-long-enough'},viewport:{width:1440,height:1000}});
  page.setDefaultTimeout(5000);const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const artifacts=join(import.meta.dir,'../artifacts');mkdirSync(artifacts,{recursive:true});
  try {
    await page.goto(server.url.href);await page.locator('.home').waitFor();
    expect(await page.evaluate(async()=>{
      const {plainPreview}=await import('/views.js');
      return plainPreview('## Field guide\n| Stop | Look for |\n| :--- | ---: |\n| Estuary | **Herons** |\n1. [Read more](https://example.invalid)');
    })).toBe('Field guide Stop Look for Estuary Herons Read more');
    expect(await page.evaluate(async()=>{
      const {plainPreview}=await import('/views.js');
      return plainPreview('```javascript\nconst value = 1;\n```');
    })).toBe('const value = 1;');
    expect(await page.locator('#page-title').textContent()).toBe('Home');expect(await page.locator('#composer-area').isVisible()).toBe(false);
    expect(await page.locator('.conversation-controls').isVisible()).toBe(false);
    expect(await page.locator(':root').getAttribute('data-navigation')).toBe('sidebar');
    expect(await page.locator('.home .home-agent').count()).toBe(2);
    expect(await page.locator(`.home .home-agent[data-agent="${first}"]`).textContent()).toContain('Working');
    expect(await page.locator(`.home .home-agent[data-agent="${second}"]`).textContent()).toContain('Needs you');
    await page.emulateMedia({reducedMotion:'reduce'});
    expect(await page.locator('.home .home-agent[data-status=running] .home-agent-avatar').evaluate(node=>getComputedStyle(node).animationName)).toBe('none');
    await page.emulateMedia({reducedMotion:'no-preference'});
    expect(await page.locator('.home-section h2').allTextContents()).toEqual(['Recent conversations & rooms']);
    expect(await page.textContent('.home-latest')).toContain('The itinerary is ready.');
    expect(await page.inputValue('#recent-limit')).toBe('5');
    await page.selectOption('#recent-limit','15');
    await page.waitForFunction(()=>document.querySelector('#recent-limit option[selected]').value==='15');
    expect(app.runtime.state.recentLimit).toBe(15);
    await page.reload();
    await page.waitForSelector('#recent-limit');
    expect(await page.inputValue('#recent-limit')).toBe('15');
    expect(await page.textContent('.home-latest')).toContain('Which dates work for you?');
    expect(await page.textContent('.home-latest')).toContain('In progress');
    expect(await page.locator('.home [data-conversation="waiting"]').count()).toBe(1);
    await page.locator('.home [data-conversation="waiting"]').click();await page.locator('.approval-card').waitFor();
    expect(await page.locator('#agent-name').textContent()).toBe('Rei');
    await page.waitForFunction(()=>!document.querySelector('#agent-workspace').inert);
    await page.locator('#prompt').fill('Keep these details for the trip');
    expect(await page.locator('#prompt').inputValue()).toBe('Keep these details for the trip');
    await chatAction(page,'.workspace-dock [data-view=home]');await page.locator('.home').waitFor();
    expect(await page.locator('#prompt').inputValue()).toBe('Keep these details for the trip');
    expect(await page.locator('.home-actions .primary-button').textContent()).toBe('Continue your draft');
    await page.getByRole('button',{name:'Continue your draft',exact:true}).click();await page.locator('.approval-card').waitFor();
    expect(await page.locator('#prompt').inputValue()).toBe('Keep these details for the trip');expect(page.url()).toContain('#chat/waiting');
    await page.locator('#prompt').fill('');await chatAction(page,'.workspace-dock [data-view=home]');
    await page.locator('.home [data-conversation="ready"]').focus();
    app.runtime.state.jobs.find(item=>item.id==='waiting-job').pending.title='What is your budget?';app.runtime.changed();
    await page.locator('.home').filter({hasText:'What is your budget?'}).waitFor();
    expect(await page.locator('.home [data-conversation="ready"]').evaluate(node=>document.activeElement===node)).toBe(true);
    await page.locator('.home .home-agent').first().focus();
    app.runtime.state.jobs.find(item=>item.id==='waiting-job').pending.title='Choose departure time';app.runtime.changed();
    await page.locator('.home').filter({hasText:'Choose departure time'}).waitFor();
    expect(await page.locator('.home .home-agent').first().evaluate(node=>node===document.activeElement)).toBe(true);
    await page.locator('#view').evaluate(node=>node.scrollTop=0);
    await page.screenshot({path:join(artifacts,'home-desktop.png')});
    for(const width of [320,768,1024,1440]) {
      await page.setViewportSize({width,height:1000});
      if(width===320) await page.waitForFunction(()=>document.documentElement.classList.contains('sidebar-collapsed'));
      if(width===1440) expect(await page.locator('#sidebar-collapse').getAttribute('aria-expanded')).toBe('true');
      await page.waitForFunction(()=>innerWidth>760 || !document.querySelector('#search-dialog').open);
      expect(await page.locator('.home').evaluate(node=>node.getBoundingClientRect().right<=innerWidth && node.scrollWidth<=node.clientWidth)).toBe(true);
      if(width===320) {
        expect(await page.locator('#view').evaluate(node=>node.getBoundingClientRect().left)).toBe(0);
        expect(await page.locator('.workspace-dock').evaluate(node=>node.getBoundingClientRect().bottom)).toBe(1000);
        await page.locator('#conversation-menu-open').click();
        for(const id of ['search-open','new-room-top','browser-toggle']) expect(await page.locator('#'+id).isVisible()).toBe(true);
        await page.keyboard.press('Escape');
        expect(await page.locator('#conversation-menu-open').evaluate(node=>node===document.activeElement)).toBe(true);
        await page.locator('#view').evaluate(node=>node.scrollTop=0);
        await page.screenshot({path:join(artifacts,'home-mobile.png')});
      }
    }
    await page.locator('.home').getByRole('button',{name:'Find a conversation',exact:true}).click();await page.locator('#search-dialog[open]').getByRole('heading',{name:'Conversations',exact:true}).waitFor();await page.keyboard.press('Escape');
    await page.locator('.home [data-conversation="ready"]').click();await page.locator('.message-assistant').waitFor();
    expect(await page.locator('.message-assistant').textContent()).toContain('The itinerary is ready.');
    await page.reload();await page.locator('.message-assistant').waitFor();expect(await page.locator('.home').count()).toBe(0);
    await page.goto(server.url.href);await page.locator('.home').waitFor();
    await chatAction(page,'#agents-open');await page.locator(`[data-select-agent="${first}"]`).click();await page.locator('#agent-history-latest').click();await page.locator('#composer-area').waitFor();
    expect(await page.locator('.home').count()).toBe(0);
    await chatAction(page,'.workspace-dock [data-view=home]');await page.locator('.home').waitFor();
    await page.locator('.home').getByRole('button',{name:'New chat',exact:true}).click();await page.locator('.welcome').waitFor();expect(await page.locator('#prompt').isVisible()).toBe(true);
    app.runtime.state.conversations.push(...Array.from({length:21},(_,i)=>({...conversation('old-'+i,'Old '+i),createdAt:'2020-01-01T00:00:00Z'})));
    app.runtime.state.conversations.unshift({...conversation('room-recent','Design review'),kind:'room',memberIds:[first,second],createdAt:new Date().toISOString()});
    app.runtime.changed();
    await page.goto(server.url.href);
    await page.waitForSelector('.home-recent [data-conversation="room-recent"]');
    for(const limit of [15,20,10,5]){
      await page.selectOption('#recent-limit',String(limit));
      await page.waitForFunction(n=>document.querySelectorAll('.home-recent .home-item').length===n,limit);
      expect(await page.locator('.home-recent .home-item').first().textContent()).toContain('Design review');
    }
    app.runtime.state.jobs=[];app.runtime.state.conversations=[];app.runtime.changed();
    await page.goto(server.url.href);await page.getByRole('heading',{name:'Home',exact:true}).waitFor();
    expect(await page.locator('.home-section').count()).toBe(0);
    expect(await page.locator('.home .home-agent').first().textContent()).toContain('Connect provider');
    await page.locator('.home .home-agent').first().click();await page.locator('.library-actions [data-new-chat]').click();await page.locator('.welcome').waitFor();
    expect(await page.locator('#prompt').evaluate(node=>node===document.activeElement)).toBe(true);
    await page.screenshot({path:join(artifacts,'redesign-chat.png')});
    await chatAction(page,'.workspace-dock [data-view=home]');await page.locator('.home').waitFor();
    await page.evaluate(()=>localStorage.setItem('odwyn-agent','minimized'));await page.reload();await page.locator('.home').waitFor();
    expect(await page.locator('.workspace-dock [data-view=home]').isDisabled()).toBe(false);
    await page.locator('.home').getByRole('button',{name:'New chat',exact:true}).click();await page.locator('.welcome').waitFor();
    expect(errors).toEqual([]);
  } finally {await browser.close();await app.close();await server.stop(true);rmSync(directory,{recursive:true,force:true});}
},25_000);
