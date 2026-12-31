import { spawn } from "node:child_process";
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join, basename } from 'node:path';
import { randomUUID } from 'node:crypto';
import { startProxy } from './proxy.js';
import { browserActionRisk, validateAction, validateLocation, resolvePublic } from './security.js';

async function launchObscura(proxy,directory) {
  const profile=join(directory,'browser-obscura');
  mkdirSync(profile,{recursive:true,mode:0o700});
  const child=spawn(process.env.ODWYN_OBSCURA_EXECUTABLE || 'obscura',
    ['serve','-v','--port','0','--proxy',proxy,'--storage-dir',profile],{stdio:['ignore','pipe','pipe'],env:{PATH:process.env.PATH,HOME:process.env.HOME}});
  try {
    const endpoint=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Obscura startup timed out')),5000);
      child.once('error',reject);
      child.once('exit',()=>reject(Error('Obscura exited during startup')));
      let log='';
      const ready=data=>{
        log=(log+data).slice(-4096);
        const match=log.match(/DevTools endpoint: (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser)/);
        if(match){
          clearTimeout(timer);
          resolve(match[1]);
        }
      };
      child.stdout.on('data',ready);
      child.stderr.on('data',ready);
      child.once('close',()=>clearTimeout(timer));
    });
    const browser=await chromium.connectOverCDP(endpoint,{timeout:5000});
    const context=browser.contexts()[0];
    context.once('close',()=>child.kill());
    return context;
  } catch(error) {
    child.kill();
    throw error;
  }
}

export function browserIssue(reason){
  const message=String(reason);
  if(/ERR_NAME_NOT_RESOLVED|NS_ERROR_UNKNOWN_HOST|ENOTFOUND/i.test(message))return 'DNS lookup failed. Check the hostname and network.';
  if(/ERR_CERT|SEC_ERROR|SSL_ERROR|certificate/i.test(message))return 'Certificate error. Verify the site address and system clock.';
  if(/TIMEOUT|timed out/i.test(message))return 'Timed out. Inspect the page before retrying to avoid duplicate actions.';
  if(/ERR_CONNECTION|NS_ERROR_CONNECTION|ECONN|ERR_PROXY/i.test(message))return 'Connection failed. Check the site and proxy availability.';
  if(/executable.*exist|launchPersistentContext/i.test(message))return 'Browser startup failed. Check the installed executable or select another browser in Settings.';
  if(/crash|closed/i.test(message))return 'Browser closed unexpectedly. Reopen the browser and check your progress.';
}

export function teachingStep(action,context) {
  const manual={instruction:'Pause for the owner to perform this step in browser takeover.'};
  const kind=action.action;
  if(kind==='navigate'){
    const url=new URL(action.url);
    const address=url.origin+url.pathname.replace(/[{}]/g,encodeURIComponent);
    return {instruction:'Open '+address,action:{action:kind,url:address}};
  }
  if(kind==='back')return {instruction:'Go back',action:{action:kind}};
  if(kind==='scroll'){
    const {left,top,delta,deltaX,x,y}=action;
    if(left!==undefined)return {instruction:'Scroll to page position',action:{action:kind,left,top}};
    return {instruction:deltaX?(deltaX>0?'Scroll right':'Scroll left'):(delta>0?'Scroll down':'Scroll up'),action:{action:kind,delta,...(deltaX?{deltaX}:{}),...(x!==undefined&&y!==undefined?{x,y}:{})}};
  }
  if(kind==='tab')return {instruction:'Switch to tab '+(action.index+1),action:{action:kind,index:action.index}};
  if(!['click','type','select','press'].includes(kind))return manual;
  const el=context.element;
  if(!el || ['credential','payment','unknown'].includes(browserActionRisk(action,context)))return manual;
  const label=el.label.replace(/[{}]/g,' ').replace(/\s+/g,' ').trim();
  if(!label || !/^https?:/.test(context.url) || el.editable || el.type==='file' || el.label.length>80 || /[{}]/.test(el.label))return manual;
  const target={label,tag:el.tag,origin:new URL(context.url).origin};
  if(kind==='press')return ['Tab','Enter','Backspace','Escape'].includes(action.text)
    ? {instruction:'Press '+action.text,action:{action:kind,...target,text:action.text}}:manual;
  if(kind==='select' && el.tag==='select')return {instruction:'Choose '+label,field:label,action:{action:kind,...target}};
  if(kind==='type'){
    if(!['input','textarea'].includes(el.tag) || /secret|token|passcode|password|pin\b|otp|security code|api key/i.test(label))return manual;
    return {instruction:'Enter a value in '+label,field:label,action:{action:'fill',...target}};
  }
  return {instruction:'Click '+el.tag+' '+label,action:{action:kind,...target}};
}

