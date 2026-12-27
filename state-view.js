import {briefing} from './team.js';
import {publicConnection} from './connections.js';
import {publicProvider} from './providers.js';

export const summaryFields=(value,fields)=>Object.fromEntries(fields.filter(key=>value[key]!==undefined).map(key=>[key,value[key]]));
export function workspaceView(store,runtime,logins,globalId,{conversationId=null,before=null,limit=50,view='home',query='',agentId=null}={}){
 const state=store.state;
 // A snapshot's revision must not outrun the batched streamed text in SQLite.
 if(conversationId&&runtime.saveTimer)store.saveMessages();
 if(!Number.isInteger(limit)||limit<1||limit>100)throw Error('Page size must be between 1 and 100.');
 const terms=query.match(/[\p{L}\p{N}_]+/gu)?.slice(0,12).map(word=>`"${word}"`).join(' OR ');
 const found=new Set(terms?store.db.query('SELECT DISTINCT conversationId FROM messages_fts WHERE messages_fts MATCH ? LIMIT 1000').all(terms).map(row=>row.conversationId):[]);
 const activity=new Map(state.conversations.map(row=>[row.id,row.createdAt||'']));
 function updateActivity(id,at){
  if(at&&activity.has(id)&&at>activity.get(id))activity.set(id,at);
 }
 for(const {id,at} of store.db.query('SELECT id, (SELECT at FROM messages WHERE conversationId=conversations.id ORDER BY position DESC,id DESC LIMIT 1) AS at FROM conversations').all())updateActivity(id,at);
 for(const job of state.jobs){
  for(const at of [job.createdAt,job.endedAt,job.events?.at(-1)?.at])updateActivity(job.conversationId,at);
 }
 const sorted=state.conversations
  .filter(row=>(!agentId||row.kind!=='room'&&row.agentId===agentId)&&(!query||row.title?.toLowerCase().includes(query.toLowerCase())||found.has(row.id)))
  .sort((a,b)=>activity.get(b.id).localeCompare(activity.get(a.id))||b.id.localeCompare(a.id));
 let start=0;if(before){start=sorted.findIndex(row=>row.id===before)+1;if(!start)throw Error('Conversation cursor not found.');}
 const page=sorted.slice(start,start+limit),selected=state.conversations.find(row=>row.id===conversationId);
 if(selected&&!page.includes(selected))page.push(selected);
 const conversations=page.map(conversation=>{
  const summary=store.records.summary(conversation.id);
  const value=summaryFields(conversation,['id','agentId','lastAgentId','interactionMode','title','createdAt','kind','memberIds','governance','roomWorkflowRunId','roomWorkflowStepId','workflowStageId']);
  if(conversation.discussion)value.discussion=summaryFields(conversation.discussion,['id','status','round','nextAgentId','outcome']);
  if(value.discussion?.outcome)value.discussion.outcome=summaryFields(value.discussion.outcome,['id','proposerId','ownerDecision','requiredOutputs','reviews','reviewers']);
  Object.assign(value,summary,{activityAt:activity.get(conversation.id),messages:[],messagesLoaded:false,...(query?{searchMatch:query.toLowerCase()}:{})});
  if(conversation===selected){
   for(const key of ['artifacts','archivedArtifacts','handoff','handoffs','discussion','stagePrompt'])if(conversation[key])value[key]=conversation[key];
   const messages=store.records.readMessages(conversation.id,{limit:50});value.messages=messages.messages;value.messagesCursor=messages.nextCursor;value.messagesLoaded=true;
  }
  return value;
 });
 const active=['queued','running','waiting','takeover','stopping'];
 const historyView=['runs','skills','routines'].includes(view);
 const jobs=state.jobs.filter((job,index)=>historyView||active.includes(job.status)||job.conversationId===conversationId||index<50).slice(0,historyView?state.jobs.length:150).map(job=>{
  const row=summaryFields(job,['id','agentId','conversationId','status','activity','activeTool','createdAt','startedAt','endedAt','error','pending','files','attachments','interactionMode','providerSnapshot','usage','roomRoundId','roomCycle','roomReply','workflowRunId','workflowStepId','replyTo','memory','scheduleId','scheduleTitle','toolCount','browserUsed','useful']);
  if(job.command)row.requestId=job.command.requestId;
  if(view==='skills'||job.skill){
   const command=store.db.query("SELECT text FROM messages WHERE jobId=? AND role='user' ORDER BY position LIMIT 1").get(job.id)?.text.match(/^[/$]([a-z][a-z0-9_-]*)(?:\s|$)/)?.[1];
   const skill=job.skill||state.skills.find(item=>item.command===command);if(skill)row.skill=summaryFields(skill,['id','name','command']);
  }
  if(job.conversationId===conversationId&&job.workflowStep)row.workflowStep=job.workflowStep;
  row.prompt=job.prompt?.slice(0,job.conversationId===conversationId?20000:180);row.events=job.conversationId===conversationId||active.includes(job.status)?job.events.slice(-20):[];
  if(job.conversationId!==conversationId&&row.memory)row.memory={mode:row.memory.mode,count:row.memory.references?.length||0};
  return row;
 });
 const fileIds=new Set([...conversations.flatMap(row=>row.messages.flatMap(message=>message.attachments||[])),...jobs.flatMap(job=>job.files||[])]);
 const digest=view==='home'?briefing(state):undefined;
 if(digest?.results.length){
   const last=store.db.query("SELECT substr(text,1,180) AS preview FROM messages WHERE jobId=? AND role='assistant' ORDER BY position DESC LIMIT 1");
   for(const result of digest.results)result.preview=last.get(result.id)?.preview;
 }
 return {
  briefing:digest,
  revision:runtime.revision,scope:`${view}:${conversationId||''}`,conversations,conversationCursor:start+limit<sorted.length?sorted[start+limit-1]?.id:null,jobs,
  agents:state.agents.map(agent=>({...agent,provider:publicProvider(agent.provider),runtime:{...runtime.accounts.get(agent.id),login:logins.get(agent.id)||null}})),
  owner:state.owner,customization:state.customization,appearance:state.appearance,timeZone:state.timeZone,currency:state.currency,preferences:'',
  workspaces:state.workspaces,workspaceSharing:state.workspaceSharing,
  files:state.files.filter((file,index)=>index<50||view==='files'||fileIds.has(file.id)),
  schedules:state.schedules,
  workflows:state.workflows.map(row=>({...summaryFields(row,['id','name','command','description','inputs','start','maxSteps']),steps:row.steps.map(step=>summaryFields(step,['id','name','type','agentId']))})),
  workflowRuns:state.workflowRuns.filter((row,index)=>view==='workflows'||index<50||row.roomIds?.includes(conversationId)).map(row=>summaryFields(row,['id','workflow','agentId','status','currentStep','createdAt','endedAt','error','roomIds','conversationId','visits','autoAdvanceBlocked'])).map(row=>({...row,workflow:row.roomIds?.includes(conversationId)?row.workflow:row.workflow?{...summaryFields(row.workflow,['id','name','command']),steps:row.workflow.steps?.map(step=>summaryFields(step,['id','name','type','next']))}:undefined})),
  skills:state.skills.map(row=>summaryFields(row,['id','name','command','description'])),
  knowledge:state.knowledge.map(row=>({...summaryFields(row,['id','name','summary','version']),characters:row.content?.length||0})),
  connections:state.connections.map(row=>summaryFields(publicConnection(row),['id','name','type','enabled','transport','oauth','authenticated','auth','hasCredentials','inputs','url'])),
  globalProvider:publicProvider(state.globalProvider),globalRuntime:{...runtime.accounts.get(globalId),login:logins.get(globalId)||null},provider:publicProvider(state.provider),
  runtime:{browserEngine:runtime.browser.engine,browserEngines:runtime.browser.engines,webSearch:!!process.env.ODWYN_SEARXNG_URL,account:runtime.account,connectionError:runtime.connectionError,model:state.provider.model,activeJobId:runtime.browser.owner||runtime.activeJobs()[0]?.id||null,activeJobIds:runtime.activeJobs().map(job=>job.id),takeover:runtime.takeover,browserOpen:!!runtime.browser.context,rateLimits:runtime.rateLimits||null,login:logins.get(state.agents[0].id)||null},
  memory:store.memory?.status()||{mode:'keyword',ready:0,pending:0},
 };
}

