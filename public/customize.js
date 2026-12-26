import {characters} from './characters.js';
import { $, api, toast, esc, handleError } from './ui.js';
import { defaults, resolveProfile, ownerPreferenceKeys, palettes, choices, avatarPresets, paletteDetails, materialDefaults, customColorKeys, appearanceVars, validateAppearance, specializations, avatarSvg, sampleReply, validateProfile } from './profile.js';

let getState, saved, providerDraft = () => undefined, step = 0, firstRun = false, adding = false, editingId = null, lastApplied = '', appearanceOnly = false;
const toneDetails = {warm:'Friendly, thoughtful, plainspoken.',crisp:'The answer first. Keep it short.',playful:'A little wit, plenty of useful work.',formal:'Courteous, precise, professional.',patient:'Calm explanations, one step at a time.',coach:'Practical next steps and encouragement.'};
let ownerDraft = {}, originalDraft, originalProvider;
const assignments = {skill:{selected:new Set(),query:'',page:1},knowledge:{selected:new Set(),query:'',page:1}};
function renderAssignments(kind, renderOptions = true) {
  const picker=assignments[kind],items=getState()[kind==='skill'?'skills':'knowledge'] || [];
  const query=picker.query.trim().toLowerCase();
  const matches=items.filter(item=>[item.name,item.command,item.description,item.summary].some(value=>String(value || '').toLowerCase().includes(query)));
  const pages=Math.max(1,Math.ceil(matches.length/10));picker.page=Math.min(picker.page,pages);
  if(renderOptions)$(`#agent-${kind}-options`).innerHTML=matches.slice((picker.page-1)*10,picker.page*10).map(item=>`<label class="agent-skill-option"><input type="checkbox" value="${esc(item.id)}" ${picker.selected.has(item.id)?'checked':''}><span><strong>${esc(item.name)}</strong><small>${kind==='skill'?`/${esc(item.command)}${item.description?' · '+esc(item.description):''}`:`v${item.version}${item.summary?' · '+esc(item.summary):''}`}</small></span></label>`).join('') || `<p class="field-hint">${query?'No matches. Try another search.':kind==='skill'?'No skills yet. Add or import skills on the Skills page.':'No knowledge yet. Add it in Tools → Knowledge.'}</p>`;
  $(`#agent-${kind}-summary`).textContent=`${picker.selected.size} selected · ${matches.length?((picker.page-1)*10+1):0}–${Math.min(picker.page*10,matches.length)} of ${matches.length} · Page ${picker.page} of ${pages}`;
  $(`#agent-${kind}-previous`).disabled=picker.page===1;
  $(`#agent-${kind}-next`).disabled=picker.page===pages;
}

const readDraft = () => ({...Object.fromEntries(new FormData($('#customize-form'))),...Object.fromEntries(ownerPreferenceKeys.map(key=>[key,$('#customize-form').elements.namedItem(key).disabled ? ownerDraft[key] : $('#customize-form').elements.namedItem(key).value])),knowledgeIds:[...assignments.knowledge.selected],skillIds:[...assignments.skill.selected],overrideWorkspace:$('#workspace-override').checked});
export const setAppearance = (node, appearance) => {
  const vars = appearanceVars(appearance);node.dataset.scheme = vars.scheme;
  Object.entries(vars).forEach(([key,value])=>node.style.setProperty(`--${key}`,value));
};
const setPalette = (node, palette) => setAppearance(node,{palette});
function syncHexColors(form) {
  for (const hex of form.querySelectorAll('[data-color-for]')) hex.value=$('#'+hex.dataset.colorFor).value;
}

