import {test,expect} from 'bun:test';
import {validateTimezone,timeContext} from '../timezone.js';

test('timezone validation rejects invalid zones and ambiguous offsets',()=>{
  expect(validateTimezone('Asia/Jakarta')).toBe('Asia/Jakarta');
  expect(validateTimezone('UTC')).toBe('UTC');
  for(const value of ['',null,7,'GMT+7','Unknown/Zone','+07:00'])expect(()=>validateTimezone(value)).toThrow('Choose a valid IANA timezone');
});

test('tool context uses workspace dates and daylight saving for its reference instant',()=>{
  const instant=new Date('2026-12-05T18:30:00Z');
  expect(timeContext('Asia/Jakarta',instant)).toContain('12/06/2026, 01:30:00 GMT+07:00');
  expect(timeContext('America/New_York',new Date('2026-07-01T12:00:00Z'))).toContain('GMT-04:00');
  expect(timeContext('America/New_York',instant)).toContain('GMT-05:00');
  expect(timeContext('Asia/Jakarta',instant)).toContain('Unix timestamps');
});

test('workspace timezone persists through API saves and reaches provider instructions',async()=>{
  const {EventEmitter}=await import('node:events');
  const {mkdtempSync,rmSync}=await import('node:fs');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const {createApp}=await import('../server.js');
  const {openStore}=await import('../store.js');
  const {defaults}=await import('../public/profile.js');
  const directory=mkdtempSync(join(tmpdir(),'odwyn-timezone-')),calls=[];
  const codex=Object.assign(new EventEmitter(),{child:{},stop(){},async request(method,params){
    calls.push({method,params});
    if(method==='account/read')return {account:{type:'chatgpt'}};
    if(method.startsWith('thread/'))return {thread:{id:params?.threadId || 'timezone-thread'}};
    if(method==='turn/start')return {turn:{id:'timezone-turn',status:'inProgress'}};
    return {};
  }});
  const app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:'https://odwyn.test',codex,browser:{close:async()=>{}}});
  const headers={authorization:'Basic '+Buffer.from('owner:test-password-long-enough').toString('base64'),origin:'https://odwyn.test','content-type':'application/json'};
  const request=(body)=>app.fetch(new Request('https://odwyn.test/api/preferences',{method:'PUT',headers,body:JSON.stringify(body)}));
  try{
    expect((await request({text:'',timeZone:'Asia/Jakarta'})).status).toBe(200);
    expect(app.runtime.state.timeZone).toBe('Asia/Jakarta');
    expect((await request({text:'Unchanged timezone'})).status).toBe(200);
    expect((await request({text:'Must not save',timeZone:'Invalid/Timezone'})).status).toBe(400);
    expect(app.runtime.state.preferences).toBe('Unchanged timezone');
    expect(app.runtime.state.timeZone).toBe('Asia/Jakarta');
    const saved=openStore(directory);expect(saved.state.timeZone).toBe('Asia/Jakarta');saved.close();
    app.runtime.state.customization={...defaults};await app.runtime.refreshAccount();
    app.runtime.submit({prompt:'Check traffic since yesterday at 19:30.'});await app.runtime.drain();
    const instructions=calls.find(c=>c.method==='thread/start').params.developerInstructions;
    expect(instructions).toContain('Workspace timezone: Asia/Jakarta');
    expect(instructions).toContain('across ALL tools');
    expect(instructions).toContain('"type":"report"');
  }finally{await app.close();rmSync(directory,{recursive:true,force:true});}
});
