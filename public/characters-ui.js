import {characters} from './characters.js';
import {$,storageKey} from './ui.js';

export function setupCharacters(context){
  const checkbox=$('#character-live'),reduced=matchMedia('(prefers-reduced-motion: reduce)'),key=storageKey('odwyn-character-motion');
  checkbox.checked=localStorage.getItem(key)==='true';
  let stage=null,loading=null,loaded='',failed=false,host=null,stateKey='',lastRun=null,lastStatus='',connected=true,recovering=false,version=0,timer=null,modelLoading=null,modelId='',inView=true,acknowledging=false;
  const visible=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.target===host)){const entry=entries.find(entry=>entry.target===host);inView=entry.isIntersecting;if(!inView)stage?.stop();else void sync();}});
  function fallback(reason='Optional. Respects reduced motion.'){
    version++;clearTimeout(timer);acknowledging=false;stateKey='';stage?.stop();stage?.canvas.remove();host?.classList.remove('character-live');$('#character-motion-status').textContent=reason;
  }
  async function sync(){
    const {state,view,conversationId}=context();if(!state)return;
    const preview=$('#customize-dialog').open&&!$('#agent-appearance-panel').hidden;
    const portrait=$('.working-portrait');
    const job=state.jobs.find(job=>job.id===portrait?.closest('[data-job]')?.dataset.job)||state.jobs.find(job=>job.conversationId===conversationId&&['queued','running','waiting','takeover','stopping'].includes(job.status))||state.jobs.find(job=>job.conversationId===conversationId);
    const profile=preview?{...state.customization,...Object.fromEntries(new FormData($('#customize-form')))}:view==='chat'&&portrait&&job?state.agents.find(agent=>agent.id===job.agentId)?.customization:state.customization;
    const id=profile?.character||'legacy';
    const target=preview?$('#preview-mascot'):view==='chat'?portrait||$('.mascot-stage')||$('.chat-avatar'):null;
    const mayMove=checkbox.checked&&!reduced.matches&&profile?.motion!=='reduced'&&document.documentElement.dataset.motion!=='reduced'&&!document.body.classList.contains('mascot-paused');
    let next=job?.pending?'waiting':job?.status==='running'?'working':'idle';
    if(!preview&&lastRun===job?.id&&lastStatus!==job?.status&&job?.status==='completed'&&!recovering)next='completion';
    const nextKey=(job?.id||'welcome')+':'+next;
    if(!preview){lastRun=job?.id;lastStatus=job?.status;}
    if(target&&host!==target){host?.classList.remove('character-live');visible.disconnect();host=target;inView=true;visible.observe(host);}
    if(!mayMove||failed||!characters[id]||!target||document.hidden||!connected||!inView){fallback(failed?'Using a static portrait to keep chat responsive.':'Optional. Respects reduced motion.');return;}
    const request=++version;
    try{
      // No renderer bytes or GPU context are needed for the first portrait paint.
      loading??=new Promise(resolve=>requestAnimationFrame(resolve)).then(()=>import('/character-renderer.bundle.js'));
      const module=await loading;if(request!==version)return;
      stage??=module.createCharacterStage(host);
      if(stage.canvas.parentElement!==host)stage.attach(host);
      if(loaded!==id){if(modelId!==id){modelId=id;modelLoading=stage.load(characters[id].model).then(ok=>{if(ok){loaded=id;stateKey='';}return ok;});}const ok=await modelLoading;if(!ok||request!==version)return;}
      if(!host.isConnected)return;
      host.classList.add('character-live');$('#character-motion-status').textContent='Character motion is on.';
      if(!acknowledging&&stateKey!==nextKey){stage.play(preview?'idle':next,next==='completion');stateKey=nextKey;clearTimeout(timer);if(next==='completion'){acknowledging=true;timer=setTimeout(()=>{acknowledging=false;stateKey='';void sync();},1100);}}
      stage.start();
    }catch{failed=true;fallback('Using a static portrait.');}
  }
  checkbox.addEventListener('change',()=>{localStorage.setItem(key,String(checkbox.checked));failed=false;void sync();});
  reduced.addEventListener('change',()=>void sync());
  $('#customize-form').addEventListener('input',()=>queueMicrotask(sync));
  $('#customize-dialog').addEventListener('toggle',()=>void sync());
  document.addEventListener('visibilitychange',()=>{if(document.hidden){recovering=true;fallback();}});
  document.addEventListener('character-unavailable',()=>{failed=true;fallback('Using a static portrait.');});
  document.addEventListener('character-budget-exceeded',()=>{failed=true;fallback('Using a static portrait to keep chat responsive.');});
  document.addEventListener('chat-connection',event=>{connected=event.detail;recovering=true;if(!connected)fallback();else void sync();});
  document.addEventListener('chat-outgoing',()=>{if(stage&&host?.classList.contains('character-live')){acknowledging=true;stage.play('acknowledge',true);clearTimeout(timer);timer=setTimeout(()=>{acknowledging=false;stateKey='';void sync();},850);}});
  return {sync,snapshot(){recovering=false;}};
}
