// Existing UI checks exercise their own flows; tutorial checks use a fresh page.
export async function newPageWithoutTutorials(browserOrContext, options) {
 const page=await browserOrContext.newPage(options);
 await page.addInitScript(()=>{
  if(window!==window.top)return;
  const workspace=new URLSearchParams(location.search).get('workspace')||'default';
  localStorage.setItem('odwyn-tutorials'+(workspace==='default'?'':':'+workspace),JSON.stringify({hidden:true,seen:[]}));
 });
 return page;
}

// Follow the same overflow menu as users when workspace controls are hidden in chat.
export async function chatAction(page,selector){
 let target=page.locator(selector);
 if(!await target.isVisible()){
  const menu=page.locator('#conversation-menu');
  if(!await menu.evaluate(node=>node.matches(':popover-open')))await page.locator('#conversation-menu-open').click();
  if(['#settings-open','#agents-open','#tools-open','#menu-button'].includes(selector))target=page.locator(`[data-chat-nav="${selector.slice(1)}"]`);
  else if(selector.includes('[data-view=home]'))target=menu.locator('[data-view=home]');
 }
 await target.click();
}
