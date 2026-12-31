import {storageKey, workspaceUrl, $, esc, icon, api, handleError } from './ui.js';

let frame = null; let frameBusy = false; let refreshPending=false; let getState; let emptyMarkup;
const minimizedPreviews = new Set();
let locationLoaded=false;
const desktop = /^OdwynDesktop\//.test(navigator.userAgent);
let previewJobId = null, takeoverActive = false, contentHome;
export function setBrowserVisible(visible, {activity = false} = {}) {
  if(!desktop&&visible&&!activity&&getState?.()?.runtime.takeover){openTakeover();return;}
  document.body.classList.toggle('browser-closed', !visible);
  const toggle = $('#browser-toggle'), panel = $('#browser-panel');
  if (!visible && panel.contains(document.activeElement)) (toggle.getClientRects().length?toggle:$('#conversation-menu-open')).focus();
  panel.inert = !visible;
  toggle.setAttribute('aria-expanded', String(visible));
  toggle.title = visible ? 'Hide browser panel' : 'Open browser panel';
  toggle.setAttribute('aria-label', toggle.title);
  if (visible) void refreshFrame();
}

function openTakeover(){
  const modal=$(guided?'#teach-demo':'#browser-takeover-dialog');
  $('#demo-address').hidden=$('#demo-zoom').hidden=!guided;
  $('#demo-keys').open=!guided;
  $('#demo-keys summary').hidden=!guided;
  $(guided?'#demo-host':'#browser-takeover-host').append($('#browser-content'));
  $('#browser-content').hidden=false;
  document.body.classList.add('browser-closed');$('#browser-panel').inert=true;
  $('#browser-toggle').setAttribute('aria-expanded','true');
  $('#browser-toggle').setAttribute('aria-controls',modal.id);
  if(!modal.open)modal.showModal();
  void refreshFrame();
}
function minimizeTakeover(){
  $('#browser-takeover-dialog').close();
  $('#browser-toggle').setAttribute('aria-expanded','false');
  $('#conversation-menu-open').focus();
}

function updateConversationFrame() {
  const preview = $('#conversation-browser');
  if (!preview) return;
  const current = frame?.jobId === preview.dataset.job || frame?.jobId === undefined && getState()?.runtime.activeJobId === preview.dataset.job ? frame : null;
  const image = $('#conversation-browser-image'), status = $('#conversation-browser-status');
  image.hidden = !current?.image || !!current?.loading;
  if (current?.image) image.src = `data:image/jpeg;base64,${current.image}`;
  else image.removeAttribute('src');
  status.hidden = !!current?.image && !current?.loading && !current?.error && !current?.issue;
  status.textContent = current?.error||current?.issue|| (current?.dialog ? `Website confirmation: ${current.dialog}. Open browser controls to respond.` : current?.loading ? 'Waiting for the popup website to open…' : 'Waiting for the browser preview…');
  $('#conversation-browser-url').textContent = current?.loading ? 'Waiting for popup website…' : current?.url === 'about:blank' ? 'Ready for a website' : current?.url || '';
}

