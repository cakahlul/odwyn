import {renderRoomWork} from './room-work-ui.js';
import { workspaceUrl, $, esc, icon, badge, date, richText, activeStatuses } from './ui.js';
import { defaults, agentColor, resolveProfile, avatarSvg } from './profile.js';
import { roomCompletion } from './room-policy.js';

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

export function plainPreview(text='') {
  return String(text ?? '').slice(0,600)
    .replace(/^\s*(?:```|~~~)[^\n]*$/gm,'')
    .replace(/^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/gm,'')
    .replace(/!?\[([^\]]+)\]\([^)]+\)/g,'$1')
    .replace(/^\s*(?:#{1,6}|>|[-*+]|\d+[.)])\s+/gm,'')
    .replace(/\*\*|__|~~|`+|\*([^*\n]+)\*/g,'$1')
    .replace(/\|/g,' ')
    .replace(/\s+/g,' ').trim().slice(0,140);
}

export function renderAgentRoster(state, selectedId = null) {
  const conversations = recentConversations(state);
  return state.agents.map(agent => {
    const profile = {...defaults,...agent.customization};
    const conversation = conversations.find(c=>c.kind !== 'room' && c.agentId === agent.id);
    const jobs=state.jobs.filter(j=>j.agentId===agent.id);
    const job=jobs.find(j=>j.pending || ['waiting','takeover'].includes(j.status)) || jobs.find(j=>activeStatuses.includes(j.status));
    const needs = !!job?.pending || ['waiting','takeover'].includes(job?.status);
    const status = needs ? 'Needs you' : job?.status==='queued' ? 'Queued' : job ? 'Working' : agent.runtime?.account ? 'Available' : 'Connect provider';
    const provider={codex:'Codex',claude:'Claude Code',antigravity:'Antigravity',openai:'OpenAI-compatible API'}[agent.provider?.type];
    const message = conversation?.messages.findLast(m=>m.text?.trim());
    const preview = job?.pending?.title || (job && job.events?.at(-1)?.detail) || message?.text || conversation?.preview || [provider,profile.specialization].filter(Boolean).join(' · ') || 'Start a conversation';
    return `<button class="home-agent roster-item" data-agent="${esc(agent.id)}" data-status="${needs ? 'waiting' : job ? 'running' : 'idle'}" title="${esc(profile.name)} conversations" aria-controls="search-dialog" aria-pressed="${agent.id === selectedId}"><span class="roster-avatar" data-agent-portrait="${esc(agent.id)}">${avatarSvg(profile,'home-agent-avatar')}</span><span class="roster-copy"><span class="roster-title"><strong>${esc(profile.name)}</strong><small class="home-agent-status">${status}</small></span><span class="roster-preview">${esc(plainPreview(preview))}</span></span></button>`;
  }).join('');
}

function renderBriefing(state,latest){
  const b=state.briefing;
  if(!b)return '';
  const name=id=>esc(state.agents.find(a=>a.id===id)?.customization?.name || defaults.name);
  const hour=new Date().getHours();
  const greeting=hour<12?'Good morning':hour<18?'Good afternoon':'Good evening';
  const saved=b.minutes>=60?Math.floor(b.minutes/60)+'h '+b.minutes%60+'m':b.minutes+' min';
  const lesson=l=>`<article class="team-row"><div><strong>${name(l.agentId)} · ${l.repair?'Workflow correction':esc(state.schedules.find(s=>s.id===l.scheduleId)?.title || state.workflows.find(w=>w.id===l.workflowId)?.name || (l.scheduleId?'This routine':'All agent tasks'))}</strong>
    <p>${l.origin?esc(l.origin)+' · ':''}${esc(l.text)}</p>${l.count>1?`<small>Seen on ${l.count} tasks</small>`:''}</div>
    <div class="team-actions">${l.stale?'Workflow changed':l.status==='pending'?`<button class="secondary-button" data-decision="approve" data-lesson="${esc(l.id)}" data-status="pending">Approve</button>`:''}
    <button class="text-button" data-decision="${l.repair&&!l.stale&&l.status==='approved'?'undo':'remove'}" data-lesson="${esc(l.id)}" data-status="${l.status}">${l.stale||l.status==='pending'?'Dismiss':l.repair?'Undo':'Forget'}</button></div></article>`;
  const pending=b.lessons.filter(l=>l.status==='pending');
  const commitments=state.schedules.flatMap(s=>s.commitments||[]).filter(c=>!c.done)
    .sort((a,b)=>(Date.parse(a.dueAt)||Infinity)-(Date.parse(b.dueAt)||Infinity));
  return `<section id="team-briefing" aria-label="While you were away">
    <div class="home-section-heading"><h2>${greeting}</h2>${b.through?'<button class="text-button" data-decision="read">Mark as read</button>':''}</div>
    ${latest.length?`<div class="home-latest"><h3>Where you left off</h3>${latest.map(c=>{
      const who=c.kind==='room'?'Room':name(c.lastAgentId||c.job?.agentId||c.agentId);
      const text=c.job?.pending?.title||c.job?.error||(activeStatuses.includes(c.job?.status)?c.job.activity||'In progress':c.preview||c.messages.at(-1)?.text||'Open result');
      return `<button class="team-link" data-brief-chat="${esc(c.id)}"><strong>${who} · ${esc(plainPreview(c.title))}</strong><span>${esc(plainPreview(text))}</span></button>`;
    }).join('')}</div>`:''}
    <p>${b.results.length?`While you were away, your team completed ${b.completed} scheduled ${b.completed===1?'run':'runs'}.${b.failed?' '+b.failed+' need another look.':''}`:'No new scheduled results.'} ${b.waiting?`${b.waiting} waiting for you.`:''}</p>
    ${state.schedules.filter(s=>s.replyRule).map(s=>`<article class="team-row"><div><strong>Automatic reply · ${esc(s.replyRule.recipient)}</strong><p>${esc(s.replyRule.threadUrl)}</p><p>“${esc(s.replyRule.latestMessage)}” → “${esc(s.replyRule.draft)}”</p></div><button class="text-button" data-revoke-reply="${esc(s.id)}">Revoke approval</button></article>`).join('')}
    ${b.suggestion?`<article class="team-row"><div><strong>Make this a responsibility for ${name(b.suggestion.agentId)}?</strong><p>${esc(b.suggestion.prompt)}</p></div><button class="secondary-button" data-propose-review>Review schedule</button><button class="text-button" data-skip-review>Dismiss</button></article>`:''}
    ${commitments.length?`<h3>Open commitments</h3>${commitments.map(c=>`<article class="team-row">
      <button class="team-link" data-brief-chat="${esc(c.conversationId)}"><strong>${esc(c.text)}</strong>
      ${c.pendingResolution?`<span>Needs confirmation · ${esc(c.pendingResolution.evidence)} · ${esc(c.pendingResolution.source)}</span>`:''}
      <small>${name(c.agentId)} · ${c.dueAt?(Date.parse(c.dueAt)<Date.now()?'Overdue · ':'Due ')+esc(date(c.dueAt)):'No deadline'}</small></button>
      <button class="text-button" data-finish-commitment="${esc(c.id)}">Mark done</button></article>`).join('')}`:''}
    ${b.minutes?`<p class="team-savings">About ${saved} saved in the last 7 days <small>Based on your estimates</small></p>`:''}
    ${b.remaining?`<p>Showing the oldest ${b.results.length} results. Mark these as read to see ${b.remaining} newer results.</p>`:''}
    ${b.results.map(r=>`<article class="team-row"><button class="team-link" data-brief-chat="${esc(r.conversationId)}"><strong>${name(r.agentId)} · ${esc(r.title)}</strong><small>${esc(date(r.endedAt))} · ${r.status==='completed'?'View result':'Needs review'}</small><span>${esc(plainPreview(r.preview||''))}</span></button>
      ${r.status==='completed'?`<button class="text-button" data-feedback="${esc(r.id)}">Feedback</button>`:''}</article>`).join('')}
    <div class="team-actions">${/^OdwynDesktop\//.test(navigator.userAgent)?'':'<button class="secondary-button" data-start-teaching data-view="teach">Teach Me</button>'}
      <button class="primary-button" data-responsibility>Assign responsibility</button>
      <button class="secondary-button" data-schedule-open>Assign a routine</button></div>
    ${pending.length?`<h3>Suggested changes</h3><p>Approve only what you want your agents to remember.</p>${pending.map(lesson).join('')}`:''}
    <details data-room-disclosure="team-growth"><summary>Responsibilities &amp; experience</summary>
      ${b.agents.map(a=>`<div class="team-member"><strong>${name(a.id)}</strong><small>${a.completed} tasks finished · ${a.useful} marked helpful</small>
        ${state.schedules.filter(s=>s.agentId===a.id).map(s=>`<button class="team-link" data-schedule-edit="${esc(s.id)}"><b>${esc(s.title||s.prompt.slice(0,60))}</b>
          ${s.collaboratorIds?.length?`<span>With ${s.collaboratorIds.map(name).join(", ")}</span>`:""}
          ${s.goal?`<span>${esc(s.goal)}</span>`:''}<small>${b.schedules.find(t=>t.id===s.id)?.completed||0} completed · ${s.error?esc(s.error):s.enabled?'Next '+esc(date(s.nextAt)):s.lastAt&&!s.intervalMinutes?'Finished':'Paused'} · Edit</small></button>`).join('')}
        ${b.lessons.filter(l=>l.agentId===a.id&&['approved','observed'].includes(l.status)).map(lesson).join('')}</div>`).join('')}
    </details></section>`;
}

export function renderHome(state, draft = {}) {
  const conversations = recentConversations(state).map(conversation=>{
    const jobs=state.jobs.filter(job=>job.conversationId===conversation.id);
    const job=jobs.find(item=>item.pending || ['waiting','takeover'].includes(item.status)) ||
      jobs.find(item=>activeStatuses.includes(item.status)) || jobs[0];
    return {...conversation,job};
  });
  const needs = conversations.filter(c=>c.job?.pending || ['waiting','takeover','failed','interrupted'].includes(c.job?.status));
  const working = conversations.filter(c=>activeStatuses.includes(c.job?.status) && !needs.includes(c));
  const limit=state.briefing?.recentLimit||5;
  const recent=conversations.slice(0,limit);
  const latest=conversations.filter(c=>!c.job?.scheduleId && (c.preview||c.job||c.messages.length)).slice(0,3);
  const agents = renderAgentRoster(state);
  const available=state.agents.filter(agent=>agent.runtime?.account && !state.jobs.some(job=>job.agentId===agent.id && activeStatuses.includes(job.status))).length;
  const overview=`${available} available${needs.length ? ` · ${needs.length} ${needs.length===1 ? 'needs' : 'need'} attention` : ''}`;
  const rows = (items,action) => items.map(conversation=> {
    const job = conversation.job, agent = state.agents.find(a=>a.id===(job?.agentId || conversation.agentId));
    const detail = job?.pending?.title || job?.error || (activeStatuses.includes(job?.status) ? job.events?.at(-1)?.detail : '') || (conversation.kind === 'room' ? `${conversation.memberIds.length} agents in this room` : agent?.customization?.name || defaults.name);
    return `<button class="home-item" ${action==='Open'?'data-conversation':'data-brief-chat'}="${esc(conversation.id)}"><span class="home-item-icon">${icon(conversation.kind === 'room' ? 'chat' : action==='Review' ? 'shield' : 'history')}</span><span class="home-item-copy"><strong>${esc(plainPreview(conversation.title))}</strong><small>${esc(plainPreview(detail))}</small><time datetime="${esc(conversation.activityAt)}">${esc(date(conversation.activityAt))}</time></span><span class="home-item-action">${action}</span>${icon('arrow-up-right')}</button>`;
  }).join('');
  const section = (title,items,action) => items.length ? `<section class="home-section" aria-label="${title}"><div class="home-section-heading"><h2>${title}</h2><span class="section-count" aria-label="${items.length} conversations">${items.length}</span></div>${rows(items,action)}</section>` : '';
  return `<div class="home">
    <header class="home-heading">
      <div class="home-intro"><h1>Home</h1><p>${esc(overview)}</p></div>
      <div class="home-actions">
        <button class="primary-button" ${draft.hasDraft && draft.conversationId ? `data-conversation="${esc(draft.conversationId)}"` : 'data-new-chat'}>${icon('chat')}${draft.hasDraft ? 'Continue your draft' : 'New chat'}</button>
        <button class="secondary-button" data-home-search aria-label="Find a conversation">${icon('search')}</button>
      </div>
    </header>
    ${renderBriefing(state,latest)}
    ${section('Needs you',needs.filter(c=>!latest.includes(c)),'Review')}${section('In progress',working.filter(c=>!latest.includes(c)),'Continue')}
    ${recent.length?`<section class="home-section home-recent" aria-labelledby="recent-title">
      <div class="home-section-heading"><h2 id="recent-title">Recent conversations &amp; rooms</h2>
        <select id="recent-limit" aria-label="Number of recent conversations and rooms">${[5,10,15,20].map(n=>`<option value="${n}" ${n===limit?'selected':''}>Last ${n}</option>`).join('')}</select>
      </div>
      ${rows(recent,'Open')}
    </section>`:''}
    <section class="home-team" aria-labelledby="home-team-title">
      <div class="home-section-heading"><h2 id="home-team-title">Your agents</h2><button class="text-button" data-open-agents>Manage ${icon('arrow-up-right')}</button></div>
      <div class="home-agents">${agents}</div>
    </section>

    <section class="home-shortcuts${conversations.length ? ' desktop-shortcuts' : ''}"><div class="home-section-heading"><h2>Quick access</h2></div>
      <div class="shortcuts"><button data-shortcut="workflows">${icon('workflow')}Workflows</button><button data-shortcut="knowledge">${icon('knowledge')}Knowledge</button><button data-shortcut="routines">${icon('clock')}Routines</button></div></section>
  </div>`;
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
    return `<div class="welcome chat-welcome"><button class="welcome-portrait" aria-label="Edit appearance" data-look-open>${avatarSvg(profile)}</button><h1>Message ${esc(profile.name)}</h1><button type="button" class="text-button" data-open-agent-history>${icon('history')} Agent conversation history</button></div>`;
  }
  if(conversation.messagesLoaded===false&&conversation.messageCount)return '<p class="loading-state" role="status">Loading conversation…</p>';
  if (conversation.kind === 'room' && !conversation.messages.length) return '<div class="room-welcome"><span class="eyebrow">Your room</span><h2>Start the conversation</h2><p>Send a message to everyone, or @mention an agent to bring them in.</p></div>'+renderRoomWork(state,conversation);
  const browsing = !/^OdwynDesktop\//.test(navigator.userAgent) && jobs.find(job => job.id === state.runtime.activeJobId && (job.browserUsed || job.events.some(event=>/^(Reading page|navigate|click|fill|type|press|scroll|select|tab|new tab|back|screenshot|save screenshot|wait|upload|dialog)$/.test(event.label))));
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
  return `<section class="approval-card" data-request="${esc(pending.id)}" aria-label="Pending owner input"><div class="approval-heading"><span class="approval-icon">${icon(pending.type === 'question' ? 'chat' : 'shield')}</span><span class="eyebrow">OVER TO YOU</span></div><h2>${esc(pending.title)}</h2><p>${esc(pending.detail)}</p>${pending.url ? `<div class="approval-target">${icon('globe')}<span>${esc(pending.url)}</span></div>` : ''}${pending.target ? `<p class="approval-preview">Target: <strong>${esc(pending.target)}</strong>${pending.preview ? `<br>${pending.googleChat ? `Reply: <code>${esc(pending.preview)}</code>` : pending.type === 'terminal' ? `Command: <code>${esc(pending.preview)}</code>` : `Text: ${esc(pending.preview)}`}` : ''}</p>` : ''}${pending.type === 'question' ? `<form class="answer-form" data-answer-job="${esc(job.id)}" data-request="${esc(pending.id)}">${pending.options ? `<fieldset class="workflow-review-options"><legend>Select items to approve</legend>${pending.options.map(o=>`<label><input type="checkbox" name="selected" value="${esc(o.id)}"><span>${esc(o.label)}</span></label>`).join('')}</fieldset>` : ''}<label class="sr-only" for="${esc(answerId)}">Your answer</label><textarea id="${esc(answerId)}" name="answer" ${pending.options ? '':'required'} rows="2" maxlength="8000" placeholder="${pending.options ? 'Add edits or instructions for the selected items…':'Add the missing detail, or take browser control…'}"></textarea>${pending.remember?'<label><input type="checkbox" name="remember"> Remember my answer for future runs of this task</label>':''}<button class="primary-button">Continue${icon('arrow-up')}</button></form>` : `<div class="approval-actions"><button class="primary-button" data-decision="allow" data-job="${esc(job.id)}" data-request="${esc(pending.id)}">Allow action${icon('check')}</button><button class="secondary-button" data-decision="deny" data-job="${esc(job.id)}" data-request="${esc(pending.id)}">Decline</button>${!['payment','credential','sheet','connection','site'].includes(pending.risk) ? `<button class="text-button" data-decision="allow-run" data-job="${esc(job.id)}" data-request="${esc(pending.id)}">Always approve · except payments</button>` : ''}</div>`}</section>`;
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
  const key = node => {
    if(node.nodeType!==Node.ELEMENT_NODE)return '';
    const {messageId,request,decision,roomDisclosure,roomOwner,proposal}=node.dataset;
    return messageId || node.id || (request && decision ? `${request}:${decision}` : request) ||
      roomDisclosure || (roomOwner ? `owner:${proposal}` : '');
  };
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
    const response=message.role==='assistant' && step?.responsePrompt && conversation.messages.findLast(m=>m.jobId===message.jobId && m.role==='assistant')===message ? {jobId:sourceJob.id,messageId:message.id,briefing:step.briefing,autonomy:step.autonomy,delivery:step.delivery,replyApps:step.replyApps,actions:message.briefingActions,items:step.responseItems,label:step.responseLabel,title:step.name,sent:!!message.responseJobId,selected:message.responseSelected,notes:message.responseNotes,disabled:sourceJob.status!=='completed' || state.workflowRuns?.find(run=>run.id===sourceJob.workflowRunId)?.status!=='completed' || state.jobs.some(j=>j.conversationId===conversationId && activeStatuses.includes(j.status))} : null;
    const previous = existing.get(message.id) || requests.get(message.requestId);
    const rowSignature = JSON.stringify([message,profile,ownerName,files,response,sourceJob?.status,sourceJob?.pendingSend,state.files?.filter(file=>files.includes(file.id)),state.skills,state.workflows?.map(workflow=>workflow.command),members.map(agent=>[agent.id,agent.customization])]);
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
    bubble.insertAdjacentHTML('beforeend',`<div class="message-footer"><time datetime="${esc(message.at)}">${esc(new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'}).format(new Date(message.at)))}</time><button type="button" class="icon-button message-actions-open" data-message-actions popovertarget="${esc(actionsId)}" aria-label="Message actions" title="Reply or copy">${icon('more')}</button><div id="${esc(actionsId)}" class="message-action-menu" popover="auto">${message.role==='assistant' && sourceJob?.status==='completed' ? `<button type="button" data-feedback="${esc(sourceJob.id)}" popovertarget="${esc(actionsId)}" popovertargetaction="hide">${icon('check')}<span>Give feedback</span></button>`:''}<button type="button" class="quote-message" ${sourceJob?.pendingSend?'disabled':''} data-quote="${esc(message.id)}" popovertarget="${esc(actionsId)}" popovertargetaction="hide" aria-label="Reply to message">${icon('chat')}<span>Reply</span></button><button type="button" class="copy-message" data-copy="${esc(message.id)}" popovertarget="${esc(actionsId)}" popovertargetaction="hide" aria-label="Copy message">${icon('copy')}<span>Copy</span></button></div></div>`);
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
  return `<section class="collection"><div class="collection-heading"><h1>${scheduled ? 'Scheduled results' : 'Task runs'}</h1><p>${scheduled ? 'Past runs from recurring and one-time scheduled tasks. Open a run to see its result.' : 'Track progress, review results, or resume interrupted work.'}</p></div><div class="collection-toolbar"><div class="segmented"><button data-filter="all" class="${filter === 'all' ? 'selected' : ''}">All runs <span>${state.jobs.length}</span></button><button data-filter="active" class="${filter === 'active' ? 'selected' : ''}">In motion <span>${state.jobs.filter(j => activeStatuses.includes(j.status)).length}</span></button></div></div>${jobs.length ? `<div class="run-list">${jobs.map(job => `<article class="run-row"><span class="run-symbol">${icon(job.scheduleId ? 'clock' : 'chat')}</span><div class="run-copy"><button data-conversation="${esc(job.conversationId)}" class="run-title">${esc(job.scheduleTitle || job.prompt.slice(0,140))}</button><small>${esc(date(job.createdAt))} · ${job.toolCount} browser/tool steps</small>${job.error ? `<p class="run-error">${esc(job.error)}</p>` : ''}</div>${badge(job.status)}<button class="icon-button" data-conversation="${esc(job.conversationId)}" aria-label="Open task conversation">${icon('arrow-up-right')}</button></article>`).join('')}</div>` : empty('activity', filter === 'active' ? 'No active tasks' : scheduled ? 'No scheduled runs yet' : 'No task runs yet', scheduled ? 'Results appear here after a routine runs.' : 'Send a message to start a task.', scheduled ? '' : 'Start a conversation', scheduled ? 'data-schedule-open' : 'data-new-chat') }</section>`;
}

