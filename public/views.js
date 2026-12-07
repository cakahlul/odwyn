import {renderRoomWork} from './room-work-ui.js';
import { workspaceUrl, $, esc, icon, mascot, badge, date, richText, activeStatuses } from './ui.js';
import { defaults, agentColor, resolveProfile, avatarSvg } from './profile.js';
import { roomCompletion } from './room-policy.js';

const suggestions = [
  ['globe','Research a topic','Find information and include sources.','Research the best places to visit in Yogyakarta for a relaxed weekend. Use the browser and include your sources.'],
  ['folder','Compare options','Compare prices, features, or availability.','Help me compare options for a new desk. Ask me about budget and size before browsing.'],
  ['clock','Monitor a website','Schedule a recurring check.','Help me set up a recurring check of my KPI dashboard. Ask for the website and schedule first.'],
];

export function recentConversations(state) {
  const activity = new Map(state.conversations.map(c => [c.id,c.messages.reduce((latest,m)=>Math.max(latest,Date.parse(m.at)),Date.parse(c.activityAt||c.createdAt))]));
  for (const job of state.jobs) {
    if (!activity.has(job.conversationId)) continue;
    for (const at of [job.createdAt,job.endedAt,job.events.at(-1)?.at]) if (at) activity.set(job.conversationId,Math.max(activity.get(job.conversationId),Date.parse(at)));
  }
  return state.conversations.map(c=>({...c,activityAt:new Date(activity.get(c.id)).toISOString()})).sort((a,b)=>b.activityAt.localeCompare(a.activityAt));
}

export function conversationHistory(state, agentId = null, query = '') {
  const term = query.trim().toLowerCase();
  return recentConversations(state).filter(c => (!agentId || c.kind !== 'room' && c.agentId === agentId) && (!term || c.title.toLowerCase().includes(term) || c.searchMatch===term || c.preview?.toLowerCase().includes(term) || c.messages.some(m=>m.text?.toLowerCase().includes(term))));
}

export function renderAgentRoster(state, selectedId = null) {
  const conversations = recentConversations(state);
  return state.agents.map(agent => {
    const profile = {...defaults,...agent.customization};
    const conversation = conversations.find(c=>c.kind !== 'room' && c.agentId === agent.id);
    const job = state.jobs.find(j=>j.agentId === agent.id && (activeStatuses.includes(j.status) || j.pending));
    const needs = !!job?.pending || ['waiting','takeover'].includes(job?.status);
    const status = needs ? 'Needs you' : job ? 'Working' : agent.runtime?.account ? 'Available' : 'Connect provider';
    const message = conversation?.messages.findLast(m=>m.text?.trim());
    const preview = job?.pending?.title || (job && job.events?.at(-1)?.detail) || message?.text || conversation?.preview || profile.specialization || 'Start a conversation';
    return `<button class="home-agent roster-item" data-agent="${esc(agent.id)}" data-status="${needs ? 'waiting' : job ? 'running' : 'idle'}" aria-label="${esc(profile.name)} conversations" title="${esc(profile.name)} conversations" aria-haspopup="dialog" aria-pressed="${agent.id === selectedId}"><span class="roster-avatar">${avatarSvg(profile,'home-agent-avatar')}</span><span class="roster-copy"><span class="roster-title"><strong>${esc(profile.name)}</strong><small class="home-agent-status">${status}</small></span><span class="roster-preview">${esc(preview.slice(0,140))}</span></span></button>`;
  }).join('');
}