export async function refreshFrame() {
  if(frameBusy){refreshPending=true;return;}
  if (desktop || document.hidden || (document.body.classList.contains('browser-closed') && !$('#conversation-browser')?.open && !$('#browser-takeover-dialog').open && !$('#teach-demo').open)) return;
  frameBusy = true;
  try {
    const response = await fetch(workspaceUrl('/api/browser/frame'), { signal: AbortSignal.timeout(50_000) });
    if (!response.ok) throw new Error('Browser preview unavailable');
    frame = await response.json();
    $('#browser-preview-status').textContent=frame?.error || (guided?frame?.issue||'':[frame?.engine,frame?.httpStatus?'HTTP '+frame.httpStatus:'',frame?.issue].filter(Boolean).join(' · '));
    updateConversationFrame();
    if (!frame) {
      if ($('#browser-image') || $('.browser-dialog')) $('#browser-viewport').innerHTML = emptyMarkup;
      $('#browser-url').textContent = 'No page open'; $('#browser-url').title=''; $('#browser-tabs')?.remove(); return;
    }
    const current = $('#browser-viewport');
    if (frame.dialog) current.innerHTML = `<div class="browser-dialog"><h2>Website confirmation</h2><p>${esc(frame.dialog)}</p><button class="secondary-button" data-dialog="accept">Accept</button><button class="secondary-button" data-dialog="dismiss">Dismiss</button></div>`;
    else if (frame.image) {
      let image = $('#browser-image');
      if (!image) {
        current.innerHTML='<div id="page-scroll" tabindex="0" role="region" aria-label="Scroll website"><div><img id="browser-image" alt="Live browser preview" draggable="false"></div></div>';
        image=$('#browser-image');
        $('#page-scroll').onscroll=scrollPage;
      }
      const area=$('#page-scroll');
      // A preview can arrive before the local scroll event fires.
      if(area.synced)scrollPage.call(area);
      if(!pendingScroll&&!scrolling && frame.scroll && getState()?.runtime.takeover){
        const {left,top,width,height}=frame.scroll;
        area.style.setProperty('--extra-x',Math.max(0,width)+'px');
        area.style.setProperty('--extra-y',Math.max(0,height)+'px');
        area.scrollTo(left,top);
        area.synced=[area.scrollLeft,area.scrollTop];
      }
      image.src = `data:image/jpeg;base64,${frame.image}`;
    } else if(frame.error&&$('#browser-image')){current.innerHTML='<p class="browser-empty">Waiting for a fresh browser preview…</p>';}
    $('#browser-url').textContent = frame.loading ? 'Waiting for popup website…' : frame.url === 'about:blank' ? 'Ready for a website' : frame.url;
    $('#browser-url').title = frame.url;
    const tabs = frame.tabs || [];
    let select = $('#browser-tabs');
    if (tabs.length > 1) {
      if (!select) { select = document.createElement('select'); select.id = 'browser-tabs'; select.setAttribute('aria-label','Browser tab'); $('#browser-navigate').before(select); }
      const options = tabs.map(tab => `<option value="${tab.index}" ${tab.active ? 'selected' : ''}>${esc(tab.url === 'about:blank' ? 'New tab' : tab.url)}</option>`).join('');
      if (select.innerHTML !== options) select.innerHTML = options;
    } else select?.remove();
  } catch {
    if(frame)frame={...frame,error:'Preview unavailable. Retrying…'};
    $('#browser-preview-status').textContent='Preview unavailable. Retrying…';
    const status = $('#conversation-browser-status');
    if (status) { status.hidden = false; status.textContent = 'Preview unavailable. Retrying…'; }
  } finally {
    frameBusy=false;
    if(refreshPending){refreshPending=false;void refreshFrame();}
  }
}

function positionPreviewButton() {
  const restore = $('[data-restore-browser]');
  if (!restore) return;
  restore.style.top = `${$('#view').getBoundingClientRect().top + 12}px`;
  restore.style.right = `${innerWidth - $('#main').getBoundingClientRect().right + 16}px`;
}

