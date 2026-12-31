import { test,expect } from 'bun:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Browser,browserIssue,replayTarget} from '../browser.js';

const communityPath=process.env.ODWYN_UNGOOGLED_EXECUTABLE;
for(const engine of ['chromium',...(process.env.ODWYN_OBSCURA_EXECUTABLE?['obscura']:[]),...(communityPath?['ungoogled']:[])]){
  test(engine+' supports controls, preview and private network isolation',async()=>{
    const directory=mkdtempSync(join(tmpdir(),'odwyn-engine-'));
    let hits=0;
    const local=Bun.serve({hostname:'127.0.0.1',port:0,fetch(){hits++;return new Response('private');}});
    const browser=new Browser({directory,engine,communityPath});
    try{
      await browser.start();
      expect(browser.activeEngine).toBe(engine);
      await browser.page.goto(local.url.href).catch(()=>{});
      expect(hits).toBe(0);
      await browser.page.setContent('<button onclick="this.textContent=\'Done\'">Open</button>');
      const page=await browser.action({action:'read'});
      expect((await browser.action({action:'click',ref:page.elements[0].ref})).text).toContain('Done');
      const frame=await browser.frame();
      expect(frame.image).toBeTruthy();
      expect([frame.width,frame.height]).toEqual(await browser.page.evaluate(()=>[innerWidth,innerHeight]));
      await browser.page.setContent('<input style="position:fixed;top:50%;left:0">');
      await browser.action({action:'click',x:20,y:frame.height/2+8});
      await browser.action({action:'type',text:'Hello'});
      expect(await browser.page.inputValue('input')).toBe('Hello');
    }finally{await browser.close();local.stop(true);rmSync(directory,{recursive:true,force:true});}
  },25000);
}


test('diagnostics distinguish connectivity, certificates, DNS, timeout and crash recovery',()=>{
  for(const [reason,hint] of [['ERR_NAME_NOT_RESOLVED','hostname'],['ERR_CERT_INVALID','system clock'],['Timeout','duplicate'],['NS_ERROR_CONNECTION_REFUSED','proxy'],['page crashed','progress']]){
    expect(browserIssue(reason)).toContain(hint);
  }
});

test('recorded controls tolerate reordered targets and refuse ambiguous or cross-site matches',()=>{
  const action={origin:'https://example.org',label:'Search now',tag:'button'};
  const page={url:'https://example.org/trips',elements:[{ref:'0',tag:'button',label:'Close'},{ref:'5',tag:'button',label:'SEARCH   now'}]};
  expect(replayTarget(page,action).ref).toBe('5');
  expect(replayTarget({...page,url:'https://example.com/trips'},action)).toBeUndefined();
  page.elements.push({ref:'6',tag:'button',label:'Search now'});
  expect(replayTarget(page,action)).toBeUndefined();
});

test('dropdown choices stay out of recordings and blocked pages explain recovery',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-select-'));
  const browser=new Browser({directory,communityPath});
  try{
    await browser.start();
    await browser.context.route('**/*',route=>route.fulfill({
      contentType:'text/html',status:route.request().url().endsWith('/limit')?429:200,
      body:'<select aria-label="City"><option>Paris</option><option>Osaka</option></select>'
    }));
    const url='https://93.184.216.34';
    const page=await browser.action({action:'navigate',url});
    const steps=[];
    await browser.action({action:'select',ref:page.elements[0].ref,text:'Osaka'},()=>true,step=>steps.push(step));
    expect(steps[0].field).toBe('City');
    expect(JSON.stringify(steps)).not.toContain('Osaka');
    const next=await browser.action({action:'read'});
    const action=steps[0].action;
    await browser.action({...action,ref:replayTarget(next,action).ref,text:'Paris'});
    expect(await browser.page.locator('select').inputValue()).toBe('Paris');
    const limit=await browser.action({action:'navigate',url:url+'/limit'});
    expect(limit.httpStatus).toBe(429);
    expect((await browser.frame()).issue).toContain('Rate limited');
  }finally{await browser.close();rmSync(directory,{recursive:true,force:true});}
},20000);

test.if(!!(process.env.ODWYN_OBSCURA_EXECUTABLE || Bun.which('obscura')))('Obscura keeps cookies per workspace and tabs between login fields',async()=>{
  const root=mkdtempSync(join(tmpdir(),'odwyn-login-'));
  try{
    for(const [index,workspace] of ['first','other','first'].entries()){
      const browser=new Browser({directory:join(root,workspace)});
      try{
        await browser.start();
        expect(browser.activeEngine).toBe('obscura');
        const url='https://example.org';
        expect((await browser.context.cookies(url)).map(c=>c.name)).toEqual(index===2?['session']:[]);
        if(index)continue;
        await browser.context.addCookies([{url,name:'session',value:'test',expires:Math.floor(Date.now()/1000)+3600}]);
        await browser.page.setContent('<input type=email><input type=hidden><input type=password>');
        await browser.page.focus('input');
        await browser.action({action:'type',text:'test@example.org'});
        await browser.action({action:'press',text:'Tab'});
        expect(await browser.page.inputValue('input[type=email]')).toBe('test@example.org');
        expect(await browser.page.evaluate(()=>document.activeElement.type)).toBe('password');
      }finally{await browser.close();}
    }
  }finally{rmSync(root,{recursive:true,force:true});}
},20000);