export function applyProfile(profile, appearance = {}, owner = {}) {
  const p = resolveProfile(profile,appearance,owner), signature = JSON.stringify([p,appearance,owner]);
  if (signature === lastApplied) return;
  lastApplied = signature;
  document.documentElement.dataset.navigation = appearance.navigation || 'sidebar';
  document.documentElement.dataset.dockAutoHide = String(appearance.dockAutoHide || false);
  document.documentElement.style.setProperty('--dock-scale',(appearance.dockSize ?? 100) / 100);
  setAppearance(document.documentElement,{...appearance,palette:p.palette,customColors:profile?.overrideWorkspace ? {} : appearance.customColors});
  const workspaceColors = appearanceVars(appearance);
  document.documentElement.style.setProperty('--workspace-accent',workspaceColors.orange);
  const favicon = $('.product-mark').cloneNode(true);
  favicon.removeAttribute('aria-hidden');
  favicon.insertAdjacentHTML('afterbegin',`<style>.mark-body,.mark-edge{fill:${workspaceColors.orange}}.mark-face{fill:${workspaceColors.surface}}.mark-features{stroke:${workspaceColors.ink}}</style>`);
  const faviconHref = 'data:image/svg+xml,' + encodeURIComponent(favicon.outerHTML);
  if ($('#workspace-favicon').getAttribute('href') !== faviconHref) $('#workspace-favicon').href = faviconHref;
  document.documentElement.dataset.motion = p.motion;
  $('#agent-name').textContent = p.name;
  $('#reply-agent').title = p.name;
  $('#owner-name').textContent = owner.ownerName || 'Your space';
  $('label[for="prompt"]').textContent = `What would you like ${p.name} to do?`;
  document.title = p.name === 'Odwyn' ? 'Odwyn' : `Odwyn · ${p.name}`;
  $('meta[name="theme-color"]').content = appearanceVars({...appearance,palette:p.palette,customColors:profile?.overrideWorkspace ? {} : appearance.customColors}).paper;
}

function preview() {
  const draft = readDraft(), p = {...resolveProfile(draft,appearanceOnly ? {} : getState().appearance,getState().owner),name:draft.name.trim() || defaults.name};
  ownerDraft = Object.fromEntries(ownerPreferenceKeys.map(key=>[key,draft[key]]));
  for (const key of ownerPreferenceKeys) { const field = $('#customize-form').elements.namedItem(key); field.disabled = !draft.overrideWorkspace; field.value = draft.overrideWorkspace ? ownerDraft[key] : p[key]; }
  $('#workspace-override-fields').hidden = !appearanceOnly && !draft.overrideWorkspace;
  setPalette($('#profile-preview'),p.palette);
  $('#profile-preview').dataset.motion = p.motion;
  $('#appearance-inherit-hint').hidden = appearanceOnly || draft.overrideWorkspace;
  $('#preview-brand-name').textContent = p.name;
  $('#preview-specialty').textContent = p.specialization || 'General assistant';
  $('#preview-reply').textContent = sampleReply(p);
  $('#preview-mascot').innerHTML = avatarSvg(p);
  $('#legacy-character-options').hidden=p.character!=='legacy';
  document.querySelectorAll('#agent-appearance-controls .avatar-option').forEach(label=>{ const input=label.querySelector('input'); label.querySelector('span').innerHTML=avatarSvg({...p,[input.name]:input.value}); });
  document.querySelectorAll('[data-avatar-preset]').forEach(button=>button.setAttribute('aria-pressed',String(Object.entries(avatarPresets[button.dataset.avatarPreset]).every(([key,value])=>key==='label' || draft[key]===value))));
  document.querySelectorAll('[data-specialty]').forEach(button=>button.setAttribute('aria-pressed',String(p.specialization === specializations[button.dataset.specialty])));
}

function showStep(next) {
  step = next;
  document.querySelectorAll('[data-profile-step]').forEach(node=>node.hidden = Number(node.dataset.profileStep) !== step);
  document.querySelectorAll('[data-custom-step]').forEach(button=>{ if (Number(button.dataset.customStep) === step) button.setAttribute('aria-current','page'); else button.removeAttribute('aria-current'); });
  $('#customize-save').hidden = false;
  $('.profile-layout').scrollTop = 0;
}

