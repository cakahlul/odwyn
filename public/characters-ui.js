import {characters} from './characters.js';
import {avatarSvg,resolveProfile} from './profile.js';
import {$,storageKey} from './ui.js';

export function setupCharacters(context){
  const toggles=[$('#character-live'),$('#chat-character-motion')];
  const reduced=matchMedia('(prefers-reduced-motion: reduce)'),key=storageKey('odwyn-character-motion');
  const portrait=$('[data-chat-portrait]'),header=$('#chat-character'),status=$('#character-motion-status');
  let enabled=localStorage.getItem(key)==='true';
  let stage,loading,host,modelLoading,modelId,loaded,version=0,failed=false,inView=true;
  let lastJob,lastStatus,lastChat,portraitMarkup,connected=true,recovering=true,beat,timer;
  const visible=new IntersectionObserver(entries=>{
    const entry=entries.find(entry=>entry.target===host);
    if(!entry)return;
    inView=entry.isIntersecting;
    if(inView)void sync();else stage?.stop();
  });
  function clearBeat(){clearTimeout(timer);beat=null;}
  function fallback(reason='Optional. Respects reduced motion.'){
    version++;clearBeat();stage?.stop();stage?.canvas.remove();host?.classList.remove('character-live');status.textContent=reason;
  }
  function playBeat(name,duration){
    if(host!==header || !host.classList.contains('character-live') || !inView || !connected || document.hidden)return;
    clearBeat();beat=name;stage.play(name,true);stage.start();
    timer=setTimeout(()=>{beat=null;void sync();},duration);
  }
  async function sync(){
    const {state,view,conversationId}=context();if(!state)return;
    for(const checkbox of toggles)checkbox.checked=enabled;
    const conversation=state.conversations.find(row=>row.id===conversationId);
    const jobs=state.jobs.filter(job=>job.conversationId===conversationId);
    const job=jobs.find(job=>['running','waiting','takeover','stopping'].includes(job.status))||jobs[0];
    const preview=view!=='chat'&&$('#customize-dialog').open&&!$('#agent-appearance-panel').hidden;
    const owner=conversation?.kind==='room'&&job?state.agents.find(agent=>agent.id===job.agentId)?.customization:state.customization;
    const chatProfile=resolveProfile(owner,state.appearance,state.owner);
    const markup=avatarSvg(chatProfile);
    if(portraitMarkup!==markup){portrait.innerHTML=markup;portraitMarkup=markup;}
    const profile=preview?resolveProfile({...state.customization,...Object.fromEntries(new FormData($('#customize-form')))},state.appearance,state.owner):chatProfile;
    const id=profile.character;
    const target=preview?$('#preview-mascot'):view==='chat'?header:null;
    const chatKey=view==='chat'?conversationId:null;
    const next=preview?'idle':job?.pending||job?.status==='takeover'?'waiting':job?.status==='running'?'working':'idle';
    if(!preview && chatKey===lastChat && job?.id===lastJob && lastStatus!==job?.status && job?.status==='completed' && !recovering)playBeat('completion',1100);
    if(!preview){lastChat=chatKey;lastJob=job?.id;lastStatus=job?.status;}
    if(host!==target){
      fallback();visible.disconnect();host=target;inView=true;if(host)visible.observe(host);
    }
    if(!enabled||reduced.matches||profile.motion==='reduced'||document.documentElement.dataset.motion==='reduced'||document.body.classList.contains('mascot-paused')||failed||!characters[id]||!target||document.hidden||!connected){
      fallback(failed?'Using a static portrait to keep chat responsive.':undefined);return;
    }
    if(!inView)return;
    const request=++version;
    try{
      loading??=new Promise(resolve=>requestAnimationFrame(resolve)).then(()=>import('/character-renderer.bundle.js'));
      const module=await loading;if(request!==version)return;
      stage??=module.createCharacterStage(host);
      if(stage.canvas.parentElement!==host)stage.attach(host);
      if(loaded!==id){
        if(modelId!==id){
          modelId=id;loaded=null;clearBeat();stage.stop();host.classList.remove('character-live');
          modelLoading=stage.load(characters[id].model).then(ok=>{if(ok)loaded=id;return ok;});
        }
        if(!await modelLoading || request!==version)return;
      }
      if(!host.isConnected)return;
      host.classList.add('character-live');status.textContent='Character motion is on.';
      if(!beat)stage.play(next,next!=='idle');
      stage.start();
    }catch{failed=true;fallback('Using a static portrait.');}
  }
  for(const checkbox of toggles)checkbox.addEventListener('change',()=>{enabled=checkbox.checked;localStorage.setItem(key,String(enabled));failed=false;void sync();});
  reduced.addEventListener('change',()=>void sync());
  $('#customize-form').addEventListener('input',()=>queueMicrotask(sync));
  $('#customize-dialog').addEventListener('toggle',()=>void sync());
  document.addEventListener('visibilitychange',()=>{if(document.hidden){recovering=true;fallback();}else void sync();});
  document.addEventListener('character-unavailable',()=>{failed=true;fallback('Using a static portrait.');});
  document.addEventListener('character-budget-exceeded',()=>{failed=true;fallback('Using a static portrait to keep chat responsive.');});
  document.addEventListener('chat-connection',event=>{
    if(connected===event.detail)return;
    connected=event.detail;recovering=true;if(!connected)fallback();else void sync();
  });
  return {sync,snapshot(){recovering=false;},acknowledge(){playBeat('acknowledge',850);}};
}
