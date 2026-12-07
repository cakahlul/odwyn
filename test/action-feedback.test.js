import {test,expect} from 'bun:test';
import {EventEmitter} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {createApp} from '../server.js';
import {defaults} from '../public/profile.js';
import {newPageWithoutTutorials,chatAction} from '../tests/browser-page.js';

test('slow Stop, settings, provider and delete actions acknowledge clicks and preserve failed drafts',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-action-feedback-'));let app,releaseStop;
  const stopGate=new Promise(resolve=>{releaseStop=resolve;});let interrupts=0;
  const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>app.fetch(req,srv)});
  const codex=Object.assign(new EventEmitter(),{stop(){},request:async method=>{
    if(method==='turn/interrupt'){interrupts++;await stopGate;return {};}
    return method==='account/read'?{account:{type:'chatgpt'}}:method.startsWith('thread/')?{thread:{id:'feedback-thread'}}:{turn:{id:'feedback-turn'}};
  }});
  app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:server.url.origin,codex,browser:{close:async()=>{}}});
  app.runtime.state.customization={...defaults};app.runtime.state.globalProvider.configured=true;await app.runtime.refreshAccount();
  const job=app.runtime.submit({prompt:'Keep my request visible'});await app.runtime.drain();
  const browser=await chromium.launch(),page=await newPageWithoutTutorials(browser,{httpCredentials:{username:'owner',password:'test-password-long-enough'}});
  page.setDefaultTimeout(5000);const releases=[releaseStop],errors=[];page.on('pageerror',error=>errors.push(error.message));
  async function hold(pattern,status,json){
    let release;const gate=new Promise(resolve=>{release=resolve;});releases.push(release);let calls=0;
    await page.route(pattern,async route=>{calls++;await gate;if(status)await route.fulfill({status,json});else await route.continue();});
    return {release,calls:()=>calls};
  }
  try{
    await page.goto(server.url.href+'#chat/'+job.conversationId);
    await page.locator('[data-cancel]').click();
    await page.waitForFunction(()=>document.querySelector('[data-cancel]')?.disabled&&document.querySelector('[data-cancel]').textContent==='Stopping…');
    await page.getByText('Stopping…',{exact:true}).first().waitFor();
    await page.evaluate(()=>document.querySelector('[data-cancel]').click());
    expect(interrupts).toBe(1);expect(await page.locator('#request-status').textContent()).toContain('Stopping…');
    releaseStop();await page.waitForFunction(()=>!document.querySelector('[data-cancel]'));

    await chatAction(page,'#settings-open');await page.locator('[data-settings-section=preferences]').click();
    await page.locator('#preferences').fill('Keep this draft if saving fails');
    const save=await hold('**/api/preferences',400,{error:'Save failed. Try again.'});
    await page.locator('#preferences-form > .form-footer button.primary-button').click();
    expect(await page.locator('#preferences-form > .form-footer button.primary-button').textContent()).toBe('Saving…');
    expect(await page.locator('#preferences-form').getAttribute('aria-busy')).toBe('true');
    await page.evaluate(()=>document.querySelector('#preferences-form').dispatchEvent(new Event('submit',{cancelable:true,bubbles:true})));
    expect(save.calls()).toBe(1);
    save.release();await page.getByText('Save failed. Try again.',{exact:true}).waitFor();
    expect(await page.locator('#preferences').inputValue()).toBe('Keep this draft if saving fails');
    expect(await page.locator('#settings-dialog').evaluate(node=>node.open)).toBe(true);

    await page.locator('[data-settings-section=provider]').click();
    const provider=await hold('**/api/account/refresh?*',200,{ok:true});
    await page.clock.install();
    await page.locator('#connect-account').click();
    expect(await page.locator('#connect-account').isDisabled()).toBe(true);
    expect(await page.locator('#connect-account').textContent()).toBe('Checking…');
    expect(await page.locator('#request-status').textContent()).toContain('Checking provider connection…');
    await page.evaluate(async()=>{const {api}=await import('/ui.js');window.duplicateConnection=api('/api/account/refresh?scope=global',{});});
    expect(provider.calls()).toBe(1);
    await page.clock.fastForward(6001);
    expect(await page.locator('#request-status small').textContent()).toBe('Still working. Please wait.');
    for(const width of [320,1440]){await page.setViewportSize({width,height:900});expect(await page.locator('#request-status').evaluate(node=>{const box=node.getBoundingClientRect();return box.left>=0&&box.right<=innerWidth;})).toBe(true);if(width===320){await page.locator('#connect-account').scrollIntoViewIfNeeded();expect(await page.locator('#connect-account').evaluate(node=>node.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);expect(await page.locator('#account-description').evaluate(node=>node.clientWidth)).toBeGreaterThan(100);await page.screenshot({path:join(tmpdir(),'odwyn-action-feedback.png')});}}
    provider.release();await page.waitForFunction(()=>!document.querySelector('#connect-account').disabled);
    await page.locator('#settings-dialog').evaluate(node=>node.close());

    await page.locator('#rename-conversation').evaluate(node=>node.click());
    const plan=await hold('**/api/conversations/*/deletion');
    await page.locator('#delete-conversation').click();
    expect(await page.locator('#delete-conversation').textContent()).toContain('Checking…');
    const deletion=await hold('**/api/conversations/'+job.conversationId);
    page.once('dialog',dialog=>dialog.accept());plan.release();
    await page.waitForFunction(()=>document.querySelector('#delete-conversation').textContent.includes('Deleting…'));
    expect(await page.locator('#delete-conversation').isDisabled()).toBe(true);
    expect(await page.locator('#request-status').textContent()).toContain('Deleting…');
    deletion.release();await page.waitForFunction(()=>!document.querySelector('#rename-dialog').open);
    await page.waitForFunction(()=>!document.querySelector('#request-status').matches(':popover-open'));
    expect(errors).toEqual([]);
  }finally{for(const release of releases)release();await browser.close();await app.close();await server.stop(true);rmSync(directory,{recursive:true,force:true});}
},25000);
