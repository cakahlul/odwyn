import { test, expect } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { browserActionRisk } from '../security.js';
import { Browser } from '../browser.js';

test('login popups wait for delayed navigation, return to their opener, and preserve background selection', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'odwyn-browser-popup-'));
  const browser = new Browser({directory});
  try {
    await browser.action({action:'read'});
    const unrelated = browser.page;
    await unrelated.setContent('<h1>Unrelated tab</h1>');
    const title = unrelated.title.bind(unrelated);
    let backgroundTitleReads = 0;
    unrelated.title = () => { backgroundTitleReads++; return new Promise(() => {}); };
    const opener = await browser.context.newPage();
    await browser.context.route('https://login.example.test/**', route => route.fulfill({contentType:'text/html',body:'<title>Sign in</title><h1>Login ready</h1><button onclick="window.close()">Finish login</button>'}));
    await opener.setContent(`<h1>Report</h1><button onclick="const login=window.open('about:blank','login');setTimeout(()=>login.location='https://login.example.test/',150)">Login</button>`);
    await browser.action({action:'read'});
    const opened = opener.waitForEvent('popup');
    const result = await browser.action({action:'click',ref:'0'});
    const popup = await opened;
    expect(result.url).toBe('https://login.example.test/');
    expect(result.text).toContain('Login ready');
    expect(backgroundTitleReads).toBe(0);
    unrelated.title = title;
    expect(browser.page).toBe(popup);
    const closed = await browser.action({action:'click',ref:result.elements.find(el=>el.tag==='button').ref});
    expect(browser.page).toBe(opener);
    expect(closed.text).toContain('Report');
    expect(unrelated.isClosed()).toBe(false);

    const backgroundOpened = opener.waitForEvent('popup');
    await opener.evaluate(() => window.open('about:blank', 'background'));
    const background = await backgroundOpened;
    await browser.action({action:'tab',index:0});
    await background.close();
    expect(browser.page).toBe(unrelated);
  } finally { await browser.close(); rmSync(directory,{recursive:true,force:true}); }
}, 15_000);

test('blank popups report pending navigation instead of returning empty results', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'odwyn-browser-blank-popup-'));
  const browser = new Browser({directory});
  try {
    await browser.action({action:'read'});
    await browser.page.setContent(`<button onclick="window.open('about:blank','login')">Login</button>`);
    await browser.action({action:'read'});
    const snapshot = await browser.action({action:'click',ref:'0'});
    expect(snapshot.loading).toBe(true);
    expect(snapshot.text).toContain('Popup is waiting');
    expect((await browser.frame()).loading).toBe(true);
    const closed = await browser.action({action:'close_tab'});
    expect(closed.text).toContain('Login');
  } finally { await browser.close(); rmSync(directory,{recursive:true,force:true}); }
}, 15_000);

test('stalled page reads time out or stop, close the context, and release queued work', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'odwyn-browser-stall-'));
  const browser = new Browser({directory});
  try {
    for (const stop of [false, true]) {
      await browser.action({action:'read'});
      const context = browser.context, page = browser.page;
      let started;
      const ready = new Promise(resolve => { started = resolve; });
      const evaluate = page.evaluate.bind(page);
      page.evaluate = () => { started(); return evaluate(() => new Promise(() => {})); };
      const read = browser.serial(() => browser.snapshot(), stop ? 5000 : 100);
      const outcome = read.catch(error => error);
      await ready;
      const next = browser.action({action:'read'});
      if (stop) await browser.interrupt();
      expect((await outcome).message).toContain(stop ? 'interrupted' : 'timed out');
      expect(page.isClosed()).toBe(true);
      expect((await next).url).toBe('about:blank');
      expect(browser.context).not.toBe(context);
    }
  } finally { await browser.close(); rmSync(directory, {recursive:true, force:true}); }
}, 15_000);