export function inbox(store,filter,agentId,offset){
  if(!Number.isSafeInteger(offset)||offset<0)throw Error('Invalid inbox page.');
  const {state,db}=store;
  const conversations=new Map(state.conversations.map(c=>[c.id,c]));
  const runs=new Map(state.workflowRuns.map(r=>[r.id,r]));
  const seen=new Set(state.jobs.filter(j=>j.pending).map(j=>j.workflowRunId || (j.scheduleId?j.conversationId:null))),entries=[];
  const last=db.query("SELECT substr(text,1,240) AS preview FROM messages WHERE jobId=? AND role='assistant' AND complete=1 ORDER BY position DESC LIMIT 1");
  for(const job of state.jobs){
    const chat=conversations.get(job.conversationId);
    if(!chat)continue;
    const run=runs.get(job.workflowRunId);
    const key=job.workflowRunId || (job.scheduleId?job.conversationId:null);
    if(!job.pending && key){
      if(seen.has(key))continue;
      seen.add(key);
    }
    if(agentId && job.agentId!==agentId)continue;
    const status=run?.status||job.status;
    const kind=job.pending||['failed','interrupted'].includes(status)?'attention':job.scheduleId?'reports':'messages';
    if(!job.pending && !['completed','failed','interrupted'].includes(status))continue;
    const read=!!job.inboxRead && !job.pending;
    if(filter==='unread'?read:filter && filter!==kind)continue;
    if(kind==='messages' && job.workflowStep && !['agent','output'].includes(job.workflowStep.type))continue;
    entries.push({id:job.id,agentId:job.agentId,conversationId:chat.id,title:job.scheduleTitle||chat.title,kind,read,
      at:job.endedAt||job.createdAt,preview:job.pending?.title||job.error?.slice(0,240),pending:!!job.pending});
  }
  entries.sort((a,b)=>Number(b.pending)-Number(a.pending)||b.at.localeCompare(a.at));
  const items=entries.slice(offset,offset+20);
  for(const item of items)item.preview ||= last.get(item.id)?.preview || 'Open the conversation for details.';
  return {items,total:entries.length};
}