export function replayTarget(snapshot,action){
  if(new URL(snapshot.url).origin!==action.origin)return;
  const normalize=value=>value.trim().replace(/\s+/g,' ').toLowerCase();
  const matches=snapshot.elements.filter(el=>el.tag===action.tag && normalize(el.label)===normalize(action.label));
  return matches.length===1?matches[0]:undefined;
}

// This closure lives in the page. Field values never enter the recorded lesson.
function captureChange({action,ref,x,y,key}){
  const focused=document.activeElement;
  const hit=ref!==undefined?document.querySelector(`[data-odwyn-ref="${ref}"]`):x!==undefined?document.elementFromPoint(x,y):focused;
  const el=hit?.closest('label')?.control||hit;
  const restoreFocus=()=>focused===document.body?document.activeElement?.blur():focused?.focus({preventScroll:true});
  if(action==='scroll'){
    const positions=[];
    for(let node=hit;node;node=node.parentElement){
      if(node.scrollWidth>node.clientWidth||node.scrollHeight>node.clientHeight)positions.push([node,node.scrollLeft,node.scrollTop]);
    }
    const left=scrollX,top=scrollY;
    return seal=>{
      if(seal)return true;
      if(positions.some(([node])=>!node.isConnected))return false;
      for(const [node,x,y] of positions)node.scrollTo({left:x,top:y,behavior:'instant'});
      window.scrollTo({left,top,behavior:'instant'});
      return scrollX===left&&scrollY===top&&positions.every(([node,x,y])=>node.scrollLeft===x&&node.scrollTop===y);
    };
  }
  if(!el)return null;
  if(action==='press'&&key==='Tab'||action==='click'&&el.matches('textarea,select,input:not([type]),input:is([type=text],[type=search],[type=email],[type=number],[type=date])')){
    return seal=>{if(seal)return true;restoreFocus();return document.activeElement===focused;};
  }
  const details=action==='click'&&el.closest('summary')?.closest('details');
  if(details){
    const open=details.open;
    return seal=>{
      if(!details.isConnected||details.open===open)return false;
      if(!seal)details.open=open;
      return true;
    };
  }
  let field;
  if(action==='select'&&el.matches('select:not([multiple])'))field='value';
  if((action==='type'||action==='press'&&key==='Backspace')&&el.matches('textarea,input')&&!['password','file','hidden'].includes(el.type)&&!/password|one-time-code|cc-/.test(el.autocomplete))field='value';
  if(action==='click'&&el.matches('input[type=checkbox]'))field='checked';
  if(!field)return null;
  const before=el[field],type=el.type;
  let after;
  return seal=>{
    if(!el.isConnected||el.type!==type)return false;
    if(seal){after=el[field];return true;}
    if(el[field]!==after||el.disabled||el.readOnly)return false;
    if(action==='select'&&![...el.options].some(option=>option.value===before))return false;
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),field).set.call(el,before);
    el.dispatchEvent(new Event('input',{bubbles:true}));
    if(field==='checked'||action==='select')el.dispatchEvent(new Event('change',{bubbles:true}));
    restoreFocus();
    return el.isConnected&&el[field]===before;
  };
}

export class Browser {
  undoSteps=[];

  clearTeaching(){
    for(const item of this.undoSteps.splice(0))void item.handle?.dispose().catch(()=>{});
  }

