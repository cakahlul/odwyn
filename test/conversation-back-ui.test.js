import {test,expect} from 'bun:test';
import {EventEmitter} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium,webkit} from 'playwright';
import {createApp} from '../server.js';
import {defaults} from '../public/profile.js';
import {newPageWithoutTutorials} from '../tests/browser-page.js';

for(const engine of [chromium,webkit])test(engine.name()+' browser Back restores conversations and preserves the selected chat',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'odwyn-history-back-'));let app;
 const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>app.fetch(req,srv)});
 const codex=Object.assign(new EventEmitter(),{request:async()=>({account:null}),stop(){}});
 app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:server.url.origin,providerOptions:{codex}});
 const state=app.runtime.state,agent=state.agents[0],at=new Date().toISOString();
 state.globalProvider.configured=agent.provider.configured=true;state.customization=agent.customization={...defaults,name:'Fixture'};
 state.agents.push({id:'peer',customization:{...defaults,name:'Peer'},provider:{...agent.provider}});
 state.conversations=[{id:'peer-fixture',agentId:'peer',title:'Peer example',createdAt:at,messages:[{id:'peer-m',role:'user',text:'Hello peer',at}]},{id:'history-fixture',agentId:agent.id,title:'Example',createdAt:at,messages:[{id:'m',role:'user',text:'Hello',at}]}];app.runtime.changed();
 const browser=await engine.launch(),page=await newPageWithoutTutorials(browser,{httpCredentials:{username:'owner',password:'test-password-long-enough'},viewport:{width:390,height:844}});
 try{
  await page.goto(server.url.href+'#home');await page.locator('.home').waitFor();
  await page.locator('#menu-button').click();await page.locator('#search-dialog[open]').waitFor();expect(new URL(page.url()).hash).toBe('#conversations');
  await page.goBack();await page.locator('#search-dialog').waitFor({state:'hidden'});expect(new URL(page.url()).hash).toBe('#home');
  await page.locator('#menu-button').click();await page.locator('#history [data-conversation="history-fixture"]').click();
  await page.waitForURL('**/#chat/history-fixture');await page.goBack();await page.locator('#search-dialog[open]').waitFor();
  await page.goForward();await page.waitForURL('**/#chat/history-fixture');await page.locator('#search-dialog').waitFor({state:'hidden'});
  await page.locator('#prompt').fill('Unsent draft');await page.locator('#chat-history').click();await page.locator('#search-dialog[open]').waitFor();
  await page.goBack();await page.locator('#search-dialog').waitFor({state:'hidden'});expect(await page.locator('#prompt').inputValue()).toBe('Unsent draft');
  await page.goForward();await page.locator('#search-dialog[open]').waitFor();expect(await page.locator('#history-filter').inputValue()).toBe(agent.id);
  await page.locator('#history-filter').selectOption('');await page.locator('#history [data-conversation="peer-fixture"]').click();
  await page.waitForURL('**/#chat/peer-fixture');await page.goBack();await page.locator('#search-dialog[open]').waitFor();
  await page.waitForFunction(()=>!document.querySelector('#agent-workspace').inert);await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));expect(new URL(page.url()).hash).toBe('#conversations');expect(await page.locator('#search-dialog').evaluate(node=>node.open)).toBe(true);
  await page.goForward();await page.waitForURL('**/#chat/peer-fixture');await page.waitForFunction(()=>!document.querySelector('#agent-workspace').inert);
  expect(await page.locator('#agent-name').innerText()).toContain('Peer');
  await page.locator('#chat-history').click();await page.locator('#history-filter').selectOption(agent.id);
  await page.locator('#search-dialog [data-new-chat]').click();await page.waitForURL('**/#chat');await page.waitForFunction(()=>!document.querySelector('#agent-workspace').inert);
  expect(await page.locator('#agent-name').innerText()).toBe('Fixture');
  await page.goBack();await page.locator('#search-dialog[open]').waitFor();expect(await page.locator('#history-filter').inputValue()).toBe(agent.id);
  await page.goto(server.url.href+'#conversations/%ZZ');await page.locator('#search-dialog[open]').waitFor();
  await page.getByRole('button',{name:'Close conversations'}).click();await page.waitForURL('**/#home');
 }finally{await browser.close();server.stop(true);await app.close();rmSync(directory,{recursive:true,force:true});}
},30000);
