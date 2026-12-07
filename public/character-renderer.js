import {Scene,WebGLRenderer,OrthographicCamera,HemisphereLight,DirectionalLight,AnimationMixer,LoopOnce,LoopRepeat,PMREMGenerator,ACESFilmicToneMapping,SRGBColorSpace} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';

export function createCharacterStage(host){
  const renderer=new WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.outputColorSpace=SRGBColorSpace;
  renderer.toneMapping=ACESFilmicToneMapping;renderer.toneMappingExposure=.95;
  renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;
  const canvas=renderer.domElement;canvas.className='character-canvas';canvas.setAttribute('aria-hidden','true');host.append(canvas);
  const scene=new Scene(),camera=new OrthographicCamera(-1.3,1.3,1.3,-1.3,.1,30);
  camera.position.set(2.4,2.15,6);camera.lookAt(0,1,0);
  const environment=new RoomEnvironment(),pmrem=new PMREMGenerator(renderer),indirect=pmrem.fromScene(environment,.06);
  scene.environment=indirect.texture;scene.environmentIntensity=.4;environment.dispose();pmrem.dispose();
  scene.add(new HemisphereLight('#fff1dc','#a8aea0',1.1));
  const light=new DirectionalLight('#ffe9d1',2);light.position.set(-3,5,5);light.castShadow=true;
  light.shadow.mapSize.set(512,512);light.shadow.camera.left=-2;light.shadow.camera.right=2;light.shadow.camera.top=3;light.shadow.camera.bottom=-2;light.shadow.normalBias=.025;light.shadow.radius=4;scene.add(light);
  const fill=new DirectionalLight('#dae7ec',.7);fill.position.set(3,2,-2);scene.add(fill);
  const loader=new GLTFLoader();let model=null,mixer=null,clips=[],action=null,current='',frame=0,running=false,previous=0,loadVersion=0,samples=[],drawSize=0,settled=false;
  const resize=()=>{const box=canvas.parentElement?.getBoundingClientRect();if(!box)return;const size=Math.max(1,Math.min(320,box.width,box.height));if(size!==drawSize){drawSize=size;renderer.setSize(size,size,false);}};
  const observer=new ResizeObserver(()=>{resize();render();});observer.observe(host);
  function render(){resize();renderer.render(scene,camera);}
  function stop(){running=false;cancelAnimationFrame(frame);previous=0;}
  function tick(time){
    if(!running)return;frame=requestAnimationFrame(tick);
    if(previous && time-previous<1000/30)return;
    mixer?.update(previous?Math.min((time-previous)/1000,.1):0);previous=time;
    const start=performance.now();render();samples.push(performance.now()-start);if(samples.length>60)samples.shift();
    if(samples.length===60){canvas.dataset.renderMs=(samples.slice(10).reduce((a,b)=>a+b,0)/50).toFixed(2);canvas.dataset.triangles=String(renderer.info.render.triangles);}
    if(samples.length===60 && samples.slice(10).reduce((a,b)=>a+b,0)/50>8){stop();host.dispatchEvent(new CustomEvent('character-budget-exceeded',{bubbles:true}));}
  }
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();stop();host.dispatchEvent(new CustomEvent('character-unavailable',{bubbles:true}));});
  function play(state,once=false){
    if(!mixer||state===current)return;const clip=clips.find(clip=>clip.name===state);if(!clip)return;
    settled=false;current=state;canvas.dataset.state=state;samples=[];action?.fadeOut(.15);canvas.dataset.take=String(Number(canvas.dataset.take||0)+1);action=mixer.clipAction(clip).reset().setLoop(once?LoopOnce:LoopRepeat,once?1:Infinity);action.clampWhenFinished=once;action.fadeIn(.15).play();
  }
  function release(){if(!model)return;mixer?.stopAllAction();scene.remove(model);model.traverse(node=>{node.geometry?.dispose();if(node.material){for(const material of Array.isArray(node.material)?node.material:[node.material])material.dispose();}});model=null;}
  return {
    canvas,
    async load(url){
      const version=++loadVersion,gltf=await loader.loadAsync(url);
      if(version!==loadVersion)return false;
      release();canvas.dataset.model=url;model=gltf.scene;model.traverse(node=>{if(node.isMesh){node.castShadow=true;node.receiveShadow=true;}});scene.add(model);
      mixer=new AnimationMixer(model);
      mixer.addEventListener('finished',event=>{if(event.action===action){settled=true;stop();}});
      clips=gltf.animations;current='';renderer.shadowMap.needsUpdate=true;play('idle');render();return true;
    },
    attach(nextHost){host=nextHost;observer.disconnect();nextHost.append(canvas);observer.observe(nextHost);resize();},
    play,
    start(){if(running||settled)return;running=true;frame=requestAnimationFrame(tick);},stop,
    snapshot(){render();return canvas.toDataURL('image/png');},
    metrics(){return {frames:samples.length,meanRenderMs:samples.length?samples.reduce((a,b)=>a+b,0)/samples.length:0,triangles:renderer.info.render.triangles};},
    dispose(){stop();loadVersion++;observer.disconnect();release();indirect.dispose();renderer.dispose();canvas.remove();},
  };
}