test('interrupted startup cannot execute a late browser action', async () => {
  const browser = new Browser({directory:tmpdir()});
  let release, entered, reads = 0;
  const ready = new Promise(resolve => { entered = resolve; });
  browser.start = () => { entered(); return new Promise(resolve => { release = resolve; }); };
  browser.page = {isClosed:()=>false};
  browser.snapshot = async () => { reads++; return {}; };
  const action = browser.action({action:'read'});
  const outcome = action.catch(error => error);
  await ready;
  await browser.interrupt();
  expect((await outcome).message).toContain('interrupted');
  release();
  await Bun.sleep(0);
  expect(reads).toBe(0);
  await browser.close();
});

test('browser reset closes all tabs and proxy, clears snapshots, and reopens with saved sign-ins', async () => {
  const directory = mkdtempSync(join(tmpdir(),'odwyn-browser-reset-'));
  const browser = new Browser({directory});
  try {
    await browser.action({action:'read'});
    const context = browser.context, proxy = browser.proxy;
    await context.addCookies([{name:'session',value:'saved',domain:'example.com',path:'/',expires:Math.floor(Date.now()/1000)+3600}]);
    const extra = await context.newPage(), pages = context.pages();
    await extra.setContent('<button onclick="alert(\'Pending\')">Open</button>');
    await browser.action({action:'read'});
    await browser.action({action:'click',ref:'0'});
    const reset = browser.reset(), read = browser.action({action:'read'});
    await reset;
    expect(pages.every(page=>page.isClosed())).toBe(true);
    expect(browser.last).toBeNull();
    expect(browser.dialog).toBeNull();
    const snapshot = await read;
    expect(browser.context).not.toBe(context);
    expect(browser.proxy).not.toBe(proxy);
    expect(snapshot.tabs).toHaveLength(1);
    expect(snapshot.url).toBe('about:blank');
    expect((await browser.context.cookies('https://example.com')).find(cookie=>cookie.name==='session')?.value).toBe('saved');
    await browser.reset();
    await browser.reset();
    expect(await browser.frame()).toBeNull();
    expect(browser.context).toBeNull();
    expect(browser.proxy).toBeNull();
  } finally { await browser.close(); rmSync(directory,{recursive:true,force:true}); }
},30_000);

