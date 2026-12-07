import {workspaceUrl, $, esc, icon, api, handleError } from './ui.js';

let frame = null; let frameBusy = false; let getState; let emptyMarkup;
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
  const modal=$('#browser-takeover-dialog');
  $('#browser-takeover-host').append($('#browser-content'));
  $('#browser-content').hidden=false;
  document.body.classList.add('browser-closed');$('#browser-panel').inert=true;
  $('#browser-toggle').setAttribute('aria-expanded','true');
  $('#browser-toggle').setAttribute('aria-controls','browser-takeover-dialog');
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
  status.hidden = !!current?.image && !current?.loading && !current?.error;
  status.textContent = current?.error|| (current?.dialog ? `Website confirmation: ${current.dialog}. Open browser controls to respond.` : current?.loading ? 'Waiting for the popup website to open…' : 'Waiting for the browser preview…');
  $('#conversation-browser-url').textContent = current?.loading ? 'Waiting for popup website…' : current?.url === 'about:blank' ? 'Ready for a website' : current?.url || '';
}

export async function refreshFrame() {
  if (desktop || frameBusy || document.hidden || (document.body.classList.contains('browser-closed') && !$('#conversation-browser')?.open && !$('#browser-takeover-dialog').open)) return;
  frameBusy = true;
  try {
    const response = await fetch(workspaceUrl('/api/browser/frame'), { signal: AbortSignal.timeout(50_000) });
    if (!response.ok) throw new Error('Browser preview unavailable');
    frame = await response.json();
    $('#browser-preview-status').textContent=frame?.error||'';
    updateConversationFrame();
    if (!frame) {
      if ($('#browser-image') || $('.browser-dialog')) $('#browser-viewport').innerHTML = emptyMarkup;
      $('#browser-url').textContent = 'No page open'; return;
    }
    const current = $('#browser-viewport');
    if (frame.dialog) current.innerHTML = `<div class="browser-dialog"><h2>Website confirmation</h2><p>${esc(frame.dialog)}</p><button class="secondary-button" data-dialog="accept">Accept</button><button class="secondary-button" data-dialog="dismiss">Dismiss</button></div>`;
    else if (frame.image) {
      let image = $('#browser-image');
      if (!image) { current.innerHTML = '<img id="browser-image" alt="Live preview of the assistant browser. Take control to interact." draggable="false">'; image = $('#browser-image'); }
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
  } finally { frameBusy = false; }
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
  if(controlled&&!takeoverActive){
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
    $('#browser-takeover-dialog').close();contentHome.after($('#browser-content'));
    $('#browser-content').hidden = $('#browser-tab').getAttribute('aria-selected') !== 'true';
    $('#browser-toggle').setAttribute('aria-controls','browser-panel');setBrowserVisible(true);
  }
  takeoverActive=controlled;
}

async function control(enabled = !getState()?.runtime.takeover) {
  try { await api('/api/browser/takeover', { enabled }); await refreshFrame(); }
  catch (error) { handleError(error); }
}
async function action(input) {
  try { await api('/api/browser/action', input); await refreshFrame(); }
  catch (error) { handleError(error); }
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
  $('#browser-close').onclick = () => setBrowserVisible(false);
  $('#browser-refresh').onclick = refreshFrame;
  $('#takeover-button').onclick = () => control();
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
  if (desktop) { $('#browser-tab').hidden = true; $('#mac-control-tab').click(); }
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
    if (scroll) void action({ action:'scroll', delta:Number(scroll.dataset.scroll) });
  };
  $('#browser-viewport').onclick = event => {
    if (!getState()?.runtime.takeover) return;
    const dialog = event.target.closest('[data-dialog]'); if (dialog) { void action({ action:'dialog', choice:dialog.dataset.dialog }); return; }
    if(frame?.error){handleError(new Error('Wait for a fresh browser preview before clicking.'));return;}
    if (event.target.id !== 'browser-image' || !frame?.width) return;
    const bounds = event.target.getBoundingClientRect();
    void action({ action:'click', x:(event.clientX - bounds.left) / bounds.width * frame.width, y:(event.clientY - bounds.top) / bounds.height * frame.height });
  };
  $('#browser-content').onchange = event => { if (event.target.id === 'browser-tabs' && getState()?.runtime.takeover) void action({ action:'tab', index:Number(event.target.value) }); };
  setInterval(refreshFrame, 1600);
  addEventListener('resize',positionPreviewButton);
  const narrow = matchMedia('(max-width: 1100px)');
  if (narrow.matches) setBrowserVisible(false);
  narrow.addEventListener('change', event => { if (event.matches) setBrowserVisible(false); });
}
