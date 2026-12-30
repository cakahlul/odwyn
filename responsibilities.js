import {randomUUID,createHash} from 'node:crypto';
import {textInput} from './security.js';

export function deliveryConnection(state,id){
  const c=state.connections.find(row=>row.id===id);
  if(!c?.enabled || c.type!=='rest'||c.method!=='POST'||c.bodyType!=='json'||c.body!=='{{inputs.request}}'||c.url.includes('{{')||!/^https:\/\/|^http:\/\/127\.0\.0\.1:/.test(c.url))
    throw Error('Choose an enabled HTTPS POST connection with JSON body "{{inputs.request}}".');
  return c;
}

export function deliveryVersion(connection){
  return createHash('sha256').update(JSON.stringify(connection)).digest('hex');
}

export async function deliverReply(task,call){
  const {threadUrl,recipient,latestMessage,draft,account,messageId}=task;
  const destination={threadUrl,recipient,account:textInput(account,320),messageId:textInput(messageId,500)};
  const idempotencyKey=deliveryVersion(destination);
  const request=async(operation,fields={})=>{
    const response=await call({operation,...destination,idempotencyKey,...fields});
    if(!response.ok||!response.data||Object.entries(destination).some(([key,value])=>response.data[key]!==value))
      throw Error('Could not verify the reply destination. Check the original thread before taking further action.');
    return response.data;
  };
  const current=await request('inspect');
  if(current.latestMessage!==latestMessage||current.canReply!==true)throw Error('Thread changed or no longer accepts replies. Review a fresh briefing.');
  const sent=await request('reply',{draft,latestMessage});
  const receiptId=textInput(sent.receiptId,500);
  const receipt=await request('receipt',{receiptId});
  if(receipt.receiptId!==receiptId||receipt.delivered!==true||receipt.draft!==draft)throw Error('Delivery is unconfirmed. Check the original thread. Do not resend.');
  return receiptId;
}

export function messageKey(item){
  if(!item?.threadUrl||!item.latestMessage)return;
  return deliveryVersion([item.account,item.threadUrl,item.recipient,item.messageId||item.latestMessage]);
}

export function reviewSettings(input,existing,state){
  const {autonomy='approve',quietStart='',quietEnd='',followDays=3,deliveryId=''}={...existing,...input};
  if(!['task','review','draft','investigate','approve'].includes(autonomy))throw Error('Choose an autonomy level.');
  if(typeof quietStart!=='string'||typeof quietEnd!=='string'||(quietStart||quietEnd)&&(![quietStart,quietEnd].every(t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t))||quietStart===quietEnd))
    throw Error('Set two different quiet hours or leave both blank.');
  if(!Number.isInteger(followDays)||followDays<1||followDays>365)throw Error('Choose 1 to 365 follow-up days.');
  if(typeof deliveryId!=='string')throw Error('Invalid delivery connection.');
  const connection=deliveryId && deliveryConnection(state,deliveryId);
  return {autonomy,quietStart,quietEnd,followDays,deliveryId,deliveryVersion:connection&&deliveryVersion(connection)};
}

export function inQuietHours(schedule,timeZone,now=new Date()){
  const {quietStart:start,quietEnd:end}=schedule;
  if(!start||!end)return false;
  const time=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:timeZone||undefined}).format(now);
  return start<end?time>=start&&time<end:time>=start||time<end;
}

export function checkNativeReply(job,task,action){
  if(action.action==='open_url' && action.url===task.threadUrl)return;
  if(!job.openedReply)throw Error('Open the approved conversation link first.');
  if(action.action==='screenshot')return;
  if(!job.replySnapshot || action.snapshot!==job.replySnapshot)throw Error('Verify a fresh screenshot of the approved conversation.');
  if(['click','scroll'].includes(action.action))return;
  if(action.action==='type' && action.text===task.draft && !job.typedReply)return;
  if(action.action==='key' && action.key==='return' && !action.modifiers?.length && job.typedReply)return;
  throw Error('Only the exact approved draft and its send controls are available.');
}