test('real browser references, form interactions, evidence, dialogs and network isolation', async () => {
  const directory = mkdtempSync(join(tmpdir(),'odwyn-browser-')); const files=[];
  const browser = new Browser({directory,onFile:file=>files.push(file)});
  try {
    await browser.serial(()=>browser.start());
    // Fixture injected by the test, never by an exposed browser tool.
    await browser.page.route('https://images.test/**', route => route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXioAAAAASUVORK5CYII=','base64')}));
    await browser.page.setContent('<label>Name<input id="name"></label><label>Secret<input type="password" value="do-not-leak"></label><button onclick="document.querySelector(\'h1\').textContent=document.querySelector(\'#name\').value">Apply</button><h1>Waiting</h1>');
    const page = await browser.action({action:'read'});
    expect(JSON.stringify(page)).not.toContain('do-not-leak');
    await browser.page.evaluate(() => {
      const image = document.createElement('img'); image.src='https://images.test/product.png'; image.alt='Desk photo'; document.body.append(image);
      const meta = document.createElement('meta'); meta.setAttribute('property','og:image'); meta.content='https://images.test/banner.png'; document.head.append(meta);
    });
    const sources = (await browser.action({action:'read'})).images;
    expect(sources.some(image=>image.url==='https://images.test/product.png' && image.alt==='Desk photo')).toBe(true);
    expect(sources.some(image=>image.url==='https://images.test/banner.png')).toBe(true);
    const input = page.elements.find(el=>el.label==='Name');
    await browser.action({action:'fill',ref:input.ref,text:'Odwyn works'});
    await browser.page.locator('#name').focus();
    for (const action of ['press','type']) {
      const inspection=await browser.inspectAction({action,text:'Enter'});
      expect(inspection.element?.label).toBe('Name');
      expect(browserActionRisk({action,text:'Enter'},inspection)).toBe('interaction');
    }
    expect((await browser.inspectAction({action:'press',ref:'999',text:'Enter'})).element).toBe(null);
    expect((await browser.inspectAction({action:'click',x:1279,y:799})).element).toBe(null);
    await browser.page.locator('input[type=password]').focus();
    expect(browserActionRisk({action:'press',text:'Enter'},await browser.inspectAction({action:'press',text:'Enter'}))).toBe('credential');
    await browser.action({action:'type',ref:input.ref,text:'!'});
    expect(await browser.page.locator('#name').inputValue()).toBe('Odwyn works!');
    expect(await browser.page.locator('input[type=password]').inputValue()).toBe('do-not-leak');
    const button = browser.last.elements.find(el=>el.label==='Apply');
    const box=await browser.page.locator('button').boundingBox();
    const coordinateClick={action:'click',x:box.x+box.width/2,y:box.y+box.height/2};
    const coordinateTarget=await browser.inspectAction(coordinateClick);
    expect(coordinateTarget.element?.label).toBe('Apply');
    expect(browserActionRisk(coordinateClick,coordinateTarget)).toBe('interaction');
    expect((await browser.action({action:'click',ref:button.ref})).text).toContain('Odwyn works');
    await browser.action({action:'save_screenshot'}); expect(files[0].name).toBe('browser-screenshot.png');
    browser.owner = 'preview-job';
    const frame = await browser.frame();
    expect(frame.image.length).toBeGreaterThan(100);
    expect(frame.jobId).toBe('preview-job');
    await browser.page.setContent('<button onclick="confirm(\'Confirm this step?\')">Confirm</button>');
    await browser.action({action:'read'});
    expect((await browser.action({action:'click',ref:'0'})).text).toContain('Confirm this step?');
    const dialogInspection=await browser.inspectAction({action:'dialog',choice:'accept'});
    expect(dialogInspection.dialog).toEqual({type:'confirm',message:'Confirm this step?'});
    expect(browserActionRisk({action:'dialog',choice:'accept'},dialogInspection)).toBe('interaction');
    await browser.action({action:'dialog',choice:'accept'});
    await expect(browser.action({action:'click',ref:'0'},()=>false)).rejects.toThrow('control');
    await expect(browser.action({action:'navigate',url:'http://127.0.0.1/'})).rejects.toThrow();
    await expect(browser.action({action:'navigate',url:'http://169.254.169.254/latest/meta-data/'})).rejects.toThrow();
    await browser.page.setContent('<iframe srcdoc="<button>Pay now</button>" style="width:200px;height:100px"></iframe>');
    expect((await browser.inspectAction({action:'click',x:20,y:20})).element).toBe(null);
    await browser.page.setContent('<div id="shadow-host" style="width:200px;height:100px"></div>');
    await browser.page.locator('#shadow-host').evaluate(el=>{el.attachShadow({mode:'open'}).innerHTML='<button>Pay now</button>';});
    expect((await browser.inspectAction({action:'click',x:20,y:20})).element).toBe(null);
    await browser.page.setContent('<input autocomplete="cc-number" style="display:none"><button>Search</button>');
    await browser.action({action:'read'});
    expect((await browser.inspectAction({action:'click',ref:'0'})).hasPaymentFields).toBe(false);
    await browser.page.locator('button').evaluate(el=>{el.textContent='';el.title='Pay now';});
    const titledButton=await browser.inspectAction({action:'click',ref:'0'});
    expect(titledButton.element.label).toBe('Pay now');
    expect(browserActionRisk({action:'click',ref:'0'},titledButton)).toBe('payment');
    await browser.page.setContent('<form><input autocomplete="cc-number"><button>Continue</button></form>');
    const checkout=await browser.action({action:'read'});
    const ref=checkout.elements.find(el=>el.tag==='button').ref;
    const inspection=await browser.inspectAction({action:'click',ref});
    expect(inspection.hasPaymentFields).toBe(true);
    await browser.page.locator('input').focus();
    expect(browserActionRisk({action:'press',text:'Enter'},await browser.inspectAction({action:'press',text:'Enter'}))).toBe('payment');
    expect(inspection.element.label).toBe('Continue');
    await browser.page.locator('button').evaluate(el=>el.textContent='Pay now');
    expect((await browser.inspectAction({action:'click',ref})).element.label).toBe('Pay now');
    const paymentBox=await browser.page.locator('button').boundingBox();
    const paymentClick={action:'click',x:paymentBox.x+paymentBox.width/2,y:paymentBox.y+paymentBox.height/2};
    expect((await browser.inspectAction(paymentClick)).element?.label).toBe('Pay now');
    expect(browserActionRisk(paymentClick,await browser.inspectAction(paymentClick))).toBe('payment');

  } finally { await browser.close(); rmSync(directory,{recursive:true}); }
},60_000);

test('reads recover from navigation, explain visual-only pages, and replace crashed tabs', async () => {
  const directory=mkdtempSync(join(tmpdir(),'odwyn-browser-recovery-'));
  const browser=new Browser({directory});
  try {
    await browser.action({action:'read'});
    await browser.context.route('https://visual.example.test/**',route=>route.fulfill({contentType:'text/html',body:'<canvas width="200" height="100"></canvas>'}));
    await browser.page.goto('https://visual.example.test/');
    const page=browser.page,evaluate=page.evaluate.bind(page);let evaluations=0;
    page.evaluate=(...args)=>{if(!evaluations++)throw new Error('Execution context was destroyed, most likely because of a navigation');return evaluate(...args);};
    const result=await browser.action({action:'read'});
    expect(result.text).toContain('no readable text');expect(result.image).toBeTruthy();expect(evaluations).toBe(2);
    const context=browser.context;
    page.emit('crash');
    const recovered=await browser.action({action:'read'});
    expect(browser.context).toBe(context);expect(browser.page).not.toBe(page);expect(recovered.text).toContain('blank page');
  }finally{await browser.close();rmSync(directory,{recursive:true,force:true});}
},15_000);

test('managed OAuth handles only approved top-level callbacks and keeps private requests blocked',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'odwyn-browser-oauth-'));let requests=0,callbacks=0;
 const local=Bun.serve({hostname:'127.0.0.1',port:0,fetch:()=>{requests++;return new Response('private service');}});
 const browser=new Browser({directory});
 const callback=local.url.origin+'/api/connections/oauth/callback?state=active&code=test-code';
 browser.onOAuthCallback=async url=>{
  if(url.href!==callback)return null;
  callbacks++;
  return new Response('<h1>MCP connected</h1>',{headers:{'content-type':'text/html'}});
 };
 try{
  await browser.action({action:'read'});
  await browser.page.goto(callback);expect(await browser.page.textContent('body')).toContain('MCP connected');expect(callbacks).toBe(1);expect(requests).toBe(0);
  await browser.context.route('https://oauth.example.test/approve',route=>route.fulfill({status:302,headers:{location:callback}}));
  await browser.page.goto('https://oauth.example.test/approve');expect(await browser.page.textContent('body')).toContain('MCP connected');expect(callbacks).toBe(2);expect(requests).toBe(0);
  await browser.context.route('https://oauth.example.test/invalid',route=>route.fulfill({status:302,headers:{location:callback.replace('state=active','state=unknown')}}));
  await browser.page.goto('https://oauth.example.test/invalid').catch(()=>{});expect(await browser.page.textContent('body')).toContain('Destination blocked.');expect(callbacks).toBe(2);expect(requests).toBe(0);
  await browser.page.goto(local.url.origin+'/private').catch(()=>{});expect(callbacks).toBe(2);expect(requests).toBe(0);
  await browser.page.setContent('<iframe src="'+callback+'"></iframe>');expect(callbacks).toBe(2);expect(requests).toBe(0);
 }finally{await browser.close();local.stop(true);rmSync(directory,{recursive:true,force:true});}
},15000);

