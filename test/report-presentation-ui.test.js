import {test,expect} from 'bun:test';
import {EventEmitter} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {createApp} from '../server.js';
import {defaults} from '../public/profile.js';
import {newPageWithoutTutorials} from '../tests/browser-page.js';

test('workspace timezone saves and reports fit mobile and desktop without losing error details',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-report-layout-'));
  const codex=Object.assign(new EventEmitter(),{request:async()=>({account:null}),stop(){}});
  let app;const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:request=>app.fetch(request)});
  app=createApp({directory,origin:server.url.origin,user:'owner',password:'test-password-long-enough',codex,browser:{close:async()=>{}}});
  app.runtime.state.customization={...defaults};app.runtime.state.provider.configured=true;app.runtime.state.globalProvider.configured=true;
  const browser=await chromium.launch();
  const context=await browser.newContext({httpCredentials:{username:'owner',password:'test-password-long-enough'}});
  const page=await newPageWithoutTutorials(context),errors=[];page.on('pageerror',error=>errors.push(error.message));
  const report={type:'report',title:'amar-smbcentralizelogin · /auth.AuthService/ExecuteActionsEmail',tone:'warning',detail:'December 5, 19:30–December 6, 12:14 GMT+7 · Indexed traces only; full traffic unavailable.',facts:[{label:'Success rate',value:'94.15%'},{label:'Indexed requests',value:171},{label:'Success',value:161},{label:'Errors',value:10},{label:'Error breakdown',value:'gRPC 3 INVALID_ARGUMENT × 9; 16 UNAUTHENTICATED × 1'}],url:'https://example.com/traces'};
  const table='| Service and endpoint | Indexed requests | Success | Errors | Success rate | Error status breakdown |\n|---|---:|---:|---:|---:|---|\n| `amar-smbcentralizelogin` · `/auth.AuthService/ExecuteActionsEmail` | 171 | 161 | 10 | **94.15%** | gRPC `3 INVALID_ARGUMENT` × 9; `16 UNAUTHENTICATED` × 1 |';
  const render=text=>page.evaluate(async text=>{
    const {richText}=await import('/ui.js');document.querySelector('#agent-workspace').classList.remove('chat-start');
    const view=document.querySelector('#view');view.innerHTML='<div class="conversation"><article class="message message-assistant"></article></div>';view.querySelector('article').append(richText(text));
  },text);
  try{
    await page.goto(server.url.href+'#chat');await page.locator('.welcome').waitFor();
    await page.locator('#settings-open').evaluate(button=>button.click());
    await page.locator('[data-settings-section=preferences]').click();
    await page.locator('#workspace-timezone').selectOption('Asia/Jakarta');
    const saved=page.waitForResponse(response=>response.url().includes('/api/preferences')&&response.request().method()==='PUT');
    await page.locator('#preferences-form > .form-footer button').click();const response=await saved;expect(await response.text()).toBe('{"ok":true}');
    expect(app.runtime.state.timeZone).toBe('Asia/Jakarta');
    await page.locator('#settings-dialog').evaluate(dialog=>dialog.close());
    await page.locator('#settings-open').evaluate(button=>button.click());await page.locator('[data-settings-section=preferences]').click();
    expect(await page.locator('#workspace-timezone').inputValue()).toBe('Asia/Jakarta');await page.locator('#settings-dialog').evaluate(dialog=>dialog.close());
    for(const width of [320,390,768,1440]){
      await page.setViewportSize({width,height:900});
      await render('```odwyn\n'+JSON.stringify(report)+'\n```');
      expect(await page.locator('.answer-report').count()).toBe(1);
      expect(await page.locator('.answer-report').innerText()).toContain('INVALID_ARGUMENT');
      expect(await page.locator('.answer-report').evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);
      expect(await page.locator('.message-text').evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);
      await render(table);
      expect(await page.locator('td[data-label="Success rate"]').innerText()).toContain('94.15%');
      expect(await page.locator('td').first().getAttribute('data-label')).toBe('Service and endpoint');
      if(width<=700){
        expect(await page.locator('.table-scroll').evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);
        expect(await page.locator('tbody tr').evaluate(node=>node.getBoundingClientRect().height)).toBeLessThan(650);
      }
    }
    await render('```odwyn\n'+JSON.stringify({...report,title:'<img src=x onerror=alert(1)>',url:'javascript:alert(1)'})+'\n```');
    expect(await page.locator('.answer-report img,.answer-report a').count()).toBe(0);
    await render('```odwyn\n'+JSON.stringify({...report,facts:[{label:'Bad',value:{nested:true}}]})+'\n```');
    expect(await page.locator('.answer-report').count()).toBe(0);
    expect(await page.locator('#view .message-text pre').count()).toBe(1);
    expect(errors).toEqual([]);
  }finally{await browser.close();server.stop(true);await app.close();rmSync(directory,{recursive:true,force:true});}
},30_000);