export function renderRoutines(state, filter = 'all') {
  return `<section class="collection"><div class="collection-heading"><h1>Routines</h1><p>Scheduled tasks and recurring checks.</p></div><div class="collection-toolbar"><span>${state.schedules.filter(s => s.enabled).length} active routines</span><button class="primary-button" data-schedule-open>New routine ${icon('clock')}</button></div>${state.schedules.length ? `<div class="routine-list">${state.schedules.map(schedule => `<article class="routine-row"><span class="routine-symbol">${icon('clock')}</span><div><span class="routine-frequency">${schedule.intervalMinutes === 1440 ? 'DAILY' : schedule.intervalMinutes === 10080 ? 'WEEKLY' : schedule.intervalMinutes === 60 ? 'HOURLY' : schedule.intervalMinutes ? `EVERY ${schedule.intervalMinutes} MINUTES` : 'ONE TIME'}</span><h2>${esc(schedule.title || schedule.prompt.slice(0,150))}</h2><p>${schedule.enabled ? `Next: ${esc(date(schedule.nextAt))}` : 'Paused'}${schedule.lastAt ? ` · Last: ${esc(date(schedule.lastAt))}` : ''} · ${({confirm:'Ask me',safe:'Auto-approve safe actions',allow:'Always approve'})[schedule.interactionMode] || 'Ask me'}${schedule.actions?.length > 1 ? ` · ${schedule.actions.length} actions` : ''}</p>${schedule.error ? `<p class="run-error">${esc(schedule.error)}</p>`:''}</div><button class="text-button" data-schedule-edit="${esc(schedule.id)}" aria-label="Edit ${schedule.collaboratorIds?'responsibility':'routine'}">Edit</button><button class="icon-button" data-schedule-toggle="${esc(schedule.id)}" aria-label="${schedule.enabled ? 'Pause' : 'Enable'} routine">${icon(schedule.enabled ? 'pause' : 'play')}</button><button class="icon-button" data-schedule-delete="${esc(schedule.id)}" aria-label="Delete routine">${icon('trash')}</button></article>`).join('')}</div>` : empty('clock', 'No routines yet', 'A daily KPI check, a weekly shortlist, a reminder to follow up.', 'Create your first routine', 'data-schedule-open')}</section>` + (state.schedules.length || state.jobs.some(job=>job.scheduleId && job.agentId===state.agentId) ? renderRuns(state,filter,true) : '');
}

