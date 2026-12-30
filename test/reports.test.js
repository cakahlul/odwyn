import {test,expect} from 'bun:test';
import {chromium} from 'playwright';
import {reportWorkflow,dashboardURL,capture,incomplete,recordEvidence,sheetAction} from '../reports.js';
import {validateWorkflow} from '../workflows.js';

const start='https://us5.datadoghq.com/dashboard/demo',sheet='https://docs.google.com/spreadsheets/d/demo/edit';
function fixture(){
  const workflow=validateWorkflow({name:'Daily success rate',taught:true,command:'daily',description:'Check yesterday\nLogin\nSMS\nThen write results in spreadsheet',
    steps:[{id:'open',type:'browser',action:{action:'navigate',url:start}},{id:'date',type:'browser',action:{action:'click',label:'27',tag:'button',origin:new URL(start).origin}},
      {id:'dest',type:'browser',action:{action:'navigate',url:sheet}},{id:'report',type:'agent',tools:[],prompt:'In the Reports sheet, check yesterday.'}]},{});
  const compiled=reportWorkflow(workflow);
  const step=compiled.steps[0];
  const dates=['2026-03-08','2026-03-09','America/New_York'];
  step.monitor.start=dashboardURL(start,...dates);
  const job={id:'job',status:'running',workflowStep:step,reportDates:dates,observed:true};
  return {workflow,compiled,job,url:step.monitor.start,range:dates.join(' ')};
}
test('preserves the lesson and verifies calendar windows even on DST days',()=>{
  const {workflow,compiled,job,url,range}=fixture();
  expect(workflow.steps.length).toBe(4);
  expect(compiled.steps.length).toBe(1);
  expect(JSON.stringify(compiled.steps)).not.toContain('"27"');
  const q=new URL(url).searchParams;
  expect(q.get('to_ts')-q.get('from_ts')).toBe(23*3600000);
  const value={item:1,widget:'Login',percent:98,range};
  recordEvidence(job,{action:'read'},{url:start,text:'24h Login 98%'});
  expect(()=>capture(job,value)).toThrow();
  recordEvidence(job,{action:'read'},{url,text:'Login 98%'});
  expect(()=>capture(job,{...value,percent:99})).toThrow();
  expect(()=>capture(job,{...value,range:'24h'})).toThrow();
  expect(capture(job,value).missing).toEqual(['SMS']);
  expect(incomplete(job)).toContain('SMS');
  recordEvidence(job,{action:'screenshot'},{url,image:'image'});
  capture(job,{...value,item:2,widget:'SMS'});
  expect(incomplete(job)).toContain('spreadsheet');
});

test('spreadsheet approval, conflict checks and readback after reload in a local browser fixture',async()=>{
  const instance=await chromium.launch();
  const tick=setInterval(()=>{},20); // Keep Bun polling the Playwright pipe in this isolated test.
  try{
    const page=await instance.newPage();
    page.setDefaultTimeout(3000);
    await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:`<div class="docs-sheet-active-tab"><button class="docs-sheet-tab-name">Reports</button></div>
      <input id="t-name-box"><div id="t-formula-bar-input"></div><input id="grid">
      <script>
      const box=document.querySelector('#t-name-box'),bar=document.querySelector('#t-formula-bar-input');
      Object.assign(localStorage,{A2:'Login',A3:'SMS',B1:'03-07-2026'});
      box.onkeydown=e=>{if(e.key==='Enter'){grid.value='';grid.focus();bar.innerText=localStorage[box.value]||''}};
      grid.oninput=()=>{if(box.value==='C2'&&/^\\d$/.test(grid.value)){grid.value+='%';grid.setSelectionRange(1,1);}bar.innerText=grid.value};
      grid.onkeydown=e=>{if(e.key==='Enter')localStorage[box.value]=grid.value};
      </script>`}));
    const {job}=fixture();
    const browser={page,owner:'job',serial:fn=>fn(),action:a=>page.goto(a.url)};
    const runtime={browser,active:job,waitForOwner:async(j,details)=>{
      expect(details.detail).toContain('Login (Login rate) → Login C2 99%');
      return {decision:'allow'};
    }};
    const publish={action:'publish',tab:'Reports',header:'C1',labelCells:['A2','A3']};
    await expect(sheetAction(runtime,job,publish)).rejects.toThrow('Capture all');
    await sheetAction(runtime,job,{action:'inspect'});
    job.reportValues={1:{percent:99,widget:'Login rate'},2:{percent:98.65,widget:'SMS rate'}};
    await page.evaluate(()=>localStorage.C2='=1');
    await expect(sheetAction(runtime,job,publish)).rejects.toThrow('formula');
    await page.evaluate(()=>delete localStorage.C2);
    await expect(sheetAction({...runtime,waitForOwner:async()=>({decision:'deny'})},job,publish)).rejects.toThrow('declined');
    expect(await page.evaluate(()=>localStorage.C1)).toBeUndefined();
    const retry={...job,sheetAttempted:false,interactionMode:'allow'},events=[];
    await sheetAction({...runtime,active:retry,event:(...args)=>events.push(args),waitForOwner:async()=>{throw Error('Always approve must not ask.');}},retry,publish);
    expect(events[0][2]).toContain('C2 99%');
    expect(incomplete(retry)).toBeUndefined();
    expect(await page.evaluate(()=>[localStorage.C1,localStorage.C2,localStorage.C3])).toEqual(['03-08-2026','99%','98.65%']);
  }finally{clearInterval(tick);await instance.close();}
},65000);