  undoTeaching(id,allowed){
    return this.serial(async()=>{
      const item=this.undoSteps.at(-1);
      if(!allowed()||!item||item.id!==id||this.dialog||item.end!==this.page||this.page.isClosed()||this.page.url()!==item.url)return false;
      const {page,handle,from,action}=item;
      if(page.isClosed())return false;
      this.undoSteps.pop();
      try{
        if(page!==this.page){
          if(page.url()!==from)return false;
          this.page=page;
        }else if(from!==item.url){
          if(from==='about:blank'&&action==='navigate')await page.goto('about:blank');
          else if(action==='back')await page.goForward({waitUntil:'domcontentloaded'});
          else await page.goBack({waitUntil:'domcontentloaded'});
        }else if(!handle||!await handle.evaluate(fn=>fn(false)).catch(()=>false))return false;
        if(!allowed()||this.page!==page||page.url()!==from)return false;
        await this.snapshot();
        return true;
      }finally{await handle?.dispose().catch(()=>{});}
    });
  }

  constructor({ directory, engine, communityPath, onFile = () => {}, findFile = () => null, executablePath, headless = true, proxyOptions, contextOptions, onContext, getLocation = () => null }) {
    this.issue=null;
    this.communityPath=communityPath;
    this.engines=communityPath?['obscura','ungoogled','chromium']:['obscura','chromium'];
    this.engine=this.engines.includes(engine)?engine:'obscura';
    this.getLocation=getLocation;
    this.proxyOptions=proxyOptions;this.contextOptions=contextOptions;this.onContext=onContext;
    this.directory = directory; this.onFile = onFile; this.findFile = findFile;
    this.executablePath = executablePath; this.headless = headless;
    this.context = null; this.page = null; this.proxy = null; this.tail = Promise.resolve(); this.owner = null; this.dialog = null; this.generation = 0;
    this.openers = new WeakMap(); this.crashed = new WeakSet();
  }

  serial(fn, timeout = 45_000) {
    const next = this.tail.then(async () => {
      if (this.stopping) throw new Error('Browser is stopping.');
      let timer, interrupted = false;
      const cancelled = new Promise((_, reject) => {
        this.abort = error => { interrupted = true; this.generation++; reject(error); };
        timer = setTimeout(() => this.abort(new Error('Browser operation timed out. Retry with a fresh page.')), timeout);
      });
      try { return await Promise.race([fn(), cancelled]); }
      catch (error) {
        // Close before releasing the queue so interrupted work cannot change the next task's browser.
        if (interrupted) {
          const context = this.context || await this.launching?.catch(() => null);
          await context?.close().catch(() => {});
        }
        const issue=browserIssue(error.message);
        if(issue){
          this.issue=issue;
          if(!error.message.includes(issue))error.message+=' '+issue;
        }
        throw error;
      } finally { clearTimeout(timer); this.abort = null; }
    });
    this.tail = next.catch(() => {}); return next;
  }

  interrupt() { this.abort?.(new Error('Browser operation interrupted.')); return this.tail; }