export function renderHome(state, draft = {}) {
  const conversations = recentConversations(state).map(conversation=>({...conversation,job:state.jobs.find(job=>job.conversationId===conversation.id)}));
  const needs = conversations.filter(c=>c.job?.pending || ['waiting','takeover','failed','interrupted'].includes(c.job?.status));
  const working = conversations.filter(c=>activeStatuses.includes(c.job?.status) && !needs.includes(c));
  const results = conversations.filter(c=>c.job?.status==='completed' && (c.lastRole==='assistant' || c.messages.some(m=>m.role==='assistant') || c.job.files?.length)).slice(0,3);
  const featured = new Set([...needs,...working,...results].map(c=>c.id));
  const recent = conversations.filter(c=>!featured.has(c.id)).slice(0,4);
  const agents = renderAgentRoster(state);
  const rows = (items,action) => items.map(conversation=> {
    const job = conversation.job, agent = state.agents.find(a=>a.id===(job?.agentId || conversation.agentId));
    const detail = job?.pending?.title || job?.error || (activeStatuses.includes(job?.status) ? job.events?.at(-1)?.detail : '') || (conversation.kind === 'room' ? `${conversation.memberIds.length} agents in this room` : agent?.customization?.name || defaults.name);
    return `<button class="home-item" data-conversation="${esc(conversation.id)}"><span class="home-item-icon">${icon(conversation.kind === 'room' ? 'chat' : action==='Review' ? 'shield' : action==='Open result' ? 'check' : 'history')}</span><span class="home-item-copy"><strong>${esc(conversation.title)}</strong><small>${esc(detail)}</small><time datetime="${esc(conversation.activityAt)}">${esc(date(conversation.activityAt))}</time></span><span class="home-item-action">${action}</span>${icon('arrow-up-right')}</button>`;
  }).join('');
  const section = (title,items,action) => items.length ? `<section class="home-section" aria-label="${title}"><div class="home-section-heading"><h2>${title}</h2><span class="section-count" aria-label="${items.length} conversations">${items.length}</span></div>${rows(items,action)}</section>` : '';
  return `<div class="home"><header class="home-heading"><span class="eyebrow">WORKSPACE</span><h1>Conversations</h1><p>${needs.length ? 'Review what needs you, or start something new.' : working.length ? 'Your agents are working. Check in whenever you need.' : 'Your agents and latest work.'}</p></header><section class="home-team" aria-labelledby="home-team-title"><div class="home-section-heading"><h2 id="home-team-title">Messages</h2><span>Pick up a conversation</span></div><div class="home-agents">${agents}</div></section><div class="home-actions"><button class="primary-button" ${draft.hasDraft && draft.conversationId ? `data-conversation="${esc(draft.conversationId)}"` : 'data-new-chat'}>${draft.hasDraft ? 'Continue your draft' : 'Start a conversation'}${icon('arrow-up-right')}</button><button class="text-button" data-home-search>${icon('search')}Find a conversation</button></div>${section('Needs you',needs,'Review')}${section('In progress',working,'Continue')}${section('Recent results',results,'Open result')}${section('Recent conversations',recent,'Continue')}${!conversations.length ? `<section class="home-first-step"><span>${icon('chat')}</span><div><h2>Begin with what you need.</h2><p>Ask a question, share a file, or describe a task. You can choose an agent when you start.</p></div></section>` : ''}</div>`;
}

function roomReviewCard(state,room){
  if(!room.governance||!room.discussion)return '';
  const discussion=room.discussion,outcome=discussion.outcome,gate=roomCompletion(room);
  const name=id=>state.agents.find(agent=>agent.id===id)?.customization?.name||defaults.name;
  const status=discussion.status==='awaiting_owner' ? 'Awaiting your approval' : gate.pendingOutputIds.length||gate.pendingArtifactIds.length ? 'Deliverables pending review' : discussion.invalidatedReason ? 'Review invalidated · Configuration changed' : discussion.status==='completed' ? (room.governance.reviewerIds.length ? 'Required reviews passed' : 'Contributor consensus reached') : gate.changesRequested ? 'Changes requested' : gate.pendingReviewerIds.length && outcome ? 'Awaiting review' : gate.pendingAgentIds.length && outcome ? 'Awaiting contributor confirmation' : outcome ? 'Finishing review' : 'Work in progress';
  const reviews=room.governance.reviewerIds.map(id=>{
    const review=outcome?.reviews?.[id],current=!discussion.invalidatedReason && !!outcome && review?.proposalId===outcome.id;
    return `<li><strong>${esc(name(id))}</strong> · ${current ? review.decision==='approve' ? 'Approved this version' : 'Changes requested' : 'Review pending'}${current?`<p>${esc(review.summary)}</p>`:''}</li>`;
  }).join('');
  return `<details id="room-review-card" class="room-review-card room-review-disclosure" data-room-disclosure="review-${esc(room.id)}" aria-label="Room review gate"><summary><span id="room-review-status" role="status"><strong>${esc(status)}</strong></span><span class="disclosure-chevron">${icon('chevron')}</span></summary><div class="room-review-content">${discussion.invalidatedReason?`<p>${esc(discussion.invalidatedReason)}</p>`:''}${reviews?`<ul>${reviews}</ul>`:'<p>No designated reviewers. Contributors must confirm the result.</p>'}${gate.pendingAgentIds.length?`<p>Confirmation pending: ${esc(gate.pendingAgentIds.map(name).join(', '))}.</p>`:''}${outcome?`<details><summary>Proposed result and next plan</summary><pre>${esc(outcome.result)}\n\n${esc(outcome.nextPlan)}</pre></details>`:''}<p>Contributors confirm the result; designated reviewers approve this version.</p></div></details>`;
}