export function openCustomization(onboarding = false, newAgent = false, workspaceAppearance = false, providerOnly = false) {
  appearanceOnly = workspaceAppearance; firstRun = onboarding; adding = newAgent; editingId = getState()?.agentId;
  const count = getState().agents.length, palette = Object.keys(palettes)[count % Object.keys(palettes).length];
  const appearance = getState().appearance || {palette:getState()?.customization?.palette || defaults.palette,motion:getState()?.customization?.motion || defaults.motion};
  const draft = adding ? {...defaults,...appearance,bodyColor:palettes[palette].colors[2],shape:Object.keys(choices.shape)[count % Object.keys(choices.shape).length],...getState().owner,name:`Agent ${count+1}`} : {...defaults,...appearance,...getState()?.customization,...(appearanceOnly ? appearance : {})};
  ownerDraft = Object.fromEntries(ownerPreferenceKeys.map(key=>[key,draft[key]]));
  $('#settings-dialog').close(); $('#customize-form').reset();
  for (const key of ownerPreferenceKeys) $('#customize-form').elements.namedItem(key).disabled = false;
  for (const [key,value] of Object.entries(draft)) { const field = $('#customize-form').elements.namedItem(key); if (field) field.value = value; }
  syncHexColors($('#customize-form'));
  for (const kind of ['skill','knowledge']) {
    const items=getState()[kind==='skill'?'skills':'knowledge'] || [];
    assignments[kind]={selected:new Set((draft[`${kind}Ids`] || []).filter(id=>items.some(item=>item.id===id))),query:'',page:1};
    $(`#agent-${kind}-search`).value='';renderAssignments(kind);
  }
  $('#workspace-override').checked = !adding && !!getState()?.customization?.overrideWorkspace;
  $('#agent-appearance-controls').hidden = appearanceOnly;
  $('.profile-sidebar').hidden = appearanceOnly;
  $('#agent-provider-tab').hidden = appearanceOnly;
  $('.profile-layout').classList.toggle('profile-layout-single',appearanceOnly);
  $('#customize-form').querySelectorAll('details').forEach(node=>node.open = false);
  $('#customize-title').textContent = providerOnly ? 'AI provider' : appearanceOnly ? 'Workspace appearance' : adding ? 'Add agent' : firstRun ? 'Create your first agent' : 'Edit agent';
  $('#customize-description').textContent = providerOnly ? `Connection settings for ${draft.name}.` : appearanceOnly ? 'Choose the theme and animation for Odwyn.' : adding || firstRun ? 'Start with a name and focus. You can change everything later.' : 'Changes apply to this agent’s next task.';
  $('#customize-save').textContent = appearanceOnly ? firstRun ? 'Continue' : 'Save' : adding ? 'Create agent' : firstRun ? 'Create agent' : 'Save';
  $('#customize-defaults').textContent = 'Use defaults';
  $('#customize-defaults').hidden = !firstRun || adding; $('#customize-status').textContent = '';
  showStep(appearanceOnly ? 0 : providerOnly ? 3 : 1); preview();
  $('#customize-dialog').dispatchEvent(new CustomEvent('customization-open',{detail:{adding:adding || firstRun && !appearanceOnly}}));
  $('#customize-dialog').showModal();
  originalDraft=JSON.stringify(readDraft());
  originalProvider=JSON.stringify(providerDraft());
  if (!appearanceOnly) $(providerOnly ? '#provider-source' : '#agent-name-input').focus();
}

async function save(profile, resetAppearance = false) {
  const workspaceSetup = appearanceOnly, newAgent = adding, continueSetup = firstRun && appearanceOnly, agentSetup = firstRun && !appearanceOnly;
  const buttons = $('#customize-form').querySelectorAll('button'); buttons.forEach(button=>button.disabled=true);
  $('#customize-status').textContent = 'Saving…';
  try {
    const result = workspaceSetup ? await api('/api/appearance',{...(resetAppearance ? {} : getState().appearance),palette:profile.palette,motion:profile.motion},'PUT') : await api(newAgent ? '/api/agents' : `/api/customization?agentId=${editingId}`,{...validateProfile(profile),provider:providerDraft()},newAgent ? 'POST' : 'PUT');
    if (!workspaceSetup) $('#customize-dialog').dispatchEvent(new CustomEvent('character-save',{detail:newAgent?result.id:editingId}));
    $('#customize-dialog').close(); await saved(result,newAgent,agentSetup); toast(workspaceSetup ? 'Appearance saved.' : newAgent || agentSetup ? 'Agent created.' : 'Agent saved. Changes apply to its next task.');
    if (continueSetup) openCustomization(true);
  } catch (error) { $('#customize-status').textContent = ''; handleError(error); }
  finally { buttons.forEach(button=>button.disabled=false); for(const kind of ['skill','knowledge'])renderAssignments(kind); }
}

export function readWorkspaceAppearance() {
  return {palette:$('#preferences-form').elements.namedItem('workspacePalette').value,navigation:$('#preferences-form').elements.namedItem('workspaceNavigation').value,dockSize:Number($('#dock-size').value),dockAutoHide:$('#dock-auto-hide').checked,motion:$('#settings-motion').value,...Object.fromEntries(Object.keys(materialDefaults).map(key=>[key,Number($(`#appearance-${key}`).value)])),customColors:$('#appearance-custom-colors').checked ? Object.fromEntries(customColorKeys.map(key=>[key,$(`#appearance-color-${key}`).value])) : {}};
}

