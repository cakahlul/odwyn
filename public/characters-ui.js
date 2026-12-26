import {characters} from './characters.js';
import {avatarSvg,resolveProfile} from './profile.js';
import {$,storageKey,api,workspaceUrl} from './ui.js';

const studioKey=id=>storageKey('odwyn-studio:'+id);
const portraitCache='odwyn-agent-portraits-v1';
const portraitURLs=new Map();
const portraitPath=id=>new URL('/__odwyn-portrait/'+encodeURIComponent(studioKey(id)),location.origin).href;
let portraitRefresh=0;
async function updatePortraits(){
 if(!globalThis.caches)return;
 const request=++portraitRefresh;
 try{
  const cache=await caches.open(portraitCache);
  for(const node of document.querySelectorAll('[data-agent-portrait]')){
   const id=node.dataset.agentPortrait;if(!id)continue;
   const key=localStorage.getItem(studioKey(id))||'{}',response=await cache.match(portraitPath(id));
   if(request!==portraitRefresh)return;
   if(!response||response.headers.get('x-appearance')!==encodeURIComponent(key))continue;
   if(node.dataset.portraitVersion===key&&node.querySelector('img')?.src===portraitURLs.get(node))continue;
   const blob=await response.blob();if(request!==portraitRefresh)return;
   const previous=portraitURLs.get(node);if(previous)URL.revokeObjectURL(previous);
   const url=URL.createObjectURL(blob);portraitURLs.set(node,url);
   const image=document.createElement('img');image.src=url;image.alt='';image.width=96;image.height=96;image.style.cssText='width:100%;height:100%;object-fit:contain';
   node.replaceChildren(image);node.dataset.portraitVersion=key;
  }
  for(const [node,url] of portraitURLs)if(!node.isConnected){URL.revokeObjectURL(url);portraitURLs.delete(node);}
 }catch{}
}

function read(key){
  try{return JSON.parse(localStorage.getItem(key))||{};}catch{return {};}
}