export function renderChat(state, conversationId) {
  const profile = resolveProfile(state.customization,state.appearance,state.owner);
  const conversation = state.conversations.find(c => c.id === conversationId);
  const jobs = state.jobs.filter(j => j.conversationId === conversationId);
  const roundJobs = conversation?.kind === 'room' && jobs[0]?.roomRoundId ? jobs.filter(j=>j.roomRoundId===jobs[0].roomRoundId) : jobs;
  const latest = roundJobs.find(j=>j.pendingSend) || roundJobs.find(j=>activeStatuses.includes(j.status) && j.status !== 'queued') || roundJobs.find(j=>j.status === 'queued') || (conversation?.kind === 'room' && roundJobs.find(j=>j.error)) || jobs[0];
  if(!conversation&&conversationId)return '<p class="loading-state" role="status">Loading conversation…</p>';
  if (!conversation) {
    const recent = recentConversations(state).slice(0,3);
    const rows = recent.length ? recent.map(c=> {
      const job = state.jobs.find(j=>j.conversationId === c.id);
      return `<button class="suggestion recent-conversation" data-conversation="${esc(c.id)}">${icon('chat')}<span class="suggestion-copy"><strong>${esc(c.title)}</strong><small><time datetime="${esc(c.activityAt)}">${esc(date(c.activityAt))}</time></small></span>${job ? badge(job.status) : ''}<span class="suggestion-arrow">${icon('arrow-up-right')}</span></button>`;
    }).join('') : suggestions.map(([symbol,title,description,prompt])=>`<button class="suggestion" data-prompt="${esc(prompt)}">${icon(symbol)}<span class="suggestion-copy"><strong>${title}</strong><small>${description}</small></span><span class="suggestion-arrow">${icon('arrow-up-right')}</span></button>`).join('');
    const paused = document.body.classList.contains('mascot-paused') || profile.character&&profile.character!=='legacy'&&!$('#character-live').checked;
    return `<div class="welcome"><div class="welcome-title"><div><span class="welcome-kicker">${esc(profile.name)}</span><h1 aria-label="Message ${esc(profile.name)}">What’s on your mind?</h1><p>${esc(profile.specialization || 'A question, a plan, or something to get done.')}</p></div><button type="button" class="mascot-stage" data-mascot-toggle aria-label="Animate agent avatar" aria-pressed="${!paused}" title="${paused ? 'Resume' : 'Pause'} avatar animation">${state.customization ? avatarSvg(profile,'mascot') : mascot}<i class="mascot-spark spark-one" aria-hidden="true"></i><i class="mascot-spark spark-two" aria-hidden="true"></i><i class="mascot-spark spark-three" aria-hidden="true"></i></button></div><section class="suggestions" aria-label="${recent.length ? 'Recent conversations' : 'Example tasks'}"><h2 class="suggestions-heading">${recent.length ? 'Recent conversations' : 'Example tasks'}</h2>${rows}</section></div>`;
  }
  if(conversation.messagesLoaded===false&&conversation.messageCount)return '<p class="loading-state" role="status">Loading conversation…</p>';
  if (conversation.kind === 'room' && !conversation.messages.length) return '<div class="room-welcome"><span class="eyebrow">Your room</span><h2>Start the conversation</h2><p>Send a message to everyone, or @mention an agent to bring them in.</p></div>'+renderRoomWork(state,conversation);
  const browsing = jobs.find(job => job.id === state.runtime.activeJobId && (job.browserUsed || job.events.some(event=>/^(Reading page|navigate|click|fill|type|press|scroll|select|tab|new tab|back|screenshot|save screenshot|wait|upload|dialog)$/.test(event.label))));
  const waiting = jobs.filter(job => job.pending);
  const workingAgent = state.agents.find(a => a.id === latest?.agentId);
  const workingProfile = workingAgent?.customization || profile;
  const activity = latest?.activeTool === 'odwyn_browser' ? latest.activity : ({
    odwyn_terminal:'running a command',odwyn_knowledge:'reading knowledge',odwyn_search:'searching chat history',
    odwyn_connection:'using a connection',odwyn_send_file:'attaching a file',odwyn_remember:'saving a preference',
    odwyn_schedule:'scheduling',odwyn_artifact_write:'writing a draft',odwyn_artifact_review:'reviewing a draft',
    odwyn_room_review:'reviewing',odwyn_room_read:'reading room information',odwyn_room_done:'checking the result',
  })[latest?.activeTool] || latest?.activity || 'working';
  const activityDetail = !latest?.activeTool && ({thinking:'Waiting for the next response…',typing:'Reply arriving live…',planning:'Preparing the next steps…',searching:'Searching for information…'})[latest?.activity];
  const pausedForBrowser = state.runtime.takeover && latest && ['queued','takeover'].includes(latest.status);
  return `<div class="conversation" data-conversation-id="${esc(conversation.id)}"><div class="conversation-start"><time datetime="${esc(conversation.createdAt)}">${esc(date(conversation.createdAt))}</time></div>${conversation.messagesCursor?'<button type="button" class="secondary-button" data-load-messages>Load earlier messages</button>':''}<div class="messages" id="messages"></div>${conversation.discussion ? `<p id="room-discussion-status" class="field-hint" role="status">${esc({active:`Working toward your goal · Round ${conversation.discussion.round}`,completed:conversation.governance?.reviewerIds.length ? 'Goal complete · Required reviews passed' : 'Goal complete · Shared result agreed',stopped:'Discussion stopped',paused:'Discussion paused · Review progress and send a message to continue',awaiting_owner:'Reviews passed · Awaiting your approval',changes_requested:'Changes requested · Send direction to continue'}[conversation.discussion.status] || '')}</p>` : ''}${roomReviewCard(state,conversation)}${renderRoomWork(state,conversation)}${browsing ? `<details class="conversation-browser" id="conversation-browser" data-job="${esc(browsing.id)}"><summary>${icon('globe')}<strong>Live browser</strong><span class="preview-minimize">Minimize</span><span class="preview-expand">Show browser</span></summary><div class="conversation-browser-content"><div id="conversation-browser-url" class="conversation-browser-url"></div><img id="conversation-browser-image" width="1280" height="800" alt="Live view of the page the assistant is browsing" draggable="false" hidden><p id="conversation-browser-status" role="status">Opening browser…</p><div class="conversation-browser-footer"><span>What ${esc(state.runtime.activeAgentName || profile.name)} sees · updates live</span><button type="button" class="text-button" data-browser-controls>Browser controls${icon('arrow-up-right')}</button></div></div></details><button type="button" class="browser-preview-bubble" data-restore-browser aria-label="Show live browser" hidden>${icon('globe')}<span>Live browser</span>${icon('arrow-up-right')}</button>` : ''}${waiting.map(pendingCard).join('')}${latest && !latest.optimistic && activeStatuses.includes(latest.status) ? `<div class="working-row" data-job="${esc(latest.id)}"><span class="working-portrait">${avatarSvg(workingProfile,"working-avatar")}</span><span><strong role="status" aria-live="polite">${esc(workingProfile.name)}${['running','queued'].includes(latest.status) ? ` is ${latest.status==='queued'?'getting ready':esc(activity)}<span class="typing-dots" aria-label="…"><i></i><i></i><i></i></span>` : ''}</strong>${latest.optimistic ? '<small>Sending…</small>' : `${latest.status === 'running' ? '' : badge(latest.status)}<small>${esc(pausedForBrowser ? 'Paused while you control the browser. Click Hand back in the browser panel to continue.' : activityDetail || (latest.events.at(-1)?.detail||'').slice(0,140) || (latest.status === 'queued' && !workingAgent?.runtime.account ? 'Connect the AI provider in Settings or Customize agent to begin.' : 'Working through your request.'))}</small>`}</span>${latest.optimistic ? '' : `<button type="button" class="text-button" data-show-activity>View progress</button><button class="text-button" ${conversation.kind === 'room' ? `data-stop-room="${esc(conversation.id)}"` : `data-cancel="${esc(latest.id)}"`}>${conversation.kind === 'room' ? 'Stop discussion' : 'Stop'}</button>`}</div>` : ''}${latest?.error ? `<div class="task-error"><strong>${esc(badgeText(latest.status))}</strong><p>${esc(latest.error)}</p><button class="secondary-button" data-retry="${esc(latest.id)}">Review & resume${icon('play')}</button></div>` : ''}${renderAttachments(state,jobs.filter(job=>!conversation.messages.some(m=>m.role==='assistant' && !m.roomReport && m.jobId===job.id)).flatMap(job=>job.files))}</div>`;
}

