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

// Use the workspace sheet or chat preferences when a control is tucked away.
export async function chatAction(page,selector){
 if(["#agents-open","#settings-open","#tools-open"].includes(selector))await page.locator(selector+":visible, #chat-workspace-open:visible").first().waitFor();
 let target=page.locator(selector);
 if(!await target.isVisible()){
  if(selector==='#menu-button')target=page.locator('#search-open');
  else if(['#settings-open','#agents-open','#tools-open'].includes(selector))target=page.locator(`[data-chat-nav="${selector.slice(1)}"]`);
  else if(selector.includes('[data-view=home]'))target=page.locator('#chat-workspace-menu [data-view=home]');
  const menu=await target.evaluate(node=>node.closest('[popover]')?.id);
  if(menu && !await page.locator('#'+menu).evaluate(node=>node.matches(':popover-open'))){
   await page.locator(menu==='chat-workspace-menu'?'#chat-workspace-open':'#conversation-menu-open').click();
  }
 }
 await target.click();
}