export function setupCharacters(context){
  const dialog=$('#customize-dialog'),panel=$('#agent-appearance-panel');
  const toggles=[$('#character-live'),$('#chat-character-motion')];
  const reduced=matchMedia('(prefers-reduced-motion: reduce)'),key=storageKey('odwyn-character-motion');
  const portrait=$('[data-chat-portrait]'),header=$('#chat-character'),status=$('#character-motion-status');
  const graphics=read('odwyn-graphics');
  $('#settings-motion').closest('section').insertAdjacentHTML('beforeend',`
    <details id="graphics"><summary>3D graphics · This device</summary>
    <label>Quality<select id="quality"><option value="auto">Automatic</option><option value="battery">Battery saver</option>
    <option value="balanced">Balanced</option><option value="high">High</option><option value="ultra">Ultra</option></select></label>
    <details><summary>Advanced</summary><label>Frame target<select id="fps"><option value="0">Preset</option><option>24</option><option>30</option><option>60</option><option>90</option><option>120</option></select></label>
    <label>Pixel ratio limit<select id="ratio"><option value="0">Preset</option><option>1</option><option>1.5</option><option>2</option><option>3</option><option>4</option></select></label>
    <label>Mesh detail<select id="mesh-detail"><option value="">Preset</option><option value="low">Low</option><option value="full">Full</option></select></label>
    <label>Shadow quality<select id="shadow-detail"><option value="">Preset</option><option value="0">Contact only</option><option value="512">Balanced</option><option value="1024">High</option><option value="2048">Ultra</option></select></label>
    <label><input type="checkbox" id="reflections"> Studio reflections</label>
    <label><input type="checkbox" id="aa"> Antialiasing</label></details>
    <small>Changes take effect immediately.</small></details>`);
  $('#quality').value=graphics.quality||'auto';$('#fps').value=graphics.fps||0;$('#ratio').value=graphics.ratio||0;$('#aa').checked=graphics.aa!==false;
  $('#mesh-detail').value=graphics.detail||'';
  $('#shadow-detail').value=graphics.shadow??'';
  $('#reflections').checked=graphics.reflections!==false;
  $('#graphics').onchange=()=>{
    Object.assign(graphics,{quality:$('#quality').value,fps:Number($('#fps').value),ratio:Number($('#ratio').value),aa:$('#aa').checked,detail:$('#mesh-detail').value,shadow:$('#shadow-detail').value,reflections:$('#reflections').checked});
    localStorage.setItem('odwyn-graphics',JSON.stringify(graphics));
    resetStage();void sync();
  };
  $('#character-choices').before(document.createElement('div'));
  const studio=$('#character-choices').previousElementSibling;
  studio.id='character-studio';studio.hidden=true;
  studio.innerHTML=`<div id="model-host"><img alt=""></div>
    <div class="camera-bar"><select aria-label="Camera" id="camera-angle">
      <option value="18">Portrait</option><option value="0">Front</option><option value="42">Three-quarter</option>
      <option value="90">Side</option><option value="180">Back</option><option value="custom" disabled>Custom view</option></select>
    <input type="range" id="model-zoom" aria-label="Zoom" min=".8" max="2" step=".05" value="1">
    <button type="button" id="model-reset">Reset view</button></div>`;
  const modelHost=$('#model-host');
  $('#character-choices').insertAdjacentHTML('afterend',`<details id="character-create"><summary>Custom creation</summary>
    <p>Local procedural sculpting supports rabbits, owls, robots, foxes, cats, bears, and botanical spirits. Describe color, slender or rounded proportions, height, and ear length. Other details are not interpreted; this is not a general AI model generator.</p>
    <label for="character-prompt">Character description</label><input id="character-prompt" maxlength="160" placeholder="A blue rabbit">
    <button type="button" class="secondary-button" id="character-generate">Sculpt companion</button><p id="character-create-status" role="status"></p></details>`);
  $('#character-generate').onclick=async()=>{
    const button=$('#character-generate'),status=$('#character-create-status'),creationDraft=drafts;button.disabled=true;status.textContent='Sculpting your companion locally…';
    try{
      const creation=await api('/api/character-creations',{prompt:$('#character-prompt').value});
      if(creationDraft!==drafts||!dialog.open)return;
      const type=creation.recipe.base;
      (drafts[type]??={}).creation=creation;
      if(creation.recipe.primary)drafts[type].primary=creation.recipe.primary;
      const choice=$(`#character-choices input[value="${type}"]`);choice.checked=true;choice.dispatchEvent(new Event('input',{bubbles:true}));
      failed=false;modelId=null;studio.scrollIntoView({block:'start',behavior:reduced.matches?'instant':'smooth'});status.textContent='New geometry ready. Rotate to inspect, then Save to keep this creation on this device.';
      await sync();
    }catch(error){status.textContent=error.message;}
    finally{button.disabled=false;}
  };

  const controls=document.createElement('details');
  controls.id='model-style';
  controls.innerHTML=`<summary>Customize 3D · This agent on this device</summary>
    <div class="model-colors">${['primary','secondary','accent','eyes','backdrop'].map(key=>`<label>${key}<input type="color" data-style="${key}"></label>`).join('')}</div>
    <div class="model-selects">
    <label>Finish<select data-style="finish"><option value="">Original</option><option value="matte">Matte</option><option value="satin">Satin</option><option value="glazed">Glazed</option></select></label>
    <label>Tempo<select data-style="speed"><option value=".7">Calm</option><option value="1">Natural</option><option value="1.25">Lively</option></select></label>
    <label>Preview<select id="model-animation"><option>idle</option><option>acknowledge</option><option>working</option><option>waiting</option><option>completion</option></select></label>
    </div><button type="button" class="secondary-button" id="model-defaults">Reset appearance</button>`;
  $('#legacy-character-options').before(controls);
  let drafts={},originalStyles,selected,pendingPortrait,enabled=localStorage.getItem(key)==='true';
  let stage,loading,host,modelLoading,modelId,loaded,version=0,failed=false,inView=true;
  let lastJob,lastStatus,lastChat,portraitMarkup,connected=true,recovering=true,beat,timer;
  function resetStage(){
    stage?.dispose();stage=modelId=loaded=null;failed=false;
  }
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
  function applyStyle(style){
    stage.paint(style);
    if(host!==modelHost)return;
    const defaults={...stage.colors(),backdrop:'#dccab5',finish:'',speed:'1'};
    for(const field of controls.querySelectorAll('[data-style]')){
      const key=field.dataset.style;field.value=style[key]??defaults[key];
    }
    studio.style.setProperty('--backdrop',$('[data-style=backdrop]').value);
  }
  async function sync(){
    const {state,view,conversationId}=context();if(!state)return;
    for(const checkbox of toggles)checkbox.checked=enabled;
    const conversation=state.conversations.find(row=>row.id===conversationId);
    const jobs=state.jobs.filter(job=>job.conversationId===conversationId);
    const job=jobs.find(job=>['running','waiting','takeover','stopping'].includes(job.status))||jobs[0];
    const preview=dialog.open&&!panel.hidden&&!$('#agent-appearance-controls').hidden;
    const actor=conversation?.kind==='room'&&job?state.agents.find(agent=>agent.id===job.agentId):null;
    const chatProfile=resolveProfile(actor?.customization||state.customization,state.appearance,state.owner);
    const markup=avatarSvg(chatProfile);
    if(portraitMarkup!==markup){portrait.innerHTML=markup;portraitMarkup=markup;}
    const profile=preview?resolveProfile({...state.customization,...Object.fromEntries(new FormData($('#customize-form')))},state.appearance,state.owner):chatProfile;
    const id=profile.character;
    studio.hidden=controls.hidden=!preview||!characters[id];
    if(preview&&characters[id]&&selected!==id){
      selected=id;modelHost.querySelector('img').src=characters[id].portrait;
      const camera=drafts[id]?.camera || {};
      $('#camera-angle').value=String(camera.angle===undefined?18:[0,18,42,90,180].includes(camera.angle)&&(!camera.pitch||camera.pitch===9)?camera.angle:'custom');
      $('#model-zoom').value=Number.isFinite(camera.zoom)?camera.zoom:1;
    }
    const target=preview?modelHost:view==='chat'?header:null;
    const chatKey=view==='chat'?conversationId:null;
    const next=preview?$('#model-animation').value:job?.pending||['waiting','takeover'].includes(job?.status)?'waiting':job?.status==='running'?'working':'idle';
    if(!preview && chatKey===lastChat && job?.id===lastJob && lastStatus!==job?.status && job?.status==='completed' && !recovering)playBeat('completion',1100);
    if(!preview){lastChat=chatKey;lastJob=job?.id;lastStatus=job?.status;}
    if(host!==target){
      fallback();visible.disconnect();host=target;inView=true;if(host)visible.observe(host);
    }
    const root=document.documentElement.dataset;
    const animate=enabled&&!reduced.matches&&profile.motion!=='reduced'&&root.motion!=='reduced'&&root.characterMotion!=='false'&&!document.body.classList.contains('mascot-paused');
    const style=(preview?drafts:read(studioKey(actor?.id||state.agentId)))[id]||{};
    const createdPortrait=style.creation?.portrait;
    if(typeof createdPortrait==='string'&&/^\/api\/character-creations\/[a-f0-9]{32}\/portrait\.png$/.test(createdPortrait)){
      modelHost.querySelector('img').src=workspaceUrl(createdPortrait);
      if(!preview){const image=document.createElement('img');image.src=workspaceUrl(createdPortrait);image.alt=chatProfile.name+' companion';portrait.replaceChildren(image);}
    }
    if((!preview&&!animate&&!style.camera&&!style.creation)||failed||!characters[id]||!target||document.hidden||!connected){
      fallback(failed?'Using a static portrait.':undefined);return;
    }
    if(!inView)return;
    const quality=graphics.quality||'auto';
    const compact=target===header && !['high','ultra'].includes(quality);
    const low=graphics.detail==='low'||graphics.detail!=='full'&&(compact||quality==='battery'||quality==='auto'&&(navigator.connection?.saveData||navigator.deviceMemory<=2));
    const creationURL=style.creation?.model;
    const url=typeof creationURL==='string'&&/^\/api\/character-creations\/[a-f0-9]{32}\/model\.glb$/.test(creationURL)?workspaceUrl(creationURL):characters[id].model.replace('.glb',low?'-low.glb':'.glb');
    const request=++version;
    try{
      loading??=new Promise(resolve=>requestAnimationFrame(resolve)).then(()=>import('/character-renderer.bundle.js'));
      const module=await loading;if(request!==version)return;
      stage??=module.createCharacterStage(host,graphics);
      if(stage.canvas.parentElement!==host)stage.attach(host);
      if(loaded!==url){
        if(modelId!==url){
          modelId=url;loaded=null;clearBeat();stage.stop();host.classList.remove('character-live');
          modelLoading=stage.load(url).then(ok=>{if(ok&&modelId===url)loaded=url;return ok;});
        }
        if(!await modelLoading || request!==version)return;
      }
      if(!host.isConnected||!inView)return;
      host.classList.add('character-live');status.textContent=animate?'Motion enabled on this device.':'Motion paused. Drag to rotate.';
      applyStyle(style);
      if(stage.canvas.dataset.cameraKey!==`${preview?'studio':'chat'}:${id}`){
        const camera=style.camera||{};
        stage.view(Number.isFinite(camera.angle)?camera.angle:18,Number.isFinite(camera.zoom)?camera.zoom:1,Number.isFinite(camera.pitch)?camera.pitch:9);
        stage.canvas.dataset.cameraKey=`${preview?'studio':'chat'}:${id}`;
      }
      const changed=!beat&&stage.play(next);
      if(animate)stage.start();
      else if(preview&&changed)stage.seek(next==='idle'?0:.34);
      else stage.stop();
    }catch{if(request===version){failed=true;fallback('Using a static portrait.');}}
  }
  function updateCamera(angle,zoom,pitch=9){
    if(!selected)return;
    (drafts[selected]??={}).camera={angle,zoom,pitch};
    if(stage?.canvas.parentElement===modelHost)stage.view(angle,zoom,pitch);
  }
  $('#camera-angle').oninput=()=>updateCamera(+$('#camera-angle').value,+$('#model-zoom').value);
  $('#model-zoom').oninput=()=>{
    const camera=drafts[selected]?.camera;
    updateCamera(camera?.angle??18,+$('#model-zoom').value,camera?.pitch);
  };
  modelHost.addEventListener('pointerup',()=>{
    if(!stage||!selected)return;
    const camera=stage.camera();
    const saved=drafts[selected]?.camera;
    if(camera.angle===(saved?.angle??18)&&camera.pitch===(saved?.pitch??9))return;
    $('#camera-angle').value='custom';
    (drafts[selected]??={}).camera=camera;
  });
  $('#model-reset').onclick=()=>{
    $('#camera-angle').value=18;
    $('#model-zoom').value=1;
    updateCamera(18,1);
  };
  $('#model-animation').onchange=()=>{
    if(!inView)studio.scrollIntoView({block:'nearest',behavior:'instant'});
  };
  controls.oninput=event=>{
    if(!event.target.dataset.style)return;
    const style=drafts[selected]??={};
    style[event.target.dataset.style]=event.target.value;
    if(stage&&loaded===modelId&&loaded)applyStyle(style);
    event.stopPropagation();
  };
  $('#model-defaults').onclick=()=>{delete drafts[selected];if(stage)stage.canvas.dataset.cameraKey='';void sync();};
  dialog.addEventListener('customization-open',event=>{
    pendingPortrait=null;drafts=event.detail.adding?{}:read(studioKey(context().state.agentId));selected=null;originalStyles=JSON.stringify(drafts);
  });
  dialog.addEventListener('appearance-check',event=>{if(originalStyles!==JSON.stringify(drafts))event.preventDefault();});
  $('#customize-form').addEventListener('submit',()=>{
    try{if(stage&&loaded===modelId&&stage.canvas.parentElement===modelHost)pendingPortrait={key:JSON.stringify(drafts),png:stage.snapshot()};}catch{}
  },true);
  dialog.addEventListener('character-save',event=>{
    const id=event.detail,key=JSON.stringify(drafts);let png=pendingPortrait?.key===key?pendingPortrait.png:undefined;
    try{if(stage&&loaded===modelId&&stage.canvas.parentElement===modelHost)png=stage.snapshot();}catch{}
    try{localStorage.setItem(studioKey(id),key);}

    catch{alert('Agent saved. Device storage is full. 3D color changes could not be saved.');return;}
    if(globalThis.caches)void(async()=>{
      try{
        const cache=await caches.open(portraitCache);
        if(png){const bytes=Uint8Array.from(atob(png.split(',')[1]),char=>char.charCodeAt(0)),blob=new Blob([bytes],{type:'image/png'});await cache.put(portraitPath(id),new Response(blob,{headers:{'content-type':'image/png','x-appearance':encodeURIComponent(key)}}));}
        else await cache.delete(portraitPath(id));
        await updatePortraits();
      }catch{status.textContent='Appearance saved. Static preview could not be cached on this device.';}
    })();
  });
  let portraitFrame;
  new MutationObserver(()=>{if(!portraitFrame)portraitFrame=requestAnimationFrame(()=>{portraitFrame=0;void updatePortraits();});}).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-agent-portrait']});
  addEventListener('pagehide',()=>{for(const url of portraitURLs.values())URL.revokeObjectURL(url);portraitURLs.clear();});

  for(const checkbox of toggles)checkbox.addEventListener('change',()=>{enabled=checkbox.checked;localStorage.setItem(key,String(enabled));if(failed)resetStage();void sync();});
  reduced.addEventListener('change',()=>void sync());
  $('#customize-form').addEventListener('input',()=>queueMicrotask(sync));
  dialog.addEventListener('toggle',()=>void sync());
  new MutationObserver(()=>void sync()).observe(panel,{attributes:true,attributeFilter:['hidden']});
  new MutationObserver(()=>void sync()).observe(document.documentElement,{attributes:true,attributeFilter:['data-character-motion','data-motion']});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){recovering=true;fallback();}else void sync();});
  document.addEventListener('character-unavailable',()=>{failed=true;fallback('Using a static portrait.');});
  document.addEventListener('chat-connection',event=>{
    if(connected===event.detail)return;
    connected=event.detail;recovering=true;if(!connected)fallback();else void sync();
  });
  return {sync,snapshot(){recovering=false;},acknowledge(){playBeat('acknowledge',850);}};
}