function badgeText(status) { return status === 'interrupted' ? 'Paused after an interruption' : 'This needs a little attention'; }

function pendingCard(job,index=0) {
  const answerId=index ? `owner-answer-${job.id}` : 'owner-answer';
  const pending = job.pending;
  return `<section class="approval-card" data-request="${esc(pending.id)}" aria-label="Pending owner input"><div class="approval-heading"><span class="approval-icon">${icon(pending.type === 'question' ? 'chat' : 'shield')}</span><span class="eyebrow">OVER TO YOU</span></div><h2>${esc(pending.title)}</h2><p>${esc(pending.detail)}</p>${pending.url ? `<div class="approval-target">${icon('globe')}<span>${esc(pending.url)}</span></div>` : ''}${pending.target ? `<p class="approval-preview">Target: <strong>${esc(pending.target)}</strong>${pending.preview ? `<br>${pending.type === 'terminal' ? `Command: <code>${esc(pending.preview)}</code>` : `Text: ${esc(pending.preview)}`}` : ''}</p>` : ''}${pending.type === 'question' ? `<form class="answer-form" data-answer-job="${esc(job.id)}" data-request="${esc(pending.id)}">${pending.options ? `<fieldset class="workflow-review-options"><legend>Select items to approve</legend>${pending.options.map(o=>`<label><input type="checkbox" name="selected" value="${esc(o.id)}"><span>${esc(o.label)}</span></label>`).join('')}</fieldset>` : ''}<label class="sr-only" for="${esc(answerId)}">Your answer</label><textarea id="${esc(answerId)}" name="answer" ${pending.options ? '':'required'} rows="2" maxlength="8000" placeholder="${pending.options ? 'Add edits or instructions for the selected items…':'Add the missing detail, or take browser control…'}"></textarea><button class="primary-button">Continue${icon('arrow-up')}</button></form>` : `<div class="approval-actions"><button class="primary-button" data-decision="allow" data-job="${esc(job.id)}" data-request="${esc(pending.id)}">Allow action${icon('check')}</button><button class="secondary-button" data-decision="deny" data-job="${esc(job.id)}" data-request="${esc(pending.id)}">Decline</button>${!['payment','credential'].includes(pending.risk) ? `<button class="text-button" data-decision="allow-run" data-job="${esc(job.id)}" data-request="${esc(pending.id)}">Always approve · except payments</button>` : ''}</div>`}</section>`;
}