test('location permission returns supplied coordinates only to its configured origin',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-browser-location-')),browser=new Browser({directory});
  try{
    await browser.action({action:'read'});
    await browser.context.route('https://93.184.216.34/**',route=>route.fulfill({contentType:'text/html',body:'<h1>Location site</h1>'}));
    await browser.context.route('https://1.1.1.1/**',route=>route.fulfill({contentType:'text/html',body:'<h1>Other site</h1>'}));
    await browser.action({action:'set_location',url:'https://93.184.216.34/map',latitude:-6.2,longitude:106.8});
    await browser.action({action:'navigate',url:'https://93.184.216.34/'});
    const position=await browser.page.evaluate(()=>new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(p=>resolve({latitude:p.coords.latitude,longitude:p.coords.longitude}),reject,{timeout:3000})));
    expect(position).toEqual({latitude:-6.2,longitude:106.8});
    await browser.action({action:'navigate',url:'https://1.1.1.1/'});
    expect(await browser.page.evaluate(async()=>(await navigator.permissions.query({name:'geolocation'})).state)).not.toBe('granted');
    await browser.action({action:'set_location',url:'https://1.1.1.1/',latitude:0,longitude:0});
    expect(await browser.page.evaluate(async()=>(await navigator.permissions.query({name:'geolocation'})).state)).toBe('granted');
    await browser.action({action:'navigate',url:'https://93.184.216.34/'});
    expect(await browser.page.evaluate(async()=>(await navigator.permissions.query({name:'geolocation'})).state)).not.toBe('granted');
    await browser.reset();await browser.action({action:'read'});
    expect(await browser.page.evaluate(async()=>(await navigator.permissions.query({name:'geolocation'})).state)).not.toBe('granted');
  }finally{await browser.close();rmSync(directory,{recursive:true,force:true});}
});