function previewWorkspaceAppearance() {
  const draft = readWorkspaceAppearance();
  $('#dock-preferences').hidden = draft.navigation !== 'dock';
  $('#dock-size').style.setProperty('--range-fill',`${(draft.dockSize-75)*2}%`);
  $('#dock-size-value').textContent = draft.dockSize + '%';
  $('#appearance-preview').style.setProperty('--dock-scale',draft.dockSize / 100);
  for (const key of Object.keys(materialDefaults)) $(`#appearance-${key}-value`).textContent = `${draft[key]}${{opacity:'%',blur:'px',depth:'%',radius:'px'}[key]}`;
  for (const hex of document.querySelectorAll('#appearance-color-fields [data-color-for]')) hex.disabled=!$('#appearance-custom-colors').checked;
  $('#appearance-color-fields').hidden = !$('#appearance-custom-colors').checked;
  try {
    validateAppearance(draft);setAppearance($('#appearance-preview'),draft);
    $('#appearance-preview').dataset.navigation = draft.navigation;
    $('#appearance-preview-status').textContent = '';
  } catch (error) { $('#appearance-preview-status').textContent = error.message; }
}

export function fillWorkspaceAppearance(appearance = {}) {
  $('#preferences-form').elements.namedItem('workspacePalette').value = appearance.palette || defaults.palette;
  $('#settings-motion').value = appearance.motion || defaults.motion;
  $('#preferences-form').elements.namedItem('workspaceNavigation').value = appearance.navigation || 'sidebar';
  $('#dock-size').value = appearance.dockSize ?? 100;
  $('#dock-auto-hide').checked = appearance.dockAutoHide || false;
  $('#appearance-custom-colors').checked = !!Object.keys(appearance.customColors || {}).length;
  const vars = appearanceVars(appearance);
  for (const key of customColorKeys) $(`#appearance-color-${key}`).value = vars[key];
  syncHexColors($('#preferences-form'));
  for (const [key,value] of Object.entries(materialDefaults)) $(`#appearance-${key}`).value = appearance[key] ?? value;
  previewWorkspaceAppearance();
}