export function quoteMarkup(quote) {
  return `<blockquote class="message-quote"><strong>${esc(quote.author)}</strong><p>${esc(quote.text)}</p></blockquote>`;
}

// Patch chat nodes in place so unrelated updates leave selection and form state intact.
export function patchChatNode(current, next) {
  if (current.nodeType !== next.nodeType || current.nodeName !== next.nodeName) { current.replaceWith(next); return next; }
  if (current.nodeType === Node.TEXT_NODE) {
    if(current.data!==next.data){
      const before=current.data,after=next.data;let start=0,oldEnd=before.length,newEnd=after.length;
      while(start<oldEnd && start<newEnd && before[start]===after[start])start++;
      while(oldEnd>start && newEnd>start && before[oldEnd-1]===after[newEnd-1]){oldEnd--;newEnd--;}
      current.replaceData(start,oldEnd-start,after.slice(start,newEnd));
    }
    return current;
  }
  if (current.nodeType !== Node.ELEMENT_NODE) return current;
  if(current.matches('.working-portrait') && current.firstElementChild?.dataset.look===next.firstElementChild?.dataset.look)return current;
  if (current.id === 'messages' || current.matches('.conversation-browser-content')) return current;
  if (current.matches('svg[data-look]') && current.dataset.look === next.dataset.look) return current;
  // Rich blocks own copy handlers and asynchronous diagram rendering.
  if(current.matches('.copyable-block')){
    const source=node=>node.querySelector('pre,blockquote')?.outerHTML;
    if(current.className===next.className && source(current)===source(next))return current;
    current.replaceWith(next);return next;
  }
  for (const attr of [...current.attributes]) if (!next.hasAttribute(attr.name) && !(current.matches('details') && attr.name === 'open')) current.removeAttribute(attr.name);
  for (const attr of next.attributes) if (!(current.matches('details') && attr.name === 'open') && current.getAttribute(attr.name) !== attr.value) current.setAttribute(attr.name, attr.value);
  const key = node => node.nodeType === Node.ELEMENT_NODE ? node.dataset.messageId || node.id || node.dataset.request || node.dataset.roomDisclosure || (node.dataset.roomOwner ? `owner:${node.dataset.proposal}` : '') : '';
  const children = [...current.childNodes], keyed = new Map(children.filter(key).map(node => [key(node), node]));
  let cursor = current.firstChild;
  for (const child of [...next.childNodes]) {
    const match = key(child) ? keyed.get(key(child)) : cursor && !key(cursor) && cursor.nodeName === child.nodeName ? cursor : null;
    if (match) {
      if (match !== cursor) current.insertBefore(match, cursor);
      const patched=patchChatNode(match, child); cursor=patched.nextSibling;
    } else { current.insertBefore(child, cursor); }
  }
  while (cursor) { const next = cursor.nextSibling; cursor.remove(); cursor = next; }
  return current;
}