export function updateBrowser(state) {
  if (desktop) return;
  const preview = $('#conversation-browser'), restore = $('[data-restore-browser]');
  if (preview && previewJobId !== preview.dataset.job) {
    previewJobId = preview.dataset.job; frame = null;
    if (!state.runtime.takeover) setBrowserVisible(false);
  }
  if (preview && !preview.dataset.ready) {
    preview.dataset.ready = 'true';
    preview.open = !minimizedPreviews.has(preview.dataset.job);
    preview.hidden = !preview.open; restore.hidden = preview.open;
    preview.ontoggle = () => {
      if (!preview.isConnected) return;
      preview.hidden = !preview.open; restore.hidden = preview.open;
      if (!preview.open) restore.focus({preventScroll:true});
      if (preview.open) { minimizedPreviews.delete(preview.dataset.job); void refreshFrame(); }
      else minimizedPreviews.add(preview.dataset.job);
    };
    restore.onclick = () => { preview.hidden = false; preview.open = true; restore.hidden = true; preview.querySelector('summary').focus({preventScroll:true}); preview.scrollIntoView({block:'nearest'}); };
    preview.querySelector('[data-browser-controls]').onclick = () => { setBrowserVisible(true); $('#browser-tab').click(); $('#takeover-button').focus(); };
  }
  positionPreviewButton();
  updateConversationFrame();
  if (preview?.open && frame?.jobId !== preview.dataset.job) void refreshFrame();
  const controlled = state.runtime.takeover;
  $('#browser-end').hidden=!state.runtime.browserOpen&&!controlled;
  if(!controlled)pendingScroll=null;
  const repair=state.jobs.find(j=>j.id===state.runtime.activeJobId && j.pending?.repair)?.pending.id;
  $('#repair-option').hidden=!repair || !controlled;
  if(!controlled || $('#repair-next').value!==repair)$('#repair-next').checked=false;
  $('#repair-next').value=repair||'';
  if(controlled&&!takeoverActive){
    try{
      const draft=JSON.parse(sessionStorage.getItem(lessonKey));
      if(!lesson && draft?.guided && Array.isArray(draft.steps)){
        guided=true;paused=true;
        $('#demo-goal').textContent='Paused after reload. Add your goal again under Recording details, then resume.';
        $('#teach-options').open=true;
        setLesson(draft.steps);
      }else if(!lesson && Array.isArray(draft)){paused=true;setLesson(draft);}
    }catch{ /* A missing draft starts a clean session. */ }
    const location=state.browserLocation;
    if(location || !locationLoaded){
      $('#browser-latitude').value=location?.latitude ?? '';
      $('#browser-longitude').value=location?.longitude ?? '';
      $('#browser-remember-location').checked=!!location;
      locationLoaded=true;
    }
  }
  $('#takeover-button').innerHTML = controlled ? `Hand back ${icon('play')}` : `Take control ${icon('cursor')}`;
  $('#control-state').textContent = controlled ? 'You’re in control' : state.runtime.activeJobId ? `${state.runtime.activeAgentName || state.customization?.name || 'Odwyn'} is working` : state.runtime.browserOpen ? 'Browser open' : 'Browser closed';
  $('#takeover-controls').hidden = !controlled; $('#browser-navigate').hidden = !controlled;
  $('#browser-viewport').classList.toggle('controlled', controlled);
  $('#panel-footer-text').textContent = controlled ? 'Finish your step, then hand the browser back.' : 'Agent actions appear in Activity.';
  if(controlled&&!takeoverActive)openTakeover();
  else if(!controlled&&takeoverActive){
    const wasGuided=guided;
    $('#teach-demo').close();
    $('#demo-address').hidden=$('#demo-zoom').hidden=true;
    $('#teach-demo').classList.remove('change-address','zoomed');
    $('#demo-zoom').textContent='Zoom in';
    guided=false;
    setLesson(null);
    $('#browser-select').hidden=true;
    $('#browser-select select').replaceChildren();
    $('#browser-select').onsubmit=null;
    $('#browser-takeover-dialog').close();contentHome.after($('#browser-content'));
    $('#browser-content').hidden = $('#browser-tab').getAttribute('aria-selected') !== 'true';
    $('#browser-toggle').setAttribute('aria-controls','browser-panel');setBrowserVisible(!wasGuided);
  }
  takeoverActive=controlled;
}

