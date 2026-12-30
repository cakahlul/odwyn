import {randomUUID} from 'node:crypto';
import {textInput} from './security.js';

const key=text=>text.toLowerCase().replace(/\s+/g,' ').replace(/[.!?]+$/,'').trim();

// Only server-observed signals can change guidance without review. No page or model text.
const methods={
  bounds:'A relative duration appeared without dates. Open the time picker and verify both calendar boundaries and timezone before asking the owner.',
  visual:'A screenshot followed a page read. Inspect the matching chart visually if the text is incomplete.',
  recover:'A browser action failed before a later read. Refresh the page references and verify the current view before interacting.',
  blocked:'Access was blocked. Check for an expired session before continuing. Never retry a verification challenge.',
  empty:'The run ended without fresh evidence. Read the requested source again after changing filters.',
  search:'A search returned no results. Check the query and source availability before reporting no matches.',
  missingCards:'The previous report missed required readings. Match each service and card to the checklist. Wait for panels to load and try a screenshot before switching tabs.',
  retry:'An information source failed before a later attempt succeeded. Check availability and validate the returned data before relying on it.',
  comparison:'The previous check used more than one view. Verify the active filters again after switching pages.'
};

export function responsibility(state,job){
  const run=job.workflowRunId&&state.workflowRuns.find(r=>r.id===job.workflowRunId);
  if(job.workflowRunId&&!run)return;
  const workflow=run?.workflow;
  const assigned=workflow?.steps?.some(step=>step.id===job.workflowStepId&&step.agentId===job.agentId);
  const routine=job.scheduleId&&state.schedules.find(s=>s.id===job.scheduleId);
  if(job.scheduleId&&(!routine||routine.agentId!==(run?.agentId||job.agentId)||routine.revision!==job.routineRevision))return;
  if(routine?.collaboratorIds && workflow?.id===routine.id)
    return {scheduleId:routine.id,...(routine.agentId!==job.agentId?{delegateId:routine.agentId}:{})};
  if(workflow&&!state.workflows.some(w=>w.id===workflow.id&&w.updatedAt===workflow.updatedAt))return;
  if(!routine&&!workflow?.taught&&!assigned)return;
  if(run&&run.agentId!==job.agentId&&!assigned)return;
  return {scheduleId:routine?.id||null,workflowId:workflow?.id,version:workflow?.updatedAt,...(routine&&routine.agentId!==job.agentId?{delegateId:routine.agentId}:{})};
}

function current(state,l){
  return !l.archived&&(!l.scheduleId||state.schedules.some(s=>s.id===l.scheduleId&&s.agentId===(l.delegateId||l.agentId)))&&
    (!l.workflowId||state.workflows.some(w=>w.id===l.workflowId&&w.updatedAt===l.version));
}

export function learn(state,job,text,method){
  const scope=responsibility(state,job);
  if(!scope)return;
  if(method)text=methods[method];
  if(!text)return;
  const lessons=state.lessons ||= [];
  const same=l=>!l.archived&&l.agentId===job.agentId&&l.scheduleId===scope.scheduleId&&l.workflowId===scope.workflowId&&l.version===scope.version&&!l.repair;
  const existing=lessons.find(l=>same(l)&&key(l.text)===key(text));
  if(existing){
    if(existing.status==='dismissed')return 'dismissed';
    if(!existing.sources.includes(job.id))existing.sources=[...existing.sources.slice(-19),job.id];
    return existing.status;
  }
  if(!method&&lessons.filter(l=>same(l)&&l.status==='pending').length>=3)return 'full';
  lessons.unshift({id:randomUUID(),agentId:job.agentId,...scope,method,text,status:method?'observed':'pending',
    origin:method?'Observed':job.ownerAnswers?.length?'Clarification':'Discovery',sources:[job.id],createdAt:new Date().toISOString()});
  return method?'observed':'pending';
}

function pastQuestion(state,lesson){
  if(lesson.question||lesson.origin!=='Clarification')return lesson.question;
  const source=state.jobs?.find(j=>j.id===lesson.sources?.[0]&&j.agentId===lesson.agentId);
  return source?.ownerAnswers?.find(a=>a.answer===lesson.text)?.question?.slice(0,1000);
}

export function rememberAnswer(state,job,text,question){
  const scope=responsibility(state,job);
  if(!scope)throw Error('The assignment changed. Refresh before saving a preference.');
  const lessons=state.lessons ||= [];
  const existing=lessons.find(l=>!l.repair&&!l.method&&current(state,l)&&l.agentId===job.agentId&&l.workflowId===scope.workflowId&&l.scheduleId===scope.scheduleId&&key(l.text)===key(text)&&pastQuestion(state,l)===question);
  if(existing?.status==='approved')return;
  if(lessons.filter(l=>l.agentId===job.agentId&&l.status==='approved'&&current(state,l)).length>=20)throw Error('Forget an old preference on Home before saving another.');
  if(existing)existing.status='approved';
  else lessons.unshift({id:randomUUID(),agentId:job.agentId,...scope,text,question,status:'approved',origin:'Clarification',sources:[job.id],createdAt:new Date().toISOString()});
}