export function insertMessages(state, conversationId) {
  const container = $('#messages');
  if (!container) return;
  const conversation = state.conversations.find(c => c.id === conversationId);
  container.classList.toggle('room-messages',conversation?.kind === 'room');
  container.classList.toggle('private-messages',conversation?.kind !== 'room');
  const authors = new Set(), retained = new Set();
  const existing = new Map([...container.children].map(node=>[node.dataset.messageId,node]));
  const requests = new Map([...container.children].filter(node=>node.dataset.requestId).map(node=>[node.dataset.requestId,node]));
  let cursor = container.firstElementChild;
  const members = conversation?.kind === 'room' ? state.agents.filter(agent=>conversation.memberIds.includes(agent.id)) : state.agents;
  for (const message of conversation?.messages || []) {
    const files = message.role === 'user' ? message.attachments || [] : message.role === 'assistant' && !message.roomReport && conversation.messages.findLast(m=>m.role==='assistant' && !m.roomReport && m.jobId===message.jobId) === message ? state.jobs.find(j=>j.id===message.jobId)?.files || [] : [];
    if (!message.text?.trim() && !files.some(id=>state.files?.some(file=>file.id===id))) continue;
    const author = message.agentId || state.jobs.find(j => j.id === message.jobId)?.agentId || conversation.agentId || state.agentId;
    if (message.role === 'assistant') authors.add(author);
    const profile = {...defaults,...(state.agents.find(a => a.id === author)?.customization || message.agentProfile || state.customization)};
    const ownerName = state.owner?.ownerName ?? profile.ownerName;
    const sourceJob=state.jobs.find(j=>j.id===message.jobId),step=sourceJob?.workflowStep;
    const response=message.role==='assistant' && step?.responsePrompt && conversation.messages.findLast(m=>m.jobId===message.jobId && m.role==='assistant')===message ? {jobId:sourceJob.id,messageId:message.id,items:step.responseItems,label:step.responseLabel,title:step.name,sent:!!message.responseJobId,selected:message.responseSelected,notes:message.responseNotes,disabled:sourceJob.status!=='completed' || state.workflowRuns?.find(run=>run.id===sourceJob.workflowRunId)?.status!=='completed' || state.jobs.some(j=>j.conversationId===conversationId && activeStatuses.includes(j.status))} : null;
    const previous = existing.get(message.id) || requests.get(message.requestId);
    const rowSignature = JSON.stringify([message,profile,ownerName,files,response,sourceJob?.pendingSend,state.files?.filter(file=>files.includes(file.id)),state.skills,state.workflows?.map(workflow=>workflow.command),members.map(agent=>[agent.id,agent.customization])]);
    if (previous?.chatSignature === rowSignature) {
      retained.add(previous); if (previous !== cursor) container.insertBefore(previous,cursor); cursor=previous.nextElementSibling; continue;
    }
    const article = document.createElement('article'); article.className = `message message-${message.role === 'user' ? 'user' : 'assistant'}`;
    article.dataset.messageId=message.id;
    if(message.requestId)article.dataset.requestId=message.requestId;
    article.style.setProperty('--agent-color',agentColor(profile));
    const name = message.role === 'assistant' ? profile.name : ownerName || 'You';
    article.setAttribute('aria-label',`Message from ${name}`);
    article.innerHTML = `${message.role === 'assistant' ? avatarSvg(profile,'message-avatar') : `<span class="message-owner" aria-hidden="true">${esc(Array.from(ownerName || 'You')[0].toUpperCase())}</span>`}<div class="message-bubble"><div class="message-meta"><strong>${esc(name)}</strong></div></div>`;
    const bubble = article.querySelector('.message-bubble'), content = richText(message.text, {cards:message.role === 'assistant',response});
    colorMentions(content,members,[...(state.skills || []),...(state.workflows || [])]);
    if(message.replyTo)bubble.insertAdjacentHTML('beforeend',quoteMarkup(message.replyTo));
    bubble.append(content);
    if (files.length) {
      bubble.insertAdjacentHTML('beforeend',renderAttachments(state,files));
      article.querySelectorAll('.answer-file img').forEach(img=>img.addEventListener('error',()=>{ img.parentElement.hidden=true; },{once:true}));
    }
    const actionsId='message-actions-'+message.id;
    bubble.insertAdjacentHTML('beforeend',`<div class="message-footer"><time datetime="${esc(message.at)}">${esc(new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'}).format(new Date(message.at)))}</time><button type="button" class="icon-button message-actions-open" data-message-actions popovertarget="${esc(actionsId)}" aria-label="Message actions" title="Reply or copy">${icon('more')}</button><div id="${esc(actionsId)}" class="message-action-menu" popover="auto"><button type="button" class="quote-message" ${sourceJob?.pendingSend?'disabled':''} data-quote="${esc(message.id)}" popovertarget="${esc(actionsId)}" popovertargetaction="hide" aria-label="Reply to message">${icon('chat')}<span>Reply</span></button><button type="button" class="copy-message" data-copy="${esc(message.id)}" popovertarget="${esc(actionsId)}" popovertargetaction="hide" aria-label="Copy message">${icon('copy')}<span>Copy</span></button></div></div>`);
    if(message.delivery)bubble.insertAdjacentHTML('beforeend',`<div class="message-delivery" role="status">${esc(message.delivery)} ${message.delivery==='Delivery uncertain'?`<button type="button" class="text-button" data-retry-delivery="${esc(message.requestId)}">Retry</button>`:'<span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span>'}</div>`);
    const row = previous || article;
    if(previous)patchChatNode(previous,article);
    row.chatSignature=rowSignature; retained.add(row);
    if(row!==cursor)container.insertBefore(row,cursor);
    cursor=row.nextElementSibling;
  }
  for(const node of [...container.children])if(!retained.has(node))node.remove();
  container.classList.toggle('multiple-senders',authors.size > 1);
}