test('teaching undo restores live fields, scroll and navigation without replaying clicks',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-undo-'));
  const browser=new Browser({directory});
  const record=async input=>{
    let step;
    await browser.action({...input,teach:true},()=>true,s=>step=s);
    return step;
  };
  const undo=step=>browser.undoTeaching(step.undo,()=>true);
  try{
    await browser.start();
    await browser.context.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<body style="height:3000px;width:2400px"><input aria-label="City" value="Rome"><select aria-label="Country"><option>Italy</option><option>Japan</option></select><input type="checkbox" aria-label="Filter"><button onclick="this.textContent=42">Run task</button></body>'}));
    const url='https://93.184.216.34/';
    await browser.action({action:'navigate',url});
    const page=browser.page;
    await page.focus('input');
    const edit=await record({action:'type',text:'secret city'});
    expect(edit.undo).toBeTruthy();
    expect(JSON.stringify(edit)).not.toContain('secret city');
    const choose=await record({action:'select',ref:'1',text:'Japan'});
    const check=await record({action:'click',ref:'2'});
    expect(await undo(edit)).toBe(false);
    expect(await undo(check)).toBe(true);
    expect(await page.isChecked('[type=checkbox]')).toBe(false);
    expect(await undo(choose)).toBe(true);
    expect(await page.inputValue('select')).toBe('Italy');
    expect(await undo(edit)).toBe(true);
    expect(await page.inputValue('input')).toBe('Rome');
    const scroll=await record({action:'scroll',left:200,top:300});
    const moved=await record({action:'scroll',left:400,top:500,mergeUndo:scroll.undo});
    expect(moved.undo).toBe(scroll.undo);
    expect(await page.evaluate(()=>[scrollX,scrollY])).toEqual([400,500]);
    expect(await undo(moved)).toBe(true);
    expect(await page.evaluate(()=>[scrollX,scrollY])).toEqual([0,0]);
    const click=await record({action:'click',ref:'3'});
    expect(click.undo).toBeUndefined();
    const nav=await record({action:'navigate',url:url+'next'});
    expect(await undo(nav)).toBe(true);
    expect(page.url()).toBe(url);
    await page.focus('input');
    const stale=await record({action:'type',text:'unexpected'});
    await page.fill('input','Newer edit');
    expect(await undo(stale)).toBe(false);
    expect(await page.inputValue('input')).toBe('Newer edit');
  }finally{await browser.close();rmSync(directory,{force:true,recursive:true});}
},30000);