  async start() {
    if (this.context) {
      if(!this.page||this.page.isClosed()||this.crashed.has(this.page))this.page=this.context.pages().find(page=>!page.isClosed()&&!this.crashed.has(page))||await this.context.newPage();
      return;
    }
    this.issue=null;
    if(!this.engines.includes(this.engine))throw Error('Selected browser is unavailable. Check browser settings.');
    mkdirSync(join(this.directory, 'files'), { recursive: true, mode: 0o700 });
    const generation = this.generation, proxy = await startProxy({...this.proxyOptions,onOAuthCallback:url=>this.onOAuthCallback?.(url)});
    if (generation !== this.generation) { proxy.close(); throw new Error('Browser operation interrupted.'); }
    this.proxy = proxy;
    try {
      const launchChromium=engine=>{
        const profile=join(this.directory,engine==='chromium'?'browser':'browser-ungoogled');
        mkdirSync(profile,{recursive:true,mode:0o700});
        const executablePath=engine==='ungoogled'?this.communityPath:this.executablePath;
        return chromium.launchPersistentContext(profile,{
          headless:this.headless,viewport:{width:1280,height:800},
          acceptDownloads:true,serviceWorkers:'block',proxy:{server:proxy.url},
          executablePath,channel:this.headless&&!executablePath?'chromium':undefined,
          args:['--proxy-bypass-list=<-loopback>', '--disable-quic', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp'],
          ...this.contextOptions,
        });
      };
      this.activeEngine=this.engine;
      const launching=this.engine==='obscura'?launchObscura(proxy.url,this.directory).catch(error=>{
        if(generation!==this.generation)throw error;
        this.activeEngine=this.communityPath?'ungoogled':'chromium';
        return launchChromium(this.activeEngine);
      }):launchChromium(this.engine);
      this.launching = launching;
      const context = await launching;
      if (generation !== this.generation) { await context.close(); throw new Error('Browser operation interrupted.'); }
      const location=this.getLocation();
      if(location){
        await context.setGeolocation(validateLocation(location));
        await context.grantPermissions(['geolocation']);
      }
      this.context = context;
      // HTTP callbacks already pass through the proxy. Routing disables Chromium caching.
      if (this.httpsCallback) await context.route('**/api/connections/oauth/callback?*',async route=>{
        const request=route.request();
        if(request.method()==='GET'&&request.isNavigationRequest()&&!request.frame().parentFrame()&&this.onOAuthCallback){
          const response=await this.onOAuthCallback(new URL(request.url()));
          if(response)return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
        }
        return route.continue();
      });
      await this.onContext?.(context);
      this.context.setDefaultTimeout(12_000);
      this.context.setDefaultNavigationTimeout(30_000);
      this.context.on('page', page => { this.attach(page); this.page = page; });
      this.context.on('close', () => { if (this.context !== context) return; this.context = null; this.page = null; this.dialog = null; this.last = null; proxy.close(); this.proxy = null; });
      for (const page of this.context.pages()) this.attach(page);
      this.page = this.context.pages()[0] || await this.context.newPage();
    } catch (error) { proxy.close(); if (this.proxy === proxy) this.proxy = null; throw error; }
    finally { this.launching = null; }
  }

  setLocation(location, remember = false, allowed = () => true) {
    const coordinates=location===null ? null : validateLocation(location);
    return this.serial(async()=>{
      if(!allowed())throw new Error('Take browser control first.');
      await this.start();
      if(!allowed())throw new Error('Browser control changed.');
      const origin=coordinates && !remember ? new URL(this.page.url()).origin : null;
      if(origin && !origin.startsWith('https://'))throw new Error('Open an HTTPS website before sharing a temporary location.');
      await this.context.clearPermissions();
      await this.context.setGeolocation(coordinates);
      if(coordinates){
        await this.context.grantPermissions(['geolocation'],origin ? {origin} : undefined);
      }
    });
  }

  responses = new WeakMap();
  attach(page) {
    page.on('response', response => {
      const request = response.request();
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
        this.responses.set(page,{url:response.url(),status:response.status(),challenge:response.headers()['cf-mitigated']==='challenge'});
      }
    });
    page.on('requestfailed',request=>{
      if(page===this.page && request.isNavigationRequest() && request.frame()===page.mainFrame())
        this.issue=browserIssue(request.failure()?.errorText)||'Navigation failed. Check the address and try opening the page manually.';
    });
    page.on('popup', popup => this.openers.set(popup, page));
    page.on('dialog', dialog => { this.dialog = dialog; this.page = page; });
    page.on('download', async download => {
      const owner = this.owner;
      try {
        const id = randomUUID();
        const name = basename(download.suggestedFilename()).replace(/[\x00-\x1f]/g, '').slice(0, 180) || 'download';
        await download.saveAs(join(this.directory, 'files', id));
        this.onFile({ id, name, kind: 'download', jobId: owner, createdAt: new Date().toISOString() });
      } catch { /* Failed downloads are not reported as saved files. */ }
    });
    page.on('crash',()=>{
      if(this.page===page)this.issue='Tab crashed. Reopen the site and verify your progress.';
      this.crashed.add(page);
      if(this.page===page){this.page=this.context?.pages().find(other=>other!==page&&!other.isClosed()&&!this.crashed.has(other))||null;this.dialog=null;this.last=null;}
      void page.close().catch(()=>{});
    });
    page.on('close', () => {
      if (this.page !== page) return;
      const opener = this.openers.get(page);
      this.page = opener && !opener.isClosed() ? opener : this.context?.pages().find(other => other !== page && !other.isClosed()) || null;
      this.dialog = null; this.last = null;
    });
  }

