export function setupWorkspaceSettings(){
  const dialog=document.querySelector('#settings-dialog'),mobile=matchMedia('(max-width:760px)');
  const panels=[...dialog.querySelectorAll('[data-settings-panel]')];
  const scroll=dialog.querySelector('.settings-scroll'),footer=dialog.querySelector('#preferences-form > .form-footer');
  let current='appearance';
  function show(section,{route=false}={}){
    if(section&&!panels.some(panel=>panel.dataset.settingsPanel===section))section='appearance';
    const overview=!section&&mobile.matches&&dialog.classList.contains('workspace-page');
    if(!overview)current=section||current;
    dialog.toggleAttribute('data-settings-overview',overview);
    dialog.dataset.category=overview?'':current;
    scroll.hidden=overview;
    if(dialog.classList.contains('workspace-page'))dialog.querySelector('#settings-title').textContent=mobile.matches&&!overview?dialog.querySelector(`[data-settings-section="${current}"]`).textContent:'Odwyn settings';
    panels.forEach(panel=>panel.hidden=overview||panel.dataset.settingsPanel!==current);
    dialog.querySelectorAll('[data-settings-section]').forEach(button=>!overview&&button.dataset.settingsSection===current?button.setAttribute('aria-current','page'):button.removeAttribute('aria-current'));
    footer.hidden=overview||['sharing','workspaces','tutorials'].includes(current);
    if(route&&dialog.classList.contains('workspace-page'))history[history.state?.odwynDestination?'pushState':'replaceState']({...history.state,settingsCategory:!!history.state?.odwynDestination},'','#settings/'+current);
    scroll.scrollTop=0;
    if(dialog.open&&mobile.matches&&dialog.classList.contains('workspace-page')){
      const target=overview?dialog.querySelector(`[data-settings-section="${current}"]`):dialog.querySelector('#settings-title');
      target.focus({preventScroll:true});
    }
  }
  dialog.querySelectorAll('[data-settings-section]').forEach(button=>button.onclick=()=>show(button.dataset.settingsSection,{route:mobile.matches}));
  dialog.querySelector('.modal-top').addEventListener('submit',event=>{
    if(!mobile.matches||!dialog.classList.contains('workspace-page')||dialog.hasAttribute('data-settings-overview'))return;
    event.preventDefault();
    if(history.state?.settingsCategory)history.back();
    else{history.replaceState(history.state,'','#settings');show(null);}
  });
  dialog.addEventListener('settings-open',()=>show(dialog.classList.contains('workspace-page')?null:'appearance'));
  dialog.addEventListener('settings-section',event=>show(event.detail));
  mobile.addEventListener('change',()=>show(current));
  show('appearance');
}