export function learnFromRun(state,job){
  if(!['completed','failed','interrupted'].includes(job.status)||!responsibility(state,job))return;
  const path=job.journey||{};
  if(job.workflowStep?.monitor?.report?.items.some((_,i)=>!job.reportValues?.[i+1]))learn(state,job,null,'missingCards');
  if(path.blocked)learn(state,job,null,'blocked');
  if(path.emptySearch)learn(state,job,null,'search');
  if(path.duration)learn(state,job,null,'bounds');
  if(path.recovered)learn(state,job,null,'recover');
  if(job.workflowStep?.monitor&&!job.observed)learn(state,job,null,'empty');
  if(job.status==='completed'){
    if(path.retry)learn(state,job,null,'retry');
    if(path.visual)learn(state,job,null,'visual');
    if(path.pages>1)learn(state,job,null,'comparison');
  }
}

// A request and its eventual result have separate read and dismissal states.
export function* inboxRows(state){
  for(const item of state.lessons||[]){
    if(item.status!=='pending'||item.inboxDeleted||!item.origin||!current(state,item))continue;
    const job=state.jobs.find(j=>j.id===item.sources.at(-1));
    if(job)yield {job,item,kind:'improvements'};
  }
  const runs=new Map(state.workflowRuns.map(r=>[r.id,r]));
  const group=job=>runs.get(job.workflowRunId)?.parentReview||job.workflowRunId||job.conversationId;
  const seen=new Set(state.jobs.filter(j=>j.pending).map(group));
  for(const job of state.jobs){
    if(job.pending){
      if(!job.pending.inboxDeleted)yield {job,item:job.pending,kind:'attention'};
      continue;
    }
    if(!job.scheduleId && !job.inboxMessage)continue;
    if(job.scheduleId){
      const key=group(job);
      if(seen.has(key))continue;
      seen.add(key);
    }
    const status=runs.get(group(job))?.status||job.status;
    if(status==='completed' && (job.quietBriefing || job.snoozeUntil>Date.now()))continue;
    if(job.inboxDeleted || !['completed','failed','interrupted'].includes(status))continue;
    yield {job,item:job,kind:job.urgent||status!=='completed'?'attention':job.scheduleId?'reports':'messages'};
  }
}

