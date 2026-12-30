import {syncTheme} from './theme.js';
import {setupCharacters} from './characters-ui.js';
import {renderConnections,setupConnections} from './connections-ui.js';
import {renderAudit,setupAudit} from './audit-ui.js';
import {setupChatComposer} from './chat-composer.js';
import {setupOddy} from './oddy-ui.js';
import {setupTutorials} from './tutorials.js';
import {renderKnowledge,setupKnowledge} from './knowledge-ui.js';
import {setupRoomWork} from './room-work-ui.js';
import {setupConversationReports} from './conversation-reports-ui.js';
import {setupWorkspaceHomes} from './workspace-homes.js';
import {setupWorkspaceSettings} from './workspace-settings.js';
import { renderWorkflows, setupWorkflows } from './workflows-ui.js';
import { $, esc, icon, hydrateIcons, api, isPendingRequest, toast, handleError, activeStatuses, date, workspaceUrl, workspaceId, storageKey, richText } from './ui.js';
import { plainPreview, renderTeach, renderHome, renderAgentRoster, renderChat, insertMessages, patchChatNode, quoteMarkup, colorMentions, renderRuns, renderRoutines, renderFiles, renderActivity, conversationHistory } from './views.js';
import { setupBrowser, updateBrowser, setBrowserVisible } from './browser-ui.js';
import { setupCustomization, applyProfile, openCustomization, fillWorkspaceAppearance, readWorkspaceAppearance } from './customize.js';
import { defaults, agentColor, choices, ownerPreferenceKeys, avatarSvg, currencies, effortLevels } from './profile.js';

// Carry browser preferences forward from the previous product name.
if (workspaceId === 'default') for (const [storage, keys] of [[localStorage, ['agent','closed-agents','bubble-positions']], [sessionStorage, ['drafts']]]) {
  for (const key of keys) {
    const previous = storage.getItem(`sidekick-${key}`);
    if (previous !== null && storage.getItem(`odwyn-${key}`) === null) storage.setItem(`odwyn-${key}`, previous);
    storage.removeItem(`sidekick-${key}`);
  }
}

function setSidebarCollapsed(collapsed) {
  document.documentElement.classList.toggle('sidebar-collapsed',collapsed);
  const button = $('#sidebar-collapse'), label = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
  button.setAttribute('aria-expanded',String(!collapsed));
  button.setAttribute('aria-label',label);button.title = label;
  button.querySelector('img').src = `/icons/lucide/panel-left-${collapsed ? 'open' : 'close'}.svg`;
  button.querySelector('span').textContent = collapsed ? 'Expand' : 'Collapse';
}
setSidebarCollapsed(localStorage.getItem(storageKey('odwyn-sidebar-collapsed')) === 'true' || (localStorage.getItem(storageKey('odwyn-sidebar-collapsed')) === null && matchMedia('(max-width:760px)').matches));
matchMedia('(max-width:760px)').addEventListener('change',event => {
  setSidebarCollapsed(event.matches || localStorage.getItem(storageKey('odwyn-sidebar-collapsed')) === 'true');
});
document.addEventListener('pointerdown',event => {
  if (document.documentElement.dataset.navigation === 'dock' && document.documentElement.dataset.dockAutoHide === 'true' && !event.target.closest('.dock-region') && document.activeElement.closest('.dock-region')) document.activeElement.blur();
});
$('.dock-region').onclick = event => {
  if (event.target === event.currentTarget || event.target.closest('.dock-reveal-button')) $('#menu-button').focus({preventScroll:true});
};
$('#sidebar-collapse').onclick = () => {
  const collapsed = !document.documentElement.classList.contains('sidebar-collapsed');
  setSidebarCollapsed(collapsed);localStorage.setItem(storageKey('odwyn-sidebar-collapsed'),String(collapsed));
};

const mobileLayout = matchMedia('(max-width:760px)');
function positionWorkspacePicker() {
  const picker = $('.workspace-home-picker');
  const inChat=document.documentElement.dataset.screen==='chat';
  const parent = mobileLayout.matches ? (inChat ? $('#chat-workspace-menu') : $('.breadcrumb')) : $('.rail-heading');
  if (picker.parentElement !== parent) parent.append(picker);
  const workspaceSurface=inChat?$('#chat-workspace-menu'):$('#conversation-menu');
  $('#search-open').setAttribute('aria-label',inChat?'Conversations':'Search conversations');
  const room=$('#new-room-top');
  if(inChat && room.parentElement!==workspaceSurface)workspaceSurface.append(room);
  if(!inChat && room.parentElement!==$('.header-actions'))$('#conversation-menu-open').before(room);
  for(const id of ['search-open','oddy-open']){
    const button=$('#'+id);
    if(button && !button.closest('dialog') && button.parentElement!==workspaceSurface)workspaceSurface.append(button);
  }
}
function syncConversationMenu() {
  const menu = $('#conversation-menu');
  if (menu.matches(':popover-open')) menu.hidePopover();
  if ($('#chat-workspace-menu').matches(':popover-open')) $('#chat-workspace-menu').hidePopover();
  menu.setAttribute('popover','auto');
  positionWorkspacePicker();
}
$('#message-options').addEventListener('toggle',event => {
  if (event.currentTarget.open && $('#conversation-menu').matches(':popover-open')) event.currentTarget.scrollIntoView({block:'nearest'});
});
$('#conversation-menu').addEventListener('beforetoggle',event => {
  if (event.newState === 'closed') $('#message-options').open = false;
});
$('#chat-back').onclick=()=>navigate('home');
$('#tools-back').onclick=()=>$('#tools-open').click();
$('#chat-character').onclick=()=>$('#chat-character-settings').click();
$('#chat-history').onclick=()=>openAgentHistory(currentRoom()?null:agentId,true);
$('#chat-agent-history').onclick=()=>openAgentHistory(agentId);
$('#chat-room-preferences').onclick=()=>$('#room-details-open').click();
$('#chat-character-settings').onclick=()=>{openCustomization(); $('[data-custom-step="0"]').click(); $('#character-choices input:checked')?.focus();};
$('#chat-workspace-menu').addEventListener('beforetoggle',event=>{
  if(event.newState==='open')event.currentTarget.style.setProperty('--workspace-menu-left',Math.max(12,$('#chat-workspace-open').getBoundingClientRect().right-285)+'px');
});
$('#chat-workspace-menu').addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button || button.hasAttribute('popovertarget'))return;
  if(event.currentTarget.matches(':popover-open'))event.currentTarget.hidePopover();
  if(button.dataset.chatNav)$('#'+button.dataset.chatNav).click();
});
syncConversationMenu();
mobileLayout.addEventListener('change',syncConversationMenu);
$('#conversation-menu').addEventListener('click',event => {
  if (event.target.closest('button:not([popovertarget])') && event.currentTarget.matches(':popover-open')) event.currentTarget.hidePopover();
});

