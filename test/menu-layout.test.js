import {test,expect} from 'bun:test';
import {EventEmitter} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium,webkit} from 'playwright';
import {createApp} from '../server.js';
import {createRoom} from '../store.js';
import {defaults} from '../public/profile.js';
import {newPageWithoutTutorials} from '../tests/browser-page.js';
for(const engine of [chromium,webkit])test(engine.name()+' menu layouts fit long workspace content',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'odwyn-menu-'));let app;
  const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:(req,srv)=>app.fetch(req,srv)});
  app=createApp({directory,user:'owner',password:'test-password-long-enough',origin:server.url.origin,codex:Object.assign(new EventEmitter(),{request:async()=>({account:null}),stop(){}}),browser:{close:async()=>{}}});
  app.runtime.state.customization={...defaults,name:'Odwyn'};app.runtime.state.globalProvider.configured=true;app.runtime.state.agents[0].provider.configured=true;app.runtime.changed();
  const primary=app.runtime.state.agents[0];
  for(let i=1;i<5;i++)app.runtime.state.agents.push({id:'peer'+i,customization:{...defaults,name:'Agent '+i,specialization:i===4?'LongUnbrokenText'.repeat(12):'You are a member of a software engineering team. '.repeat(5)},provider:{...primary.provider}});
  createRoom(app.runtime.state,{title:'Planning'.repeat(8),memberIds:[primary.id,'peer1']});
  app.runtime.changed();
  const browser=await engine.launch(),page=await newPageWithoutTutorials(browser,{httpCredentials:{username:'owner',password:'test-password-long-enough'},reducedMotion:'reduce'});
  page.setDefaultTimeout(6000);
  const failures=[];
  try{
    await page.goto(server.url.href);
    await page.waitForSelector('.home');
    const routes=['home','agents','conversations','tools','settings','settings/appearance','settings/provider','settings/preferences','settings/workspaces','settings/sharing','routines','workflows','skills','connections','knowledge','files','audit','runs','chat'];
    for(const route of routes){
      await page.evaluate(hash=>location.hash=hash,route);
      const [name,category]=route.split('/');
      const destination=['agents','conversations','tools','settings'].includes(name);
      await page.waitForFunction(({name,category,destination})=>{
        const root=document.documentElement.dataset;
        return destination?root.destination===name&&(!category||document.querySelector('#settings-dialog').dataset.category===category):!root.destination&&root.screen===name;
      },{name,category,destination});
      for(const width of [320,402,768,1440]){
        await page.setViewportSize({width,height:840});
        const issues=await page.evaluate(async()=>{
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          const errors=[];
          for(const node of document.querySelectorAll('.topbar,.shell,.workspace-page[open],.workspace-page[open] .settings-scroll,.sidebar-agent-list,.sidebar-agent-row,#view,#view>section,.workspace-dock')){
            if(!node.clientWidth || !node.getClientRects().length)continue;
            if(node.scrollWidth>node.clientWidth+2)errors.push([node.id||node.className,node.scrollWidth-node.clientWidth]);
          }
          const menu=document.querySelector('#agents-dialog[open] .agent-menu');
          if(menu){
            menu.open=true;
            const rect=menu.querySelector('.agent-menu-actions').getBoundingClientRect();
            const pane=menu.closest('dialog').getBoundingClientRect();
            if(rect.top<pane.top||rect.right>pane.right||rect.left<pane.left)errors.push(['agent menu',rect.top,pane.top]);
            menu.open=false;
          }
          return errors;
        });
        if(issues.length)failures.push([route,width,issues]);
      }
    }
    expect(failures).toEqual([]);
  }finally{await browser.close();await app.close();server.stop(true);rmSync(directory,{recursive:true,force:true});}
},120000);
