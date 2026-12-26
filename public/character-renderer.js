import {
  Scene, WebGLRenderer, OrthographicCamera, HemisphereLight, DirectionalLight, AnimationMixer,
  LoopOnce, LoopRepeat, PMREMGenerator, ACESFilmicToneMapping, PCFShadowMap, Mesh, PlaneGeometry,
  MeshNormalMaterial, MeshBasicMaterial, MeshStandardMaterial, CanvasTexture
} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';

const levels={
  battery:[1,24,0], balanced:[1.75,45,512], high:[2.5,60,1024], ultra:[4,120,2048]
};

function release(root){
  const resources=new Set();
  root?.traverse(({geometry,material})=>{
    if(!material)return;
    resources.add(geometry); resources.add(material);
    for(const value of Object.values(material))if(value?.isTexture)resources.add(value);
  });
  for(const resource of resources)resource.dispose();
  root?.removeFromParent();
}

export function createCharacterStage(host,settings={}){
  const auto=!levels[settings.quality];
  const constrained=navigator.connection?.saveData || navigator.deviceMemory<=2;
  const [ratio,rate,defaultShadow]=levels[settings.quality]||levels[constrained?'battery':'high'];
  const shadow=["0","512","1024","2048"].includes(settings.shadow)?Number(settings.shadow):defaultShadow;
  const renderer=new WebGLRenderer({alpha:true,antialias:settings.aa!==false});
  renderer.toneMapping=ACESFilmicToneMapping;renderer.toneMappingExposure=.72;
  renderer.shadowMap.enabled=!!shadow;
  renderer.shadowMap.type=PCFShadowMap;
  const canvas=renderer.domElement;
  canvas.className='character-canvas';canvas.setAttribute('aria-hidden','true');host.append(canvas);
  const scene=new Scene(),camera=new OrthographicCamera(-1.26,1.26,1.26,-1.26,.1,30);
  let indirect;
  function reflections(){
    if(indirect||host.clientWidth<100||settings.reflections===false||settings.quality==='battery'&&settings.reflections!==true)return;
    const environment=new RoomEnvironment(),pmrem=new PMREMGenerator(renderer);
    indirect=pmrem.fromScene(environment,0,.1,100,{size:settings.quality==='ultra'?128:64});
    scene.environment=indirect.texture;scene.environmentIntensity=.48;environment.dispose();pmrem.dispose();
  }
  const ambient=new HemisphereLight('#fff6ec','#b1a190',.95);
  const key=new DirectionalLight('#ffefde',2.25);key.position.set(-3,5,4);key.castShadow=true;
  key.shadow.mapSize.setScalar(shadow||256);
  Object.assign(key.shadow.camera,{left:-1.8,right:1.8,top:2.55,bottom:-1.05,near:1,far:11});
  key.shadow.normalBias=.009;key.shadow.radius=3;
  const rim=new DirectionalLight('#d3e8ff',2.5);rim.position.set(2,3,-4);
  scene.add(ambient,key,rim);
  const shade=document.createElement('canvas');shade.width=shade.height=128;
  const ctx=shade.getContext('2d'),falloff=ctx.createRadialGradient(64,64,0,64,64,64);
  falloff.addColorStop(0,'#1f172078');falloff.addColorStop(1,'#1f172000');ctx.fillStyle=falloff;ctx.fillRect(0,0,128,128);
  const contact=new Mesh(new PlaneGeometry(1.8,1.25),new MeshBasicMaterial({map:new CanvasTexture(shade),transparent:true,depthWrite:false}));
  contact.rotation.x=-Math.PI/2;contact.position.y=.002;
  scene.add(contact);
  const inspection={
    neutral:new MeshStandardMaterial({color:0x888888}), normals:new MeshNormalMaterial(),
    wire:new MeshBasicMaterial({wireframe:true,color:0x242633}), silhouette:new MeshBasicMaterial({color:0x000000})
  };
  const loader=new GLTFLoader(),gl=renderer.getContext(),gpu=gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const materials=new Map(),samples=[];
  let pupils=[],look=0,nextLook=0,model,mixer,clips=[],action,current,frame,previous,query,gpuMs,loadMs;
  let frameCount=0,running=false,version=0,angle,zoom,pitch,scale=1,target=settings.fps||rate,slow=0,speed=1;

  function view(yaw=18,magnification=1,elevation=9){
    angle=yaw;zoom=Math.max(.72,Math.min(magnification,2.4));pitch=Math.max(0,Math.min(elevation,50));
    const a=angle*Math.PI/180,b=pitch*Math.PI/180,y=1.02+Math.max(0,zoom-1)*.17;
    camera.position.set(Math.sin(a)*Math.cos(b)*7,y+7*Math.sin(b),Math.cos(a)*Math.cos(b)*7);
    camera.lookAt(0,y,0);camera.zoom=zoom;camera.updateProjectionMatrix();
    if(model&&!settings.capture)render();
  }
  view();
  let drag;
  canvas.onpointerdown=e=>{
    if(!e.isPrimary)return;
    canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,angle,pitch};
  };
  canvas.onpointermove=e=>{if(e.isPrimary&&drag)view(drag.angle+(drag.x-e.clientX)*.65,zoom,drag.pitch+(e.clientY-drag.y)*.35);};
  canvas.onlostpointercapture=()=>{drag=null;};

  function resize(){
    const pixels=Math.min(host.clientHeight,host.clientWidth)*Math.min(devicePixelRatio,settings.ratio||ratio)*scale;
    const size=Math.max(1,Math.min(renderer.capabilities.maxTextureSize,Math.round(pixels)));
    reflections();
    ambient.intensity=indirect ? .95 : 2;
    renderer.shadowMap.enabled=!!shadow&&size>96;
    if(canvas.width!==size)renderer.setSize(size,size,false);
  }
  const observer=new ResizeObserver(()=>{if(model&&canvas.isConnected&&!settings.capture){resize();render();}});observer.observe(host);

  function render(){
    if(query&&gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)){
      if(!gl.getParameter(gpu.GPU_DISJOINT_EXT))gpuMs=gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6;
      gl.deleteQuery(query);query=null;
    }
    const measure=gpu&&!query&&++frameCount%15===0;
    if(measure){query=gl.createQuery();gl.beginQuery(gpu.TIME_ELAPSED_EXT,query);}
    renderer.render(scene,camera);
    if(measure)gl.endQuery(gpu.TIME_ELAPSED_EXT);
  }
  function metrics(){
    const {triangles,calls}=renderer.info.render;
    const meanFrameMs=samples.reduce((a,b)=>a+b,0)/(samples.length||1);
    return {loadMs,meanFrameMs,gpuMs,frames:samples.length,triangles,calls,pixels:canvas.width,target,...renderer.info.memory};
  }
  function stop(){running=false;cancelAnimationFrame(frame);previous=0;}
  function tick(time){
    if(!running)return;
    frame=requestAnimationFrame(tick);
    if(previous&&time-previous<1000/target-1)return;
    if(previous){
      samples.push(time-previous);
      advance(Math.min((time-previous)/1000,.15)*speed);
      if(samples.length>90)samples.shift();
      // Downshift only after sustained missed frames. Avoid oscillating on a warm device.
      if(auto&&samples.length===90&&scale>.55){
        slow=metrics().meanFrameMs>1450/target?slow+1:0;
        if(slow>=12){scale*=.78;target=Math.max(24,target*.75);resize();samples.length=slow=0;}
      }
    }
    if(current==='idle'&&time>nextLook){
      look=.011*(Math.random()*2-1);
      nextLook=time+1800+Math.random()*3500;
    }
    for(const [eye,x] of pupils)eye.position.x+=.22*(x+(current==='idle'?look:0)-eye.position.x);
    previous=time;render();
  }
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();stop();host.dispatchEvent(new CustomEvent('character-unavailable',{bubbles:true}));
  });
  let transition;
  function advance(delta){
    if(transition){
      transition.elapsed+=delta;
      const t=Math.min(1,transition.elapsed/.22);
      const blend=t*t*(3-2*t);
      for(const [outgoing,weight] of transition.from){
        outgoing.setEffectiveWeight(weight*(1-blend));
        if(t===1)outgoing.stop();
      }
      action.setEffectiveWeight(transition.initial+(1-transition.initial)*blend);
      if(t===1)transition=null;
    }
    mixer?.update(delta);
  }
  function play(state,once=false){
    if(!mixer||state===current)return;
    const clip=clips.find(clip=>clip.name===state);if(!clip)return;
    current=state;canvas.dataset.state=state;
    // Preserve every contributing pose when another state interrupts a blend.
    const next=mixer.clipAction(clip);
    const active=clips.map(c=>mixer.existingAction(c)).filter(a=>a?.isScheduled());
    const initial=next.isScheduled()?next.getEffectiveWeight():0;
    const from=active.filter(a=>a!==next).map(a=>[a,a.getEffectiveWeight()]);
    transition=from.length?{from,initial,elapsed:0}:null;
    canvas.dataset.take=String(Number(canvas.dataset.take||0)+1);
    action=next;
    if(!initial)action.reset();
    action.paused=false;
    action.setLoop(once?LoopOnce:LoopRepeat,once?1:Infinity);
    if(state==='idle'&&!settings.capture)action.timeScale=.9+Math.random()*.2;
    action.clampWhenFinished=once;action.setEffectiveWeight(transition?initial:1).play();
    return true;
  }
  function paint(style={}){
    speed=Number(style.speed)||1;
    for(const [material,original] of materials){
      material.color.copy(original.color);
      if(/^#[0-9a-f]{6}$/i.test(style[material.name]))material.color.set(style[material.name]);
      material.roughness=original.roughness;
      if(material.name==='primary'||material.name==='secondary'){
        if(style.finish==='satin')material.roughness=.42;
        if(style.finish==='glazed')material.roughness=.18;
        if(style.finish==='matte')material.roughness=.96;
      }
    }
    if(model&&!running)render();
  }
  return {
    canvas,view,play,paint,metrics,stop,
    camera(){return {angle,zoom,pitch};},
    async load(url){
      const request=++version,start=performance.now(),gltf=await loader.loadAsync(url);
      if(request!==version){release(gltf.scene);return false;}
      mixer?.stopAllAction();release(model);materials.clear();
      model=gltf.scene;pupils=[];
      model.traverse(node=>{
        if(/-eye-[01]$/.test(node.name))pupils.push([node,node.position.x]);
        if(!node.isMesh)return;
        node.castShadow=!node.material.transparent;node.receiveShadow=true;
        const m=node.material;
        materials.set(m,{color:m.color.clone(),roughness:m.roughness});
      });
      scene.add(model);mixer=new AnimationMixer(model);clips=gltf.animations;
      current=action=null;samples.length=0;
      play('idle');resize();render();
      loadMs=performance.now()-start;canvas.dataset.model=url;
      return true;
    },
    colors(){return Object.fromEntries([...materials].map(([m,o])=>[m.name,'#'+o.color.getHexString()]));},
    inspect(mode,light){
      scene.overrideMaterial=inspection[mode]||null;
      contact.visible=!scene.overrideMaterial;
      key.color.set(light==='sunset'?'#ffba7a':light==='cool'?'#c7deff':'#ffefde');
      key.position.x=light==='cool'?4:-3;
      renderer.toneMappingExposure=light==='sunset' ? .64 : .72;
      if(!settings.capture)render();
    },
    attach(nextHost){host=nextHost;observer.disconnect();host.append(canvas);observer.observe(host);view();resize();},
    start(){if(!running){running=true;frame=requestAnimationFrame(tick);}},
    ...(settings.capture?{step(delta){advance(delta);render();}}:{}),
    seek(fraction){
      stop();
      if(!action)return;
      transition=null;
      for(const clip of clips){
        const previous=mixer.existingAction(clip);
        if(previous!==action)previous?.stop();
      }
      action.stopFading().setEffectiveWeight(1);action.time=action.getClip().duration*fraction;
      mixer.update(0);render();
    },
    snapshot(){resize();render();return canvas.toDataURL('image/png');},
    dispose(){
      stop();version++;observer.disconnect();mixer?.stopAllAction();release(scene);
      for(const m of Object.values(inspection))m.dispose();
      if(query)gl.deleteQuery(query);
      key.shadow.dispose();indirect?.dispose();renderer.dispose();canvas.remove();
    }
  };
}