// Keep source text out of durable run history. A restarted check must read it again.
const reads=new WeakMap();
const compact=text=>text.replace(/\s+/g,' ').trim();
export function observeSource(run,url,text){
  if(!url||typeof text!=='string'||!text.trim())return;
  const pages=reads.get(run)||new Map();
  if(!pages.has(url)&&pages.size>=30)pages.delete(pages.keys().next().value);
  pages.set(url,compact(text.slice(0,64000)));
  reads.set(run,pages);
}

function resolutionMatches(run,record,result){
  const page=reads.get(run)?.get(result.source),quote=compact(result.evidence);
  if(!page || quote.length<8 || quote.length>500 || !page.includes(quote))return false;
  if(!record.caseId || !quote.startsWith(record.caseId+' '))return false;
  const offset=page.indexOf(quote);
  if(offset>0 && /[a-zA-Z0-9_-]/.test(page[offset-1]))return false;
  if(/[a-zA-Z0-9_-]/.test(page[offset+quote.length]||''))return false;
  return /^(?:status|state)\s*[:=]\s*(?:resolved|completed|closed|done)\b/i.test(quote.slice(record.caseId.length+1)) &&
    !/\b(?:not|unresolved|reopened|pending|planned|if|unless)\b/i.test(quote);
}

const suggestions=new WeakMap();
export async function compareSources(job,items,embed){
  if(!Array.isArray(items)||items.length>100)return;
  const candidates=[];
  for(const [index,item] of items.entries()){
    if(typeof item?.latestMessage!=='string'||item.latestMessage.length<20||typeof item.threadUrl!=='string'||!URL.canParse(item.threadUrl))continue;
    const url=new URL(item.threadUrl);
    if(url.protocol==='https:')candidates.push({index,host:url.hostname,text:item.latestMessage.slice(0,500)});
    if(candidates.length===12)break;
  }
  if(new Set(candidates.map(c=>c.host)).size<2)return;
  const vectors=await Promise.all(candidates.map(c=>embed(c.text)));
  const matches=new Map();
  // Local E5 vectors are normalized. Similarity is a hint only.
  for(const [i,a] of candidates.entries()){
    let best=0.88;
    for(const [j,b] of candidates.entries()){
      if(a.host===b.host||!vectors[i]||!vectors[j])continue;
      const score=vectors[i].reduce((sum,v,k)=>sum+v*vectors[j][k],0);
      if(score>best){best=score;matches.set(a.index,b.host);}
    }
  }
  suggestions.set(job,matches);
}