export function setupCustomization(state, onSaved, readProvider = () => undefined) {
  getState = state; saved = onSaved; providerDraft = readProvider;
  for (const kind of ['skill','knowledge']) {
    $(`#agent-${kind}-search`).oninput=event=>{event.stopPropagation();assignments[kind].query=event.target.value;assignments[kind].page=1;renderAssignments(kind);};
    $(`#agent-${kind}-options`).oninput=event=>{if(event.target.type!=='checkbox')return;const picker=assignments[kind];if(event.target.checked)picker.selected.add(event.target.value);else picker.selected.delete(event.target.value);renderAssignments(kind,false);};
    for (const [direction,delta] of [['previous',-1],['next',1]]) $(`#agent-${kind}-${direction}`).onclick=()=>{assignments[kind].page+=delta;renderAssignments(kind);$(`#agent-${kind}-search`).focus({preventScroll:true});};
  }

  for (const hex of document.querySelectorAll('[data-color-for]')) {
    const color=$('#'+hex.dataset.colorFor);
    color.addEventListener('input',()=>{hex.value=color.value;});
    hex.oninput=event=>{event.stopPropagation();if(/^#[0-9a-f]{6}$/i.test(hex.value)){color.value=hex.value;color.dispatchEvent(new Event('input',{bubbles:true}));}};
    hex.addEventListener('invalid',()=>{const details=hex.closest('details');if(details)details.open=true;});
  }
  for (const [id,name] of [['palette-choices','palette'],['settings-palette-choices','workspacePalette']]) $(`#${id}`).innerHTML = Object.entries(palettes).map(([value,p])=>`<label class="palette-option"><input type="radio" name="${name}" value="${value}"><svg viewBox="0 0 96 32" aria-hidden="true">${p.colors.map((color,i)=>`<rect x="${i*32}" width="32" height="32" fill="${color}"/>`).join('')}</svg><span><strong>${p.name}</strong><small>${paletteDetails[value]}</small></span></label>`).join('');
  $('#character-choices').innerHTML=Object.entries(choices.character).map(([key,name])=>`<label class="character-option"><input type="radio" name="character" value="${key}">${key==='legacy'?avatarSvg(defaults):`<img src="${characters[key].portrait}" alt="" width="96" height="96">`}<strong>${name}</strong></label>`).join('');
  $('#avatar-choices').innerHTML = Object.entries(choices.shape).map(([value,name])=>`<label class="avatar-option"><input type="radio" name="shape" value="${value}"><span></span><strong>${name}</strong></label>`).join('');
  for (const key of ['eyes','mouth','accessory']) $(`#avatar-${key}-choices`).innerHTML = Object.entries(choices[key]).map(([value,name])=>`<label class="avatar-option"><input type="radio" name="${key}" value="${value}"><span></span><strong>${name}</strong></label>`).join('');
  $('#avatar-presets').innerHTML = Object.entries(avatarPresets).map(([key,{label,...profile}])=>`<button type="button" data-avatar-preset="${key}" aria-pressed="false">${avatarSvg(profile)}<span>${label}</span></button>`).join('');
  $('#avatar-presets').onclick = event => {
    const button=event.target.closest('[data-avatar-preset]'); if (!button) return;
    for (const [key,value] of Object.entries(avatarPresets[button.dataset.avatarPreset])) if(key!=='label') $('#customize-form').elements.namedItem(key).value=value;
    syncHexColors($('#customize-form')); preview();
  };
  for (const key of ['motion','language','detail']) $(`#customize-form select[name="${key}"]`).innerHTML = Object.entries(choices[key]).map(([value,name])=>`<option value="${value}">${name}</option>`).join('');
  $('#specialty-presets').innerHTML = Object.keys(specializations).map(key=>`<button type="button" data-specialty="${key}" aria-pressed="false">${key === 'general' ? 'All-rounder' : key[0].toUpperCase()+key.slice(1)}</button>`).join('');
  document.querySelectorAll('[data-specialty]').forEach(button=>button.onclick=()=>{ $('#agent-specialization').value = specializations[button.dataset.specialty]; preview(); });
  $('#tone-choices').innerHTML = Object.entries(choices.tone).map(([value,name])=>`<label class="tone-option"><input type="radio" name="tone" value="${value}"><span><strong>${name}</strong><small>${toneDetails[value]}</small></span></label>`).join('');
  $('#customize-form').oninput = preview;
  $('#settings-motion').innerHTML = $('#customize-form select[name="motion"]').innerHTML;
  $('#settings-appearance-controls').oninput = event => {
    if (event.target.name==='workspacePalette') {
      $('#appearance-custom-colors').checked = false;
      for (const key of customColorKeys) $(`#appearance-color-${key}`).value = palettes[event.target.value].vars[key];
      syncHexColors($('#preferences-form'));
    }
    previewWorkspaceAppearance();
  };
  $('#appearance-reset').onclick = () => {
    const draft = readWorkspaceAppearance();fillWorkspaceAppearance({palette:draft.palette,motion:draft.motion,navigation:draft.navigation,dockSize:draft.dockSize,dockAutoHide:draft.dockAutoHide});
  };
  const dialog=$('#customize-dialog');
  const canClose=()=>{
    if($('#customize-save').disabled)return false;
    const dirty=JSON.stringify(readDraft())!==originalDraft || JSON.stringify(providerDraft())!==originalProvider ||
      !dialog.dispatchEvent(new Event('appearance-check',{cancelable:true}));
    return !dirty || confirm('Discard unsaved agent changes?');
  };
  $('#customize-close').onclick = () => {if(canClose())dialog.close();};
  dialog.addEventListener('cancel',event=>{if(!canClose())event.preventDefault();});
  $('#customize-cancel').onclick = () => $('#customize-dialog').close();
  $('#customize-defaults').onclick = () => save({...defaults},true);
  document.querySelectorAll('[data-custom-step]').forEach(button=>button.onclick=()=>showStep(Number(button.dataset.customStep)));
  $('#customize-form').onsubmit = event => {
    event.preventDefault();
    const invalid = !appearanceOnly && $('#customize-form').querySelector(':invalid');
    if (invalid) { showStep(Number(invalid.closest('[data-profile-step]').dataset.profileStep)); const details = invalid.closest('details'); if (details) details.open = true; invalid.focus(); invalid.reportValidity(); return; }
    void save(readDraft());
  };
}