async function control(enabled = !getState()?.runtime.takeover) {
  try { await api('/api/browser/takeover', { enabled }); await refreshFrame(); }
  catch (error) { handleError(error); }
}
let lesson, paused=false, guided=false;
const lessonKey=storageKey('odwyn-teaching');
let views=[];
function saveRecording(){
  try{
    if(lesson)sessionStorage.setItem(lessonKey,JSON.stringify(guided?{guided,steps:lesson}:lesson));
    else sessionStorage.removeItem(lessonKey);
  }catch{ /* Storage can be disabled in private windows. */ }
}
function stepText(step){
  return step.instruction+(step.focus?' · '+step.focus:'')+(step.warning?' — '+step.warning:'');
}
function setLesson(steps){
  if(!steps)views=[];
  $('#teach-view').hidden=paused;
  $('#teach-clear').hidden=!views.length;
  lesson=steps;
  if(!steps)paused=false;
  saveRecording();
  const focus=$('#focus-step');
  focus.replaceChildren();
  steps?.forEach((step,i)=>{
    if(step.action)focus.add(new Option((i+1)+'. '+step.instruction,String(i)));
  });
  $('#teach-focus').hidden=!focus.length||paused;
  $('#teach-focus').open=false;
  focus.selectedIndex=focus.length-1;
  $('#focus-note').value=steps?.[focus.value]?.focus||'';
  $('#teach-pause').textContent=paused?'Resume':'Pause';
  $('#teach-undo').disabled=!steps?.length;
  $('#teach-check').hidden=paused;
  $('#teach-search').hidden=paused||!getState()?.runtime.webSearch;
  $('#teach-search').reset();
  $('#teach-results').replaceChildren();
  $('#teach-start').hidden=!!steps;
  if(!steps || !guided)$('#teach-options').open=true;
  $('#teach-session').hidden=!steps;
  $('#teach-list').replaceChildren();
  if(!steps)return;
  $('#teach-count').textContent=(paused?'Paused':'Recording')+' · '+steps.length+(steps.length===1?' step':' steps');
  $('#teach-done').disabled=$('#teach-finish').disabled=!steps.length;
  for(const step of steps){
    const item=document.createElement('li');
    item.textContent=stepText(step);
    if(step.field)item.title='Run input: '+step.field;
    $('#teach-list').append(item);
  }
  $('#teach-list').scrollTop=$('#teach-list').scrollHeight;
}
async function action(input,recorded) {
  const steps=paused?null:lesson;
  if(steps && $('#teach-session').ariaBusy==='true')return handleError(Error('Wait for the current browser action to finish.'));
  try {
    if(steps){
      if(steps.length>=60 || (['type','select'].includes(input.action) && steps.filter(s=>s.field).length>=30))throw Error('Recording full. Review the workflow before continuing.');
      $('#teach-session').ariaBusy='true';
      $('#teach-session').inert=true;
      $('#browser-type').inert=true;
      $('#teach-finish').disabled=true;
    }
    if(input.action==='click' && $('#repair-next').checked){
      input.repair=$('#repair-next').value;
      $('#repair-next').checked=false;
    }
    const previous=steps?.at(-1);
    const mergeUndo=input.action==='scroll'&&input.left!==undefined&&previous?.action?.left!==undefined&&!previous.focus?previous.undo:undefined;
    const {step,select}=await api('/api/browser/action', steps?{...input,teach:true,mergeUndo}:input);
    const picker=$('#browser-select');
    picker.hidden=!select;
    picker.querySelector('select').replaceChildren(...(select?.options||[]).map(item=>new Option(item.label,item.value)));
    picker.onsubmit=event=>{
      event.preventDefault();
      if(select)void action({action:'select',ref:select.ref,text:picker.querySelector('select').value});
    };
    if(input.action==='navigate')$('#teach-demo').classList.remove('change-address');
    void refreshFrame();
    if(step && steps===lesson){
      const entry=recorded||step;
      if(step.warning)entry.warning=step.warning;
      if(!entry.action)paused=true;
      if(step.undo)entry.undo=step.undo;
      if(mergeUndo&&entry.undo===mergeUndo)setLesson([...steps.slice(0,-1),entry]);
      else setLesson([...steps,entry]);
    }
  }
  catch (error) { handleError(error); }
  finally {
    if(steps){
      $('#teach-session').ariaBusy='false';
      $('#teach-session').inert=false;
      $('#browser-type').inert=false;
      $('#teach-finish').disabled=!lesson?.length;
    }
  }
}

let pendingScroll,scrolling=false;
function scrollPage(){
  if(!getState()?.runtime.takeover||!this.synced||!this.clientWidth||$('#teach-demo').classList.contains('zoomed'))return;
  const left=Math.round(this.scrollLeft),top=Math.round(this.scrollTop);
  if(left===Math.round(this.synced[0])&&top===Math.round(this.synced[1]))return;
  this.synced=[left,top];
  queueScroll({left,top});
}
async function queueScroll(change){
  if(!frame?.image||frame.error||!getState()?.runtime.takeover)return;
  if(change.delta!==undefined&&pendingScroll?.delta!==undefined){
    change.delta+=pendingScroll.delta;
    change.deltaX+=pendingScroll.deltaX;
  }
  pendingScroll=change;
  if(scrolling)return;
  scrolling=true;
  try{
    while(pendingScroll){
      await new Promise(resolve=>setTimeout(resolve,65));
      if(!pendingScroll||!getState()?.runtime.takeover)break;
      if($('#teach-session').ariaBusy==='true')continue;
      const next=pendingScroll;
      pendingScroll=null;
      if(next.delta!==undefined){
        for(const key of ['delta','deltaX'])next[key]=Math.max(-4000,Math.min(4000,Math.round(next[key])));
      }
      await action({action:'scroll',...next});
    }
  }finally{scrolling=false;}
}
function scrollAt(point,dx,dy){
  const box=$('#browser-image').getBoundingClientRect();
  const x=Math.round((point.clientX-box.left)*frame.width/box.width);
  const y=Math.round((point.clientY-box.top)*frame.height/box.height);
  queueScroll({delta:dy,deltaX:dx,x:Math.max(0,Math.min(frame.width-1,x)),y:Math.max(0,Math.min(frame.height-1,y))});
}