export function processBriefing(schedule,run,job,output){
  const ids=new Set(),cases=new Map();
  output.items=output.items.filter((item,index)=>{
    if(item && typeof item==='object'){
      delete item.relatedSources;
      delete item.possiblyRelated;
      const match=suggestions.get(job)?.get(index);
      if(match)item.possiblyRelated=match;
    }
    const id=messageKey(item)&&deliveryVersion([messageKey(item),item.promiseId,item.waitingSince,item.commitment,item.latestMessage,item.severity,item.dueAt]);
    if(id && ids.has(id))return false;
    if(id)ids.add(id);
    const ref=item?.caseId;
    if(typeof ref==='string' && /^[a-zA-Z][a-zA-Z0-9_-]{1,40}-[0-9]+$/.test(ref) && typeof item.latestMessage==='string' && item.latestMessage.split(/[^a-zA-Z0-9_-]+/).includes(ref)){
      if(!cases.has(ref))cases.set(ref,[]);
      cases.get(ref).push(item);
    }
    return true;
  });
  for(const group of cases.values())if(group.length>1){
    for(const item of group)item.relatedSources=[...new Set(group.filter(other=>other!==item).map(other=>other.source||other.threadUrl).filter(s=>typeof s==='string'))].slice(0,10);
  }
  const missing=schedule.requiredSources?.filter(url=>!run.checked?.includes(url));
  if(missing?.length){
    output.checkedAllSources=false;
    job.inboxMessage='Missing source checks: '+missing.join(', ');
    if(!output.items.length)throw Error(job.inboxMessage);
    output.summary=job.inboxMessage;
  }
  const records=schedule.commitments ||= [];
  const next=Date.now()+schedule.intervalMinutes*60000;
  const seen=schedule.seenItems ||= [];
  const keys=output.items.map(item=>item?.threadUrl&&item.latestMessage?deliveryVersion([messageKey(item),item.promiseId,item.waitingSince,item.latestMessage,item.severity,item.dueAt,item.evidence,item.commitment]):null);
  const repeated=keys.length && keys.every(key=>key&&seen.includes(key));
  if(run.sourceRead && output.checkedAllSources===true)schedule.seenItems=[...new Set([...keys.filter(Boolean),...seen])].slice(0,500);
  if(run.sourceRead && output.checkedAllSources===true && Array.isArray(output.resolved))for(const result of output.resolved){
    const record=records.find(c=>c.id===result?.id && !c.done && c.revision===schedule.revision);
    if(!record||typeof result.evidence!=='string'||!result.evidence.trim()||typeof result.source!=='string'||!result.source.trim())continue;
    if(!resolutionMatches(run,record,result)){
      record.pendingResolution={source:result.source.slice(0,500),evidence:result.evidence.slice(0,500)};
      job.inboxMessage='Confirm completion on Home: '+record.text;
      job.resolutionPending=true;
      continue;
    }
    delete record.pendingResolution;
    record.done=true;
    record.completedAt=new Date().toISOString();
    record.resolution={evidence:result.evidence.slice(0,500),source:result.source.slice(0,500)};
    job.inboxMessage='Resolved: '+record.text;
    job.resolved=true;
  }
  for(const item of output.items){
    if(item?.severity==='urgent')job.urgent=true;
    const {commitment,source,dueAt}=item||{};
    if(typeof commitment!=='string'||!commitment.trim()||commitment.length>400||typeof source!=='string'||!source.trim()||source.length>2000)continue;
    const occurrence=[item.promiseId,item.messageId,item.waitingSince].find(v=>typeof v==='string' && v.trim() && v.length<=500);
    const previous=records.findLast(c=>c.revision===schedule.revision && c.source===source && c.text===commitment && (!occurrence||!c.occurrence||occurrence===c.occurrence));
    let due=typeof dueAt==='string' && /T.*(Z|[+-]\d\d:\d\d)$/.test(dueAt) && Number.isFinite(Date.parse(dueAt))?dueAt:null;
    if(!due && typeof item.waitingSince==='string' && Date.parse(item.waitingSince)<=Date.now())
      due=new Date(Date.parse(item.waitingSince)+(schedule.followDays||3)*86400000).toISOString();
    const existing=previous && !(previous.done && (
      occurrence && !previous.occurrence ||
      !occurrence && due && Date.parse(due)>Date.parse(previous.dueAt||previous.completedAt||0)
    )) ? previous : null;
    if(existing){
      if(!existing.done && occurrence)existing.occurrence=occurrence;
      if(!existing.done && due && Date.parse(existing.dueAt)!==Date.parse(due)){
        existing.dueAt=due;
        existing.reminded=false;
      }
      continue;
    }
    job.newCommitment=true;
    records.push({id:randomUUID(),text:commitment,source,occurrence,caseId:cases.get(item.caseId)?.includes(item)?item.caseId:undefined,dueAt:due,conversationId:job.conversationId,revision:schedule.revision,agentId:job.agentId});
  }
  for(const c of records){
    if(c.done||c.revision!==schedule.revision||!c.dueAt||c.reminded||Date.parse(c.dueAt)>next)continue;
    c.reminded=true;job.deadline=true;
    job.urgent=true;
    job.inboxMessage='Commitment due: '+c.text;
    if(!output.items.length)job.inboxMessage+=' · Review on Home';
  }
  if(!job.newCommitment && !job.resolutionPending && !job.resolved && !job.deadline && output.checkedAllSources===true && (!output.items.length||repeated))job.quietBriefing=true;
}