const navigationDock = $('#workspace-navigation'), dockItems = [...navigationDock.querySelectorAll('.dock-item')];
const icons=$('#icon-style');
const iconStyle=localStorage.getItem('odwyn-icons');
icons.value=iconStyle==='studio'?'studio':'outline';
navigationDock.dataset.icons=icons.value;
icons.onchange=()=>{
  navigationDock.dataset.icons=icons.value;
  localStorage.setItem('odwyn-icons',icons.value);
};
const iconShades={
  '#ff8e6b':'--dock-icon-light','#ff9a76':'--dock-icon-light','#ff8660':'--dock-icon-light',
  '#ff8c66':'--dock-icon-light','#ff8e69':'--dock-icon-light','#ffbfa8':'--dock-icon-pale','#ffc4ae':'--dock-icon-pale',
  '#e85d38':'--dock-icon-accent','#d94e2a':'--dock-icon-accent','#d94e28':'--dock-icon-accent',
  '#e05632':'--dock-icon-accent','#e65a35':'--dock-icon-accent','#e35834':'--dock-icon-accent',
  '#b83b1b':'--dock-icon-dark','#b03618':'--dock-icon-dark','#b23819':'--dock-icon-dark'
};
dockItems.forEach((button,i)=>{
  const holder=button.querySelector('.dock-icon');
  holder.insertAdjacentHTML('beforeend',icon(['home','chat','workflow','users','settings'][i]));
  const fallback=holder.querySelector('img');
  fetch(fallback.src).then(response=>{if(!response.ok)throw Error('Icon unavailable');return response.text();}).then(source=>{
    const svg=new DOMParser().parseFromString(source,'image/svg+xml').documentElement;
    if(svg.tagName!=='svg')return;
    for(const node of svg.querySelectorAll('*'))for(const attribute of ['fill','stroke','stop-color']){
      const shade=iconShades[node.getAttribute(attribute)?.toLowerCase()];
      if(shade)node.setAttribute(attribute,`var(${shade})`);
    }
    const ids=new Map([...svg.querySelectorAll('[id]')].map(node=>[node.id,`dock-${i}-${node.id}`]));
    for(const node of svg.querySelectorAll('*')){
      for(const attribute of [...node.attributes]){
        const value=attribute.value.replace(/url\(#([^)]*)\)/g,(match,id)=>ids.has(id)?`url(#${ids.get(id)})`:match);
        if(value!==attribute.value)node.setAttribute(attribute.name,value);
      }
      if(ids.has(node.id))node.id=ids.get(node.id);
    }
    svg.classList.add('dock-dimensional');svg.setAttribute('aria-hidden','true');
    holder.append(document.importNode(svg,true));
  }).catch(()=>{});
});
navigationDock.addEventListener('keydown',event=>{
  const index=dockItems.indexOf(event.target);
  if(index<0)return;
  const action={Home:0,End:dockItems.length-1,ArrowRight:index+1,ArrowLeft:index-1,ArrowDown:index+1,ArrowUp:index-1}[event.key];
  if(action===undefined)return;
  event.preventDefault();
  dockItems.at(action%dockItems.length).focus();
});
function magnifyDock(clientX = null) {
  if(document.documentElement.dataset.navigation!=='dock'||mobileLayout.matches)return;
  for (const item of dockItems) {
    const bounds = item.getBoundingClientRect();
    const distance = clientX === null ? 1 : Math.min(1,Math.abs(clientX - bounds.x - bounds.width / 2) / (bounds.width * 2));
    item.style.setProperty('--dock-weight',(1 + Math.cos(distance * Math.PI)) / 2);
  }
}
navigationDock.addEventListener('pointermove',event => { if (event.pointerType === 'mouse' || event.pointerType === 'pen') magnifyDock(event.clientX); });
navigationDock.addEventListener('pointerleave',() => {
  const focused = dockItems.find(item=>item.matches(':focus-visible'));
  const bounds = focused?.getBoundingClientRect();magnifyDock(bounds ? bounds.x + bounds.width / 2 : null);
});
navigationDock.addEventListener('focusin',event => {
  const bounds = event.target.matches('.dock-item:focus-visible') ? event.target.getBoundingClientRect() : null;
  magnifyDock(bounds ? bounds.x + bounds.width / 2 : null);
});
navigationDock.addEventListener('focusout',() => magnifyDock());

for (const key of ['language','detail']) $(`#global-${key}`).innerHTML = Object.entries(choices[key]).map(([value,label])=>`<option value="${value}">${label}</option>`).join('');

let state = null, conversationId = null, view = 'home', filter = 'all', signature = '', busy = false, attachments = [], pendingAttachments = [], providerAgentId = null, providerGlobal = false, providerAdding = false;
let workspace = null, agentId = localStorage.getItem(storageKey('odwyn-agent')), switching = false, pendingNavigation = null, dockSignature = '', rosterSignature = '';
const drafts = new Map(JSON.parse(sessionStorage.getItem(storageKey('odwyn-drafts')) || '[]'));
const agentViews=new Map(JSON.parse(sessionStorage.getItem(storageKey('odwyn-agent-views')) || '[]'));
const draftKey=(id=conversationId,owner=agentId)=>id||'new:'+owner;
for(const [key,draft] of [...drafts])if(key!==draft.conversationId && !key.startsWith('new:')){
  drafts.delete(key);drafts.set(draftKey(draft.conversationId,key),{...draft,ownerAgentId:key});agentViews.set(key,{view:draft.view,conversationId:draft.conversationId,filter:draft.filter});
}
function persistDrafts(){sessionStorage.setItem(storageKey('odwyn-drafts'),JSON.stringify([...drafts]));sessionStorage.setItem(storageKey('odwyn-agent-views'),JSON.stringify([...agentViews]));}
function reconcileConversationDraft(pending,id){
  const key=draftKey(pending.conversationId,pending.ownerAgentId),draft=drafts.get(key);
  if(draft && key!==id){
    drafts.delete(key);draft.conversationId=id;drafts.set(id,draft);
    const last=agentViews.get(pending.ownerAgentId);if(last?.conversationId===pending.conversationId)last.conversationId=id;
    if(pending.ownerAgentId===agentId)recoveredConversationId=id;
    persistDrafts();
  }
}

const closedAgents = new Set(JSON.parse(localStorage.getItem(storageKey('odwyn-closed-agents')) || '[]'));
const bubblePositions = JSON.parse(localStorage.getItem(storageKey('odwyn-bubble-positions')) || '{}');
let transitionAgentId = null, drag = null, suppressBubbleClick = null;
let renamingConversationId = null, pendingSend = JSON.parse(sessionStorage.getItem(storageKey('odwyn-outbox')) || 'null'), failedDraft=JSON.parse(sessionStorage.getItem(storageKey('odwyn-rejected-draft')) || 'null'),recoveredConversationId=null;
$('#restore-unsent').hidden=!failedDraft;
if(pendingSend){pendingSend.delivery='Delivery uncertain';pendingSend.accepted=false;}
function saveOutbox(){
  if(pendingSend?.payload){const {job,animate,inFlight,...draft}=pendingSend;sessionStorage.setItem(storageKey('odwyn-outbox'),JSON.stringify(draft));}
  else sessionStorage.removeItem(storageKey('odwyn-outbox'));
}
let editingRoomId = null, saveRoomStage = null, roomListSignature = '', roomMembersSignature = '';
const roomRecipients = new Map();
const quoteDrafts = new Map();
const currentRoom = () => view === 'chat' && workspace?.conversations.find(c => c.id === conversationId && c.kind === 'room');
const providers = { codex: ['Codex','gpt-6.1-sol'], claude: ['Claude Code','sonnet'], antigravity:['Antigravity CLI','default'], openai: ['OpenAI-compatible API',''] };
const currencyNames = new Intl.DisplayNames(['en'],{type:'currency'});
$('#preferred-currency').innerHTML = currencies.map(code=>`<option value="${code}">${code === 'source' ? 'Original currency' : `${code} · ${esc(currencyNames.of(code))}`}</option>`).join('');
hydrateIcons(); setupBrowser(() => state);
const visitTutorial=setupTutorials();
const characterMotion=setupCharacters(()=>({state,view,conversationId}));
setupWorkspaceSettings(refresh);
setupKnowledge(() => state,refresh);
setupConversationReports(()=>view==='chat'?workspace?.conversations.find(c=>c.id===conversationId):null);
setupCustomization(() => state, async (result, adding, onboarding) => { $('#provider-api-key').value = ''; signature = ''; await refresh(); if (adding) await switchAgent(result.id); if (onboarding && !workspace.globalProvider.configured) openSettings(); }, () => $('#provider-source').value === 'global' ? {inherit:true} : {...providerInput(),inherit:false});

function acceptOutgoing(pending,job){
  const sameChat=view==='chat' && conversationId===pending.conversationId;
  if(!pending.accepted){
    reconcileConversationDraft(pending,job.conversationId);
    if(sameChat && pending.animate)characterMotion.acknowledge();
    pending.accepted=true;
    pending.delivery='';
  }
  pending.job=job;pending.jobId=job.id;
  if(conversationId===pending.conversationId && conversationId!==job.conversationId){
    conversationId=job.conversationId;loadedScope='';
    if(refreshing)refreshPending=true;
    if(sameChat){
      const thread=$('#view .conversation');if(thread)thread.dataset.conversationId=conversationId;
      history.replaceState(null,'',`#chat/${conversationId}`);
    }
  }
  pending.conversationId=job.conversationId;
  updateSendStatus();
}

function selectState() {
  if (!workspace) return;
  const agent = workspace.agents.find(a => a.id === agentId) || workspace.agents[0];
  const running = workspace.jobs.find(j => j.id === workspace.runtime.activeJobId);
  state = { ...workspace, agentId:agent.id, customization:agent.customization, provider:agent.provider, schedules:workspace.schedules.filter(s => (s.agentId || workspace.agents[0].id) === agent.id), runtime:{ ...workspace.runtime, ...agent.runtime, model:agent.provider.model, activeAgentName:workspace.agents.find(a => a.id === running?.agentId)?.customization?.name } };
  if (pendingSend?.answerRequestId) {
    const job = workspace.jobs.find(job=>job.id===pendingSend.job.id);
    if (!job || job.pending?.id !== pendingSend.answerRequestId) pendingSend = null;
  } else if(pendingSend){
    const accepted=workspace.jobs.find(job=>job.id===pendingSend.jobId || job.requestId===pendingSend.id);
    if(accepted){
      acceptOutgoing(pendingSend,accepted);
      const thread=workspace.conversations.find(row=>row.id===accepted.conversationId);
      if(conversationId!==accepted.conversationId || thread?.messages.some(message=>message.requestId===pendingSend.id))pendingSend=null;
    }
  }
  saveOutbox();
  if (pendingSend && (!pendingSend.accepted || !workspace.conversations.find(row=>row.id===pendingSend.conversationId)?.messages.some(message=>message.requestId===pendingSend.id))) {
    const pending = pendingSend, existing = workspace.conversations.find(c=>c.id===pending.conversationId);
    const conversation = existing || {id:pending.conversationId,agentId:pending.agentId,title:pending.text.slice(0,70) || 'New conversation',createdAt:pending.at,messages:[]};
    const message = {id:pending.id,requestId:pending.id,delivery:pending.delivery || (!pending.job ? 'Sending…' : null),role:'user',replyTo:pending.replyTo,agentId:pending.agentId,text:pending.text,attachments:pending.attachments,at:pending.at,jobId:pending.jobId || pending.job?.id || pending.id};
    const job = pending.job ? {...pending.job,pendingSend:true,...(pending.answerRequestId ? {pending:null,status:'sending',optimistic:true} : {})} : {id:pending.id,agentId:pending.agentId,conversationId:pending.conversationId,prompt:pending.text,attachments:pending.attachments,interactionMode:pending.interactionMode,status:'sending',createdAt:pending.at,events:[],files:[],toolCount:0,pendingSend:true,optimistic:true};
    state.conversations = [ ...workspace.conversations.filter(c=>c.id!==conversation.id), {...conversation,messagesLoaded:true,messages:[...conversation.messages,message]} ];
    state.jobs = [job,...workspace.jobs.filter(existing=>existing.id!==job.id)];
  }
}

function renderDock() {
  const active = workspace.jobs.find(j => j.id === workspace.runtime.activeJobId);
  const data = workspace.agents.map(agent => {
    const jobs=workspace.jobs.filter(job=>job.agentId===agent.id);
    const waiting=jobs.find(job=>job.pending || ['waiting','takeover'].includes(job.status));
    return {...agent,status:waiting ? (waiting.pending ? 'waiting' : waiting.status) : (active?.agentId===agent.id ? active.status : jobs.find(job=>activeStatuses.includes(job.status))?.status)};
  });
  const room = currentRoom();
  const next = JSON.stringify([agentId, transitionAgentId, [...closedAgents], room?.id,room?.memberIds, data.map(a => [a.id,a.customization,a.provider.type,a.status])]);
  if (dockSignature !== next && !drag) {
    const focused = document.activeElement.dataset.agent, closeFocus = document.activeElement.dataset.closeAgent, sidebarFocus = document.activeElement.dataset.selectAgent;
    const openMenu = $('.agent-menu[open]')?.dataset.manageAgent, menuFocus = document.activeElement.closest('.agent-menu')?.dataset.manageAgent, menuAction = document.activeElement.dataset.agentAction;
    $('#sidebar-agent-list').innerHTML = data.map(agent => {
      const p = {...defaults,...agent.customization}, selected = agent.id === agentId;
      const connected=!!agent.runtime?.account||agent.provider.type==='openai'&&agent.provider.configured;
      const label=agent.status==='waiting'?'Needs you':agent.status==='takeover'?'Waiting for you':agent.status==='running'?'Working':agent.status==='queued'?'Queued':!connected?'Connect provider':closedAgents.has(agent.id)?'Closed':selected?'Available':'Minimized';
      return `<div class="sidebar-agent-row"><button class="sidebar-agent" data-status="${esc(agent.status || '')}" data-select-agent="${esc(agent.id)}" aria-pressed="${selected}" title="Open ${esc(p.name)}"><span class="roster-avatar" data-agent-portrait="${esc(agent.id)}">${avatarSvg(p)}</span><span><strong>${esc(p.name)}</strong><small>${esc(providers[agent.provider.type][0])} · ${label}</small>${p.specialization?`<span class="agent-role">${esc(plainPreview(p.specialization))}</span>`:''}</span></button><details class="agent-menu" data-manage-agent="${esc(agent.id)}" ${openMenu === agent.id ? 'open' : ''}><summary aria-label="Manage ${esc(p.name)}" title="Manage ${esc(p.name)}">⋯</summary><div class="agent-menu-actions"><button data-agent-action="${selected?'minimize':'restore'}" data-agent-id="${esc(agent.id)}">${selected?'Minimize agent':'Restore agent'}</button><button data-agent-action="customize" data-agent-id="${esc(agent.id)}">Customize agent</button><button data-responsibility data-agent-id="${esc(agent.id)}">Assign responsibility</button><button data-agent-action="settings" data-agent-id="${esc(agent.id)}">AI provider</button><button class="delete-agent" data-agent-action="delete" data-agent-id="${esc(agent.id)}" ${data.length === 1 ? 'disabled title="Add a replacement before deleting your last agent"' : ''}>Delete agent</button></div></details></div>`;
    }).join('');
    $('#reply-agent').innerHTML = (room ? '<option value="all">All agents</option>' : '') + data.filter(a => !room || room.memberIds.includes(a.id)).map(a => `<option value="${esc(a.id)}">${esc(a.customization?.name || defaults.name)}</option>`).join('');
    const recipient = roomRecipients.get(room?.id) || 'all';
    $('#reply-agent').value = room ? room.memberIds.includes(recipient) ? recipient : 'all' : agentId || '';
    $('#agent-dock').innerHTML = data.filter(a => (a.id !== agentId || a.id === transitionAgentId) && !closedAgents.has(a.id)).map((agent,index) => {
      const p = {...defaults,...agent.customization};
      const status = agent.status === 'waiting' || agent.status === 'takeover' ? 'Needs your input' : agent.status === 'queued' ? 'Queued' : agent.status ? 'Working' : '';
      return `<div class="agent-slot" data-bubble="${esc(agent.id)}" style="--float-delay:-${index*1.3}s;--float-duration:${5+index*.6}s"><button class="bubble-restore" data-agent="${esc(agent.id)}" aria-label="Restore ${esc(p.name)}${status ? `, ${status}` : ''}" aria-describedby="bubble-help" title="Restore ${esc(p.name)}${status ? ` · ${status}` : ''}"><span class="agent-slot-note"><strong class="agent-slot-name">${esc(p.name)}</strong>${status ? `<small>${esc(status === 'Needs your input' ? 'Needs you' : status)}</small>` : ''}</span><span class="bubble-avatar">${avatarSvg(p)}</span></button><button class="bubble-close" data-close-agent="${esc(agent.id)}" aria-label="Close ${esc(p.name)}" title="Close ${esc(p.name)}">${icon('close')}</button>${status ? `<span class="agent-slot-status ${agent.status === 'running' ? 'running' : ''}" aria-hidden="true">${agent.status === 'waiting' || agent.status === 'takeover' ? '!' : '•'}</span>` : ''}</div>`;
    }).join(''); dockSignature = next;
    if (focused) $('#agent-dock').querySelector(`[data-agent="${focused}"]`)?.focus({preventScroll:true});
    if (closeFocus) $('#agent-dock').querySelector(`[data-close-agent="${closeFocus}"]`)?.focus({preventScroll:true});
    if (sidebarFocus) $('#sidebar-agent-list').querySelector(`[data-select-agent="${sidebarFocus}"]`)?.focus({preventScroll:true});
    if (menuFocus) $(`[data-manage-agent="${menuFocus}"] ${menuAction ? `[data-agent-action="${menuAction}"]` : 'summary'}`)?.focus({preventScroll:true});
  }
  $('#agent-dock').hidden = !!room && !!agentId;
  positionBubbles();
  document.querySelectorAll('[data-view]').forEach(button=>button.disabled = switching);
  $('#new-chat').disabled = $('.header-new-chat').disabled = switching;
  $('#minimize-agent').disabled = !agentId || busy || switching;
  $('#reply-agent').disabled = $('#close-conversation').disabled = busy || switching;
  $('.conversation-controls').hidden = !agentId || view === 'home';
  $('#add-agent').disabled = workspace.agents.length >= 5 || busy || switching;
  const needsYou = data.filter(a => ['waiting','takeover'].includes(a.status)).length;
  $('#agent-count').textContent = needsYou ? `${needsYou} needs you` : `${workspace.agents.length} of 5`;
  $('#agent-alert').hidden = !needsYou;
  $('#agent-alert').textContent = needsYou;
  $('#agents-open').title = needsYou ? `${needsYou} agents need your input` : 'Choose or manage your agents';
  $('#add-agent').title = workspace.agents.length >= 5 ? 'Maximum 5 agents reached' : `Add agent (${workspace.agents.length}/5)`;
}

function renderRooms() {
  const rooms = workspace.conversations.filter(c => c.kind === 'room'), room = currentRoom();
  $('#room-count').textContent = rooms.length;
  const listSignature = JSON.stringify([conversationId,view,workspace.agents.length,rooms.map(r=>[r.id,r.title,r.memberIds])]);
  if (listSignature !== roomListSignature) {
    $('#room-list').innerHTML = rooms.length ? rooms.map(r=>`<button class="room-list-item ${r.id === room?.id ? 'selected' : ''}" data-conversation="${esc(r.id)}" aria-label="${esc(r.title)}" title="${esc(r.title)}">${icon('chat')}<span class="room-initial" aria-hidden="true">${esc(Array.from(r.title)[0]?.toUpperCase() || '#')}</span><span><strong>${esc(r.title)}</strong><small>${r.memberIds.length} agents</small></span></button>`).join('') : `<p class="sidebar-empty">${workspace.agents.length < 2 ? 'Add another agent to create a room.' : 'Create a room for your agents.'}</p>`;
    roomListSignature = listSignature;
  }
  $('#new-room').disabled = workspace.agents.length < 2 || busy || switching;
  $('#new-room-top').disabled=busy||switching;
  const inRoom = !!room && !!agentId;
  $('#room-composer-hint').hidden = !inRoom;
  const roomRun=room?.roomWorkflowRunId && workspace.workflowRuns?.find(run=>run.id===room.roomWorkflowRunId);
  const roomStage=roomRun?.workflow.steps.find(step=>step.id===room.roomWorkflowStepId);
  $('#room-pass-next').hidden=!inRoom||room.discussion?.status!=='completed'||!!roomRun&&(roomRun.conversationId!==room.id||!roomStage?.next||roomRun.status!=='awaiting_handoff');
  $('#prompt').setAttribute('aria-describedby',inRoom?'room-composer-hint composer-keyboard-hint':'composer-keyboard-hint');
  renderMentions();
  document.body.classList.toggle('room-chat',inRoom);
  $('#room-details-open').hidden = !inRoom; $('#page-title').hidden = inRoom;
  $('#delete-conversation').disabled = busy || state.jobs.some(j=>j.conversationId===renamingConversationId && activeStatuses.includes(j.status));
  if ($('#room-header').open && (!inRoom || $('#room-header').dataset.room !== room.id)) $('#room-header').close();
  $('#room-header').dataset.room = room?.id || '';
  $('.reply-agent>span').textContent = room ? 'Send to' : 'Agent';
  $('.permission-picker').hidden = $('#schedule-open').hidden = false;
  if (!room || !agentId) return;
  $('#room-heading').textContent = $('#room-label').textContent = room.title;
  $('#room-participant-count').textContent = `${room.memberIds.length} agents · Shared conversation`;
  $('#room-details-open').setAttribute('aria-label',`Room details for ${room.title}`);
  $('#room-details-open').title = `${room.memberIds.length} agents · View room details`;
  const jobs = state.jobs.filter(j => j.conversationId === room.id);
  $('#edit-room').disabled = $('#room-discuss').disabled = busy || switching || jobs.some(j=>activeStatuses.includes(j.status));
  $('#delete-room').disabled = busy || switching || jobs.some(j=>activeStatuses.includes(j.status));
  $('#room-discuss').hidden = !room.messages.some(m=>m.role === 'assistant');
  const members = room.memberIds.map(id => {
    const agent = workspace.agents.find(a=>a.id===id), job = jobs.find(j=>j.agentId===id);
    const role=room.governance ? [room.governance.facilitatorId===id ? 'Facilitator' : room.governance.observerIds.includes(id) ? 'Observer' : 'Contributor',...(room.governance.reviewerIds.includes(id)?['Required reviewer']:[])].join(' · ') : '';
    return {...agent,role,status:job && activeStatuses.includes(job.status) ? job.status === 'queued' ? 'Queued' : job.pending ? 'Needs you' : 'Speaking' : job?.error ? 'Needs attention' : agent.runtime.account ? 'Ready' : 'Connect provider'};
  });
  const membersSignature = JSON.stringify([room.id,members.map(a=>[a.id,a.customization,a.role,a.status])]);
  if (membersSignature !== roomMembersSignature) {
    $('#room-members').innerHTML = members.map(a=>`<button class="room-member" data-room-agent="${esc(a.id)}" title="Settings for ${esc(a.customization?.name || defaults.name)}">${avatarSvg(a.customization || defaults)}<span><strong>${esc(a.customization?.name || defaults.name)}</strong>${a.role?`<small>${esc(a.role)}</small>`:''}<small>${esc(a.status)}</small></span></button>`).join('');
    roomMembersSignature = membersSignature;
  }
  $('#composer-area').setAttribute('aria-label','Message the conversation room');
  $('label[for="prompt"]').textContent = `Message ${room.title}`;
}

function renderMentions() {
  const room = currentRoom(), prompt = $('#prompt');
  const highlights = $('#prompt-highlights');
  highlights.style.width = prompt.clientWidth + 'px';
  const agents=workspace?.agents.filter(a=>!room || room.memberIds.includes(a.id))||[],commands=[...(workspace?.skills||[]),...(workspace?.workflows||[])];
  const signature=JSON.stringify([prompt.value,agents.map(agent=>[agent.id,agent.customization?.name,agentColor(agent.customization)]),commands.map(item=>item.command)]);
  if(highlights.mentionSignature!==signature){
    highlights.textContent=prompt.value;colorMentions(highlights,agents,commands,true);
    if(prompt.value.endsWith('\n'))highlights.append('\n');
    highlights.mentionSignature=signature;
  }
  highlights.scrollTop = prompt.scrollTop;
  highlights.scrollLeft = prompt.scrollLeft;
  const match = prompt.value.slice(0,prompt.selectionStart).match(/(?:^|\s)@([^@\n"]*)$/);
  const members = room && match ? workspace.agents.filter(a=>room.memberIds.includes(a.id) && (a.customization?.name || defaults.name).toLowerCase().startsWith(match[1].toLowerCase())) : [];
  const html = members.map(a=>`<button type="button" class="text-button agent-mention" data-mention-agent="${esc(a.id)}">@${esc(a.customization?.name || defaults.name)}</button>`).join('');
  if ($('#room-mentions').innerHTML !== html) {
    $('#room-mentions').innerHTML = html;
    $('#room-mentions').querySelectorAll('button').forEach((button,index)=>button.style.setProperty('--agent-color',agentColor(members[index].customization)));
  }
  $('#room-mentions').hidden = !members.length;
}

function openRoomEditor(room = null, save = null) {
  saveRoomStage=save;
  editingRoomId = room?.id || null; $('#room-header').close(); setNavigation(false);
  $('#room-dialog-title').textContent = save ? 'Configure room stage' : room ? 'Edit conversation room' : 'Create a conversation room';
  $('#room-save').childNodes[0].textContent = save ? 'Apply stage' : room ? 'Save' : 'Create room';
  $('#room-dialog .modal-description').textContent = save ? 'Apply this stage to your draft, then click Save at the top of the workflow editor to save the whole workflow.' : 'Choose a name and 2–5 agents to share the conversation.';
  $('#room-name').value = room?.title || ''; $('#room-status').textContent = '';
  $('#room-governance').checked=!!room?.governance || !!save && !room;
  renderRoomAgents(room);
  $('#room-dialog').showModal(); $('#room-name').focus();
}

document.addEventListener('room-stage-edit',event=>openRoomEditor(event.detail.room,event.detail.save));

function renderRoomAgents(room = null) {
  $('#room-agent-options').innerHTML = workspace.agents.map(a=>`<label class="room-agent-option"><input type="checkbox" name="memberIds" value="${esc(a.id)}" ${room ? room.memberIds.includes(a.id) ? 'checked' : '' : a.id === agentId ? 'checked' : ''}>${avatarSvg(a.customization || defaults)}<span><strong>${esc(a.customization?.name || defaults.name)}</strong><small>${esc(providers[a.provider.type][0])} · ${a.runtime.account ? 'Ready' : 'Connect provider'}</small></span></label>`).join('');
  if (!$('#room-agent-options').children.length) $('#room-agent-options').innerHTML = '<p class="field-hint">Add agents to this workspace.</p>';
  const needsAgent=$('#room-agent-options').querySelectorAll('input').length<2;$('#room-setup-hint').hidden=!needsAgent;$('#room-save').disabled=needsAgent;
  renderRoomRoles(room?.governance || {});
}

function roomRoleValues(){
  const outputs=[...document.querySelectorAll('#room-output-options .room-output-row')].map(row=>({id:row.dataset.outputId,title:row.querySelector('input').value,agentId:row.querySelector('[data-output-agent]').value,kind:row.querySelector('[data-output-kind]').value}));
  return {facilitatorId:$('#room-facilitator').value||null,reviewerIds:[...document.querySelectorAll('#room-role-options input:checked')].map(node=>node.value),observerIds:[...document.querySelectorAll('#room-role-options select')].filter(node=>node.value==='observer').map(node=>node.dataset.agent),...(outputs.length?{outputs}:{}),...($('#room-owner-approval').checked?{ownerApproval:true}:{})};
}

function renderRoomRoles(governance={}){
  const ids=[...document.querySelectorAll('#room-agent-options input:checked')].map(node=>node.value);
  const members=workspace.agents.filter(agent=>ids.includes(agent.id));
  $('#room-role-settings').hidden=!$('#room-governance').checked;
  $('#room-facilitator').innerHTML='<option value="">No facilitator</option>'+members.map(agent=>`<option value="${esc(agent.id)}">${esc(agent.customization?.name||defaults.name)}</option>`).join('');
  $('#room-facilitator').value=governance.facilitatorId||'';
  $('#room-role-options').innerHTML=members.map((agent,index)=>{
    const name=agent.customization?.name||defaults.name,observer=governance.observerIds?.includes(agent.id);
    return `<fieldset class="room-role-row"><legend>${esc(name)}</legend><label for="room-role-${index}">Participation for ${esc(name)}</label><select id="room-role-${index}" data-agent="${esc(agent.id)}"><option value="contributor">Contributor</option><option value="observer" ${observer?'selected':''}>Observer</option></select><label class="room-review-choice"><input type="checkbox" value="${esc(agent.id)}" ${governance.reviewerIds?.includes(agent.id)?'checked':''}>Require review from ${esc(name)}</label></fieldset>`;
  }).join('');
  $('#room-owner-approval').checked=!!governance.ownerApproval;
  $('#room-output-options').innerHTML=(governance.outputs||[]).map(output=>roomOutputRow(output,members)).join('');
  updateRoomRoleAvailability();
}

function roomOutputRow(output,members){return `<div class="room-output-row" data-output-id="${esc(output.id)}"><label>Output title<input maxlength="120" required value="${esc(output.title)}"></label><label>Responsible agent<select data-output-agent><option value="">Choose contributor</option>${members.map(agent=>`<option value="${esc(agent.id)}" ${agent.id===output.agentId?'selected':''}>${esc(agent.customization?.name||defaults.name)}</option>`).join('')}</select></label><label>Output kind<select data-output-kind><option value="document">Document</option><option value="evidence" ${output.kind==='evidence'?'selected':''}>Evidence</option></select></label><button type="button" class="text-button" data-output-remove>Remove output</button></div>`;}

function updateRoomRoleAvailability(){
  const {observerIds}=roomRoleValues();
  for(const input of document.querySelectorAll('#room-role-options input')){input.disabled=observerIds.includes(input.value);if(input.disabled)input.checked=false;}
  for(const option of $('#room-facilitator').options)option.disabled=observerIds.includes(option.value);
  if(observerIds.includes($('#room-facilitator').value))$('#room-facilitator').value='';
}

function positionBubbles() {
  if ($('#agent-dock').hidden) return;
  const offsets = [[0,0],[100,48],[12,136],[112,180],[38,266]];
  [...$('#agent-dock').children].forEach((bubble,index) => {
    if (drag?.bubble === bubble) return;
    const [dx,dy] = offsets[index], saved = bubblePositions[bubble.dataset.bubble];
    const width = bubble.offsetWidth, height = bubble.offsetHeight;
    placeBubble(bubble,saved ? saved.x*(innerWidth-width) : innerWidth-width-24-dx, saved ? saved.y*(innerHeight-height) : innerHeight-height-24-dy);
  });
}

function placeBubble(bubble,x,y) {
  bubble.style.left = `${Math.max(8,Math.min(x,innerWidth-bubble.offsetWidth-8))}px`;
  bubble.style.top = `${Math.max(8,Math.min(y,innerHeight-bubble.offsetHeight-8))}px`;
}

function saveBubblePosition(bubble) {
  bubblePositions[bubble.dataset.bubble] = {x:parseFloat(bubble.style.left)/Math.max(1,innerWidth-bubble.offsetWidth),y:parseFloat(bubble.style.top)/Math.max(1,innerHeight-bubble.offsetHeight)};
  localStorage.setItem(storageKey('odwyn-bubble-positions'),JSON.stringify(bubblePositions));
}

$('#agent-dock').addEventListener('pointerdown',event => {
  const button = event.target.closest('.bubble-restore');
  if (!button || event.button !== 0 || !event.isPrimary || busy || switching) return;
  suppressBubbleClick = null;
  const bubble = button.closest('.agent-slot'), box = bubble.getBoundingClientRect();
  drag = {button,bubble,pointerId:event.pointerId,x:event.clientX,y:event.clientY,left:box.x,top:box.y,moved:false};
  button.setPointerCapture(event.pointerId);
});
$('#agent-dock').addEventListener('pointermove',event => {
  if (!drag || event.pointerId !== drag.pointerId) return;
  const dx = event.clientX-drag.x, dy = event.clientY-drag.y;
  if (!drag.moved && Math.hypot(dx,dy)<5) return;
  drag.moved = true; drag.bubble.classList.add('dragging');
  placeBubble(drag.bubble,drag.left+dx,drag.top+dy);
});
function endBubbleDrag(event) {
  if (!drag || event.pointerId !== drag.pointerId) return;
  if (drag.moved) { saveBubblePosition(drag.bubble); suppressBubbleClick = event.type === 'pointerup' ? drag.button.dataset.agent : null; }
  drag.bubble.classList.remove('dragging'); drag = null;
  requestAnimationFrame(() => renderDock());
}
$('#agent-dock').addEventListener('pointerup',endBubbleDrag);
$('#agent-dock').addEventListener('pointercancel',endBubbleDrag);
$('#agent-dock').addEventListener('click',event => {
  if (event.detail > 0 && suppressBubbleClick && event.target.closest('[data-agent]')?.dataset.agent === suppressBubbleClick) { event.preventDefault(); event.stopPropagation(); suppressBubbleClick = null; }
});
$('#agent-dock').addEventListener('keydown',event => {
  const button = event.target.closest('.bubble-restore'), moves = {ArrowLeft:[-24,0],ArrowRight:[24,0],ArrowUp:[0,-24],ArrowDown:[0,24]};
  if (!button || !event.altKey || !moves[event.key]) return;
  event.preventDefault(); const bubble = button.closest('.agent-slot'), [dx,dy] = moves[event.key];
  placeBubble(bubble,parseFloat(bubble.style.left)+dx,parseFloat(bubble.style.top)+dy); saveBubblePosition(bubble);
});
addEventListener('resize',positionBubbles);

async function animateAgent(id, restoring) {
  if (!id || document.documentElement.dataset.reduceMotion==='true' || state.appearance?.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const panel = $('#agent-workspace'), slot = document.querySelector(`#agent-dock [data-bubble="${id}"]`);
  if (!slot) return;
  const box = panel.getBoundingClientRect(), target = slot.getBoundingClientRect();
  if (!target.width) {
    if (restoring) await panel.animate([{opacity:.6,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:120,easing:'ease-out'}).finished;
    return;
  }
  const small = { transform:`translate(${target.x-box.x}px,${target.y-box.y}px) scale(${target.width/box.width},${target.height/box.height})`, opacity:0 };
  const full = { transform:'none', opacity:1 };
  await panel.animate(restoring ? [small,full] : [full,small], { duration:200, easing:restoring ? 'cubic-bezier(.2,.8,.2,1)' : 'ease-in' }).finished;
}

async function switchAgent(nextId, { closing = false, sharedChat = null, keepDraft = false, updateHistory = true } = {}) {
  if (!workspace || nextId === agentId || switching || busy || nextId && !workspace.agents.some(a => a.id === nextId)) return;
  if (nextId) closedAgents.delete(nextId);
  if (closing && agentId) closedAgents.add(agentId);
  localStorage.setItem(storageKey('odwyn-closed-agents'),JSON.stringify([...closedAgents]));
  switching = true; transitionAgentId = agentId; renderDock();
  const panel = $('#agent-workspace'); panel.inert = true;
  let failure;
  try {
    saveDraft();
    await animateAgent(agentId,false);
    agentId = nextId; localStorage.setItem(storageKey('odwyn-agent'),nextId || 'minimized');
    transitionAgentId = nextId;
    const previous=agentViews.get(nextId);
    view=sharedChat||keepDraft?'chat':previous?.view||'chat';
    conversationId=sharedChat||keepDraft?sharedChat:previous?.conversationId||null;
    filter=previous?.filter||'all';
    selectState(); const draft = restoreDraft();
    signature = ''; render();
    if(updateHistory || !location.hash.startsWith('#conversations'))setNavigation(false);
    $('#view').scrollTo({top:draft?.scroll || 0,behavior:'instant'}); panel.scrollTo({top:draft?.mainScroll || 0,behavior:'instant'});
    if(updateHistory)history.replaceState(null,'',view === 'chat' && conversationId ? `#chat/${conversationId}` : `#${view}`);
    await animateAgent(agentId,true);
    $('#agent-announcement').textContent = agentId ? `${state.customization?.name || 'Odwyn'} restored` : closing ? 'Conversation closed. Available in history.' : 'All agents minimized';
  } catch(error) {failure=error;} finally { switching = false; transitionAgentId = null; panel.inert = false; renderDock(); renderRooms(); }
  if(pendingNavigation){const pending=pendingNavigation;pendingNavigation=null;navigate(...pending);if(failure)throw failure;return false;}
  if(failure)throw failure;
  if (agentId && view === 'chat') $('#prompt').focus();
  else document.querySelector('.bubble-restore')?.focus();
  return true;
}

function closeAgent(id) {
  if (busy || switching) return;
  if (id === agentId) { void switchAgent(null,{closing:true}); return; }
  closedAgents.add(id); localStorage.setItem(storageKey('odwyn-closed-agents'),JSON.stringify([...closedAgents])); signature = ''; render();
  $('#agent-announcement').textContent = 'Conversation closed. Available in history.';
}

function saveDraft() {
  if (!agentId) return;
  const scroll=view==='chat'?$('#view').scrollTop:drafts.get(draftKey())?.scroll||0;
  drafts.set(draftKey(), { ownerAgentId:agentId, view, conversationId, filter, recipient:roomRecipients.get(conversationId)||'all', replyTo:quoteDrafts.get(conversationId) || null, prompt:$('#prompt').value, height:$('#prompt').style.height, attachments, mode:$('#interaction-mode').value, scroll, mainScroll:$('#agent-workspace').scrollTop, paused:document.body.classList.contains('mascot-paused') });
  agentViews.set(agentId,{view,conversationId,filter});persistDrafts();
}
addEventListener('pagehide',saveDraft);
addEventListener('workspace-deleted',event=>{if(event.detail===workspaceId)agentId=null;});

function restoreDraft() {
  const draft = drafts.get(draftKey());
  attachments = draft?.attachments || [];
  if(draft?.replyTo)quoteDrafts.set(conversationId,draft.replyTo);else quoteDrafts.delete(conversationId);
  if(conversationId)roomRecipients.set(conversationId,draft?.recipient||'all');
  $('#prompt').value = draft?.prompt || ''; $('#prompt').style.height = draft?.height || '';
  $('#interaction-mode').value = state.conversations.find(c=>c.id===conversationId)?.interactionMode || draft?.mode || 'confirm'; renderAttachments();
  document.body.classList.toggle('mascot-paused',!!draft?.paused);
  return draft;
}

function renderAttachments() {
  $('#attachments').setAttribute('aria-busy',String(pendingAttachments.length > 0));
  $('#attachments').innerHTML = [...attachments,...pendingAttachments].map(file => {
    const image = file.mimeType?.startsWith('image/');
    const type = file.name.includes('.') ? file.name.split('.').at(-1).toUpperCase() : image ? file.mimeType.split('/')[1].toUpperCase() : 'FILE';
    const size = file.size ? (file.size < 1024 * 1024 ? `${Math.ceil(file.size / 1024)} KB` : `${(file.size / (1024 * 1024)).toFixed(1)} MB`) : '';
    const thumbnail = file.uploading ? `<span class="attachment-loading" role="status" aria-label="Uploading ${esc(file.name)}">Uploading…</span>` : image ? `<img src="${esc(workspaceUrl(`/api/files/${file.id}/preview`))}" alt="Preview of ${esc(file.name)}">` : `<span class="attachment-file-icon">${icon('paperclip')}</span>`;
    const content = `${thumbnail}<span class="attachment-info"><strong title="${esc(file.name)}">${esc(file.name)}</strong><small>${file.uploading ? 'Uploading' : esc([type,size].filter(Boolean).join(' · '))}</small></span>`;
    return `<div class="attachment-chip">${image && !file.uploading ? `<button type="button" class="attachment-preview" data-preview-file="${esc(file.id)}" aria-label="Preview ${esc(file.name)}">${content}</button>` : `<div class="attachment-preview">${content}</div>`}${file.uploading ? '' : `<button type="button" class="attachment-remove" data-remove-attachment="${esc(file.id)}" aria-label="Remove ${esc(file.name)}">${icon('close')}</button>`}</div>`;
  }).join('');
}
const destinations={conversations:'search-dialog',agents:'agents-dialog',tools:'tools-dialog',settings:'settings-dialog'};
let destination=null,settingsDirty=false,pendingPageBack=false,queuedPageNavigation=null;
const destinationScroll=new Map();
function canLeaveDestination(){
  if(destination!=='settings')return true;
  if($('#preferences-form').getAttribute('aria-busy')==='true'){toast('Wait for settings to finish saving.');return false;}
  return !settingsDirty||confirm('Discard unsaved settings?');
}
function closeDestination(){
  const previous=destination;destination=null;
  delete document.documentElement.dataset.destination;
  $('#view').inert=false;$('#view').removeAttribute('aria-hidden');
  if(previous)destinationScroll.set(previous,$('#'+destinations[previous]).scrollTop);
  for(const id of Object.values(destinations)){const node=$('#'+id);if(node.open&&node.classList.contains('workspace-page'))node.close();}
}
function openDestination(name,{restoring=false,focusSearch=false}={}){
  if(switching){pendingNavigation=[name,null,restoring];return false;}
  if(pendingPageBack){queuedPageNavigation=()=>name==='settings'?openSettings(false,{restoring}):setNavigationForPage(name,{restoring,focusSearch});return false;}
  const node=$('#'+destinations[name]);
  if(destination===name&&node.open)return true;
  if(!canLeaveDestination())return false;
  saveDraft();closeDestination();
  if(view!=='home'){if(view!=='chat')scrollPositions.set(view,$('#view').scrollTop);view='home';signature='';render();}
  destination=name;
  document.documentElement.dataset.destination=name;
  $('#view').inert=true;$('#view').setAttribute('aria-hidden','true');
  node.classList.add('workspace-page');node.setAttribute('role','region');
  $('#agent-workspace').append(node);node.show();node.scrollTop=destinationScroll.get(name)||0;
  node.getAnimations().forEach(animation=>animation.cancel());
  if(document.documentElement.dataset.motion!=='reduced'&&document.documentElement.dataset.reduceMotion!=='true'&&!matchMedia('(prefers-reduced-motion: reduce)').matches){const style=getComputedStyle(node);node.animate([{opacity:.5,transform:`translateX(${restoring?-8:8}px)`},{opacity:1,transform:'none'}],{duration:Math.min(420,parseFloat(style.getPropertyValue('--duration'))||220),easing:style.getPropertyValue('--ease').trim()||'ease-out'});}
  const hash='#'+name+(name==='conversations'&&historyAgentId?'/'+encodeURIComponent(historyAgentId):'');
  if(!restoring&&location.hash!==hash)history.pushState({odwynDestination:true},'',hash);
  signature='';render();
  (focusSearch?$('#search-input'):node.querySelector('h2')).focus({preventScroll:true});
  return true;
}
function setNavigationForPage(name,options){if(openDestination(name,options)&&name==='conversations')void search();}
function setNavigation(open,{focusSearch=true,restoring=false}={}){
  if(open&&pendingPageBack){queuedPageNavigation=()=>setNavigation(open,{focusSearch,restoring});return;}
  if(open){if(openDestination('conversations',{restoring,focusSearch}))void search();}
  else closeDestination();
}
for(const [name,id] of Object.entries(destinations)){
  const node=$('#'+id);node.querySelector('h2').tabIndex=-1;
  node.querySelector('.modal-top button').innerHTML=icon('chevron');
  node.querySelector('.modal-top button').dataset.pageBack='';
  node.querySelector('.modal-top button').title='Back to previous screen';
  if(name==='agents'){const toolbar=node.querySelector('.library-heading');toolbar.firstElementChild.remove();toolbar.classList.add('agents-toolbar');const add=$('#add-agent');add.type='button';add.className='primary-button';toolbar.append(add);}
  node.querySelector('.modal-top').addEventListener('submit',event=>{if(!event.defaultPrevented&&destination===name&&!canLeaveDestination())event.preventDefault();});
  node.addEventListener('close',()=>{
    const button={conversations:'menu-button',agents:'agents-open',tools:'tools-open',settings:'settings-open'}[name];
    $('#'+button).setAttribute('aria-expanded','false');
    if(node.open||destination!==name)return;
    closeDestination();settingsDirty=false;signature='';render();
    if(history.state?.settingsCategory){pendingPageBack=true;history.go(-2);}
    else if(history.state?.odwynDestination||history.state?.odwynConversations){pendingPageBack=true;history.back();}
    else navigate('home',null,true);
  });
}
$('#preferences-form').addEventListener('input',event=>{if(event.target.id!=='tutorial-hide')settingsDirty=true;});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&destination&&!document.querySelector('dialog:modal')&&!document.querySelector('[popover]:popover-open')){
    if(destination==='agents'&&$('#agents-dialog .agent-menu[open]'))return;
    if(destination==='settings'&&mobileLayout.matches&&!$('#settings-dialog').hasAttribute('data-settings-overview')){
      event.preventDefault();$('#settings-dialog [data-page-back]').click();return;
    }
    event.preventDefault();if(canLeaveDestination())$('#'+destinations[destination]).close();
  }
});

const scrollPositions = new Map();
const routes=['teach','home','chat','audit','runs','routines','files','workflows','skills','connections','knowledge'];
const historyAgent=id=>/^[A-Za-z0-9_-]{1,128}$/.test(id||'')?id:null;
function restoreLocation(){
  const [next,id]=location.hash.slice(1).split('/');
  if(destination&&next!==destination&&!canLeaveDestination()){history.pushState({odwynDestination:true},'','#settings'+($('#settings-dialog').dataset.category?'/'+$('#settings-dialog').dataset.category:''));return;}
  if(state&&Object.hasOwn(destinations,next)){
    if(next==='conversations')historyAgentId=historyAgent(id);
    if(next==='settings')void openSettings(false,{restoring:true,section:id});
    else if(openDestination(next,{restoring:true})&&next==='conversations')void search();
    return;
  }
  closeDestination();
  if(!state || next && !routes.includes(next))return;
  navigate(next||'home',id||null,true);
}
addEventListener('popstate',()=>{
  pendingPageBack=false;const queued=queuedPageNavigation;queuedPageNavigation=null;restoreLocation();if(queued)queued();
});
addEventListener('hashchange',()=>{
  const [next,id]=location.hash.slice(1).split('/');
  if(Object.hasOwn(destinations,next)?destination!==next||next==='settings'&&($('#settings-dialog').dataset.category||'')!==(id||''):destination||view!==(next||'home')||next==='chat'&&conversationId!==(id||null))restoreLocation();
});
function navigate(next = 'chat', id = null, restoring=false) {
  if(pendingPageBack){queuedPageNavigation=()=>navigate(next,id,restoring);return;}
  if(destination&&!canLeaveDestination())return;
  if (switching) {pendingNavigation=[next,id,restoring];return;}
  if(Object.hasOwn(destinations,next)){if(next==='settings')void openSettings(false,{restoring,section:id});else setNavigationForPage(next,{restoring});return;}
  if (next === 'home') id = conversationId;
  const chat = workspace.conversations.find(c => c.id === id), owner = chat?.lastAgentId || chat?.agentId;
  const destinationAgent=workspace.agents.find(agent=>agent.id===owner)?.id;
  const hash=next==='chat' && id ? `#chat/${id}` : `#${next}`;
  if(view!=='chat')scrollPositions.set(view,$('#view').scrollTop);
  if (!['home','audit'].includes(next) && (destinationAgent && id !== conversationId && destinationAgent !== agentId || (!agentId && !(restoring && next==='chat' && !id)))) {
    if(busy)return;
    if(location.hash!==hash)history[restoring?'replaceState':'pushState'](null,'',hash);
    void switchAgent(destinationAgent || workspace.agents[0].id,{sharedChat:id,updateHistory:false}).then(completed => {
      if(completed===false)return;
      if(location.hash!==hash)restoreLocation();
      else if(agentId)navigate(next,id,restoring);
    });
    return;
  }
  saveDraft();
  view = next;
  let draft;
  if (next === 'chat') {conversationId = id;draft=restoreDraft();}
  signature = ''; render();if(refreshing)refreshPending=true;else void refresh();
  $('#agent-workspace').scrollTop = 0;
  setNavigation(false);
  if (view === 'chat') {
    if(draft){
      $('#view').scrollTop=draft.scroll;
      followingLatest=$('#view').scrollHeight-$('#view').scrollTop-$('#view').clientHeight<64;
      readAnchor=chatScrollAnchor();
    }
    if(!restoring)$('#prompt').focus({preventScroll:true});
  }
  if(location.hash!==hash)history[restoring?'replaceState':'pushState'](null,'',hash);
  if(view!=='chat')$('#view').scrollTop=scrollPositions.get(view)||0;
}

function renderQuotePreview() {
  const quote=quoteDrafts.get(conversationId),preview=$('#quoted-message');
  preview.hidden=!quote;
  const markup=quote ? `${quoteMarkup(quote)}<button type="button" class="icon-button" id="clear-message-quote" aria-label="Remove quote">${icon('close')}</button>` : '';
  if(preview.innerHTML!==markup)preview.innerHTML=markup;
}

let followingLatest=true,readAnchor=null,observedMessages=null;
const loadingMessages=new Set();
function chatScrollAnchor(){
  const feed=$('#view'),top=feed.getBoundingClientRect().top;
  const row=[...feed.querySelectorAll('[data-message-id]')].find(node=>node.getBoundingClientRect().bottom>top);
  return row ? {id:row.dataset.messageId,offset:row.getBoundingClientRect().top-top} : null;
}
$('#view').addEventListener('scroll',()=>{
  const feed=$('#view');followingLatest=feed.scrollHeight-feed.scrollTop-feed.clientHeight<64;
  if(followingLatest)$('#jump-latest').hidden=true;
  readAnchor=chatScrollAnchor();
},{passive:true});
const transcriptResize=new ResizeObserver(()=>{
  if(view!=='chat')return;
  const feed=$('#view');
  if(followingLatest)feed.scrollTop=feed.scrollHeight;
  else if(readAnchor){
    const row=[...feed.querySelectorAll('[data-message-id]')].find(node=>node.dataset.messageId===readAnchor.id);
    if(row)feed.scrollTop+=row.getBoundingClientRect().top-feed.getBoundingClientRect().top-readAnchor.offset;
  }
  readAnchor=chatScrollAnchor();
});
$('#jump-latest').onclick=()=>{followingLatest=true;$('#view').scrollTop=$('#view').scrollHeight;$('#jump-latest').hidden=true;};

let preparedConversation = '';
const announcedBriefings=new Set();
setInterval(()=>{if(workspace?.schedules.some(s=>s.collaboratorIds)){loadedScope='';void refresh();}},60000);
function render() {
  if (!state) return;
  const unread=workspace.inboxUnread||0;
  if(workspace.briefingAlert?.id && !announcedBriefings.has(workspace.briefingAlert?.id)){
    announcedBriefings.add(workspace.briefingAlert?.id);
    toast(workspace.briefingAlert.urgent?'An urgent briefing is waiting in Inbox → Needs you.':'A new briefing is waiting in Inbox.');
  }
  $('#inbox-unread').textContent=unread+' unread';
  $('#inbox-badge').hidden=!unread;
  $('#inbox-badge').textContent=unread>99?'99+':String(unread);
  $('[data-inbox-open]').setAttribute('aria-label',unread?'Inbox, '+unread+' unread':'Inbox');
  renderQuotePreview();
  visitTutorial(view);
  renderDock();
  const roster = renderAgentRoster(workspace,view === 'chat' ? agentId : null);
  if (roster !== rosterSignature) {
    const focused = $('#agent-roster').contains(document.activeElement) ? document.activeElement.dataset.agent : null;
    $('#agent-roster').innerHTML = roster; rosterSignature = roster;
    if (focused) $('#agent-roster').querySelector(`[data-agent="${CSS.escape(focused)}"]`)?.focus({preventScroll:true});
  }
  document.documentElement.dataset.screen = view;
  positionWorkspacePicker();
  applyProfile(agentId ? state.customization : null,state.appearance,state.owner);
  syncTheme(agentId,state.appearance,agentId ? state.customization : null);
  $('#composer-area').setAttribute('aria-label','Message your assistant');
  renderRooms();
  $('.connection').classList.toggle('connected', !!workspace.globalRuntime.account);
  const providerName = providers[workspace.globalProvider.type][0], globalRuntime = workspace.globalRuntime;
  $('#connection-label').textContent = globalRuntime.account ? `${providerName} ready` : `Connect ${providerName}`;
  $('#connection-button').setAttribute('aria-label',$('#connection-label').textContent);
  $('#connection-button').title = globalRuntime.connectionError || `${providerName} · ${workspace.globalProvider.model}`;

  $('#run-status').hidden = !state.jobs.some(job => activeStatuses.includes(job.status));
  const conversation = state.conversations.find(c => c.id === conversationId);
  const permissionJob = state.jobs.find(job=>job.conversationId === conversationId && ['running','waiting','takeover'].includes(job.status)) || state.jobs.find(job=>job.conversationId === conversationId && job.status === 'queued');
  if (!$('#interaction-mode').disabled && (conversation?.interactionMode || permissionJob)) $('#interaction-mode').value = conversation?.interactionMode || permissionJob.interactionMode;
  const prepareAgents = currentRoom()?.memberIds || [agentId];
  const prepareKey = view === 'chat' && agentId ? JSON.stringify([conversationId,agentId,$('#interaction-mode').value,prepareAgents.map(id=>[id,workspace.agents.find(agent=>agent.id===id)?.provider])]) : '';
  if (prepareKey !== preparedConversation) {
    preparedConversation = prepareKey;
    if (prepareKey && !pendingSend?.payload) void api('/api/providers/prepare',{conversationId,agentId,interactionMode:$('#interaction-mode').value}).catch(()=>{});
  }
  $('#prompt').placeholder='Message…';
  const currentJobs=state.jobs.filter(job=>job.conversationId===conversationId),pending=currentJobs.find(job=>job.pending);
  $('#chat-agent-history').hidden=!!currentRoom();
  $('#chat-room-preferences').hidden=!currentRoom();
  const classic=$('[data-mascot-toggle]');
  classic.hidden=!!state.customization?.character && state.customization.character!=='legacy';
  classic.setAttribute('aria-pressed',String(document.body.classList.contains('mascot-paused')));
  $('#chat-state').textContent=pending?'Needs your input':currentJobs.some(job=>job.status==='running')?'Working':currentJobs.some(job=>job.status==='queued')?'Queued':currentJobs[0]?.status==='interrupted'?'Interrupted':'';
  $('#main').classList.toggle('chat-start', view === 'chat' && !conversation);
  $('#agent-workspace').classList.toggle('chat-start', view === 'chat' && !conversation);
  $('#page-title').textContent = view === 'chat' ? conversation?.title || 'New conversation' : { home:'Home', teach:'Teach Me', audit:'Audit log', runs:'Task runs', routines:'Routines', files:'Files & results', workflows:'Workflows', skills:'Skills', connections:'Connections', knowledge:'Knowledge' }[view];
  $('#agent-name').textContent = view === 'home' ? 'Odwyn' : state.customization?.name || defaults.name;
  if($('[data-chat-portrait]').dataset.agentPortrait!==(agentId||''))$('[data-chat-portrait]').dataset.agentPortrait=agentId||'';
  $('#page-title').disabled = view !== 'chat' || !conversation;
  $('#rename-conversation').hidden = view !== 'chat' || !conversation;
  $('#export-report').hidden = view !== 'chat' || !conversation;
  $('#page-title').title = conversation && view === 'chat' ? 'Rename conversation' : '';
  $('#page-title').setAttribute('aria-label',conversation && view === 'chat' ? `Rename conversation: ${conversation.title}` : $('#page-title').textContent);
  document.querySelectorAll('[data-view]').forEach(button => button.classList.toggle('active',button.dataset.view === view));
  $('#menu-button').classList.toggle('active',destination==='conversations'||!destination&&view==='chat');
  $('#agents-open').classList.toggle('active',destination==='agents');
  $('#settings-open').classList.toggle('active',destination==='settings');
  if(destination)document.querySelectorAll('[data-view]').forEach(button=>button.classList.remove('active'));
  $('#tools-open').classList.toggle('active',destination==='tools'||!destination&&['teach','audit','routines','workflows','skills','connections','knowledge','files','runs'].includes(view));
  for(const button of dockItems){
    if(button.classList.contains('active'))button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  }
  if ($('#search-dialog').open) {
    const historyState=JSON.stringify([
      workspace.agents.map(agent=>[agent.id,agent.customization?.name]),
      workspace.conversations.map(({id,title,activityAt,preview,messageCount})=>[id,title,activityAt,preview,messageCount])
    ]);
    if(historyState!==historySignature){historySignature=historyState;search();}
  }
  if (!agentId && !['home','audit'].includes(view)) {
    $('#agent-workspace').classList.remove('chat-start'); $('#main').classList.remove('chat-start'); $('#composer-area').hidden = true;
    $('#page-title').textContent = 'No conversation open';
    if (signature !== 'minimized') $('#view').innerHTML = `<div class="agents-empty"><h1>${workspace.agents.every(a => closedAgents.has(a.id)) ? 'No conversation open' : 'Your agents are minimized'}</h1><p>Choose an agent from Agents or restore a floating bubble. Your conversations stay in history.</p></div>`;
    signature = 'minimized';
    updateBrowser(state); return;
  }
  $('#composer-area').hidden = view !== 'chat';
  const nextSignature = view==='audit'?'audit':JSON.stringify({ view, conversationId, filter, customization:state.customization, owner:state.owner, mentions:[state.agents.map(a=>[a.id,a.customization]),state.skills,state.workflows.map(w=>w.command)], data: view==='teach' ? [state.workflows,workspace.schedules,state.runtime.takeover] : view === 'connections' ? state.connections : view === 'knowledge' ? state.knowledge : view === 'home' ? [workspace.briefing,workspace.schedules,workspace.conversations,workspace.jobs,workspace.agents.map(agent=>[agent.id,!!agent.runtime?.account]),$('#prompt').value,attachments] : view === 'chat' ? [conversation || state.conversations, state.jobs.filter(j => !conversation || j.conversationId === conversationId), !!state.runtime.account] : view === 'runs' ? state.jobs : view === 'routines' ? [state.schedules,state.jobs] : ['workflows','skills'].includes(view) ? [state.workflows,state.skills,state.workflowRuns,state.jobs] : state.files });
  if (signature !== nextSignature) {
    const nearBottom = $('#view').scrollHeight - $('#view').scrollTop - $('#view').clientHeight < 100;
    const previousScroll = $('#view').scrollTop, anchor=chatScrollAnchor();
    const previousMessages = [...$('#messages')?.children || []].map(node=>[node.dataset.messageId,node.querySelector('.message-text')?.textContent]);
    const sameThread = $('#view .conversation')?.dataset.conversationId===conversationId;
    const libraryFocus = document.activeElement?.dataset.librarySearch ? {key:document.activeElement.dataset.librarySearch,start:document.activeElement.selectionStart,end:document.activeElement.selectionEnd} : null;
    const homeFocus = view === 'home' && $('#view').contains(document.activeElement) ? document.activeElement.closest('[data-conversation],[data-agent]') : null;
    const disclosures=[...$('#view').querySelectorAll('[data-room-disclosure]')].map(node=>({key:node.dataset.roomDisclosure,open:node.open,focused:node.querySelector('summary')===document.activeElement}));
    const previousThread = $('#view .conversation');
    const markup = view === 'connections' ? renderConnections(state) : view === 'knowledge' ? renderKnowledge(state) : view === 'audit' ? renderAudit() : view === 'home' ? renderHome(workspace,{agentId,conversationId,hasDraft:!!$('#prompt').value.trim() || attachments.length > 0}) : view === 'chat' ? renderChat(state, conversationId) : view === 'runs' ? renderRuns(state,filter) : view === 'routines' ? renderRoutines(state,filter) : view==='teach' ? renderTeach({...state,schedules:workspace.schedules}) : ['workflows','skills'].includes(view) ? renderWorkflows(state,view) : renderFiles(state);
    const teachingForm=view==='teach'&&$('#teach-form');
    if(view==='chat' && previousThread?.dataset.conversationId===conversationId){
      const template=document.createElement('template');template.innerHTML=markup;
      patchChatNode(previousThread,template.content.firstElementChild);
    }else $('#view').innerHTML=markup;
    for(const saved of disclosures){const node=$('#view').querySelector(`[data-room-disclosure="${CSS.escape(saved.key)}"]`);if(node)node.open=saved.open;}
    if(teachingForm&&$('#teach-form'))$('#teach-form').replaceWith(teachingForm);
    if (libraryFocus) { const input=$('#view').querySelector(`[data-library-search="${libraryFocus.key}"]`); input?.focus({preventScroll:true}); if(input && libraryFocus.start!==null)input.setSelectionRange(libraryFocus.start,libraryFocus.end); }
    if (homeFocus) { const key = homeFocus.dataset.conversation ? 'conversation' : 'agent'; $('#view').querySelector(`[data-${key}="${CSS.escape(homeFocus.dataset[key])}"]`)?.focus({preventScroll:true}); }
    if (view === 'chat') {
      insertMessages(state,conversationId);
      const messages=$('#messages');
      if(messages!==observedMessages){transcriptResize.disconnect();if(messages)transcriptResize.observe(messages);observedMessages=messages;}
    }
    updateBrowser(state);
    if(view==='chat'){
      const feed=$('#view'),row=anchor && [...feed.querySelectorAll('[data-message-id]')].find(node=>node.dataset.messageId===anchor.id);
      followingLatest=!sameThread || nearBottom;
      if(followingLatest){feed.scrollTop=feed.scrollHeight;$('#jump-latest').hidden=true;}
      else {
        if(row)feed.scrollTop+=row.getBoundingClientRect().top-feed.getBoundingClientRect().top-anchor.offset;
        else feed.scrollTop=previousScroll;
        const changed=previousMessages.some(([id,text])=>{const node=[...$('#messages').children].find(node=>node.dataset.messageId===id);return node && node.querySelector('.message-text')?.textContent!==text;});
        const appended=$('#messages').lastElementChild?.dataset.messageId!==previousMessages.at(-1)?.[0];
        if(changed || appended)$('#jump-latest').hidden=false;
      }
    }else $('#view').scrollTop=previousScroll;
    readAnchor=chatScrollAnchor();
    signature = nextSignature;
  } else updateBrowser(state);
  const pageButton=$('[data-load-messages]');
  if(pageButton){pageButton.disabled=loadingMessages.has(conversationId);pageButton.textContent=pageButton.disabled?'Loading earlier messages…':'Load earlier messages';}
  updateMemoryStatus();
  updatePendingStops();
  renderActivity(state,conversationId);
  updateComposerSend();void characterMotion.sync();
  if (providerGlobal ? $('#settings-dialog').open : $('#customize-dialog').open && providerAgentId === state.agentId) updateAccount();
}

function updateMemoryStatus(){
  const memory=workspace?.memory,node=$('#memory-status');if(!node||!memory)return;
  node.textContent=memory.state==='ready'?`Semantic memory ready · ${memory.ready} messages indexed${memory.pending?` · ${memory.pending} pending`:''}. Only relevant history from this workspace is recalled.`:memory.state==='warming'?'Local memory is warming up. Keyword search remains available.':memory.state==='degraded'?'Semantic memory is temporarily unavailable. Keyword search remains available.':'Keyword search is active. Optional local semantic memory is not enabled on this server.';
}

function updatePendingStops(){
  for(const button of document.querySelectorAll('[data-cancel],[data-stop-room]')){
    const path=button.dataset.cancel?`/api/jobs/${button.dataset.cancel}/cancel`:`/api/rooms/${button.dataset.stopRoom}/cancel`;
    const stopping=isPendingRequest(path)||state?.jobs.some(job=>job.status==='stopping'&&(button.dataset.cancel?job.id===button.dataset.cancel:job.conversationId===button.dataset.stopRoom));
    button.disabled=!!stopping;button.textContent=stopping?'Stopping…':button.dataset.stopRoom?'Stop discussion':'Stop';
    button.setAttribute('aria-busy',String(!!stopping));
  }
}
document.addEventListener('request-state-changed',updatePendingStops);

function updateComposerSend(){
  if(!state)return;
  const disabled=state.jobs.some(job=>job.conversationId===conversationId&&activeStatuses.includes(job.status)),room=currentRoom();
  const hasDraft=!!$('#prompt').value.trim()||!!attachments.length;
  $('#send-button').disabled=busy||!!pendingSend||disabled||!hasDraft;
  $('#send-button').title=disabled?room?'Use Redirect discussion to interrupt current work.':'Finish or stop the active run before a follow-up.':'Send message (Enter)';
  $('#redirect-room').hidden=!room||!disabled||!hasDraft;
  $('#redirect-room').disabled=busy||!!pendingSend||!hasDraft;
}

let eventEpoch=null,eventSequence=-1,workspaceEpoch=null;
const streamedMessages=new Map();
function acceptStreamEvent(event){
  const value=JSON.parse(event.data);
  if(value.epoch!==eventEpoch){if(eventEpoch)preparedConversation='';eventEpoch=value.epoch;eventSequence=-1;streamedMessages.clear();loadedScope='';}
  if(value.sequence<=eventSequence)return null;eventSequence=value.sequence;return value;
}
function applyStreamedMessage(snapshot,change){
  const conversation=snapshot?.conversations.find(row=>row.id===change.conversationId);
  if(!conversation)return false;
  const index=conversation.messages.findIndex(message=>message.id===change.message.id);
  if(index<0)conversation.messages.push(change.message);else conversation.messages[index]=change.message;
  const job=snapshot.jobs.find(row=>row.id===change.jobId);
  if(job?.status==='running')job.activity='typing';
  return true;
}
let refreshing = null, refreshPending = false, refreshRetry, loadedScope='';
function refresh() {
  if (refreshing) return refreshing;
  clearTimeout(refreshRetry);
  refreshing = (async () => {
    try {
      const requestedEpoch=eventEpoch,scope=`${view}:${conversationId||''}`,query=new URLSearchParams({view,...(conversationId?{conversationId}:{}),...(state&&loadedScope===scope?{revision:String(state.revision)}:{})});
      const response = await fetch(workspaceUrl(`/api/state?${query}`), {signal:AbortSignal.timeout(10_000)});
      if (response.status === 204) {render();characterMotion.snapshot();return;}
      if (!response.ok) throw new Error('Connection lost. Reload to sign in.');
      const next=await response.json();if(workspace && requestedEpoch===eventEpoch && workspaceEpoch===eventEpoch && next.scope===workspace.scope && next.revision<workspace.revision){refreshPending=true;return;}if(requestedEpoch&&requestedEpoch!==eventEpoch){refreshPending=true;return;}loadedScope=scope;
      if(scope!==`${view}:${conversationId||''}`){refreshPending=true;return;}
      for(const conversation of next.conversations){
        const previous=workspace?.conversations.find(row=>row.id===conversation.id);
        if(conversation.messagesLoaded&&previous?.id===conversationId&&previous.messagesLoaded){
          const current=new Map(conversation.messages.map(message=>[message.id,message]));
          const older=previous.messages.filter(message=>!current.has(message.id)&&Date.parse(message.at)<=Date.parse(conversation.messages[0]?.at||''));
          conversation.messages=[...older,...conversation.messages];if(older.length)conversation.messagesCursor=previous.messagesCursor;
          const jobIds=new Set(older.map(message=>message.jobId)),jobs=workspace.jobs.filter(job=>jobIds.has(job.id));
          const fileIds=new Set([...older.flatMap(message=>message.attachments||[]),...jobs.flatMap(job=>job.files||[])]);
          const retained={jobs,files:workspace.files.filter(file=>fileIds.has(file.id))};
          for(const collection of ['jobs','files']){
            const known=new Set(next[collection].map(row=>row.id));next[collection].push(...retained[collection].filter(row=>!known.has(row.id)));
          }
        }
      }
      for(const [id,change] of streamedMessages){
        if(change.revision>next.revision)applyStreamedMessage(next,change);else streamedMessages.delete(id);
      }
      workspace = next;workspaceEpoch=eventEpoch;
      if (agentId === 'minimized') agentId = null;
      else if (agentId !== null && !workspace.agents.some(a => a.id === agentId) || !state && agentId === null && localStorage.getItem(storageKey('odwyn-agent')) !== 'minimized') agentId = workspace.agents[0].id;
      selectState(); render();characterMotion.snapshot();
    } catch (error) { $('#connection-label').textContent = 'Reconnecting…'; $('.connection').classList.remove('connected'); if (!state) handleError(error); refreshRetry = setTimeout(() => void refresh(), 1000); }
    finally { refreshing = null; if (refreshPending) { refreshPending = false; void refresh(); } }
  })();
  return refreshing;
}

async function perform(fn) { try { await fn(); await refresh(); } catch (error) { handleError(error); } }
document.addEventListener('schedule-workflow',event=>openSchedule(null,event.detail));
const replyApps=()=>$('#responsibility-apps').value.split('\n').map(line=>line.trim()).filter(Boolean);
function updateReplyRoute(){
  const enabled=$('#responsibility-mode').value==='approve';
  $('#assignment-replies').hidden=!enabled;
  $('#assignment-replies').open=enabled;
  $('#delivery-guide').textContent=$('#responsibility-delivery').value
    ? 'After approval this endpoint checks the destination, sends the reply and verifies delivery. It must support the Odwyn reply protocol.'
    : 'After approval the agent types directly in the signed-in browser thread. No API endpoint needed. For API delivery, add a compatible POST endpoint in Tools → Connections.';
}
$('#responsibility-mode').onchange=$('#responsibility-delivery').onchange=updateReplyRoute;
function openSchedule(id = null, preset) {
  const schedule=workspace.schedules.find(s=>s.id===id);
  $('#schedule-goal').value=schedule?.goal||'';
  $('#schedule-minutes').value=schedule?.savedMinutes||'';
  $('#schedule-form').dataset.scheduleId=schedule?.id || '';
  const team=schedule?.collaboratorIds ?? preset?.collaboratorIds;
  const review=!!team;
  for(const section of $('#schedule-form').querySelectorAll('details'))section.open=false;
  $('#responsibility-fields').hidden=$('#assignment-instructions').hidden=!review;
  $('#routine-fields').hidden=review;
  $('#assignment-options').open=!review;
  $('#assignment-options summary').hidden=!review;
  $('#assignment-sites').value=(schedule?.sites||[]).join('\n');
  const connections=workspace.connections.filter(c=>c.enabled&&!workspace.schedules.some(r=>r.deliveryId===c.id));
  $('#assignment-connections').innerHTML=connections.map(c=>`<label><input type="checkbox" value="${esc(c.id)}" ${schedule?.connectionIds?.includes(c.id)?'checked':''}> ${esc(c.name)}</label>`).join('')||'<p class="field-hint">Add a connection in Tools → Connections.</p>';
  for(const id of schedule?.connectionIds||[])if(!connections.some(c=>c.id===id))
    $('#assignment-connections').insertAdjacentHTML('beforeend',`<label><input type="checkbox" checked value="${esc(id)}"> Unavailable connection · uncheck to remove</label>`);
  const followup=$('#responsibility-workflow');
  followup.innerHTML='<option value="">None</option>'+workspace.workflows.filter(w=>!w.steps.some(s=>s.type==='room')).map(w=>`<option value="${esc(w.id)}">${esc(w.name)}</option>`).join('');
  if(schedule?.followupId&&![...followup.options].some(o=>o.value===schedule.followupId))followup.add(new Option('Unavailable · choose another workflow',schedule.followupId));
  followup.value=schedule?.followupId||'';
  $('#assignment-team').open=!!team?.length;
  $('#assignment-sources').open=!!(schedule?.followupId||schedule?.sites?.length||schedule?.connectionIds?.length||schedule?.readIds?.length||schedule?.requiredSources?.length);
  $('#assignment-sources details').open=!!(schedule?.readIds?.length||schedule?.requiredSources?.length);
  const reads=workspace.connections.filter(c=>c.enabled && c.type==='rest' && c.method==='GET' && !c.inputs.length && /^https:\/\/|^http:\/\/127\.0\.0\.1:/.test(c.url));
  $('#responsibility-reads').innerHTML=reads.map(c=>`<label><input type="checkbox" value="${esc(c.id)}" ${schedule?.readIds?.includes(c.id)?'checked':''}> ${esc(c.name)} · ${esc(c.url)}</label>`).join('')||'<p class="field-hint">Add a fixed HTTPS GET in Connections to enable unattended reads.</p>';
  $('#responsibility-sources').value=(schedule?.requiredSources||[]).join('\n');
  $('#responsibility-apps').value=(schedule?.replyApps||[]).join('\n');
  $('#responsibility-selective').checked=!!schedule?.selective;
  $('#responsibility-mode').value=schedule?.autonomy||(schedule?'approve':'task');
  $('#quiet-start').value=schedule?.quietStart||'';
  $('#quiet-end').value=schedule?.quietEnd||'';
  $('#follow-days').disabled=!review;
  $('#follow-days').value=schedule?.followDays||3;
  const delivery=$('#responsibility-delivery');
  delivery.innerHTML='<option value="">Browser · type in the original thread</option>'+workspace.connections.filter(c=>c.enabled&&c.type==='rest'&&c.method==='POST'&&c.bodyType==='json'&&c.body==='"{{inputs.request}}"'&&!c.url.includes('{{')&&/^https:\/\/|^http:\/\/127\.0\.0\.1:/.test(c.url)).map(c=>`<option value="${esc(c.id)}">API · ${esc(c.name)} · ${esc(c.url)}</option>`).join('');
  if(schedule?.deliveryId&&!Array.from(delivery.options).some(o=>o.value===schedule.deliveryId))delivery.add(new Option('Unavailable — choose delivery',schedule.deliveryId));
  delivery.value=schedule?.deliveryId||'';
  $('#responsibility-notify').value=schedule?.notify??'urgent';
  updateReplyRoute();
  $('#responsibility-task').value=review ? schedule?.prompt ?? preset?.prompt ?? '' : '';
  $('#responsibility-task').required=review;
  $('#schedule-approval').parentElement.hidden=$('#schedule-approval').disabled=review;
  $('#schedule-approval-hint').hidden=review;
  $('#schedule-interval option[value="0"]').disabled=review;
  $('label[for="schedule-agent"]').textContent=review?'Owner':'Delegate to';
  $('label[for="schedule-title"]').textContent=review?'Responsibility title (optional)':'Routine title (optional)';
  $('#schedule-heading').textContent=review?(schedule?'Edit responsibility':'Assign responsibility'):(schedule?'Edit routine':'New routine');
  $('#schedule-form button[type=submit]').innerHTML=(schedule ? 'Save' : review?'Assign responsibility':'Set routine')+icon('arrow-up-right');
  $('#schedule-title').value=schedule?.title || preset?.title?.slice(0,70) || '';
  $('#schedule-approval').value=review?'allow':schedule?.interactionMode || 'confirm';
  const remove=$('#assignment-delete');
  remove.hidden=!review||!schedule;
  remove.dataset.scheduleDelete=remove.hidden?'':schedule.id;
  const room=currentRoom(), members=workspace.agents;
  $('#schedule-agent').innerHTML=members.map(a=>`<option value="${esc(a.id)}">${esc(a.customization?.name || defaults.name)}</option>`).join('');
  $('#schedule-agent').value=room && room.memberIds.includes($('#reply-agent').value) ? $('#reply-agent').value : members.find(a=>a.id===agentId)?.id || members[0]?.id;
  const delegate=$('#schedule-agent'),transfer=$('#schedule-transfer');
  if(schedule)delegate.value=schedule.agentId;
  else if(members.some(a=>a.id===preset?.agentId))delegate.value=preset.agentId;
  $('#responsibility-team').innerHTML=review?members.map(a=>`<label><input type="checkbox" value="${esc(a.id)}" ${team.includes(a.id)?'checked':''}> ${esc(a.customization?.name||defaults.name)}</label>`).join(''):'';
  delegate.onchange=()=>{
    for(const box of $('#responsibility-team').querySelectorAll('input')){
      box.parentElement.hidden=box.value===delegate.value;
      if(box.parentElement.hidden)box.checked=false;
    }
    transfer.checked=false;
    transfer.parentElement.hidden=!schedule||schedule.agentId===delegate.value;
  };
  delegate.onchange();
  $('#schedule-actions').replaceChildren();
  if(!review) for (const prompt of schedule?.actions || [schedule?.prompt ?? preset?.prompt ?? $('#prompt').value]) addScheduleAction(prompt);
  const interval=schedule?.intervalMinutes ?? preset?.intervalMinutes ?? 1440;
  $('#schedule-interval').value=[0,60,1440,10080].includes(interval) ? String(interval) : 'custom';
  $('#schedule-repeat-unit').value='1'; $('#schedule-repeat-count').value=interval || 15;
  updateScheduleRepeat();
  const soon = schedule && new Date(schedule.nextAt) > new Date() ? new Date(schedule.nextAt) : new Date(Date.now() + 60 * 60_000);
  const local = new Date(soon.valueOf() - soon.getTimezoneOffset() * 60_000);
  $('#schedule-at').value = local.toISOString().slice(0,16); $('#schedule-status').textContent = '';
  $('#schedule-dialog').showModal(); $(review?'#responsibility-task':'#schedule-agent').focus();
  $('#schedule-form .modal-fields').scrollTop=0;
}

function updateScheduleActions() {
  const rows=[...$('#schedule-actions').children];
  rows.forEach((row,index)=>{
    row.querySelector('legend').textContent=`Action ${index+1}`;
    row.querySelector('[data-move-action]').hidden=index===0;
    row.querySelector('[data-remove-action]').hidden=rows.length===1;
    row.querySelector('optgroup[label=Workflows]').disabled=rows.length>1;
  });
  $('#schedule-add-action').disabled=rows.length>=20 || !!$('#schedule-actions optgroup[label=Workflows] option:checked');
}

function addScheduleAction(prompt='') {
  const row=$('#schedule-action-template').content.firstElementChild.cloneNode(true);
  const select=row.querySelector('select'), textarea=row.querySelector('textarea'), inputs=row.querySelector('.schedule-inputs');
  select.innerHTML='<option value="">Task</option>'+[['Skills',workspace.skills],['Workflows',workspace.workflows]].map(([label,items])=>`<optgroup label="${label}">${items.map(item=>`<option value="${esc(item.command)}">/${esc(item.command)} · ${esc(item.name)}</option>`).join('')}</optgroup>`).join('');
  const match=prompt.match(/^[/$](\S+)(?:\s+([\s\S]*))?$/);
  const command=match && [...workspace.skills,...workspace.workflows].find(item=>item.command===match[1]);
  select.value=command?.command || '';
  textarea.value=command ? match[2] || '' : prompt;
  function updateCall() {
    const workflow=workspace.workflows.find(item=>item.command===select.value), skill=workspace.skills.find(item=>item.command===select.value);
    textarea.closest('label').hidden=textarea.disabled=!!workflow;
    textarea.required=!select.value;
    textarea.previousElementSibling.textContent=skill ? 'Instructions or arguments (optional)' : 'Instructions';
    row.querySelector('.schedule-call-hint').textContent=workflow?.description || skill?.description || '';
    inputs.innerHTML=workflow ? workflow.inputs.map(field=>`<label>${esc(field.label || field.name)}<input name="${esc(field.name)}" value="${esc(field.default ?? '')}" ${field.required ? 'required':''}></label>`).join('') : '';
    updateScheduleActions();
  }
  $('#schedule-actions').append(row);
  updateCall();
  const workflow=workspace.workflows.find(item=>item.command===select.value);
  if (workflow && match[2]) {
    const argument=match[2].trim();
    const values=argument.startsWith('{') ? JSON.parse(argument) : {[workflow.inputs[0]?.name]:argument};
    for (const input of inputs.querySelectorAll('input')) input.value=values[input.name] ?? input.value;
  }
  select.onchange=updateCall;
  row.querySelector('[data-move-action]').onclick=()=>{
    row.previousElementSibling.before(row);
    updateScheduleActions();
    select.focus();
  };
  row.querySelector('[data-remove-action]').onclick=()=>{
    const adjacent=row.nextElementSibling || row.previousElementSibling;
    row.remove();
    updateScheduleActions();
    adjacent.querySelector('select').focus();
  };
  return select;
}
$('#schedule-add-action').onclick=()=>addScheduleAction().focus();

function updateScheduleRepeat() {
  const custom=$('#schedule-interval').value === 'custom', count=$('#schedule-repeat-count'), unit=Number($('#schedule-repeat-unit').value);
  $('#schedule-custom-repeat').hidden=!custom;
  count.disabled=!custom;
  count.min=Math.ceil(15/unit);
  count.max=Math.floor(525600/unit);
}
$('#schedule-interval').onchange=updateScheduleRepeat;
$('#schedule-repeat-unit').onchange=updateScheduleRepeat;
let providerOddy=false, oddyProviderState=null, providerSelection=0, oddyProviderUpdates=null;
function watchOddyProvider(){
  oddyProviderUpdates?.close();oddyProviderUpdates=null;
  if(!providerOddy||!$('#settings-dialog').open)return;
  const selection=providerSelection;
  oddyProviderUpdates=new EventSource('/api/oddy/events');
  oddyProviderUpdates.onmessage=()=>{void api('/api/oddy/provider',undefined,'GET').then(value=>{
    if(selection===providerSelection&&providerOddy&&$('#settings-dialog').open){oddyProviderState=value;updateAccount();}
  }).catch(()=>{});};
}
$('#settings-dialog').addEventListener('close',()=>{oddyProviderUpdates?.close();oddyProviderUpdates=null;});
const selectedProvider=()=>providerOddy?oddyProviderState.provider:providerGlobal?workspace.globalProvider:state.provider;
const selectedConnection=()=>providerOddy?oddyProviderState.runtime:providerGlobal?workspace.globalRuntime:state.runtime;
async function providerApi(path,body,method){
  const result=await api(providerOddy?path.replace('/api/','/api/oddy/'):path,body,method);
  if(providerOddy && !path.startsWith('/api/provider/models')){oddyProviderState=await api('/api/oddy/provider',undefined,'GET');updateAccount();}
  return result;
}
$('#settings-provider-target').onchange=async()=>{
  const selection=++providerSelection, oddy=$('#settings-provider-target').value==='oddy';
  const save=$('#preferences-form > .form-footer button.primary-button');save.disabled=true;
  $('#provider-editor').hidden=true;
  try{
    if(oddy)oddyProviderState=await api('/api/oddy/provider',undefined,'GET');
    if(selection!==providerSelection)return;
    providerOddy=oddy;watchOddyProvider();
    $('#oddy-provider-inherit-row').hidden=!oddy;
    $('#oddy-provider-inherit').checked=!!oddyProviderState?.inherit;
    $('#provider-editor').hidden=false;fillProvider(selectedProvider());oddyProviderSource();
  }catch(error){if(selection===providerSelection){$('#settings-provider-target').value=providerOddy?'oddy':'workspace';$('#provider-editor').hidden=false;oddyProviderSource();handleError(error);}}
  finally{if(selection===providerSelection)save.disabled=false;}
};
function oddyProviderSource(){if(providerOddy)$('#provider-editor').hidden=$('#oddy-provider-inherit').checked;}
$('#oddy-provider-inherit').onchange=oddyProviderSource;
function updateAccount() {
  const connection = selectedConnection();
  const account = connection.account;
  const type = selectedProvider().type;
  $('#account-title').textContent = providers[type][0];
  $('#account-description').textContent = connection.connectionError || (type === 'claude' ? (account ? `Signed in${account.email ? ` as ${account.email}` : ''}${account.plan ? ` · ${account.plan[0].toUpperCase()}${account.plan.slice(1)} plan` : ''}${account.organization ? ` · ${account.organization}` : ''}.` : 'Connect your Claude account to start working.') : type === 'antigravity' ? 'Uses your signed-in Antigravity subscription on this server. Run agy to sign in, set AI Credit Overages to Never, then Refresh.' : type === 'openai' ? 'Requests use your configured API URL and model. Provider API billing applies.' : account?.email || 'Connect your ChatGPT account to start working.');
  if($('#connect-account').getAttribute('aria-busy')!=='true')$('#connect-account').textContent = account || ['openai','antigravity'].includes(type) ? 'Refresh' : 'Connect';
  const usage=connection.usage, usagePanel=$('#provider-usage');
  usagePanel.hidden=type === 'openai';
  const limits=(usage?.limits || []).map(limit=>{
    const minutes=limit.windowMinutes, window=minutes ? (minutes%1440 === 0 ? `${minutes/1440}-day` : minutes%60 === 0 ? `${minutes/60}-hour` : `${minutes}-minute`) : '';
    const label=[limit.name,window].filter(Boolean).join(' · '), percent=Number.isFinite(limit.usedPercent) ? limit.usedPercent : null;
    const status={allowed:'Available',allowed_warning:'Near limit',rejected:'Limit reached'}[limit.status] || '';
    const reset=Number.isFinite(limit.resetsAt) ? ` · Resets ${date(new Date(limit.resetsAt*1000).toISOString())}` : '';
    return `<p><strong>${esc(label)}</strong><br>${percent === null ? 'Usage percentage unavailable' : `${esc(Math.round(percent*10)/10)}% used`}${status ? ` · ${esc(status)}` : ''}${esc(reset)}</p>${percent === null ? '' : `<meter min="0" max="100" value="${Math.max(0,Math.min(100,percent))}" aria-label="${esc(label)} usage"></meter>`}`;
  }).join('');
  const lastRun=usage?.lastRun;
  usagePanel.innerHTML=`<strong>Usage & limits</strong>${account ? `${limits || `<p>${type === 'claude' ? 'No limits reported yet. Updates arrive during tasks.' : 'Usage limits unavailable from this provider.'}</p>`}${lastRun && Number.isFinite(lastRun.inputTokens) && Number.isFinite(lastRun.outputTokens) ? `<p>Last task: ${esc(lastRun.inputTokens.toLocaleString())} input · ${esc(lastRun.outputTokens.toLocaleString())} output tokens</p>` : ''}${connection.usageError ? `<p>${esc(connection.usageError)}</p>` : ''}${usage?.updatedAt ? `<p>Last reported: ${esc(date(usage.updatedAt))}</p>` : ''}` : '<p>Connect to view usage.</p>'}`;
  const login = connection.login;
  $('#login-instructions').hidden = !login || $('#provider-account-box').hidden;
  if (login?.verificationUrl) {
    const node = $('#login-instructions');
    if (node.dataset.loginId === login.loginId) return;
    node.dataset.loginId = login.loginId; node.replaceChildren();
    const p = document.createElement('p'); p.textContent = login.manual ? 'Open Claude sign-in, then paste the code shown after authorization.' : 'Open the sign-in page and enter this one-time code:';
    const link = document.createElement('a'); link.textContent = `Open ${login.manual ? 'Claude' : 'ChatGPT'} sign-in ↗`; link.href = login.verificationUrl; link.target = '_blank'; link.rel = 'noopener noreferrer'; node.append(p,link);
    if (login.manual) {
      const label = document.createElement('label'); label.htmlFor = 'provider-login-code'; label.textContent = 'Sign-in code';
      const input = document.createElement('input'); input.id = 'provider-login-code'; input.type = 'password'; input.autocomplete = 'off'; input.maxLength = 4000;
      const button = document.createElement('button'); button.type = 'button'; button.className = 'secondary-button'; button.textContent = 'Complete sign-in';
      input.onkeydown = event => { if (event.key === 'Enter') { event.preventDefault(); button.click(); } };
      const status = document.createElement('p'); status.setAttribute('role','status');
      button.onclick = async () => {
        button.disabled = true; status.textContent = 'Connecting…';
        try { await providerApi(`/api/account/login/complete?${providerGlobal ? 'scope=global' : `agentId=${providerAgentId}`}`,{code:input.value}); input.value = ''; await refresh(); }
        catch (error) { status.textContent = error.message; }
        finally { button.disabled = false; }
      };
      node.append(label,input,button,status);
    } else { const code = document.createElement('code'); code.textContent = login.userCode; node.insertBefore(code,link); }
  } else { delete $('#login-instructions').dataset.loginId; if (login?.error) $('#login-instructions').textContent = login.error; }
}
function providerFields() {
  const type = $('#provider-type').value, isAPI = type === 'openai';
  const needsSave = providerAdding || type !== selectedProvider().type;
  $('#provider-account-box').hidden = needsSave; $('#provider-save-hint').hidden = !needsSave;
  if (needsSave) $('#login-instructions').hidden = true;
  const selected=$('#provider-effort').value || 'default';
  $('#provider-effort').innerHTML=effortLevels[type].map(value=>`<option value="${value}">${value==='default' ? 'Model default' : value==='xhigh' ? 'Extra high' : value==='max' ? 'Maximum' : value[0].toUpperCase()+value.slice(1)}</option>`).join('');
  $('#provider-effort').value=effortLevels[type].includes(selected) ? selected : 'default';
  $('#provider-api-fields').hidden = !isAPI;
  $('#provider-base-url').disabled = $('#provider-api-key').disabled = !isAPI;
  $('#provider-base-url').required = isAPI;
  $('#provider-hint').textContent = type === 'antigravity' ? 'Uses your Antigravity subscription via agy. Set AI Credit Overages to Never. Use default, or a model slug from agy models.' : type === 'claude' ? 'Uses Claude Code on this server with your Claude account. Connect below after saving.' : isAPI ? 'Use a base URL such as https://api.openai.com/v1. Model must support tool calling; screenshots need vision.' : 'Uses Codex App Server with your ChatGPT subscription. Connect below after saving.';
}
let workspaceSetup = false,settingsRequest=0;
async function openSettings(onboarding = false,{restoring=false,section}={}) {
  if(switching&&!onboarding){pendingNavigation=['settings',section||null,restoring];return;}
  if(pendingPageBack){queuedPageNavigation=()=>openSettings(onboarding,{restoring,section});return;}
  if(!onboarding&&destination==='settings'&&$('#settings-dialog').open){$('#settings-dialog').dispatchEvent(new CustomEvent('settings-section',{detail:section||null}));return;}
  workspaceSetup = onboarding === true;
  if(onboarding)$('#settings-dialog').showModal();
  else if(!openDestination('settings',{restoring}))return;
  settingsDirty=false;$('#settings-dialog').dispatchEvent(new CustomEvent('settings-open'));$('#settings-status').textContent='Loading settings…';$('#preferences-form > .form-footer button.primary-button').disabled=true;
  const request=++settingsRequest;
  try{const settings=await api('/api/settings',undefined,'GET');if(request!==settingsRequest||!$('#settings-dialog').open)return;Object.assign(workspace,settings);}catch(error){if(request===settingsRequest){$('#settings-status').textContent='Could not load settings. Close and reopen to retry.';handleError(error);}return;}
  if(!$('#settings-dialog').open)return;
  updateMemoryStatus();
  if(workspaceSetup)$('#settings-title').textContent='Set up your workspace';
  $('#preferences-form > .form-footer button.primary-button').innerHTML = workspaceSetup ? `Continue to first agent${icon('arrow-up-right')}` : `Save${icon('check')}`;
  providerGlobal = true; providerAdding = false; providerOddy=false; providerSelection++; watchOddyProvider(); $('#preferences-form > .form-footer button.primary-button').disabled=false; $('#settings-provider-target').value='workspace'; $('#oddy-provider-inherit-row').hidden=true;
  $('#settings-provider-editor').append($('#provider-editor'));
  $('#provider-editor').hidden = false;
  $('#provider-form').querySelectorAll('input,select').forEach(field => field.disabled = false);
  fillProvider(workspace.globalProvider);
  fillWorkspaceAppearance(workspace.appearance);
  for (const key of ownerPreferenceKeys) $(`#global-${key}`).value = workspace.owner?.[key] ?? defaults[key];
  const timeZone = workspace.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  $('#workspace-timezone').innerHTML = [...new Set(['UTC',timeZone,...Intl.supportedValuesOf('timeZone')])].sort().map(zone=>`<option value="${esc(zone)}">${esc(zone.replaceAll('_',' '))}</option>`).join('');
  $('#workspace-timezone').value = timeZone;
  $('#preferred-currency').value = workspace.currency || 'source';
  const engines=state.runtime.browserEngines || [];
  $('#browser-engine-settings').hidden=!engines.length || /^OdwynDesktop\//.test(navigator.userAgent);
  $('#browser-engine').replaceChildren(...engines.map(id=>new Option(({ungoogled:'Ungoogled Chromium',firefox:'Firefox',chromium:'Chromium'})[id],id)));
  $('#browser-engine').value=state.runtime.browserEngine;
  $('#preferences').value = workspace.preferences || ''; $('#settings-status').textContent = '';
  if(!onboarding&&section)$('#settings-dialog').dispatchEvent(new CustomEvent('settings-section',{detail:section}));
  settingsDirty=false;
}
function openAgentProvider() {
  openCustomization(false,false,false,true);
}
function fillProvider(config) {
  $('#provider-status').textContent = '';
  $('#provider-type').value = config.type; $('#provider-model').value = config.model;
  $('#provider-base-url').value = config.baseUrl; $('#provider-api-key').value = '';
  $('#provider-api-key').placeholder = config.hasApiKey ? 'Saved key — leave blank to keep' : 'Optional for local models';
  providerFields(); $('#provider-effort').value = config.effort || 'default'; updateAccount(); void loadProviderModels();
}
let modelRequest = 0;
async function loadProviderModels() {
  const request = ++modelRequest, input = providerInput(), list = $('#provider-model-list');
  list.hidden = true; list.replaceChildren(); $('#provider-model').hidden = false;
  $('#provider-model-label').htmlFor = 'provider-model';
  $('#provider-model-hint').textContent = 'Loading available models…';
  try {
    const {models} = await providerApi(`/api/provider/models?${providerGlobal ? 'scope=global' : `agentId=${providerAgentId || state.agentId}`}`,input);
    if (request !== modelRequest) return;
    if (!models.length) throw new Error('No models returned.');
    list.innerHTML = models.map(model => `<option value="${esc(model.id)}">${esc(model.name)}</option>`).join('') + '<option value="">Enter model manually…</option>';
    list.value = models.some(model => model.id === $('#provider-model').value) ? $('#provider-model').value : '';
    list.hidden = false; $('#provider-model').hidden = !!list.value;
    $('#provider-model-label').htmlFor = 'provider-model-list';
    $('#provider-model-hint').textContent = 'Choose a model, or enter one manually.';
  } catch {
    if (request === modelRequest) $('#provider-model-hint').textContent = 'Model list unavailable. Enter a model name manually.';
  }
}
$('#provider-model-list').onchange = () => {
  const value = $('#provider-model-list').value;
  $('#provider-model').hidden = !!value;
  if (value) $('#provider-model').value = value;
  else $('#provider-model').focus();
};
$('#provider-base-url').onchange = $('#provider-api-key').onchange = () => { void loadProviderModels(); };
function providerSource() {
  const inherited = $('#provider-source').value === 'global';
  $('#provider-editor').hidden = inherited;
  $('#provider-inherit-hint').hidden = !inherited;
  $('#provider-inherit-hint').textContent = `${providers[workspace.globalProvider.type][0]} · ${workspace.globalProvider.model}. Change the workspace provider in Odwyn Settings.`;
  $('#provider-form').querySelectorAll('input,select').forEach(field => field.disabled = inherited);
  if (!inherited) providerFields();
}
$('#provider-source').onchange = providerSource;
$('#customize-dialog').addEventListener('customization-open', event => {
  $('#agent-profile-panel [data-responsibility]').hidden=event.detail.adding;
  providerOddy=false; providerSelection++; providerGlobal = false; providerAdding = event.detail.adding; providerAgentId = state.agentId;
  $('#agent-provider-editor').append($('#provider-editor'));
  $('#provider-editor').hidden = false;
  $('#provider-form').querySelectorAll('input,select').forEach(field => field.disabled = false);
  fillProvider(event.detail.adding ? workspace.globalProvider : state.provider);
  $('#provider-source').value = !event.detail.adding && workspace.agents.find(agent => agent.id === state.agentId).providerOverride ? 'custom' : 'global';
  providerSource();
});
$('#customize-dialog').addEventListener('close', () => { if (!$('#customize-dialog').open) { providerAgentId = null; } });
$('#provider-type').onchange = () => {
  const config = selectedProvider(), type = $('#provider-type').value;
  $('#provider-model').value = type === config.type ? config.model : providers[type][1];
  providerFields(); $('#provider-effort').value = type === config.type ? config.effort || 'default' : 'default';
  void loadProviderModels();
};
const providerInput = () => ({type:$('#provider-type').value,model:$('#provider-model').value,effort:$('#provider-effort').value,baseUrl:$('#provider-base-url').value,apiKey:$('#provider-api-key').value});
let historyAgentId = null;
function openAgentHistory(id,focusSearch=false) {
  historyAgentId = id;
  $('#search-input').value = '';
  setNavigation(true,{focusSearch});
}
$('#history-filter').onchange=event=>{historyAgentId=event.target.value||null;if(location.hash.startsWith('#conversations'))history.replaceState(history.state,'',`#conversations${historyAgentId?'/'+encodeURIComponent(historyAgentId):''}`);search();};
function historyRow(c,currentId) {
  const agent=workspace.agents.find(a=>a.id===c.agentId);
  const author=c.kind==='room'?'Room':agent?.customization?.name || defaults.name;
  const preview=plainPreview(c.preview || c.messages?.at(-1)?.text);
  return `<button class="search-result" data-conversation="${esc(c.id)}">${icon(c.kind==='room'?'users':'chat')}<span><strong>${esc(plainPreview(c.title)||'Untitled')}</strong>${preview?`<small>${esc(preview)}</small>`:''}<small>${esc(author)} · ${esc(date(c.activityAt||c.createdAt))}${c.id===currentId?' · Current conversation':''}</small></span>${icon('arrow-up-right')}</button>`;
}
function groupedHistory(rows,currentId,previous='') {
  const today=new Date();today.setHours(0,0,0,0);
  const yesterday=new Date(today);yesterday.setDate(today.getDate()-1);
  const week=new Date(today);week.setDate(today.getDate()-7);
  return rows.map(row=>{
    const at=new Date(row.activityAt||row.createdAt);
    const group=at>=today?'Today':at>=yesterday?'Yesterday':at>=week?'Previous seven days':'Earlier';
    const heading=group===previous?'':`<h4 class="history-period" data-history-period="${group}">${group}</h4>`;
    previous=group;
    return heading+historyRow(row,currentId);
  }).join('');
}
let historyRequest=0,historySignature='';
async function search() {
  const query = $('#search-input').value.trim().toLowerCase();
  $('.library-browse').hidden=!!query;$('#search-results').hidden=!query;if(query)$('#search-results').innerHTML='<p role="status">Searching conversations…</p>';
  const agent = workspace.agents.find(a=>a.id === historyAgentId);
  const picker=$('#history-filter');
  const options='<option value="">All agents</option>'+workspace.agents.map(a=>`<option value="${esc(a.id)}">${esc(a.customization?.name||defaults.name)}</option>`).join('');
  if(picker.innerHTML!==options)picker.innerHTML=options;
  picker.value=historyAgentId||'';
  $('#library-title').textContent = agent ? `${agent.customization?.name || defaults.name} conversations` : 'Conversations';
  const currentId=historyAgentId===agentId?conversationId:agentViews.get(historyAgentId)?.conversationId;
  const current=workspace.conversations.find(c=>c.id===currentId&&c.kind!=='room'&&c.agentId===historyAgentId);
  $('#agent-history-latest').hidden=!agent||!current;$('#agent-history-latest').dataset.conversation=current?.id||'';
  const request=++historyRequest,parameters=new URLSearchParams({...query?{q:query}:{},...historyAgentId?{agentId:historyAgentId}:{}});
  let page;
  try{page=await api('/api/conversations?'+parameters,undefined,'GET');}catch(error){if(request===historyRequest)handleError(error);return;}
  if(request!==historyRequest||!$('#search-dialog').open)return;
  for(const conversation of page.conversations){const previous=workspace.conversations.find(row=>row.id===conversation.id);if(previous)Object.assign(previous,{...conversation,messages:previous.messages,messagesLoaded:previous.messagesLoaded});else workspace.conversations.push(conversation);}
  const conversations=conversationHistory({...workspace,conversations:page.conversations},historyAgentId,query);
  const history = query ? conversationHistory(workspace,historyAgentId) : conversations;
  const latest = current || history[0];
  $('#agent-history-latest').hidden = !agent || !latest;
  $('#agent-history-latest').dataset.conversation = latest?.id || '';
  $('#rooms-group').hidden = !!agent;
  $('.library-browse').hidden = !!query;
  $('#search-results').hidden = !query;
  const rows = query ? conversations.map(c=>historyRow(c,currentId)).join('') : groupedHistory(conversations,currentId);
  const content = rows || '<p class="search-empty">No conversations found.</p>';
  if (query) $('#search-results').innerHTML = content;
  else $('#history').innerHTML = content+(page.nextCursor?`<button type="button" class="secondary-button" data-load-conversations="${esc(page.nextCursor)}">Load more conversations</button>`:'');
}

$('#new-chat').onclick = () => navigate();
$('#new-room').onclick = () => openRoomEditor();
$('#new-room-top').onclick = () => openRoomEditor();
$('#room-add-agent').onclick=()=>{$('#room-dialog').close();openCustomization(false,true);};
function openRename() {
  const conversation=workspace.conversations.find(c=>c.id===conversationId); if (!conversation) return;
  renamingConversationId=conversation.id; $('#room-header').close();
  $('#rename-title').textContent=conversation.kind==='room' ? 'Rename room' : 'Rename conversation';
  $('#delete-conversation').childNodes[0].textContent=conversation.kind==='room' ? 'Delete room' : 'Delete conversation';
  $('#conversation-name').value=conversation.title; $('#rename-status').textContent='';
  $('#delete-conversation').disabled=state.jobs.some(j=>j.conversationId===conversation.id && activeStatuses.includes(j.status));
  $('#rename-dialog').showModal(); $('#conversation-name').focus(); $('#conversation-name').select();
}
$('#page-title').onclick = openRename;
$('#rename-conversation').onclick = openRename;
$('#rename-room').onclick = openRename;
async function deleteConversation(id) {
  const conversation=workspace.conversations.find(c=>c.id===id);
  if (!conversation || busy) return;
  const deleteButtons=[$('#delete-conversation'),$('#delete-room')],labels=deleteButtons.map(button=>button.innerHTML);
  busy=true;for(const button of deleteButtons){button.disabled=true;button.childNodes[0].textContent='Checking…';button.setAttribute('aria-busy','true');}
  try {
    const plan=await api(`/api/conversations/${id}/deletion`,undefined,'GET');
    const linked=plan.conversations.filter(c=>c.id!==id);
    const dependencies=linked.length?`\n\nLinked rooms and stages will also be deleted:\n${linked.map(c=>`• ${c.title}`).join('\n')}`:'';
    const runs=plan.workflowRunIds.length?`\n${plan.workflowRunIds.length} associated workflow run(s) will also be deleted.`:'';
    if(!confirm(`Delete “${conversation.title}” permanently?${dependencies}${runs}\n\nMessages, task runs and attachments used only by these conversations will be removed. Agents, other files and workflow templates are kept.`))return;
    for(const button of deleteButtons)button.childNodes[0].textContent='Deleting…';
    const deleted=await api(`/api/conversations/${id}`,{conversationIds:plan.conversationIds,workflowRunIds:plan.workflowRunIds},'DELETE');
    const ids=new Set(deleted.conversationIds);
    for (const [key,draft] of drafts) if (ids.has(draft.conversationId)) drafts.delete(key);
    sessionStorage.setItem(storageKey('odwyn-drafts'),JSON.stringify([...drafts]));
    for(const deletedId of ids)roomRecipients.delete(deletedId);
    if (ids.has(conversationId)) { $('#prompt').value=''; $('#prompt').style.height=''; attachments=[]; renderAttachments(); }
    $('#rename-dialog').close(); $('#room-header').close();
    await refresh(); navigate(); toast('Conversation and linked stages deleted. Agents and other files kept.');
    $('#prompt').focus();
  } catch(error) { handleError(error); }
  finally { busy=false;deleteButtons.forEach((button,index)=>{button.innerHTML=labels[index];button.removeAttribute('aria-busy');});render(); }
}
$('#delete-conversation').onclick = () => deleteConversation(renamingConversationId);
$('#delete-room').onclick = () => deleteConversation(currentRoom()?.id);
$('#rename-dialog').onclose = () => (mobileLayout.matches ? $('#conversation-menu-open') : currentRoom() ? $('#room-details-open') : $('#page-title')).focus();
$('#rename-form').onsubmit = async event => {
  event.preventDefault(); $('#rename-save').disabled=true;
  try {
    await api(`/api/conversations/${renamingConversationId}`,{title:$('#conversation-name').value},'PATCH');
    $('#rename-dialog').close(); await refresh(); toast('Conversation renamed.');
  } catch(error) { $('#rename-status').textContent='';handleError(error); }
  finally { $('#rename-save').disabled=false; }
};
$('#room-details-open').onclick = () => $('#room-header').showModal();
$('#edit-room').onclick = () => openRoomEditor(currentRoom());
$('#room-dialog-close').onclick = () => $('#room-dialog').close();
$('#room-dialog').onclose = () => { saveRoomStage=null; if (editingRoomId && currentRoom()) $('#room-details-open').focus(); };
$('#room-governance').onchange=()=>{$('#room-role-settings').hidden=!$('#room-governance').checked;};
$('#room-agent-options').onchange=()=>renderRoomRoles(roomRoleValues());
$('#room-role-options').onchange=updateRoomRoleAvailability;
$('#room-output-add').onclick=()=>{const members=workspace.agents.filter(agent=>document.querySelector(`#room-agent-options input[value="${CSS.escape(agent.id)}"]`)?.checked);$('#room-output-options').insertAdjacentHTML('beforeend',roomOutputRow({id:crypto.randomUUID(),title:'',agentId:members[0]?.id,kind:'document'},members));};
$('#room-output-options').onclick=event=>{if(event.target.closest('[data-output-remove]'))event.target.closest('.room-output-row').remove();};
$('#room-form').oninput = () => { $('#room-status').textContent = ''; };
$('#room-form').onsubmit = async event => {
  event.preventDefault(); const memberIds = new FormData(event.target).getAll('memberIds');
  if (memberIds.length < 2) { toast('Choose at least two agents.','warning'); return; }
  $('#room-save').disabled = true; $('#room-status').textContent = 'Saving…';
  try {
    const governance=$('#room-governance').checked ? roomRoleValues() : null;
    const config={title:$('#room-name').value,memberIds,governance};
    if(saveRoomStage){saveRoomStage(config);$('#room-dialog').close();toast('Stage updated in the draft. Save the workflow to keep changes.','warning');return;}
    const room = await api(editingRoomId ? `/api/rooms/${editingRoomId}` : '/api/rooms',config,editingRoomId ? 'PATCH' : 'POST');
    $('#room-dialog').close(); await refresh(); navigate('chat',room.id); toast(editingRoomId ? 'Room updated.' : 'Room ready. Send a message to start the discussion.');
  } catch (error) { $('#room-status').textContent = '';handleError(error); }
  finally { $('#room-save').disabled = false; }
};
$('#room-discuss').onclick = () => {
  const room = currentRoom(); if (!room || busy || $('#room-discuss').disabled) return;
  $('#room-header').close();
  roomRecipients.set(room.id,'all'); $('#reply-agent').value = 'all';
  if (!$('#prompt').value.trim()) $('#prompt').value = room.discussion?.direction || room.discussion?.goal || 'Continue toward the shared goal from existing progress. Resolve only remaining issues and finish the requested result.';
  updateComposerSend();
  $('#composer').requestSubmit();
};
$('#add-agent').onclick = () => { setNavigation(false); openCustomization(false,true); };
$('#minimize-agent').onclick = () => { void switchAgent(null); };
$('#close-conversation').onclick = () => closeAgent(agentId);
$('#reply-agent').onchange = () => {
  const room = currentRoom();
  if (room) { roomRecipients.set(room.id,$('#reply-agent').value); render(); }
  else void switchAgent($('#reply-agent').value,{sharedChat:conversationId,keepDraft:true});
};
$('#interaction-mode').onchange = async () => {
  const selector = $('#interaction-mode'), mode = selector.value;
  saveDraft();
  selector.disabled = true;
  try { if (conversationId) await perform(() => api(`/api/conversations/${conversationId}/permissions`,{interactionMode:mode})); }
  finally { selector.disabled = false; render(); }
};
$('#settings-open').onclick = () => openSettings();
$('#schedule-open').onclick = () => openSchedule();
$('#menu-button').onclick = $('#search-open').onclick = event => {
  historyAgentId=null;
  setNavigation(true,{focusSearch:event.currentTarget.id==='search-open'||!mobileLayout.matches});
  $('#menu-button').setAttribute('aria-expanded','true');
};
for(const id of ['agents','tools'])$('#'+id+'-open').onclick=()=>{if(openDestination(id))$('#'+id+'-open').setAttribute('aria-expanded','true');};
$('#search-input').oninput = search;
$('#image-preview-image').onload = () => { if (!$('#image-preview-image').hidden) $('#image-preview-status').textContent = ''; };
$('#image-preview-image').onerror = () => { if ($('#image-preview-image').hidden) return; $('#image-preview-image').hidden = true; $('#image-preview-status').textContent = 'Image preview unavailable.'; };
$('#image-preview').onclick = event => { if (event.target === $('#image-preview')) $('#image-preview').close(); };
$('#attach-button').onclick = () => $('#file-input').click();
async function attachFiles(files) {
  if (busy || !files.length) return;
  busy = true; render();
  await perform(async () => {
    if (attachments.length + files.length > 20) throw new Error('Choose up to 20 uploaded files.');
    pendingAttachments = files.map(file=>({name:file.name,mimeType:file.type,size:file.size,uploading:true})); renderAttachments();
    for (const file of files) {
      const form = new FormData(); form.append('file',file);
      const saved = await api('/api/files',form); attachments.push(saved); pendingAttachments.shift(); renderAttachments();
    }
  });
  pendingAttachments = []; renderAttachments();
  busy = false; render();
}
$('#file-input').onchange = async () => {
  await attachFiles(Array.from($('#file-input').files));
  $('#file-input').value = '';
};
function restoreUnsentDraft(pending){
  if(agentId!==pending.ownerAgentId || ![pending.conversationId,pending.previousConversationId].includes(conversationId) || $('#prompt').value || attachments.length || quoteDrafts.has(conversationId))return false;
  conversationId=pending.previousConversationId;
  $('#prompt').value=pending.draftPrompt;$('#prompt').style.height=pending.draftHeight;
  attachments=pending.draftAttachments;$('#interaction-mode').value=pending.interactionMode;
  if(pending.replyTo)quoteDrafts.set(conversationId,pending.replyTo);
  if(pending.roomId){roomRecipients.set(pending.roomId,pending.recipient);$('#reply-agent').value=pending.recipient;}
  renderAttachments();saveDraft();return true;
}
function updateSendStatus(){
  const sending=!!pendingSend?.payload && !!pendingSend.inFlight && !pendingSend.accepted;
  $('#composer').setAttribute('aria-busy',String(sending));
  $('#composer-status').textContent=sending?'Sending…':'';
}
async function deliverMessage(pending){
  if(pending.inFlight)return;
  pending.inFlight=true;pending.delivery='';updateSendStatus();saveOutbox();
  try{
    const request=fetch(workspaceUrl(pending.path),{method:'POST',headers:{'content-type':'application/json'},body:pending.payload,signal:AbortSignal.timeout(15_000)});
    render();
    const response=await request;
    const result=await response.json();
    if(!response.ok){const error=new Error(result.error||'Message rejected.');error.status=response.status;throw error;}
    if(pendingSend!==pending || pending.accepted)return;
    acceptOutgoing(pending,pending.roomId?result.jobs[0]:result);
    if(refreshing)refreshPending=true;else void refresh();
  }catch(error){
    if(pendingSend===pending && !pending.accepted){
      if(error.status>=400 && error.status<500 && error.status!==408){
        pendingSend=null;
        if(!pending.previousConversationId&&conversationId===pending.conversationId){drafts.delete(draftKey());conversationId=null;saveDraft();if(view==='chat')history.replaceState(null,'','#chat');}
        if(!restoreUnsentDraft(pending)){failedDraft=pending;sessionStorage.setItem(storageKey('odwyn-rejected-draft'),JSON.stringify(pending));}
        handleError(error);
      }else pending.delivery='Delivery uncertain';
    }
  }finally{
    pending.inFlight=false;
    if(!pendingSend?.answerRequestId)updateSendStatus();
    selectState();render();
    $('#restore-unsent').hidden=!failedDraft;
  }
}
function sendChat(redirect=false){
  const draftPrompt=$('#prompt').value,draftHeight=$('#prompt').style.height,prompt=draftPrompt.trim();
  if((!prompt&&!attachments.length)||busy||pendingSend)return;
  const room=currentRoom(),active=state.jobs.some(job=>job.conversationId===conversationId&&activeStatuses.includes(job.status));
  if(active && (!room || !redirect))return;
  const previousConversationId=conversationId,interactionMode=$('#interaction-mode').value,recipient=room?$('#reply-agent').value:agentId,replyTo=quoteDrafts.get(conversationId);
  const id=crypto.randomUUID();
  const payload=JSON.stringify({requestId:id,prompt,replyToMessageId:replyTo?.messageId,replyToSelectedText:replyTo?.selectedText,attachments:attachments.map(file=>file.id),agentId:recipient,conversationId:previousConversationId,interactionMode,...(redirect?{redirect:true}:{})});
  pendingSend={ownerAgentId:agentId,previousConversationId,draftPrompt,draftHeight,draftAttachments:attachments,recipient,replyTo,id,animate:true,conversationId:conversationId||crypto.randomUUID(),agentId:recipient==='all'?agentId:recipient,text:prompt,attachments:attachments.map(file=>file.id),interactionMode,at:new Date().toISOString(),payload,path:room?`/api/rooms/${room.id}/messages`:'/api/jobs',roomId:room?.id};
  drafts.delete(draftKey(previousConversationId));quoteDrafts.delete(previousConversationId);attachments=[];renderAttachments();
  $('#prompt').value='';$('#prompt').style.height='';
  if(room){roomRecipients.delete(room.id);$('#reply-agent').value='all';}
  conversationId=pendingSend.conversationId;saveDraft();followingLatest=true;selectState();signature='';
  void deliverMessage(pendingSend);
}
$('#composer').onsubmit=event=>{event.preventDefault();sendChat();};
$('#redirect-room').onclick=()=>sendChat(true);
$('#restore-unsent').onclick=()=>{if(failedDraft && restoreUnsentDraft(failedDraft)){failedDraft=null;sessionStorage.removeItem(storageKey('odwyn-rejected-draft'));$('#restore-unsent').hidden=true;selectState();signature='';render();}else toast('Send or clear your current draft before restoring the unsent message.');};
$('#prompt').onkeydown = event => {
  if(event.isComposing||event.keyCode===229)return;
  if (event.key === 'Enter' && event.altKey) { event.preventDefault(); promptMention()?.click(); }
  else if (event.key === 'ArrowDown' && !$('#room-mentions').hidden) { event.preventDefault(); $('#room-mentions button')?.focus(); }
  else if (event.key === 'Escape') $('#room-mentions').hidden = true;
};
setupChatComposer({form:$('#composer'),input:$('#prompt'),send:$('#send-button'),onInput:()=>{saveDraft();renderMentions();updateComposerSend();},onFiles:attachFiles});
function promptMention(event) {
  const prompt=$('#prompt');if(prompt.selectionStart!==prompt.selectionEnd) return;
  return [...$('#prompt-highlights').querySelectorAll('[data-mention-link]')].find(mention=>event ? [...mention.getClientRects()].some(box=>event.clientX>=box.left && event.clientX<=box.right && event.clientY>=box.top && event.clientY<=box.bottom) : prompt.selectionStart>=Number(mention.dataset.start) && prompt.selectionStart<=Number(mention.dataset.end));
}
$('#prompt').onclick = event => { renderMentions();if(!event.shiftKey)promptMention(event)?.click(); };
$('#prompt').title = 'Click a highlighted mention to open it. Alt + Enter opens the mention at the cursor.';
new ResizeObserver(() => { $('#prompt-highlights').style.width = $('#prompt').clientWidth + 'px'; }).observe($('#prompt'));
$('#prompt').onscroll = () => { $('#prompt-highlights').scrollTop = $('#prompt').scrollTop; $('#prompt-highlights').scrollLeft = $('#prompt').scrollLeft; };
$('#room-mentions').onclick = event => {
  const button = event.target.closest('[data-mention-agent]'); if (!button) return;
  const prompt = $('#prompt'), end = prompt.selectionStart;
  const start = prompt.value.slice(0,end).lastIndexOf('@');
  const name = workspace.agents.find(a=>a.id===button.dataset.mentionAgent)?.customization?.name || defaults.name;
  prompt.setRangeText(`@${/^[\p{L}\p{N}_-]+$/u.test(name) ? name : JSON.stringify(name)} `,start,end,'end');
  prompt.focus(); prompt.dispatchEvent(new Event('input'));
};
$('#preferences-form').onsubmit = async event => {
  event.preventDefault();
  const continueSetup = workspaceSetup, button = $('#preferences-form > .form-footer button.primary-button');
  if(button.disabled)return;
  const controls=[...$('#preferences-form').querySelectorAll('input,textarea,select,button')].map(control=>[control,control.disabled]);
  const label=button.innerHTML;button.disabled = true;button.textContent='Saving…';$('#preferences-form').setAttribute('aria-busy','true'); $('#settings-status').textContent = 'Saving…';
  try {
    const input={ ...Object.fromEntries(ownerPreferenceKeys.map(key=>[key,$(`#global-${key}`).value])), ...(providerOddy?{}:{provider:providerInput()}), text:$('#preferences').value, currency:$('#preferred-currency').value, timeZone:$('#workspace-timezone').value, appearance:readWorkspaceAppearance() };
    if(!$('#browser-engine-settings').hidden)input.browserEngine=$('#browser-engine').value;
    const oddyInput=providerOddy?{inherit:$('#oddy-provider-inherit').checked,provider:providerInput()}:null;
    controls.forEach(([control])=>control.disabled=true);
    if(oddyInput) await api('/api/oddy/provider',oddyInput,'PUT');
    await api('/api/preferences',input,'PUT');
    await refresh();
    if(!$('#settings-dialog').dispatchEvent(new Event('settings-saved',{cancelable:true}))) throw Error('Settings saved, but the theme could not be saved on this device.');
    $('#provider-api-key').value = ''; settingsDirty=false; $('#settings-dialog').close();
    if (continueSetup) openCustomization(true);
    const notifySaved=()=>toast('Settings saved. Applies to your next task.');
    if(destination==='settings'&&history.state?.odwynDestination) addEventListener('popstate',notifySaved,{once:true});
    else notifySaved();
  } catch (error) { $('#settings-status').textContent = '';handleError(error); }
  finally { controls.forEach(([control,disabled])=>control.disabled=disabled);button.innerHTML=label;$('#preferences-form').removeAttribute('aria-busy'); }
};
$('#connect-account').onclick = () => perform(async () => {
  const connection = selectedConnection(), config = selectedProvider();
  if($('#connect-account').disabled)return;
  $('#connect-account').disabled = true;$('#connect-account').textContent=connection.account?'Checking…':'Connecting…';$('#connect-account').setAttribute('aria-busy','true');
  try { await providerApi(`${connection.account || ['openai','antigravity'].includes(config.type) ? '/api/account/refresh' : '/api/account/login'}?${providerGlobal ? 'scope=global' : `agentId=${providerAgentId}`}`,{}); }
  finally { $('#connect-account').disabled = false;$('#connect-account').removeAttribute('aria-busy');updateAccount(); }
});
async function sendFeedback(useful){
  const form=$('#feedback-form');
  try{
    await api('/api/team',{action:'feedback',jobId:form.dataset.job,useful,text:useful?'':$('#feedback-note').value.trim(),routine:$('#routine-only').checked});
    $('#feedback-dialog').close();
    await refresh();
    if(!useful)navigate('home');
    toast(useful?'Marked helpful.':'Review the suggestion on Home.');
  }catch(error){handleError(error);}
}
$('#view').addEventListener('change',async event=>{
  const select=event.target;
  if(select.id!=='recent-limit')return;
  select.disabled=true;
  try{
    await api('/api/team',{action:'recentLimit',limit:Number(select.value)});
    await refresh();
  }catch(error){
    select.value=workspace.briefing.recentLimit;
    handleError(error);
  }finally{select.disabled=false;}
});
let inboxPage=0,inboxRequest=0;
const inboxSelection=new Set();
function updateInboxSelection(){
  const boxes=[...document.querySelectorAll('[data-inbox-select]')];
  const count=boxes.filter(box=>box.checked).length;
  $('#inbox-all').checked=!!count && count===boxes.length;
  $('#inbox-all').indeterminate=!!count && count<boxes.length;
  $('#inbox-all').disabled=!boxes.length;
  $('#inbox-selected').textContent=inboxSelection.size?inboxSelection.size+' selected':'';
  $('#inbox-delete').disabled=$('#inbox-read').disabled=!inboxSelection.size;
}
$('#inbox-items').onchange=event=>{
  const id=event.target.dataset.inboxSelect;
  if(!id)return;
  if(event.target.checked)inboxSelection.add(id);else inboxSelection.delete(id);
  updateInboxSelection();
};
$('#inbox-all').onchange=event=>{
  for(const box of document.querySelectorAll('[data-inbox-select]')){
    box.checked=event.target.checked;
    if(box.checked)inboxSelection.add(box.dataset.inboxSelect);else inboxSelection.delete(box.dataset.inboxSelect);
  }
  updateInboxSelection();
};
async function changeInbox(ids,read,operation){
  try{
    await api('/api/team',{action:'inbox',ids,read,operation});
    for(const id of ids)inboxSelection.delete(id);
    await Promise.all([refresh(),showInbox(inboxPage)]);
  }catch(error){handleError(error);}
}
$('#inbox-read').onclick=()=>changeInbox([...inboxSelection],true);
$('#inbox-delete').onclick=()=>{
  if(confirm('Delete '+inboxSelection.size+' selected updates from Inbox? Conversations, routines and open requests will stay in place.'))void changeInbox([...inboxSelection],undefined,'delete');
};
async function showInbox(offset=0,keepSelection=false){
  if(!keepSelection)inboxSelection.clear();
  const request=++inboxRequest;
  const params=new URLSearchParams({filter:$('#inbox-filter').value,agent:$('#inbox-agent').value,offset});
  const list=$('#inbox-items');
  list.textContent='Loading updates…';
  updateInboxSelection();
  try{
    const {items,total}=await api('/api/inbox?'+params,undefined,'GET');
    if(request!==inboxRequest)return;
    if(!items.length && offset)return showInbox(0);
    inboxPage=offset;
    const kinds={improvements:'Suggested improvement',reports:'Routine report',messages:'Agent message',attention:'Needs you'};
    list.innerHTML=items.map(item=>{
      const name=workspace.agents.find(a=>a.id===item.agentId)?.customization?.name||defaults.name;
      return `<article class="team-row"><input type="checkbox" data-inbox-select="${esc(item.id)}" aria-label="Select ${esc(item.title)}" ${inboxSelection.has(item.id)?'checked':''}><button class="team-link" data-inbox-chat="${esc(item.conversationId)}" data-item="${esc(item.id)}">
        <small>${item.read?'':'Unread · '}${item.urgent?'Urgent':kinds[item.kind]} · ${esc(date(item.at))}</small>
        <strong>${esc(name)}${item.kind==='messages'?'':' · '+esc(item.title)}</strong><span>${esc(['messages','improvements'].includes(item.kind)?item.preview:plainPreview(item.preview))}</span></button>
        ${item.kind==='improvements'?`<div class="team-actions"><button class="secondary-button" data-decision="approve" data-lesson="${esc(item.id)}" data-status="pending">Approve</button><button class="text-button" data-decision="remove" data-lesson="${esc(item.id)}" data-status="pending">Dismiss</button></div>`:''}
        ${item.kind==='reports'||item.urgent?`<button class="text-button" data-snooze="${esc(item.id)}">Snooze 1h</button>`:''}
        <button class="text-button" data-inbox-read="${esc(item.id)}" data-read="${!item.read}">Mark ${item.read?'unread':'read'}</button></article>`;
    }).join('')||'<p>No updates here yet.</p>';
    updateInboxSelection();
    $('#inbox-prev').hidden=!offset;
    $('#inbox-next').hidden=offset+items.length>=total;
    $('#inbox-count').textContent=total?`${offset+1}–${offset+items.length} of ${total}`:'';
    $('#inbox').scrollTop=0;
  }catch(error){if(request===inboxRequest)list.textContent=error.message;}
}
$('#inbox-filter').onchange=$('#inbox-agent').onchange=$('#inbox-refresh').onclick=()=>showInbox();
$('#inbox-prev').onclick=()=>showInbox(Math.max(0,inboxPage-20),true);
$('#inbox-next').onclick=()=>showInbox(inboxPage+20,true);
$('#feedback-useful').onclick=()=>sendFeedback(true);
$('#feedback-form').onsubmit=event=>{event.preventDefault();void sendFeedback(false);};
$('#schedule-form').onsubmit = async event => {
  event.preventDefault();
  const form=event.currentTarget, button=form.querySelector('button[type=submit]'), status=$('#schedule-status');
  if (button.disabled) return;
  const selectedAgent=$('#schedule-agent').value || agentId;
  const review=!$('#responsibility-fields').hidden;
  const actions=review?[$('#responsibility-task').value.trim()]:[...$('#schedule-actions').children].map(row=>{
    const command=row.querySelector('select').value;
    const argumentsText=workspace.workflows.some(workflow=>workflow.command===command)
      ? JSON.stringify(Object.fromEntries([...row.querySelectorAll('.schedule-inputs input')].map(input=>[input.name,input.value])))
      : row.querySelector('textarea').value.trim();
    return command ? `/${command}${argumentsText ? ' '+argumentsText : ''}` : argumentsText;
  });
  const intervalMinutes=$('#schedule-interval').value === 'custom' ? Number($('#schedule-repeat-count').value)*Number($('#schedule-repeat-unit').value) : Number($('#schedule-interval').value);
  const editingId=form.dataset.scheduleId;
  if(review && $('#responsibility-reads input:checked') && !confirm('Allow these scheduled GET requests without asking each time? Verify the endpoints are read-only and the selected agents may see their results.'))return;
  button.disabled=true; status.textContent='Saving…';
  try {
    await api(editingId ? `/api/schedules/${editingId}` : '/api/schedules',{
      agentId:selectedAgent, transfer:$('#schedule-transfer').checked, title:$('#schedule-title').value.trim(), goal:$('#schedule-goal').value.trim(),savedMinutes:Number($('#schedule-minutes').value), interactionMode:$('#schedule-approval').value,
      ...(review?{sites:$('#assignment-sites').value.split('\n').map(s=>s.trim()).filter(Boolean),
        connectionIds:[...$('#assignment-connections').querySelectorAll('input:checked')].map(box=>box.value),
        followupId:$('#responsibility-workflow').value,readIds:[...$('#responsibility-reads').querySelectorAll('input:checked')].map(box=>box.value),requiredSources:$('#responsibility-sources').value.split('\n').map(line=>line.trim()).filter(Boolean),replyApps:$('#assignment-replies').hidden?[]:replyApps(),autonomy:$('#responsibility-mode').value,deliveryId:$('#assignment-replies').hidden?'':$('#responsibility-delivery').value,
        quietStart:$('#quiet-start').value,quietEnd:$('#quiet-end').value,followDays:Number($('#follow-days').value),selective:$('#responsibility-selective').checked,notify:$('#responsibility-notify').value,collaboratorIds:[...$('#responsibility-team').querySelectorAll('input:checked')].map(box=>box.value)}:{}),
      actions, at:new Date($('#schedule-at').value).toISOString(), intervalMinutes
    },editingId ? 'PATCH' : 'POST');
    $('#schedule-dialog').close(); await refresh(); const completed=await switchAgent(selectedAgent); if(completed!==false)navigate('routines'); toast(review?'Responsibility saved.':editingId ? 'Routine updated.' : 'Routine scheduled.');
  } catch(error) {
    if ($('#schedule-dialog').open) status.textContent=error.message;
    else handleError(error);
  } finally { button.disabled=false; }
};

let selectedMessageQuote=null;
const quoteSelectionAction=document.createElement('button');
quoteSelectionAction.type='button';quoteSelectionAction.className='secondary-button quote-selection-tooltip';quoteSelectionAction.textContent='Quote selected text';quoteSelectionAction.hidden=true;
document.body.append(quoteSelectionAction);
function updateQuoteSelection(){
  const selection=window.getSelection(),node=selection?.anchorNode;
  const content=(node?.nodeType===Node.ELEMENT_NODE ? node : node?.parentElement)?.closest('.message-text');
  const button=content?.closest('.message').querySelector('[data-quote]');
  const text=content?.contains(selection.focusNode) ? selection.toString().trim() : '';
  selectedMessageQuote=text && button && !button.disabled ? {messageId:button.dataset.quote,text} : null;
  const view=$('#view').getBoundingClientRect(),top=Math.max(8,view.top,$('.topbar').getBoundingClientRect().bottom),bottom=Math.min(innerHeight-8,view.bottom);
  const rect=selectedMessageQuote && [...selection.getRangeAt(0).getClientRects()].find(rect=>rect.bottom>top && rect.top<bottom && rect.right>0 && rect.left<innerWidth);
  quoteSelectionAction.hidden=!rect;
  if(!rect)return;
  quoteSelectionAction.onclick=()=>button.click();
  const width=quoteSelectionAction.offsetWidth,height=quoteSelectionAction.offsetHeight;
  quoteSelectionAction.style.left=Math.max(8,Math.min(rect.left,innerWidth-width-8))+'px';
  quoteSelectionAction.style.top=Math.max(top,Math.min(rect.top>=top+height+8 ? rect.top-height-8 : rect.bottom+8,bottom-height))+'px';
}
document.addEventListener('selectionchange',updateQuoteSelection);
document.addEventListener('scroll',updateQuoteSelection,true);
window.addEventListener('resize',updateQuoteSelection);
document.addEventListener('keydown',event=>{if(event.key==='Escape'){quoteSelectionAction.hidden=true;selectedMessageQuote=null;}});
document.addEventListener('pointerdown',event=>{
  if(event.target.closest('[data-quote],.quote-selection-tooltip'))event.preventDefault();
});
document.addEventListener('click', event => {
  document.querySelectorAll('.agent-menu[open]').forEach(menu => { if (!menu.contains(event.target)) menu.open = false; });
  const target = event.target.closest('button,a,[data-mention-link]'); if (!target) return;
  if (target.dataset.previewFile) {
    event.preventDefault();
    const file = attachments.find(file=>file.id===target.dataset.previewFile) || state.files.find(file=>file.id===target.dataset.previewFile); if (!file) return;
    $('#image-preview-title').textContent = file.name;
    $('#image-preview-image').alt = `Preview of ${file.name}`;
    $('#file-preview-text').replaceChildren();
    $('#file-preview-text').hidden = true;
    $('#image-preview-image').hidden = false;
    $('#image-preview-status').textContent = 'Loading image…';
    $('#image-preview').showModal();
    if (!file.mimeType?.startsWith('image/') && file.kind !== 'screenshot') {
      $('#image-preview-image').removeAttribute('src');
      $('#image-preview-image').hidden = true;
      $('#image-preview-status').textContent = 'Loading file…';
      const status = $('#image-preview-status');
      const request = status.dataset.fileId = file.id;
      void (async () => {
        try {
          if (!/\.(md|markdown|txt|csv|json|log|js|ts|css|html|xml|svg|yaml|yml)$/i.test(file.name)) throw new Error('Preview unavailable for this format. Use Download.');
          if (file.size > 2 * 1024 * 1024) throw new Error('Preview limited to 2 MB. Use Download.');
          const response = await fetch(workspaceUrl(`/api/files/${encodeURIComponent(file.id)}`));
          if (!response.ok) throw new Error('File preview unavailable.');
          const bytes = await response.arrayBuffer();
          if (bytes.byteLength > 2 * 1024 * 1024) throw new Error('Preview limited to 2 MB. Use Download.');
          const text = new TextDecoder('utf-8', {fatal:true}).decode(bytes);
          if (text.includes('\0')) throw new Error('Binary preview unavailable. Use Download.');
          if (status.dataset.fileId !== request || !$('#image-preview').open) return;
          const content = $('#file-preview-text');
          if (/\.(md|markdown)$/i.test(file.name)) content.append(richText(text,{cards:false}));
          else { const pre = document.createElement('pre'); pre.textContent = text; content.append(pre); }
          content.hidden = false; status.textContent = '';
        } catch (error) {
          if (status.dataset.fileId === request) status.textContent = error.message;
        }
      })();
    } else {
      $('#image-preview-status').dataset.fileId = file.id;
      $('#image-preview-image').src = workspaceUrl(`/api/files/${encodeURIComponent(file.id)}/preview`);
    }
    return;
  }
  if (target.dataset.mentionCommand) { navigate(workspace.skills.some(s=>s.command===target.dataset.mentionCommand) ? 'skills' : 'workflows');return; }
  if (target.dataset.agentAction) {
    if (busy || switching) return;
    const id = target.dataset.agentId, action = target.dataset.agentAction, agent = workspace.agents.find(a=>a.id===id);
    target.closest('details').open = false;
    if(action==='minimize'){void switchAgent(null,{updateHistory:false}).then(completed=>{if(completed!==false)openDestination('agents',{restoring:true});});return;}
    if(action==='restore'){void switchAgent(id,{updateHistory:false}).then(completed=>{if(completed!==false)openAgentHistory(id);});return;}
    if (action === 'delete') {
      if (confirm(`Delete ${agent.customization?.name || defaults.name}? Its routines will be removed. Chat history and files stay saved.`)) void perform(async () => {
        await api(`/api/agents/${id}`,{},'DELETE');
        drafts.delete(draftKey(null,id));agentViews.delete(id); closedAgents.delete(id); delete bubblePositions[id];
        sessionStorage.setItem(storageKey('odwyn-drafts'),JSON.stringify([...drafts])); localStorage.setItem(storageKey('odwyn-closed-agents'),JSON.stringify([...closedAgents])); localStorage.setItem(storageKey('odwyn-bubble-positions'),JSON.stringify(bubblePositions));
        await refresh(); localStorage.setItem(storageKey('odwyn-agent'),agentId || 'minimized');
        toast('Agent deleted. Chat history and files kept.');
      });
    } else void switchAgent(id).then(completed => { if(completed===false)return; setNavigation(false); if (action === 'customize') openCustomization(); else openAgentProvider(); });
    return;
  }
  if(target.dataset.loadConversations){
    target.disabled=true;target.textContent='Loading conversations…';
    void api('/api/conversations?'+new URLSearchParams({before:target.dataset.loadConversations,...historyAgentId?{agentId:historyAgentId}:{}}),undefined,'GET').then(page=>{
      for(const row of page.conversations)if(!workspace.conversations.some(existing=>existing.id===row.id))workspace.conversations.push(row);
      if(!target.isConnected)return;
      const previous=$('#history').querySelector('[data-history-period]:last-of-type')?.dataset.historyPeriod;
      const loaded=new Set([...$('#history').querySelectorAll('[data-conversation]')].map(row=>row.dataset.conversation));
      target.insertAdjacentHTML('beforebegin',groupedHistory(page.conversations.filter(row=>!loaded.has(row.id)),conversationId,previous));
      if(page.nextCursor){target.dataset.loadConversations=page.nextCursor;target.disabled=false;target.textContent='Load more conversations';}else target.remove();
    }).catch(error=>{target.disabled=false;target.textContent='Load more conversations';handleError(error);});return;
  }
  if(target.dataset.retryDelivery){if(pendingSend?.id===target.dataset.retryDelivery&&!busy)void deliverMessage(pendingSend);return;}
  if(target.hasAttribute('data-load-messages')){
    if(target.disabled||loadingMessages.has(conversationId))return;target.disabled=true;target.textContent='Loading earlier messages…';
    const conversation=workspace.conversations.find(row=>row.id===conversationId);loadingMessages.add(conversation.id);
    void api(`/api/conversations/${encodeURIComponent(conversation.id)}/messages?before=${encodeURIComponent(conversation.messagesCursor)}`,undefined,'GET').then(page=>{
      const current=workspace.conversations.find(row=>row.id===conversation.id);if(!current)return;const known=new Set(current.messages.map(message=>message.id));current.messages=[...page.messages.filter(message=>!known.has(message.id)),...current.messages];current.messagesCursor=page.nextCursor;loadingMessages.delete(conversation.id);for(const collection of ['jobs','files']){const known=new Set(workspace[collection].map(row=>row.id));workspace[collection].push(...(page[collection]||[]).filter(row=>!known.has(row.id)));}selectState();signature='';render();
    }).catch(error=>{handleError(error);}).finally(()=>{loadingMessages.delete(conversation.id);const button=$('[data-load-messages]');if(button&&conversationId===conversation.id){button.disabled=false;button.textContent='Load earlier messages';}});return;
  }
  if (target.hasAttribute('data-mascot-toggle')) {
    document.body.classList.toggle('mascot-paused');saveDraft();render();return;
  }
  if (target.hasAttribute('data-look-open')) { $('#chat-character').click(); return; }
  if (target.hasAttribute('data-open-agent-history')) { openAgentHistory(agentId); return; }
  if (target.hasAttribute('data-show-activity')) { setBrowserVisible(true,{activity:true}); $('#activity-tab').click(); $('#activity-tab').focus(); return; }
  if (target.dataset.roomAgent) { $('#room-header').close(); const room = currentRoom(); void switchAgent(target.dataset.roomAgent,{sharedChat:room.id,keepDraft:true}).then(completed=>{if(completed!==false)openAgentProvider();}); return; }
  if (target.dataset.selectAgent) { openAgentHistory(target.dataset.selectAgent); return; }
  if (target.dataset.closeAgent) { closeAgent(target.dataset.closeAgent); return; }
  if (target.dataset.agent) {
    if (busy || switching) return;
    if (target.matches('.roster-item')) openAgentHistory(target.dataset.agent);
    else void switchAgent(target.dataset.agent).then(completed=>{if(completed!==false)navigate('chat',conversationId);});
    return;
  }
  if (target.hasAttribute('data-open-agents')) { $('#agents-open').click(); return; }
  if (target.hasAttribute('data-home-search')) { $('#search-open').click(); return; }
  if (target.dataset.shortcut) { navigate(target.dataset.shortcut); return; }
  if (target.dataset.view) { event.preventDefault(); navigate(target.dataset.view); }
  if (target.dataset.conversation) { $('#search-dialog').close(); navigate('chat',target.dataset.conversation); }
  if (target.hasAttribute('data-new-chat')) {
    const id = $('#search-dialog').open && historyAgentId;
    if(id && id!==agentId && location.hash.startsWith('#conversations'))history.pushState(null,'','#chat');
    setNavigation(false);
    if (id && id !== agentId) void switchAgent(id,{updateHistory:false}).then(completed=>{if(completed!==false)navigate();});
    else navigate();
  }
  if (target.dataset.prompt) { $('#prompt').value = target.dataset.prompt; $('#prompt').focus(); $('#prompt').dispatchEvent(new Event('input')); }
  if(target.hasAttribute('data-inbox-open')){
    $('#inbox-filter').value='';
    $('#inbox-agent').innerHTML='<option value="">All agents</option>'+workspace.agents.map(a=>`<option value="${esc(a.id)}">${esc(a.customization?.name||defaults.name)}</option>`).join('');
    $('#inbox').showModal();void showInbox();return;
  }
  if(target.hasAttribute('data-propose-review'))openSchedule(null,{...workspace.briefing.suggestion,collaboratorIds:[],title:'Recurring review'});
  if(target.hasAttribute('data-skip-review'))void perform(()=>api('/api/team',{action:'skipReview',id:workspace.briefing.suggestion.id}));
  if(target.dataset.revokeReply)void perform(()=>api('/api/team',{action:'revokeReply',id:target.dataset.revokeReply}));
  if(target.dataset.snooze){
    void perform(async()=>{await api('/api/team',{action:'snooze',id:target.dataset.snooze});await showInbox(inboxPage);});
    return;
  }
  if(target.dataset.inboxRead){
    void changeInbox([target.dataset.inboxRead],target.dataset.read==='true');
    return;
  }
  if(target.dataset.inboxChat){
    $('#inbox').close();
    void perform(()=>api('/api/team',{action:'inbox',jobId:target.dataset.item,read:true}));
    navigate('chat',target.dataset.inboxChat);return;
  }
  if(target.dataset.briefChat){navigate('chat',target.dataset.briefChat);return;}
  if(target.dataset.feedback){
    const job=workspace.jobs.find(j=>j.id===target.dataset.feedback)||workspace.briefing?.results.find(j=>j.id===target.dataset.feedback);
    if(!job)return;
    $('#feedback-form').dataset.job=job.id;
    $('#feedback-note').value='';
    $('#feedback-useful').disabled=!!job.useful;
    $('#routine-only').checked=workspace.schedules.some(s=>s.id===job.scheduleId && s.agentId===job.agentId);
    $('#feedback-scope').hidden=!$('#routine-only').checked;
    $('#feedback-dialog').showModal();
  }
  if(target.dataset.finishCommitment){
    void perform(()=>api('/api/team',{action:'finishCommitment',id:target.dataset.finishCommitment}));
    return;
  }
  if(target.dataset.decision&&!target.dataset.job){
    const {decision:action,lesson:id,status}=target.dataset;
    void perform(async()=>{
      await api('/api/team',{action,id,status,through:workspace.briefing?.through});
      if($('#inbox').open)await showInbox(inboxPage);
    });
    return;
  }
  if (target.hasAttribute('data-responsibility')) openSchedule(null,{agentId:target.dataset.agentId||agentId,collaboratorIds:[],prompt:target.hasAttribute('data-chat-task')?$('#prompt').value.trim():''});
  if (target.hasAttribute('data-schedule-open')) openSchedule();
  if (target.hasAttribute('data-upload')) $('#file-input').click();
  if (target.dataset.filter) { filter = target.dataset.filter; signature = ''; render(); }
  if(target.dataset.quote){
    const message=state.conversations.find(c=>c.id===conversationId)?.messages.find(m=>m.id===target.dataset.quote);
    if(message){
      const selectedText=selectedMessageQuote?.messageId===message.id ? selectedMessageQuote.text : undefined;
      quoteDrafts.set(conversationId,{messageId:message.id,role:message.role,text:selectedText ?? (message.text || '[Attachment]'),...(selectedText ? {selectedText}:{}),author:target.closest('.message').querySelector('.message-meta strong').textContent});
      window.getSelection()?.removeAllRanges();renderQuotePreview();$('#prompt').focus();saveDraft();
    }
    return;
  }
  if(target.id==='clear-message-quote'){quoteDrafts.delete(conversationId);renderQuotePreview();$('#prompt').focus();saveDraft();return;}
  if (target.dataset.cancel) void perform(() => api(`/api/jobs/${target.dataset.cancel}/cancel`,{}));
  if (target.dataset.stopRoom) void perform(() => api(`/api/rooms/${target.dataset.stopRoom}/cancel`,{}));
  if (target.dataset.retry) void perform(() => api(`/api/jobs/${target.dataset.retry}/retry`,{}));
  if (target.dataset.decision) void perform(() => api(`/api/jobs/${target.dataset.job}/answer`,{ requestId:target.dataset.request, decision:target.dataset.decision }));
  if (target.dataset.scheduleEdit) openSchedule(target.dataset.scheduleEdit);
  if (target.dataset.scheduleToggle) { const s = state.schedules.find(s => s.id === target.dataset.scheduleToggle); void perform(() => api(`/api/schedules/${s.id}`,{ enabled:!s.enabled },'PATCH')); }
  if (target.dataset.scheduleDelete) {
    const id=target.dataset.scheduleDelete;
    const schedule=workspace.schedules.find(s=>s.id===id);
    const what=schedule?.collaboratorIds?'responsibility'+(schedule.commitments?.some(c=>!c.done)?' and its open commitments':''):'routine';
    if (confirm(`Delete this ${what}? Past results stay saved.`)) void perform(async()=>{
      await api(`/api/schedules/${id}`,{},'DELETE');
      if ($('#schedule-form').dataset.scheduleId===id) $('#schedule-dialog').close();
    });
  }
  if (target.dataset.copy) { const message = state.conversations.flatMap(c => c.messages).find(m => m.id === target.dataset.copy); void navigator.clipboard.writeText(message.text).then(() => toast('Copied.')).catch(handleError); }
  if (target.dataset.removeAttachment) { attachments = attachments.filter(f => f.id !== target.dataset.removeAttachment); target.closest('.attachment-chip').remove(); updateComposerSend(); }
});
document.addEventListener('submit', async event => {
  const form = event.target.closest('[data-answer-job]'); if (!form) return;
  event.preventDefault();
  if (busy || pendingSend) return;
  const job = workspace.jobs.find(job=>job.id===form.dataset.answerJob);
  if (job?.pending?.id !== form.dataset.request) return;
  const data = new FormData(form), answer = data.get('answer'), selected = data.getAll('selected');
  const card = form.closest('.approval-card'), question = workspace.conversations.find(c=>c.id===job.conversationId)?.messages.find(m=>m.id===form.dataset.request);
  const author = workspace.agents.find(a=>a.id===job.agentId)?.customization?.name || defaults.name;
  pendingSend = {id:crypto.randomUUID(),answerRequestId:form.dataset.request,job,conversationId:job.conversationId,agentId:job.agentId,text:answer || (selected.length ? 'Selected items confirmed.' : ''),attachments:[],at:new Date().toISOString(),replyTo:question ? {messageId:question.id,role:question.role,text:question.text,author} : null};
  busy = true; $('#composer').setAttribute('aria-busy','true'); $('#composer-status').textContent = 'Sending…';
  selectState(); signature = ''; render();
  $('#view').scrollTo({top:$('#view').scrollHeight,behavior:'instant'});
  let failed = false;
  try {
    await api(`/api/jobs/${job.id}/answer`,{requestId:form.dataset.request,answer,selected,remember:data.has('remember')});
    void refresh();
  } catch (error) { failed = true; pendingSend = null; selectState(); handleError(error); }
  finally {
    busy = false; $('#composer').setAttribute('aria-busy','false'); $('#composer-status').textContent = ''; render();
    const next = failed && $('#view').querySelector(`[data-request="${CSS.escape(form.dataset.request)}"]`);
    if (next) { next.replaceWith(card); form.querySelector('textarea').focus({preventScroll:true}); }
  }
});
document.addEventListener('result-response-sent',() => { signature='';void refresh(); });
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && $('#agents-dialog[open] .agent-menu[open]')) { const menu = $('#agents-dialog[open] .agent-menu[open]'); menu.open = false; menu.querySelector('summary').focus(); event.preventDefault(); return; }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); $('#search-open').click(); }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'n') { event.preventDefault(); navigate(); }
});