export function renderFiles(state) {
  return `<section class="collection"><div class="collection-heading"><h1>Files & results</h1><p>Downloads, screenshots, and files you’ve shared.</p></div><div class="collection-toolbar"><span>${state.files.length} files</span><button class="primary-button" data-upload>Share a file ${icon('paperclip')}</button></div>${state.files.length ? `<div class="file-list">${[...state.files].reverse().map(file => `<div class="file-row"><span class="file-symbol">${icon(file.kind === 'screenshot' ? 'globe' : 'folder')}</span><span><strong>${esc(file.name)}</strong><small>${esc(file.kind)} · ${esc(date(file.createdAt))}</small></span><button type="button" class="text-button" data-preview-file="${esc(file.id)}" aria-label="View ${esc(file.name)}">View</button><a class="text-button" href="${esc(workspaceUrl(`/api/files/${file.id}`))}" download="${esc(file.name)}" aria-label="Download ${esc(file.name)}">${icon('download')}</a></div>`).join('')}</div>` : empty('folder', 'No files yet', 'Ask for a screenshot or download. Or share a file for a task.', 'Share a file', 'data-upload')}</section>`;
}

function empty(symbol, title, description, button, attribute) { return `<div class="collection-empty"><span class="empty-symbol">${icon(symbol)}</span><h2>${title}</h2><p>${description}</p>${button ? `<button class="secondary-button" ${attribute}>${button}${icon('arrow-up-right')}</button>` : ''}</div>`; }