export function setupBrowser(stateGetter) {
  getState = stateGetter;
  emptyMarkup = $('#browser-viewport').innerHTML;
  contentHome=document.createComment('Browser content home');$('#browser-content').before(contentHome);
  const status=document.createElement('p');status.id='browser-preview-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');$('#browser-viewport').after(status);
  $('#browser-takeover-minimize').onclick=minimizeTakeover;
  $('#browser-takeover-dialog').addEventListener('cancel',event=>{event.preventDefault();minimizeTakeover();});
  $('#browser-toggle').onclick = () => {
    if(!desktop&&getState()?.runtime.takeover){openTakeover();return;}
    const visible = document.body.classList.contains('browser-closed');
    setBrowserVisible(visible);
    if (visible) $('#browser-close').focus();
  };
  $('#browser-panel').addEventListener('keydown', event => {
    if (event.key === 'Escape') { setBrowserVisible(false); event.preventDefault(); event.stopPropagation(); }
  });
  $('#browser-end').onclick=async event=>{
    const button=event.currentTarget;
    if(!confirm('Close all tabs in this workspace? Unsaved work and the current demonstration will be lost. Waiting agents can resume.'))return;
    button.disabled=true;
    pendingScroll=null;
    try{
      await api('/api/browser/close',{});
      frame=null;
      $('#browser-viewport').innerHTML=emptyMarkup;
      $('#navigate-url').value=$('#browser-text').value='';
      await refreshFrame();
    }catch(error){handleError(error);}
    finally{button.disabled=false;}
  };
  const viewport=$('#browser-viewport');
  const canScroll=e=>e.target.id==='browser-image'&&frame?.width&&getState()?.runtime.takeover&&!$('#teach-demo').classList.contains('zoomed');
  viewport.addEventListener('wheel',e=>{
    if(!canScroll(e)||e.ctrlKey)return;
    e.preventDefault();
    const unit=e.deltaMode===1?16:e.deltaMode===2?frame.height:1;
    const sideways=e.shiftKey&&!e.deltaX;
    scrollAt(e,(sideways?e.deltaY:e.deltaX)*unit,sideways?0:e.deltaY*unit);
  },{passive:false});
  let touch;
  viewport.addEventListener('touchstart',e=>{touch=canScroll(e)&&e.touches.length===1?e.touches[0]:null;},{passive:true});
  viewport.addEventListener('touchmove',e=>{
    if(!touch||!canScroll(e)||e.touches.length!==1){touch=null;return;}
    e.preventDefault();
    const next=e.touches[0],scale=frame.width/e.target.getBoundingClientRect().width;
    scrollAt(touch,(touch.clientX-next.clientX)*scale,(touch.clientY-next.clientY)*scale);
    touch=next;
  },{passive:false});
  $('#browser-close').onclick = () => setBrowserVisible(false);
  $('#browser-refresh').onclick = refreshFrame;
  $('#teach-search').onsubmit=async event=>{
    event.preventDefault();
    const form=event.target, steps=lesson;
    if(!steps || $('#teach-session').ariaBusy==='true')return;
    const box=$('#teach-results');
    try{
      if(steps.length>=60 || steps.filter(s=>s.field).length>=30)throw Error('Recording full. Review the workflow before continuing.');
      form.inert=true;
      box.textContent='Searching…';
      const {results,unavailable}=await api('/api/browser/search',{query:form.querySelector('input').value});
      if(lesson!==steps)return;
      if(results.length)setLesson([...steps,{instruction:'Search via SearXNG',field:'Search query',action:{action:'search'}}]);
      box.textContent=(results.length?'Choose a result.':'No results.')+(unavailable?' Engines unavailable: '+unavailable:'');
      for(const result of results){
        const button=document.createElement('button');
        button.className='text-button';
        const site=new URL(result.url).origin;
        button.textContent=site+' · '+result.title;
        button.onclick=()=>action({action:'navigate',url:result.url},{instruction:'Open result from '+site,action:{action:'open_result',origin:site,index:results.filter(r=>new URL(r.url).origin===site).indexOf(result)}});
        box.append(button);
      }
    }catch(error){if(lesson===steps)box.textContent=error.message;}
    finally{form.inert=false;}
  };
  $('#focus-step').onchange=event=>{$('#focus-note').value=lesson[event.target.value].focus||'';};
  $('#focus-note').oninput=event=>{
    const index=$('#focus-step').value,step=lesson[index];
    step.focus=event.target.value.trim();
    $('#teach-list').children[index].textContent=stepText(step);
    saveRecording();
  };
  $('#teach-pause').onclick=()=>{paused=!paused;setLesson(lesson);};
  $('#teach-undo').onclick=async()=>{
    const steps=lesson,last=steps?.at(-1),session=$('#teach-session');
    if(!last||session.ariaBusy==='true')return;
    pendingScroll=null;
    session.ariaBusy='true';
    $('#browser-content').inert=true;
    try{
      let restored=['read','search'].includes(last.action?.action);
      if(last.undo)({restored}=await api('/api/browser/undo',{id:last.undo}));
      if(lesson!==steps)return;
      if(!restored&&!confirm('Odwyn can’t restore this website change. Remove only the recorded step? You may need to correct the page yourself.'))return;
      views=views.filter(view=>view.step<steps.length);
      $('#teach-clear').textContent='Clear views ('+views.length+')';
      $('#browser-select').hidden=true;
      setLesson(steps.slice(0,-1));
    }catch(error){handleError(error);}
    finally{
      session.ariaBusy='false';
      $('#browser-content').inert=false;
      await refreshFrame();
    }
  };
  $('#teach-manual').onclick=()=>{
    if(lesson.length>=60)return handleError(Error('Recording full. Review the workflow before continuing.'));
    const instruction=prompt('What should the owner do during takeover? Leave out private details.','Complete sign-in');
    if(instruction?.trim()){
      paused=true;
      setLesson([...lesson,{instruction:instruction.trim().replace(/[{}]/g,' ').slice(0,500)}]);
    }
  };
  $('#teach-check').onsubmit=async event=>{
    event.preventDefault();
    const field=event.target.querySelector('input'),text=field.value.trim();
    if(!text || /[{}]/.test(text))return handleError(Error('Enter public page text without braces.'));
    if(!/^https?:/.test(frame?.url))return handleError(Error('Open a website before adding a check.'));
    await action({action:'read',checkText:text},{instruction:'Check for '+text,action:{action:'read',expectedText:text,expectedOrigin:new URL(frame.url).origin}});
    field.value='';
  };
  document.addEventListener('submit',async event=>{
    const form=event.target;
    if(form.id!=='teach-form'||form.querySelector('#lesson-source').value)return;
    event.preventDefault();
    const error=form.querySelector('[role=alert]'),button=form.querySelector('button');
    if(button.disabled)return;
    if(desktop){error.textContent='Open Teach Me in the web app to demonstrate a task.';return;}
    if(getState().runtime.takeover){
      if(guided)return openTakeover();
      error.textContent='Finish your current browser session before starting a lesson.';
      return;
    }
    const address=form.querySelector('#lesson-site').value.trim();
    const goal=form.querySelector('#lesson-goal').value.trim();
    button.disabled=true;
    error.textContent='';
    try{
      const url=new URL(address.includes('://')?address:'https://'+address);
      if(!/^https?:$/.test(url.protocol)||url.username||url.password)throw Error('Enter a website address without login details.');
      guided=true;
      $('#demo-goal').textContent=goal||'Use the website as usual. Choose Done when you finish.';
      $('#teach-goal').value=goal;
      $('#teach-options').open=false;
      $('#navigate-url').value=url.origin+url.pathname;
      setLesson([]);
      await api('/api/browser/takeover',{enabled:true});
      if(!$('#teach-demo').open)openTakeover();
      await action({action:'navigate',url:url.href});
    }catch(problem){
      if(guided){guided=false;setLesson(null);}
      error.textContent=problem.message;
    }finally{button.disabled=false;}
  });
  $('#demo-address').onclick=()=>{
    if($('#teach-demo').classList.toggle('change-address'))$('#navigate-url').select();
  };
  $('#demo-zoom').onclick=()=>{
    $('#demo-zoom').textContent=$('#teach-demo').classList.toggle('zoomed')?'Fit page':'Zoom in';
  };
  $('#demo-stop').onclick=async()=>{
    if($('#teach-session').ariaBusy==='true'||(lesson?.length&&!confirm('Discard this lesson? Website actions will remain.')))return;
    await control(false);
  };
  $('#teach-demo').oncancel=event=>{event.preventDefault();$('#demo-stop').click();};
  $('#teach-view').onclick=()=>{
    if(paused||!frame?.image||frame.error||frame.dialog||!/^https?:/.test(frame.url))return handleError(Error('Wait for a website preview.'));
    if(views.length>=4)return handleError(Error('Choose up to four views.'));
    if(!confirm('Include this full preview when you select Done? Check for private information first.'))return;
    views.push({image:frame.image,site:new URL(frame.url).origin,step:lesson.length});
    $('#teach-clear').hidden=false;
    $('#teach-clear').textContent='Clear views ('+views.length+')';
  };
  $('#teach-clear').onclick=()=>{views=[];$('#teach-clear').hidden=true;};
  $('#teach-start').onclick=()=>{
    $('#teach-goal').value='';
    $('#teach-options').open=true;
    const url=frame?.url && /^https?:/.test(frame.url) ? new URL(frame.url) : null;
    setLesson(url?[{instruction:'Open '+url.origin+url.pathname.replace(/[{}]/g,encodeURIComponent),action:{action:'navigate',url:url.origin+url.pathname.replace(/[{}]/g,encodeURIComponent)}}]:[]);
  };
  $('#teach-cancel').onclick=async()=>{
    if(lesson.length&&!confirm('Discard the recording? Website actions will remain.'))return;
    setLesson(null);
    try{await api('/api/browser/undo',{},'DELETE');}catch(error){handleError(error);}
  };
  $('#teach-done').onclick=$('#teach-finish').onclick=async event=>{
    const steps=lesson,samples=views,fromTool=guided;
    if(!steps?.length)return;
    const smart=event.currentTarget.id==='teach-done',goal=$('#teach-goal').value.trim();
    const origin=/^https?:/.test(frame?.url)?new URL(frame.url).origin:null;
    try{
      $('#teach-session').inert=true;
      await api('/api/browser/takeover',{enabled:false});
      setLesson(null);
      $('#teach-goal').value='';
      document.dispatchEvent(new CustomEvent('odwyn-teach',{detail:{steps,smart,goal,origin,views:samples,fromTool}}));
    }catch(error){handleError(error);}
    finally{$('#teach-session').inert=false;}
  };
  $('#takeover-button').onclick = () => {
    if(!lesson?.length || confirm('Discard this demonstration and hand back control?'))void control();
  };
  $('#browser-viewport').addEventListener('click', event => { if (event.target.closest('#open-browser')) void control(true); });
  const tablist = $('#browser-tab').parentElement;
  const tabs = [...tablist.querySelectorAll('[role="tab"]')];
  for (const tab of tabs) tab.onclick = () => {
    for (const item of tabs) {
      const selected = item === tab;
      item.classList.toggle('selected', selected);
      item.setAttribute('aria-selected', String(selected));
      item.tabIndex = selected ? 0 : -1;
      document.getElementById(item.getAttribute('aria-controls')).hidden = !selected;
    }
  };
  tablist.addEventListener('keydown', event => {
    if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    const visible = tabs.filter(tab => !tab.hidden);
    const index = visible.indexOf(event.target);
    if (index < 0) return;
    const target = event.key === 'Home' ? visible[0] : event.key === 'End' ? visible.at(-1)
      : visible[(index + (event.key === 'ArrowRight' ? 1 : -1) + visible.length) % visible.length];
    event.preventDefault();
    target.focus();
    target.click();
  });
  const root = document.documentElement;
  const showMacControl = () => {
    const mode = root.dataset.odwynComputer;
    const ready = mode === 'ready';
    $('#mac-control-tab').hidden = !desktop && mode !== 'off' && !ready;
    $('#mac-control-status').textContent = ready ? 'Mac control connected' : mode === 'off' ? 'Mac control is off' : 'Connecting to this Mac…';
    $('#mac-control-setup').hidden = mode !== 'off';
    $('#mac-control-ready').hidden = !ready;
  };
  new MutationObserver(showMacControl).observe(root,{attributeFilter:['data-odwyn-computer']});
  showMacControl();
  if (desktop) { $('[data-view="teach"]').hidden=true; $('#browser-tab').hidden = true; $('#mac-control-tab').click(); }
  $('#browser-navigate').onsubmit = event => { event.preventDefault(); void action({ action:'navigate', url:$('#navigate-url').value }); };
  $('#browser-type').onsubmit = event => { event.preventDefault(); const text = $('#browser-text').value; $('#browser-text').value = ''; void action({ action:'type', text }); };
  $('#browser-back').onclick = () => action({ action:'back' });
  async function saveLocation(clear=false){
    const form=$('#browser-location'),status=$('#browser-location-status');
    if(!clear&&!form.reportValidity())return;
    const location=clear ? null : {latitude:$('#browser-latitude').valueAsNumber,longitude:$('#browser-longitude').valueAsNumber};
    const remember=!clear&&$('#browser-remember-location').checked;
    const buttons=[...form.querySelectorAll('button')];buttons.forEach(button=>button.disabled=true);
    try{
      await api('/api/browser/location',{location,remember});
      if(clear){$('#browser-latitude').value='';$('#browser-longitude').value='';$('#browser-remember-location').checked=false;}
      status.textContent=clear ? 'Location cleared.' : remember ? 'Location remembered for this workspace.' : 'Location applied to the current site.';
    }catch(error){status.textContent=error.message;}
    finally{buttons.forEach(button=>button.disabled=false);}
  }
  $('#browser-location').onsubmit=event=>{event.preventDefault();void saveLocation();};
  $('#browser-clear-location').onclick=()=>saveLocation(true);
  $('#takeover-controls').onclick = event => {
    const key = event.target.closest('[data-key]'); const scroll = event.target.closest('[data-scroll]');
    if (key) void action({ action:'press', text:key.dataset.key });
    const horizontal=event.target.closest('[data-scroll-x]');
    if(scroll||horizontal)queueScroll({delta:Number(scroll?.dataset.scroll||0),deltaX:Number(horizontal?.dataset.scrollX||0),x:640,y:400});
  };
  $('#browser-viewport').onclick = event => {
    if (!getState()?.runtime.takeover) return;
    const dialog = event.target.closest('[data-dialog]'); if (dialog) { void action({ action:'dialog', choice:dialog.dataset.dialog }); return; }
    if(frame?.error){handleError(new Error('Wait for a fresh browser preview before clicking.'));return;}
    if (event.target.id !== 'browser-image' || !frame?.width) return;
    const bounds = event.target.getBoundingClientRect();
    $('#page-scroll').focus({preventScroll:true});
    void action({ action:'click', x:(event.clientX - bounds.left) / bounds.width * frame.width, y:(event.clientY - bounds.top) / bounds.height * frame.height });
  };
  $('#browser-content').onchange = event => { if (event.target.id === 'browser-tabs' && getState()?.runtime.takeover) void action({ action:'tab', index:Number(event.target.value) }); };
  $('#browser-viewport').addEventListener('paste',event=>{
    if(event.target.id!=='page-scroll'||!getState()?.runtime.takeover||lesson)return;
    const text=event.clipboardData?.getData('text/plain');
    if(!text)return;
    event.preventDefault();
    void action({action:'type',text});
  });
  $('#browser-viewport').addEventListener('keydown',event=>{
    if(event.target.id!=='page-scroll'||!getState()?.runtime.takeover||lesson||event.isComposing||event.ctrlKey||event.metaKey||event.altKey)return;
    const printable=event.key.length===1;
    if(!printable&&!['Backspace','Delete','Enter','ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    event.preventDefault();
    void action({action:printable?'type':'press',text:event.key});
  });
  setInterval(refreshFrame, 1600);
  addEventListener('resize',positionPreviewButton);
  const narrow = matchMedia('(max-width: 1100px)');
  if (narrow.matches) setBrowserVisible(false);
  narrow.addEventListener('change', event => { if (event.matches) setBrowserVisible(false); });
}