export function teamDecision(state,input){
  if(input.action==='revokeReply'){
    const schedule=state.schedules.find(s=>s.id===input.id && s.replyRule);
    if(!schedule)throw Error('Reply rule is no longer active.');
    delete schedule.replyRule;
    return;
  }
  if(input.action==='skipReview'){
    const job=state.jobs.find(j=>j.id===input.id);
    if(!job)throw Error('Suggestion expired.');
    job.skipReview=true;
    return;
  }
  if(input.action==='snooze'){
    const job=state.jobs.find(j=>j.id===input.id && j.scheduleId && j.status==='completed');
    if(!job)throw Error('Choose a completed briefing.');
    job.snoozeUntil=Date.now()+3600000;
    job.inboxRead=false;
    const schedule=state.schedules.find(s=>s.id===job.scheduleId && s.collaboratorIds && s.revision===job.routineRevision);
    if(schedule && !job.snoozed){
      job.snoozed=true;
      schedule.snoozes=(schedule.snoozes||0)+1;
      if(schedule.snoozes>=3)learn(state,job,'Group low-priority updates into a short digest. Interrupt only for urgent decisions.');
    }
    return;
  }
  if(input.action==='finishCommitment'){
    const record=state.schedules.flatMap(s=>s.commitments||[]).find(c=>c.id===input.id);
    if(!record)throw Error('Commitment no longer available.');
    record.done=true;
    record.completedAt=new Date().toISOString();
    delete record.pendingResolution;
    return;
  }
  if(input.action==='recentLimit'){
    if(![5,10,15,20].includes(input.limit))throw Error('Choose 5, 10, 15 or 20 conversations.');
    state.recentLimit=input.limit;
    return;
  }
  if(input.action==='read'){
    if(!Number.isFinite(Date.parse(input.through)))throw Error('Refresh the briefing.');
    const through=Math.min(Date.now(),Date.parse(input.through));
    const displayed=new Set(briefing(state).results.filter(r=>Date.parse(r.endedAt)<=through).map(r=>r.id));
    for(const job of state.jobs)if(displayed.has(job.id))job.inboxRead=true;
    state.briefedAt=new Date(Math.max(Date.parse(state.briefedAt)||0,through)).toISOString();
    return;
  }
  if(input.action==='inbox'){
    const ids=input.ids??[input.jobId];
    if(!Array.isArray(ids)||!ids.length||ids.length>1000||(input.operation!=='delete'&&typeof input.read!=='boolean'))throw Error('Choose messages and an action.');
    const selected=new Set(ids),items=[];
    for(const {item} of inboxRows(state))if(selected.has(item.id))items.push(item);
    if(items.length!==selected.size)throw Error('Inbox changed. Refresh and select again.');
    for(const item of items){
      if(input.operation==='delete'){
        item.inboxDeleted=true;
        const schedule=item.workflowStep?.briefing && state.schedules.find(s=>s.collaboratorIds && s.id===item.scheduleId && s.revision===item.routineRevision);
        if(schedule && item.status==='completed' && !item.urgent){
          schedule.dismissals=(schedule.dismissals||0)+1;
          if(schedule.dismissals>=3)learn(state,item,'Omit informational updates unless a named decision, deadline or blocker needs attention.');
        }
      }
      else item.inboxRead=input.read;
    }
    return;
  }
  const lessons=state.lessons ||= [];
  if(input.action==='feedback'){
    const job=state.jobs.find(j=>j.id===input.jobId && j.status==='completed');
    if(!job || !state.agents.some(a=>a.id===job.agentId))throw Error('Choose a finished task from a current agent.');
    if(input.useful===true){job.useful=true;return;}
    const text=textInput(input.text,500);
    const scheduleId=input.routine&&state.schedules.some(s=>s.id===job.scheduleId&&s.agentId===job.agentId&&s.revision===job.routineRevision)?job.scheduleId:null;
    if(input.routine&&!scheduleId)throw Error('This responsibility has changed. Please review it again.');
    const existing=lessons.find(l=>!l.archived && !l.workflowId && !l.repair && l.agentId===job.agentId && l.scheduleId===scheduleId && key(l.text)===key(text));
    if(existing){
      if(!existing.sources.includes(job.id))existing.sources.push(job.id);
      return;
    }
    lessons.unshift({id:randomUUID(),agentId:job.agentId,scheduleId,text,sources:[job.id],status:'pending'});
    return;
  }
  const lesson=lessons.find(l=>l.id===input.id);
  if(!lesson || lesson.status!==input.status)throw Error('This suggestion changed. Refresh to review it.');
  if(lesson.repair && (input.action==='approve' && lesson.status==='pending' || input.action==='undo' && lesson.status==='approved')){
    const fix=lesson.repair;
    const workflow=state.workflows.find(w=>w.id===fix.workflowId);
    const step=workflow?.steps.find(s=>s.id===fix.stepId);
    const undo=input.action==='undo';
    if(!step || workflow.updatedAt!==fix.version || step.action?.label!==(undo?fix.to:fix.from))throw Error('The workflow has changed. Review it in Workflows.');
    const before=step.action.label,after=undo?fix.from:fix.to;
    step.action.label=after;
    step.name=step.name.replace(before,()=>after).slice(0,80);
    step.action.reason=step.name;
    workflow.updatedAt=fix.version=new Date().toISOString();
    if(undo)lessons.splice(lessons.indexOf(lesson),1);
    else lesson.status='approved';
    return;
  }
  if(input.action==='approve' && lesson.status==='pending'){
    if(!current(state,lesson))throw Error('Assignment changed. Review the current task.');
    if(input.text!==undefined)lesson.text=textInput(input.text,500);
    if(lessons.filter(l=>l.agentId===lesson.agentId && l.status==='approved' && current(state,l)).length>=20)throw Error('Remove an old preference before adding another.');
    lesson.status='approved';
  }else if(input.action==='remove'){
    if(lesson.method)lesson.status='dismissed';
    else lessons.splice(lessons.indexOf(lesson),1);
  }
  else throw Error('Choose a valid review action.');
}

export function guidance(state,job){
  const scope=responsibility(state,job);
  const routine=scope?.scheduleId&&state.schedules.find(s=>s.id===scope.scheduleId&&s.agentId===job.agentId);
  const relevant=(state.lessons||[]).filter(l=>!l.archived&&!l.repair&&l.agentId===job.agentId&&
    (!l.scheduleId||l.scheduleId===scope?.scheduleId)&&(!l.workflowId||l.workflowId===scope?.workflowId&&l.version===scope.version));
  const notes=relevant.filter(l=>l.status==='approved').map(l=>{
    const question=pastQuestion(state,l);
    return question?{pastQuestion:question,ownerAnswer:l.text}:l.text;
  });
  const experience=[...new Set(relevant.filter(l=>l.status==='observed'&&methods[l.method]).map(l=>methods[l.method]))];
  return notes.length||experience.length||routine?.goal?JSON.stringify({goal:routine?.goal,preferences:notes,experience}):'';
}