  async readyPage() {
    const page = this.page, context = this.context;
    if (!page || this.dialog || !this.openers.has(page)) return page;
    try {
      if (page.url() === 'about:blank') {
        try { await page.waitForURL(url => url.href !== 'about:blank', {waitUntil:'domcontentloaded', timeout:2000}); }
        catch (error) { if (error.name !== 'TimeoutError' || page.isClosed() || page.url() !== 'about:blank') throw error; }
      }
      if (page.url() !== 'about:blank') await page.waitForLoadState('domcontentloaded', {timeout:12_000});
      return page;
    } catch (error) {
      if (page.isClosed() && this.context === context && this.page && this.page !== page) return this.readyPage();
      throw error;
    }
  }

  async snapshot(includeImage = false, retried = false) {
    const page = await this.readyPage();
    if (this.dialog) return { url: this.page.url(), text: `Browser dialog: ${this.dialog.message()}. Use dialog action to accept or dismiss.`, elements: [], tabs: [] };
    const context = this.context;
    try {
      const result = await page.evaluate(() => {
        const controls = [...document.querySelectorAll('a[href],button,input,textarea,select,[role="button"],[role="link"],[contenteditable="true"]')]
          .filter(el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden').slice(0, 240);
        document.querySelectorAll('[data-odwyn-ref]').forEach(el => el.removeAttribute('data-odwyn-ref'));
        const images = [...document.images].filter(el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden')
          .map(el => ({ url:el.currentSrc || el.src, alt:(el.alt || el.title || '').slice(0,180) }));
        for (const meta of document.querySelectorAll('meta[property="og:image"],meta[name="twitter:image"]')) {
          try { images.push({url:new URL(meta.content,location.href).href,alt:document.title}); } catch { /* Invalid page metadata. */ }
        }
        return {
          text: (document.body?.innerText || '').slice(0, 16_000),
          images:images.filter((image,index) => /^https?:\/\//i.test(image.url) && images.findIndex(other=>other.url===image.url) === index).slice(0,24),
          elements: controls.map((el, i) => {
            el.setAttribute('data-odwyn-ref', String(i));
            const label = el.getAttribute('aria-label') || el.labels?.[0]?.innerText || el.getAttribute('placeholder') || el.innerText || el.getAttribute('title') || el.getAttribute('name') || el.tagName.toLowerCase();
            return { ref: String(i), tag: el.tagName.toLowerCase(), type: el.getAttribute('type') || null, label: label.trim().slice(0, 180), href: el.tagName === 'A' ? el.href : undefined, focused: el.tagName==='SELECT' && el===document.activeElement || undefined, options: el.tagName === 'SELECT' ? [...el.options].map(o => ({ value: o.value, label: o.text })) : undefined };
          }),
        };
      });
      result.url = page.url(); result.title = await page.title();
      const response = this.responses.get(page);
      if (response && response.url.split('#')[0] === result.url.split('#')[0]) {
        result.httpStatus = response.status;
        if (response.challenge || (/^https?:\/\/([a-z]+\.)?google\.[a-z.]+\/sorry\//i.test(result.url) && /unusual traffic|automated queries/i.test(result.text))) result.verification = true;
        else if (response.status===429) result.blocked='Rate limited. Stop requests to this site and try later.';
        else if(response.status===401)result.blocked='Sign-in required. Take control and sign in, then hand back.';
        else if(response.status===404)result.blocked='Page not found. Check the address or find the current page.';
        else if(response.status>=500)result.blocked='Website unavailable. Check the service before retrying.';
        else if (response.status===403) result.blocked='Access denied. Stop requests to this page.';
      }
      result.loading = this.openers.has(page) && result.url === 'about:blank';
      if (result.loading) result.text = 'Popup is waiting for its website to open. Read again after navigation; if it stays blank, ask the owner to take browser control.';
      // Reading a background popup's title can block on its navigation or dialog.
      result.tabs = this.context.pages().map((p, index) => ({ index, url: p.url(), title: p === page ? result.title : this.last?.tabs?.find(tab => tab.url === p.url())?.title || '', active: p === page }));
      result.viewport = page.viewportSize?.() || await page.evaluate(()=>({width:innerWidth,height:innerHeight}));
      this.issue=result.verification?'Verification required. Take browser control to continue.':result.blocked||null;
      this.last = result;
      const empty=!result.text.trim()&&!result.elements.length;
      if(empty&&!result.loading)result.text=result.url==='about:blank'?'Browser is on a blank page. Navigate to the requested website.':'This page has no readable text or controls yet. Inspect the screenshot, or wait and read again.';
      if(includeImage||(empty&&result.url!=='about:blank'&&!result.loading)){
        try{result.image=(await page.screenshot({type:'jpeg',quality:70,timeout:5000})).toString('base64');}
        catch(error){if(includeImage)throw error;result.previewError='Screenshot temporarily unavailable; wait and read again.';}
      }
      return result;
    } catch (error) {
      if(!retried&&this.context===context){
        if(page.isClosed()&&this.page&&this.page!==page)return this.snapshot(includeImage,true);
        if(!page.isClosed()&&/Execution context was destroyed|Cannot find context with specified id|most likely because of a navigation/i.test(error.message)){
          await page.waitForLoadState('domcontentloaded',{timeout:12000});return this.snapshot(includeImage,true);
        }
      }
      throw error;
    }
  }

  inspectAction(action) {
    return this.serial(()=>this.inspectTarget(action));
  }

  async inspectTarget(action) {
      if (!this.page || this.page.isClosed()) return {};
      const page = await this.readyPage();
      if (this.dialog) return {url:this.page.url(),dialog:{type:this.dialog.type(),message:this.dialog.message()}};
      return page.evaluate(({ref,keyboard,x,y}) => {
        const hit = Number.isFinite(x) && Number.isFinite(y) ? document.elementFromPoint(x,y) : null;
        const el = ref !== null ? document.querySelector(`[data-odwyn-ref="${ref}"]`) : keyboard ? document.activeElement : hit?.closest('button,a,input,select,textarea,label,[role="button"],[role="option"],[role="link"],[onclick]') || hit;
        return { url:location.href, hasPaymentFields:[...document.querySelectorAll('[autocomplete^="cc-"]')].some(field=>field.getClientRects().length && getComputedStyle(field).visibility !== 'hidden'), element:el && el !== document.body && el !== document.documentElement && el.tagName !== 'IFRAME' && !el.shadowRoot ? {
          tag:el.tagName.toLowerCase(), type:el.getAttribute('type'), editable:el.isContentEditable, href:el.tagName === 'A' ? el.href : undefined,
          label:(el.getAttribute('aria-label') || el.labels?.[0]?.innerText || el.getAttribute('placeholder') || el.innerText || el.getAttribute('title') || el.getAttribute('name') || '').trim().slice(0,180),
          autocomplete:el.getAttribute('autocomplete') || '', context:(el.closest('form')?.innerText || '').slice(0,4000),
        } : null };
      }, {ref:action.ref === undefined ? null : String(action.ref),keyboard:['press','type'].includes(action.action),...(action.action === 'click' ? {x:action.x,y:action.y} : {})});
  }

  async untilDialog(page, fn) {
    const context = this.context, generation = this.generation;
    let listener;
    const dialog = new Promise(resolve => { listener = () => resolve(); page.once('dialog',listener); });
    try { await Promise.race([fn(),dialog]); }
    catch (error) {
      // A login popup can close itself after a successful click or keypress.
      if (!error.message.includes('Target page, context or browser has been closed') || !page.isClosed() || !this.openers.has(page) || this.context !== context || this.generation !== generation || this.page !== this.openers.get(page) || this.page.isClosed()) throw error;
    } finally { page.off('dialog',listener); }
  }

  action(input, allowed = () => true, record) {
    const command = validateAction(input);
    let handle;
    return this.serial(async () => {
      const generation = this.generation;
      if (!allowed()) throw new Error('Browser control changed.');
      await this.start();
      if (generation !== this.generation || !allowed()) throw new Error('Browser control changed.');
      if (!this.page || this.page.isClosed()) this.page = await this.context.newPage();
      if (this.dialog && command.action !== 'dialog') return this.snapshot();
      const page = this.page;
      const element = command.ref !== undefined ? page.locator(`[data-odwyn-ref="${command.ref}"]`) : null;
      if (['navigate','new_tab','set_location'].includes(command.action)) await resolvePublic(command.url);
      if (generation !== this.generation || !allowed()) throw new Error('Browser control changed.');
      const step=record && teachingStep(command,['click','type','select','press'].includes(command.action)?await this.inspectTarget(command):{});
      if(!allowed())throw Error('Browser control changed.');
      if(!command.teach&&command.action!=='read')this.clearTeaching();
      const undo=command.teach===true&&step?.action&&command.action!=='read';
      const from=undo?page.url():null;
      handle=undo&&['click','press','type','select','scroll'].includes(command.action)
        ?await page.evaluateHandle(captureChange,{action:command.action,ref:command.ref,x:command.x,y:command.y,key:command.action==='press'?command.text:undefined}).catch(()=>null):null;
      if(!allowed())throw Error('Browser control changed.');
      if(command.label && element){
        const live=await this.inspectTarget(command);
        if(!live.element || !replayTarget({url:live.url,elements:[live.element]},command) || ['credential','payment','unknown'].includes(browserActionRisk(command,live)))throw Error('Control changed after approval. Review this step before retrying.');
        if(!allowed())throw Error('Browser control changed.');
      }
      const execute = async () => { switch (command.action) {
        case 'set_location': {
          const origin=new URL(command.url).origin;
          await this.context.clearPermissions();
          await this.context.setGeolocation({latitude:command.latitude,longitude:command.longitude});
          await this.context.grantPermissions(['geolocation'],{origin});
          break;
        }
        case 'navigate': await page.goto(command.url, { waitUntil: 'domcontentloaded' }); break;
        case 'new_tab': this.page = await this.context.newPage(); await this.page.goto(command.url, { waitUntil: 'domcontentloaded' }); break;
        case 'tab': { const tab = this.context.pages()[command.index]; if (!tab) throw new Error('Tab not found.'); this.page = tab; break; }
        case 'close_tab': await page.close(); if (!this.page) this.page = await this.context.newPage(); break;
        case 'back': await page.goBack({ waitUntil: 'domcontentloaded' }); break;
        case 'click': if (element) await element.click(); else await page.mouse.click(command.x, command.y); break;
        case 'fill':
          await element.fill(command.text);
          if(command.label && await element.inputValue()!==command.text)throw Error('The field changed the supplied value. Check the form before continuing.');
          break;
        case 'type': if (element) await element.focus(); await page.keyboard.insertText(command.text); break;
        case 'select':
          if(!(await element.selectOption(command.text)).length)throw Error('The selected option is unavailable.');
          break;
        case 'press':
          // Obscura 0.3 inserts the literal word Tab into focused fields.
          if(this.activeEngine==='obscura' && ['Tab','Shift+Tab'].includes(command.text)){
            if(element)await element.focus();
            await page.evaluate(reverse=>{
              const fields=[...document.querySelectorAll('input,textarea,select,button,a[href],[tabindex],[contenteditable=true]')]
                .filter(el=>el.tabIndex>=0 && !el.matches(':disabled') && !el.closest('[inert]') && el.getClientRects().length && getComputedStyle(el).visibility==='visible')
                .sort((a,b)=>(a.tabIndex||Infinity)-(b.tabIndex||Infinity));
              if(reverse)fields.reverse();
              const next=fields.indexOf(document.activeElement)+1;
              (fields[next]||fields[0])?.focus();
            },command.text==='Shift+Tab');
          }else if(element)await element.press(command.text);
          else await page.keyboard.press(command.text);
          break;
        case 'scroll':
          if(command.left!==undefined)await page.evaluate(({left,top})=>window.scrollTo({left,top,behavior:'instant'}),{left:command.left,top:command.top});
          else {
            if(command.x!==undefined&&command.y!==undefined)await page.mouse.move(command.x,command.y);
            await page.mouse.wheel(command.deltaX||0,command.delta);
            // Playwright wheel resolves before the browser paints the scrolled frame.
            await page.waitForTimeout(50);
          }
          break;
        case 'wait': await page.waitForTimeout(command.ms); break;
        case 'upload': { const file = this.findFile(command.fileId); if (!file || file.kind !== 'upload') throw new Error('Uploaded file not found.'); await element.setInputFiles(join(this.directory, 'files', file.id)); break; }
        case 'dialog': { if (!this.dialog) throw new Error('No browser dialog is open.'); const dialog = this.dialog; this.dialog = null; if (command.choice === 'accept') await dialog.accept(command.text || ''); else await dialog.dismiss(); break; }
        case 'save_screenshot': {
          const id = randomUUID();
          await page.screenshot({ path: join(this.directory, 'files', id), type: 'png', fullPage: true });
          this.onFile({ id, name: 'browser-screenshot.png', kind: 'screenshot', jobId: this.owner, createdAt: new Date().toISOString() });
          break;
        }
      } };
      if (['click','press','fill','type','navigate','back','select'].includes(command.action)) await this.untilDialog(page,execute);
      else await execute();
      const result=await this.snapshot(command.action === 'screenshot');
      if(undo){
        const url=this.page.url();
        const local=page===this.page&&url===from;
        const reversible=!local||await handle?.evaluate(fn=>!!fn&&fn(true)).catch(()=>false);
        if(reversible&&allowed()){
          const previous=this.undoSteps.at(-1);
          if(command.left!==undefined&&previous?.id===command.mergeUndo&&previous?.action==='scroll'&&previous.page===page&&previous.url===url){
            step.undo=previous.id;
          }else{
            if(this.undoSteps.length>=60)await this.undoSteps.shift().handle?.dispose().catch(()=>{});
            step.undo=randomUUID();
            this.undoSteps.push({id:step.undo,action:command.action,page,end:this.page,from,url,handle:local?handle:null});
            if(local)handle=null;
          }
        }
      }
      if(step){
        if(step.action && /^https?:/.test(result.url))step.action.expectedOrigin=new URL(result.url).origin;
        if(result.verification || result.blocked)step.warning=this.issue;
        record(step);
      }
      return result;
    }).finally(()=>handle?.dispose().catch(()=>{}));
  }

  frame() {
    if(this.framing)return this.framing;
    const page=this.page,context=this.context,owner=this.owner,generation=this.generation;
    if(!context||!page||page.isClosed()||this.crashed.has(page))return Promise.resolve(this.issue?{engine:this.engine,error:this.issue,url:'',tabs:[]}:null);
    const url=page.url(),viewport=page.viewportSize?.()||{width:1280,height:800};
    const current=()=>this.context===context&&this.page===page&&this.owner===owner&&this.generation===generation&&!page.isClosed()&&page.url()===url;
    const metadata=()=>({jobId:owner,url,engine:this.activeEngine,issue:this.issue,httpStatus:this.last?.url===url?this.last.httpStatus:undefined,loading:this.openers.has(page)&&url==='about:blank',title:this.last?.url===url?this.last.title||'':'',...viewport,tabs:context.pages().map((tab,index)=>({index,url:tab.url(),active:tab===page}))});
    const dialog=()=>({...metadata(),dialog:this.dialog.message()});
    const capture=async()=>{
      if(this.dialog)return dialog();
      let timer;
      try{
        // Preview is observational: never queue it behind actions or reset a session on failure.
        const [image,scroll]=await Promise.race([
          Promise.all([page.screenshot({type:'jpeg',quality:65,timeout:2500}),page.evaluate?.(()=>{
            const root=document.scrollingElement;
            return root&&{viewport:{width:innerWidth,height:innerHeight},left:scrollX,top:scrollY,width:root.scrollWidth-root.clientWidth,height:root.scrollHeight-root.clientHeight};
          }).catch(()=>null)]),
          new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Preview capture timed out.')),3000);}),
        ]);
        if(!current())return null;
        const frame={...metadata(),...scroll?.viewport,scroll,image:image.toString('base64')};this.preview={page,context,owner,frame};return frame;
      }catch{
        if(!current())return null;
        if(this.dialog)return dialog();
        const cached=this.preview;
        return {...(cached?.page===page&&cached.context===context&&cached.owner===owner&&cached.frame.url===url?cached.frame:{}),...metadata(),error:'Preview temporarily unavailable. Retrying…'};
      }finally{clearTimeout(timer);}
    };
    this.framing=capture().finally(()=>{this.framing=null;});return this.framing;
  }

  reset() {
    return this.serial(async () => {
      this.clearTeaching();
      try { await this.context?.close(); }
      finally { this.proxy?.close(); this.proxy = null; this.context = null; this.page = null; this.dialog = null; this.last = null; this.issue=null; this.preview=null; }
    });
  }

  async close() { this.clearTeaching(); this.stopping = true; await this.interrupt(); await this.context?.close(); this.proxy?.close(); }
}