new ResizeObserver(() => {
  const feed = $('#view');
  if (view === 'chat' && conversationId && followingLatest) feed.scrollTo({top:feed.scrollHeight,behavior:'instant'});
}).observe($('#composer-area'));

if(window.visualViewport){
  const fitKeyboard=()=>{
    const viewport=window.visualViewport,typing=document.activeElement?.matches('#prompt,#view textarea,#view input');
    const keyboard=innerWidth<=760 && typing && viewport.scale===1 && innerHeight-viewport.height>100;
    if(keyboard){document.documentElement.style.setProperty('--chat-viewport-height',`${viewport.height}px`);document.documentElement.style.setProperty('--chat-viewport-top',`${viewport.offsetTop}px`);}
    else{document.documentElement.style.removeProperty('--chat-viewport-height');document.documentElement.style.removeProperty('--chat-viewport-top');}
  };
  visualViewport.addEventListener('resize',fitKeyboard);visualViewport.addEventListener('scroll',fitKeyboard);
  document.addEventListener('focusin',fitKeyboard);document.addEventListener('focusout',()=>requestAnimationFrame(fitKeyboard));
  fitKeyboard();
}

$('#view').innerHTML = '<div class="loading-state" role="status"><img src="/mark.svg" width="48" height="48" alt=""><p>Making room for your day…</p></div>';
setupRoomWork(()=>workspace,currentRoom,refresh,id=>navigate('chat',id));
setupWorkspaceHomes();
setupOddy(()=>({view,conversationId:conversationId||'',agentId:agentId||''}));
const initial=location.hash.slice(1).split('/');
if(routes.includes(initial[0])){view=initial[0];if(view==='chat')conversationId=initial[1]||null;}
await refresh();
if (state && agentId) { if(initial[0]==='chat'&&!initial[1]&&recoveredConversationId)conversationId=recoveredConversationId;restoreDraft(); signature = ''; render(); }
if(state&&Object.hasOwn(destinations,initial[0])){
  if(initial[0]==='conversations')historyAgentId=historyAgent(initial[1]);
  if(initial[0]==='settings')await openSettings(false,{restoring:true,section:initial[1]});
  else if(openDestination(initial[0],{restoring:true})&&initial[0]==='conversations')void search();
}