export function briefing(state,now=Date.now()){
  const since=Date.parse(state.briefedAt)||now-86400000;
  const agents=new Map(state.agents.map(a=>[a.id,{id:a.id,completed:0,useful:0}]));
  const lessons=(state.lessons||[]).filter(l=>l.status!=='dismissed'&&agents.has(l.agentId)&&current(state,l))
    .map(({sources,repair,...lesson})=>({...lesson,count:sources.length,repair:!!repair,
      stale:!!repair && !state.workflows.some(w=>w.id===repair.workflowId && w.updatedAt===repair.version)}));
  const workflows=new Map(state.workflowRuns.map(r=>[r.id,r]));
  const runs=new Map(),results=[],repeats=new Map();
  let suggestion;
  let minutes=0,completed=0,waiting=0,failed=0;
  for(const job of state.jobs){
    const agent=agents.get(job.agentId);
    if(!agent)continue;
    if(job.pending)waiting++;
    if(job.status==='completed'){
      agent.completed++;
      if(job.useful)agent.useful++;
    }
    if(!suggestion && !job.scheduleId && !job.workflowRunId && job.status==='completed' && typeof job.prompt==='string' && job.prompt.length>=15 && job.prompt.length<=300 && !job.attachments?.length && /^(check|review|monitor|summarize|report|inspect)\b/i.test(job.prompt)){
      const k=job.agentId+':'+key(job.prompt);
      const group=repeats.get(k)||[];
      group.push(job);repeats.set(k,group);
      if(group.length===3 && !group.some(j=>j.skipReview) && !state.schedules.some(s=>s.agentId===job.agentId&&s.prompt&&key(s.prompt)===key(job.prompt)))
        suggestion={id:group[0].id,agentId:job.agentId,prompt:group[0].prompt};
    }
    if(!job.scheduleId)continue;
    const id=workflows.get(job.workflowRunId)?.parentReview || job.workflowRunId || job.conversationId;
    if(!runs.has(id))runs.set(id,[]);
    runs.get(id).push(job);
  }
  const schedules=new Map(state.schedules.map(s=>[s.id,{id:s.id,completed:0}]));
  for(const [id,group] of runs){
    const job=group[0],schedule=schedules.get(job.scheduleId);
    const run=workflows.get(id);
    const status=run?.status || (group.some(j=>j.status==='failed')?'failed':group.every(j=>j.status==='completed')?'completed':null);
    if(!['completed','failed','interrupted'].includes(status))continue;
    const endedAt=run?.endedAt || job.endedAt;
    if(status==='completed'){
      if(schedule)schedule.completed++;
      if(Date.parse(endedAt)>=now-7*86400000)minutes+=group.at(-1).savedMinutes||0;
    }
    if(status==='completed' && job.quietBriefing)continue;
    if(!(Date.parse(endedAt)>since))continue;
    if(status==='completed')completed++;else failed++;
    results.push({id:job.id,preview:job.inboxMessage,scheduleId:job.scheduleId,useful:job.useful,conversationId:job.conversationId,agentId:job.agentId,status,endedAt,title:job.scheduleTitle||state.schedules.find(s=>s.id===job.scheduleId)?.title||'Scheduled task'});
  }
  results.sort((a,b)=>b.endedAt.localeCompare(a.endedAt));
  // Review oldest batches first. Keep identical timestamps on the same page.
  let start=Math.max(0,results.length-10);
  while(start && results[start-1].endedAt===results[start].endedAt)start--;
  return {suggestion,recentLimit:state.recentLimit||5,since:new Date(since).toISOString(),through:results[start]?.endedAt,remaining:start,completed,failed,waiting,minutes,results:results.slice(start),agents:[...agents.values()],schedules:[...schedules.values()],lessons};
}

// A correction only changes the label on the same site and kind of control.
export function suggestRepair(state,job,replacement){
  const step=job.workflowStep,action=step.action;
  const run=state.workflowRuns.find(r=>r.id===job.workflowRunId);
  const workflow=state.workflows.find(w=>w.id===run?.workflow.id);
  if(!workflow || workflow.updatedAt!==run.workflow.updatedAt || replacement===action.label)return;
  const lessons=state.lessons ||= [];
  const prior=lessons.find(l=>l.status==='pending' && l.repair?.workflowId===workflow.id && l.repair.stepId===step.id && l.repair.version===workflow.updatedAt && l.repair.to===replacement);
  if(prior){if(!prior.sources.includes(job.id))prior.sources.push(job.id);return;}
  lessons.unshift({id:randomUUID(),agentId:job.agentId,status:'pending',sources:[job.id],
    text:`In “${workflow.name}”, use “${replacement}” in place of “${action.label}” on ${action.origin}.`,
    repair:{workflowId:workflow.id,version:workflow.updatedAt,stepId:step.id,from:action.label,to:replacement}});
}
