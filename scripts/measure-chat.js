import {EventEmitter} from 'node:events';
import {mkdtempSync,rmSync,mkdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {createApp} from '../server.js';
import {createJob} from '../store.js';
import {defaults} from '../public/profile.js';
import {newPageWithoutTutorials} from '../tests/browser-page.js';

const phase=process.argv[2]||'after',output=resolve('artifacts/chat-redesign');
mkdirSync(output,{recursive:true});
const results=[],live=phase.includes('3d');
for(const [engine,width,height] of [[chromium,390,844],[webkit,390,844],[chromium,800,900],[chromium,1440,1000]]){
  const name=engine.name()+'-'+width,directory=mkdtempSync(join(tmpdir(),'odwyn-measure-'));let app,browser;
  const codex=Object.assign(new EventEmitter(),{stop(){},request:async method=>method==='account/read'?{account:{type:'chatgpt'}}:method.startsWith('thread/')?{thread:{id:'fixture-thread'}}:{turn:{id:'fixture-turn'}}});
  let server;
  try{
    server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>app.fetch(req,srv)});
    app=createApp({directory,user:'owner',password:'benchmark-password-only',origin:server.url.origin,codex,browser:{close:async()=>{}}});
    app.runtime.state.customization={...defaults,name:'Aragorn',...(live?{character:'moro'}:{})};app.runtime.state.globalProvider.configured=true;await app.runtime.refreshAccount();
    const seed=createJob(app.runtime.state,{prompt:'Release planning'});seed.status='completed';
    const conversation=app.runtime.conversation(seed);
    for(let n=0;n<16;n++)conversation.messages.push({id:'fixture-'+n,role:n%3?'assistant':'user',agentId:seed.agentId,at:new Date(Date.UTC(2026,0,1,12,n)).toISOString(),text:n%3?'The release is ready for review.\n\n- Tests passed.\n- Review the migration before deployment.\n\n```js\nconst status = "ready for review";\n```':'Keep the existing permissions and send me the result.'});
    app.runtime.changed();
    browser=await engine.launch(engine===chromium&&live?{args:['--enable-unsafe-swiftshader']}:{});
    const page=await newPageWithoutTutorials(browser,{httpCredentials:{username:'owner',password:'benchmark-password-only'},viewport:{width,height},isMobile:width===390,hasTouch:width===390});
    await page.addInitScript(live=>{
      if(window!==window.top)return;
      if(live)localStorage.setItem('odwyn-character-motion','true');
      window.chatMeasures={tap:null,sse:[],pending:null};
      document.addEventListener('pointerdown',event=>{if(event.target.closest('#send-button'))window.chatMeasures.tap=performance.now();},true);
      const Native=window.EventSource;
      window.EventSource=class extends Native{constructor(...args){super(...args);this.addEventListener('chat',event=>{const change=JSON.parse(event.data);window.chatMeasures.pending={start:performance.now(),text:change.message.text};});}};
      let scheduled=false;
      new MutationObserver(()=>{
        if(scheduled)return;scheduled=true;
        requestAnimationFrame(()=>requestAnimationFrame(()=>{
          scheduled=false;const data=window.chatMeasures;
          if(data.tap && [...document.querySelectorAll('.message-user .message-text')].some(node=>node.textContent.includes('Measure this message'))){data.tapPaint=performance.now()-data.tap;data.tap=null;}
          if(data.pending && [...document.querySelectorAll('.message-assistant .message-text')].some(node=>node.textContent.includes(data.pending.text))){data.sse.push(performance.now()-data.pending.start);data.pending=null;}
        }));
      }).observe(document,{subtree:true,childList:true,characterData:true});
    },live);
    await page.goto(server.url.href+'#chat');await page.locator('#prompt').waitFor();
    await page.screenshot({path:join(output,phase+'-empty-'+name+'.png'),animations:'disabled'});
    await page.goto(server.url.href+'?fixture=thread#chat/'+conversation.id);await page.locator('#messages article').first().waitFor();
    if(live)await page.waitForFunction(()=>document.querySelector('.character-live canvas')||document.querySelector('#character-motion-status').textContent.startsWith('Using a static portrait'));
    await page.screenshot({path:join(output,phase+'-'+name+'.png'),animations:'disabled'});
    const space=await page.evaluate(()=>{
      const box=selector=>{const node=document.querySelector(selector);return node && getComputedStyle(node).display!=='none'?node.getBoundingClientRect().height:0;};
      return {viewport:innerHeight,transcript:box('#view'),header:box('.topbar'),composer:box('#composer'),navigation:box('.workspace-dock'),assistantWidth:document.querySelector('.message-assistant .message-bubble').getBoundingClientRect().width};
    });
    await page.locator('#prompt').fill('Measure this message');await page.locator('#send-button').click();
    await page.waitForFunction(()=>window.chatMeasures.tapPaint>0);
    await app.runtime.drain();const job=app.runtime.state.jobs[0];
    for(let n=0;n<12;n++){
      codex.emit('notification',{method:'item/agentMessage/delta',params:{threadId:job.threadId,turnId:job.turnId,itemId:'measured-reply',delta:'Measured response '+n+'. '}});
      await page.waitForFunction(count=>window.chatMeasures.sse.length>=count,n+1);
    }
    if(live)await page.waitForTimeout(2500);
    const timing=await page.evaluate(()=>({tapToPaintMs:window.chatMeasures.tapPaint,sseToPaintMs:window.chatMeasures.sse,character:{live:!!document.querySelector('.character-live canvas'),status:document.querySelector('#character-motion-status').textContent,render:document.querySelector('.character-canvas')?{...document.querySelector('.character-canvas').dataset}:null}}));
    assert(timing.sseToPaintMs.length===12);results.push({client:name,kind:engine===webkit?'Playwright WebKit at iPhone width':'Chromium browser',space,...timing});
    await page.screenshot({path:join(output,phase+'-working-'+name+'.png'),animations:'disabled'});
  }catch(error){results.push({client:name,unverified:String(error)});}
  finally{await browser?.close();await app?.close();server?.stop(true);rmSync(directory,{recursive:true,force:true});}
}
writeFileSync(join(output,phase+'.json'),JSON.stringify({phase,fixture:'16 fixed messages, 390/800/1440 CSS px; two animation frames after DOM change; mocked provider; 12 SSE samples',results},null,2));
console.log(JSON.stringify(results));