if (routes.includes(initial[0]) && (agentId || ['home','audit'].includes(initial[0]))) { view = initial[0]; conversationId = initial[0] === 'home' ? conversationId : initial[1] || (initial[0]==='chat'?recoveredConversationId:null) || null; if(recoveredConversationId && initial[0]==='chat' && !initial[1])history.replaceState(null,'',`#chat/${conversationId}`); signature = ''; render(); }
if (!initial[0] && state) { view = 'home'; signature = ''; render(); }
if (state && agentId && !state.customization) await openSettings(true);
else if (state && agentId && !workspace.globalProvider.configured) await openSettings();
if(state && new URLSearchParams(location.search).get('settings')==='provider'){
  await openSettings();document.querySelector('[data-settings-section="provider"]').click();
  if(new URLSearchParams(location.search).get('provider')==='oddy'){$('#settings-provider-target').value='oddy';void $('#settings-provider-target').onchange();}
}
const updates = new EventSource(workspaceUrl('/api/events'));
updates.addEventListener('accepted',event=>{
  const receipt=acceptStreamEvent(event);
  if(!receipt || pendingSend?.id!==receipt.requestId || pendingSend.accepted)return;
  acceptOutgoing(pendingSend,receipt.job);selectState();render();
  if(refreshing)refreshPending=true;else void refresh();
});
updates.addEventListener('chat',event=>{
  const change=acceptStreamEvent(event);if(!change)return;streamedMessages.set(change.message.id,change);
  if(!applyStreamedMessage(workspace,change)){
    if(refreshing)refreshPending=true;else void refresh();
  }else if(!document.hidden){selectState();render();}
});
updates.onmessage = event => {
  const value=acceptStreamEvent(event);if(!value)return;if(value.reset)loadedScope='';
  if (document.hidden) return;
  if (refreshing) refreshPending = true;
  else void refresh();
};
updates.onopen=()=>document.dispatchEvent(new CustomEvent('chat-connection',{detail:true}));
updates.onerror = () => { document.dispatchEvent(new CustomEvent('chat-connection',{detail:false})); $('#chat-state').textContent='Reconnecting';$('#connection-label').textContent = 'Reconnecting…'; $('.connection').classList.remove('connected'); };
document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
window.addEventListener('pagehide', event => { if (event.persisted) updates.close(); });
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });

setupConnections(()=>workspace,refresh);
setupWorkflows(()=>workspace,()=>agentId,async job=>{
  if(job.agentId&&job.agentId!==agentId&&await switchAgent(job.agentId)===false)return;
  navigate('chat',job.conversationId);
},refresh,()=>{signature='';render();});

setupAudit(()=>view);