export function colorMentions(content, members = [], skills = [], literal = false) {
  const names = new Map();
  const commands = new Set(skills.map(skill=>skill.command));
  for (const agent of members) { const name = (agent.customization?.name || defaults.name).toLowerCase(); names.set(name,names.has(name) ? null : agent); }
  const walker = document.createTreeWalker(content,NodeFilter.SHOW_TEXT), nodes = [];
  while (walker.nextNode()) if (!walker.currentNode.parentElement.closest('a,code,pre,button')) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const fragment = document.createDocumentFragment(); let end = 0;
    for (const match of node.textContent.matchAll(/(^|\s)(?:@("(?:\\.|[^"\\\n])*"|[\p{L}\p{N}_-]+)|([/$])([a-z][a-z0-9_-]*)(?![\p{L}\p{N}_/-]))/gu)) {
      let name = match[2];
      const skill = !name && commands.has(match[4]);
      if (!name && !skill) continue;
      if (name?.startsWith('"')) { try { name = JSON.parse(name); } catch { continue; } }
      const agent = names.get(name?.toLowerCase()); if (!skill && !agent) continue;
      const start = match.index + match[1].length;
      fragment.append(node.textContent.slice(end,start));
      const mention = document.createElement(literal ? 'span' : 'button'); mention.className = skill ? 'skill-mention' : 'agent-mention';
      if (!literal) mention.type = 'button';
      mention.dataset.mentionLink = '';
      if (skill) mention.dataset.mentionCommand=match[4];
      else mention.dataset.agent=agent.id;
      if (literal) {mention.dataset.start=String(start);mention.dataset.end=String(match.index+match[0].length);}
      mention.title=skill ? `Open /${match[4]}` : `Open ${name}`;
      mention.textContent = literal || skill ? match[0].slice(match[1].length) : `@${name}`;
      if (agent) mention.style.setProperty('--agent-color',agentColor(agent.customization));
      fragment.append(mention); end = match.index + match[0].length;
    }
    if (end) { fragment.append(node.textContent.slice(end)); node.replaceWith(fragment); }
  }
}

function renderAttachments(state, ids) {
  const files = [...new Set(ids)].map(id=>state.files.find(file=>file.id===id)).filter(Boolean);
  if (!files.length) return '';
  return `<div class="result-files" aria-label="Attached files">${files.map(file=> {
    const image = file.mimeType ? file.mimeType.startsWith('image/') : file.kind === 'screenshot' || /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(file.name);
    return `<div class="answer-file">${image ? `<a href="${esc(workspaceUrl(`/api/files/${file.id}/preview`))}" data-preview-file="${esc(file.id)}" aria-label="Preview ${esc(file.name)}"><img src="${esc(workspaceUrl(`/api/files/${file.id}/preview`))}" alt="Preview of ${esc(file.name)}" loading="lazy"></a>` : ''}${file.kind === 'upload' ? `<span class="file-chip">${icon('paperclip')}<span>${esc(file.name)}</span></span>` : `<a href="${esc(workspaceUrl(`/api/files/${file.id}`))}" class="file-chip" download="${esc(file.name)}">${icon('download')}<span>${esc(file.name)}</span></a>`}</div>`;
  }).join('')}</div>`;
}

export function renderRuns(state, filter, scheduled = false) {
  if (scheduled) state={...state,jobs:state.jobs.filter(j=>j.scheduleId && (state.schedules.some(s=>s.id===j.scheduleId) || j.agentId===state.agentId))};
  const jobs = filter === 'active' ? state.jobs.filter(j => activeStatuses.includes(j.status)) : state.jobs;
  return `<section class="collection"><div class="collection-heading"><h1>${scheduled ? 'Scheduled results' : 'Task runs'}</h1><p>${scheduled ? 'Past runs from recurring and one-time scheduled tasks. Open a run to see its result.' : 'Track progress, review results, or resume interrupted work.'}</p></div><div class="collection-toolbar"><div class="segmented"><button data-filter="all" class="${filter === 'all' ? 'selected' : ''}">All runs <span>${state.jobs.length}</span></button><button data-filter="active" class="${filter === 'active' ? 'selected' : ''}">In motion <span>${state.jobs.filter(j => activeStatuses.includes(j.status)).length}</span></button></div></div>${jobs.length ? `<div class="run-list">${jobs.map(job => `<article class="run-row"><span class="run-symbol">${icon(job.scheduleId ? 'clock' : 'chat')}</span><div class="run-copy"><button data-conversation="${esc(job.conversationId)}" class="run-title">${esc(job.prompt.slice(0,140))}</button><small>${esc(date(job.createdAt))} · ${job.toolCount} browser/tool steps</small>${job.error ? `<p class="run-error">${esc(job.error)}</p>` : ''}</div>${badge(job.status)}<button class="icon-button" data-conversation="${esc(job.conversationId)}" aria-label="Open task conversation">${icon('arrow-up-right')}</button></article>`).join('')}</div>` : empty('activity', filter === 'active' ? 'No active tasks' : scheduled ? 'No scheduled runs yet' : 'No task runs yet', scheduled ? 'Results appear here after a routine runs.' : 'Send a message to start a task.', scheduled ? '' : 'Start a conversation', scheduled ? 'data-schedule-open' : 'data-new-chat') }</section>`;
}