export function renderActivity(state, conversationId) {
  const jobs = state.jobs.filter(job => job.conversationId === conversationId);
  $('#activity-count').textContent = jobs.reduce((sum, job) => sum + job.events.length, 0) || '';
  $('#activity-list').innerHTML = jobs.length ? jobs.map(job => `<div class="activity-job"><div class="activity-job-heading">${badge(job.status)}<small>${esc(new Intl.DateTimeFormat(undefined, { month:'short', day:'numeric', hour:'numeric', minute:'2-digit', second:'2-digit' }).format(new Date(job.createdAt)))}</small></div>${job.events.map((event,index) => `<div class="activity-item"><span class="activity-marker">${index === job.events.length - 1 && job.status === 'running' ? '<i></i>' : icon('check')}</span><div><strong>${esc(event.label)}</strong>${event.detail ? `<p>${esc(event.detail)}</p>` : ''}<time>${esc(new Intl.DateTimeFormat(undefined, { hour:'numeric', minute:'2-digit', second:'2-digit' }).format(new Date(event.at)))}</time></div></div>`).join('')}</div>`).join('') : `<div class="activity-empty">${icon('activity')}<h2>No activity yet</h2><p>Browser actions and task progress appear here.</p></div>`;
}

export function renderTeach(state){
  const lessons=state.workflows.filter(w=>w.taught);
  const assignments=w=>state.schedules.filter(s=>s.prompt?.split(/\s+/)[0]==='/'+w.command).map(s=>
    `<button class="text-button" data-schedule-edit="${esc(s.id)}">${esc(s.title)} · ${esc(state.agents.find(a=>a.id===s.agentId)?.customization?.name||'Odwyn')} · Edit assignment</button>`).join('');
  return `<section class="collection tool-workspace teach-page">
    <div class="collection-heading"><h1>Teach Me</h1><p>Show a task once. Decide what your agent should do next time.</p></div>
    <form id="teach-form">
      <h2>New lesson</h2>
      <label>How do you want to teach?<select id="lesson-source"><option value="">Show me in the browser</option><optgroup label="Use a saved connection">${state.connections.filter(c=>c.enabled).map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')||'<option disabled>No enabled connections</option>'}</optgroup></select></label>
      <label>What should I do?<textarea id="lesson-goal" rows="5" maxlength="2000" placeholder="Check yesterday’s API success rate and explain any drop."></textarea></label>
      <label><span id="lesson-site-label">Where do we start?</span><input type="text" inputmode="url" autocomplete="off" required id="lesson-site" placeholder="dashboard.example.com"></label>
      <p id="lesson-help">Show the task on the real website. Pause before signing in. You’ll review the plan before anything runs again.</p>
      <p role="alert"></p><button class="primary-button">Start demonstration</button>
    </form>
    <section class="my-lessons"><h2>My lessons</h2>${lessons.map(w=>`<article class="workflow-row"><div><h3>${esc(w.name)}</h3><p>${esc(w.description)}</p>${assignments(w)}</div><div class="workflow-actions"><button class="secondary-button" data-workflow-run="${esc(w.id)}">Try it</button><button class="text-button" data-lesson-schedule="${esc(w.id)}">Schedule</button></div></article>`).join('')||'<p>Your saved lessons will appear here. Try one before putting it on a schedule.</p>'}</section>
  </section>`;
}
