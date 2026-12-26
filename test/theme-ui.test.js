import {test,expect} from 'bun:test';
import {newPageWithoutTutorials} from '../tests/browser-page.js';
import {chromium} from 'playwright';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {EventEmitter} from 'node:events';
import {createApp} from '../server.js';
import {defaults} from "../public/profile.js";

test('Theme Studio previews, rolls back and persists scoped settings',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-theme-'));
  const codex=new EventEmitter();codex.request=async()=>({account:null});codex.stop=()=>{};
  const options={directory,user:'owner',password:'test-password-long-enough',providerOptions:{codex}};
  let app;const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>app.fetch(req,srv)});
  app=createApp({...options,origin:server.url.origin});
  const state=app.runtime.state;state.globalProvider.configured=true;state.agents[0].provider.configured=true;state.customization=state.agents[0].customization={...defaults,name:"Studio"};app.runtime.changed();
  const browser=await chromium.launch(),context=await browser.newContext({httpCredentials:{username:options.user,password:options.password}}),page=await newPageWithoutTutorials(context),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(4000);
  const open=async()=>{
    await page.locator('#workspace-home:not([disabled])').waitFor();
    await page.click('#settings-open');
    await page.click('.theme-presets input[value=custom]');
  };
  const read=()=>page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--paper').trim());
  const click=name=>page.click('#theme-studio [data-action="'+name+'"]');
  try{
    await page.goto(server.url.href);
    await page.locator('#workspace-home:not([disabled])').waitFor();
    await page.click('#settings-open');
    expect(await page.locator('#settings-palette-choices').isVisible()).toBe(false);
    expect(await page.locator('.theme-presets input').count()).toBe(13);
    if(process.env.THEME_SCREENSHOT)await page.screenshot({path:process.env.THEME_SCREENSHOT});
    const before=await read();
    await page.check('.theme-presets input[value=Sage]');
    await page.waitForFunction(()=>getComputedStyle(document.documentElement).getPropertyValue('--paper').trim()==='#edf2e7');
    page.once('dialog',async dialog=>{expect(dialog.message()).toContain('Discard unsaved settings');await dialog.accept();});
    await page.getByRole('button',{name:'Close settings',exact:true}).click();
    await page.waitForFunction(value=>getComputedStyle(document.documentElement).getPropertyValue('--paper').trim()===value,before);
    expect(await read()).toBe(before);
    await page.click('#settings-open');
    await page.click('.theme-presets input[value=custom]');
    const base=await read();
    await click('Rose');expect(await read()).toBe(base);
    await click('Cancel');expect(await read()).toBe(base);
    await page.click('.theme-presets input[value=custom]');
    await page.selectOption('#ts-scope','Application');
    await page.selectOption('#ts-mode','Dark');await page.selectOption('#ts-glass','Liquid glass');await click('Midnight');
    await click('Save');
    expect(await read()).toBe('#0a1024');
    const alpha=await page.locator('#settings-dialog').evaluate(node=>{const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');canvas.width=canvas.height=1;ctx.fillStyle=getComputedStyle(node).backgroundColor;ctx.fillRect(0,0,1,1);return ctx.getImageData(0,0,1,1).data[3];});
    expect(alpha).toBeLessThan(255);expect(alpha).toBeGreaterThan(190);
    await page.reload();await open();
    expect(await read()).toBe('#0a1024');
    await page.selectOption('#ts-mode','Light');await click('Forest');
    await page.locator('#theme-studio details').last().locator('summary').click();
    await click('Minimal');await click('Save');
    await page.reload();await open();
    expect(await read()).toBe('#e4efe9');
    await page.keyboard.press('Escape');
    await page.selectOption('#icon-style','studio');
    await page.waitForSelector('#workspace-navigation .dock-dimensional [stop-color^="var("]',{state:'attached'});
    const shade=await page.locator('#workspace-navigation .dock-dimensional [stop-color="var(--dock-icon-accent)"]').first().evaluate(node=>getComputedStyle(node).stopColor);
    expect(shade).toBe('rgb(35, 100, 68)');
    await page.click('.theme-presets input[value=custom]');
    expect(await page.locator('html').getAttribute('data-reduce-motion')).toBe('true');
    await page.locator('#theme-studio [data-action=Cancel]').hover();await page.mouse.down();
    expect(await page.locator('#theme-studio [data-action=Cancel]').evaluate(node=>[getComputedStyle(node).transform,getComputedStyle(node).scale])).toEqual(['none','none']);
    await page.mouse.move(0,0);await page.mouse.up();
    page.once('dialog',dialog=>dialog.accept());await click('Inherit');
    expect(await read()).toBe('#0a1024');
    await click('Cancel');
    const otherSide=await page.evaluate(()=>{
      const db=JSON.parse(localStorage.getItem('odwyn-studio-v1'));
      return db.saved.find(row=>row.id===db.use.find(row=>row.scope==='Application').id).theme.light.paper;
    });
    await page.check('.theme-presets input[value=Sage]');
    expect(await read()).toBe('#20291d');
    await page.click('#preferences-form > .form-footer .primary-button');
    await page.locator('#settings-dialog').waitFor({state:'hidden'});
    await page.waitForURL(url=>!url.hash||url.hash==='#home');
    await page.reload();await page.locator('.home').waitFor();
    expect(await read()).toBe('#20291d');
    expect(await page.evaluate(()=>{
      const db=JSON.parse(localStorage.getItem('odwyn-studio-v1'));
      return db.saved.find(row=>row.id===db.use.find(row=>row.scope==='workspace/default').id).theme.light.paper;
    })).toBe(otherSide);
    const fallback=await newPageWithoutTutorials(context);
    await fallback.addInitScript(()=>{
      const supports=CSS.supports.bind(CSS);
      CSS.supports=(...args)=>['backdrop-filter','-webkit-backdrop-filter'].includes(args[0])?false:supports(...args);
    });
    await fallback.goto(server.url.href);await fallback.locator('#workspace-home:not([disabled])').waitFor();
    expect(await fallback.locator(':root').evaluate(node=>node.style.getPropertyValue('--ui-opacity'))).toBe('100');
    await fallback.click('#settings-open');
    expect(await fallback.locator('#settings-dialog').evaluate(node=>{const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');canvas.width=canvas.height=1;ctx.fillStyle=getComputedStyle(node).backgroundColor;ctx.fillRect(0,0,1,1);return ctx.getImageData(0,0,1,1).data[3];})).toBe(255);
    await fallback.close();
    await page.evaluate(()=>localStorage.setItem('odwyn-studio-v1','{broken'));
    await page.reload();await page.locator('.home').waitFor();
    await page.click('#settings-open');
    await page.click('.theme-presets input[value=custom]');
    await page.locator('#theme-studio[open]').waitFor();
    await click('Cancel');
    expect(errors).toEqual([]);
  }finally{await browser.close();server.stop(true);await app.close();rmSync(directory,{recursive:true,force:true});}
},40000);

test('legacy agent palettes and explicit Studio agent themes keep their precedence',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-theme-agent-'));
  const codex=Object.assign(new EventEmitter(),{request:async()=>({account:null}),stop(){}});
  let app;const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>app.fetch(req,srv)});
  app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:server.url.origin,providerOptions:{codex}});
  const state=app.runtime.state;state.globalProvider.configured=true;state.agents[0].provider.configured=true;state.customization=state.agents[0].customization={...defaults,name:'Fixture',overrideWorkspace:true,palette:'harbor'};
  const firstId=state.agents[0].id,second=structuredClone(state.agents[0]);second.id='theme-second';second.customization={...defaults,name:'Second'};state.agents.push(second);app.runtime.providers.set(second.id,app.runtime.providers.get(firstId));app.runtime.changed();
  const browser=await chromium.launch(),page=await newPageWithoutTutorials(browser,{httpCredentials:{username:'owner',password:'test-password-long-enough'}});
  try{
    await page.goto(server.url.href);await page.locator('#workspace-home:not([disabled])').waitFor();
    for(const name of ['Forest','Sage']){
      await page.click('#settings-open');await page.check(`.theme-presets input[value=${name}]`);
      await page.click('#preferences-form > .form-footer .primary-button');await page.locator('#settings-dialog').waitFor({state:'hidden'});
    }
    const colors=await page.evaluate(async()=>{
      const {syncTheme}=await import('/theme.js');const {palettes,contrast}=await import('/profile.js');
      const root=document.documentElement,read=()=>root.style.getPropertyValue('--paper');
      const appearance={palette:'paper',motion:'system'},legacy={overrideWorkspace:true,palette:'harbor'};
      syncTheme('first',appearance,legacy);const first=read();
      const ink=root.style.getPropertyValue('--ink'),reading=root.style.getPropertyValue('--reading'),composer=root.style.getPropertyValue('--composer-surface');
      const readingContrast=contrast(ink,reading),legacySurface=palettes.harbor.vars.surface;
      syncTheme('first',appearance,{overrideWorkspace:true,palette:'fern'});const changed=read();
      syncTheme('second',appearance,{overrideWorkspace:false,palette:'paper'});const second=read();
      syncTheme('first',appearance,legacy);const restored=read();
      return {first,changed,second,restored,harbor:palettes.harbor.vars.paper,fern:palettes.fern.vars.paper,reading,readingContrast,composer,legacySurface};
    });
    expect(colors.first).toBe(colors.harbor);expect(colors.changed).toBe(colors.fern);expect(colors.restored).toBe(colors.harbor);expect(colors.second).toBe('#edf2e7');
    expect(colors.reading).toBe(colors.legacySurface);expect(colors.readingContrast).toBeGreaterThanOrEqual(4.5);expect(colors.composer).toContain(colors.legacySurface);
    await page.reload();await page.locator('.home').waitFor();
    for(const [id,paper] of [[firstId,colors.harbor],['theme-second','#edf2e7'],[firstId,colors.harbor]]){
      await page.locator(`.home .home-agent[data-agent="${id}"]`).click();await page.locator('.library-actions [data-new-chat]').click();
      await page.locator('#composer-area').waitFor();await page.waitForFunction(expected=>document.documentElement.style.getPropertyValue('--paper')===expected,paper);
      await page.locator('#chat-back').click();await page.locator('.home').waitFor();
    }
    await page.evaluate(()=>{const db=JSON.parse(localStorage.getItem('odwyn-studio-v1'));db.use.push({scope:'agent/workspace/default/first',id:db.saved[1].id});localStorage.setItem('odwyn-studio-v1',JSON.stringify(db));});
    await page.reload();await page.locator('#workspace-home:not([disabled])').waitFor();
    const explicit=await page.evaluate(async()=>{const {syncTheme}=await import('/theme.js');syncTheme('first',{palette:'paper',motion:'system'},{overrideWorkspace:true,palette:'harbor'});return document.documentElement.style.getPropertyValue('--paper');});
    expect(explicit).toBe('#e4efe9');
  }finally{await browser.close();server.stop(true);await app.close();rmSync(directory,{recursive:true,force:true});}
},40000);