export function renderRoutines(state, filter = 'all') {
  return `<section class="collection"><div class="collection-heading"><h1>Routines</h1><p>Scheduled tasks and recurring checks.</p></div><div class="collection-toolbar"><span>${state.schedules.filter(s => s.enabled).length} active routines</span><button class="primary-button" data-schedule-open>New routine ${icon('clock')}</button></div>${state.schedules.length ? `<div class="routine-list">${state.schedules.map(schedule => `<article class="routine-row"><span class="routine-symbol">${icon('clock')}</span><div><span class="routine-frequency">${schedule.intervalMinutes === 1440 ? 'DAILY' : schedule.intervalMinutes === 10080 ? 'WEEKLY' : schedule.intervalMinutes === 60 ? 'HOURLY' : schedule.intervalMinutes ? `EVERY ${schedule.intervalMinutes} MINUTES` : 'ONE TIME'}</span><h2>${esc(schedule.prompt.slice(0,150))}</h2><p>${schedule.enabled ? `Next: ${esc(date(schedule.nextAt))}` : 'Paused'}${schedule.lastAt ? ` · Last: ${esc(date(schedule.lastAt))}` : ''}</p>${schedule.error ? `<p class="run-error">${esc(schedule.error)}</p>`:''}</div><button class="text-button" data-schedule-edit="${esc(schedule.id)}" aria-label="Edit routine">Edit</button><button class="icon-button" data-schedule-toggle="${esc(schedule.id)}" aria-label="${schedule.enabled ? 'Pause' : 'Enable'} routine">${icon(schedule.enabled ? 'pause' : 'play')}</button><button class="icon-button" data-schedule-delete="${esc(schedule.id)}" aria-label="Delete routine">${icon('trash')}</button></article>`).join('')}</div>` : empty('clock', 'No routines yet', 'A daily KPI check, a weekly shortlist, a reminder to follow up.', 'Create your first routine', 'data-schedule-open')}</section>` + renderRuns(state,filter,true);
}

export function renderFiles(state) {
  return `<section class="collection"><div class="collection-heading"><h1>Files & results</h1><p>Downloads, screenshots, and files you’ve shared.</p></div><div class="collection-toolbar"><span>${state.files.length} files</span><button class="primary-button" data-upload>Share a file ${icon('paperclip')}</button></div>${state.files.length ? `<div class="file-list">${[...state.files].reverse().map(file => `<div class="file-row"><span class="file-symbol">${icon(file.kind === 'screenshot' ? 'globe' : 'folder')}</span><span><strong>${esc(file.name)}</strong><small>${esc(file.kind)} · ${esc(date(file.createdAt))}</small></span><button type="button" class="text-button" data-preview-file="${esc(file.id)}" aria-label="View ${esc(file.name)}">View</button><a class="text-button" href="${esc(workspaceUrl(`/api/files/${file.id}`))}" download="${esc(file.name)}" aria-label="Download ${esc(file.name)}">${icon('download')}</a></div>`).join('')}</div>` : empty('folder', 'No files yet', 'Ask for a screenshot or download. Or share a file for a task.', 'Share a file', 'data-upload')}</section>`;
}

function empty(symbol, title, description, button, attribute) { return `<div class="collection-empty"><span class="empty-symbol">${icon(symbol)}</span><h2>${title}</h2><p>${description}</p>${button ? `<button class="secondary-button" ${attribute}>${button}${icon('arrow-up-right')}</button>` : ''}</div>`; }

export function renderActivity(state, conversationId) {
  const jobs = state.jobs.filter(job => job.conversationId === conversationId);
  $('#activity-count').textContent = jobs.reduce((sum, job) => sum + job.events.length, 0) || '';
  $('#activity-list').innerHTML = jobs.length ? jobs.map(job => `<div class="activity-job"><div class="activity-job-heading">${badge(job.status)}<small>${esc(date(job.createdAt))}</small></div>${job.events.map((event,index) => `<div class="activity-item"><span class="activity-marker">${index === job.events.length - 1 && job.status === 'running' ? '<i></i>' : icon('check')}</span><div><strong>${esc(event.label)}</strong>${event.detail ? `<p>${esc(event.detail)}</p>` : ''}<time>${esc(new Intl.DateTimeFormat(undefined, { hour:'numeric', minute:'2-digit' }).format(new Date(event.at)))}</time></div></div>`).join('')}</div>`).join('') : `<div class="activity-empty">${icon('activity')}<h2>No activity yet</h2><p>Browser actions and task progress appear here.</p></div>`;
}
