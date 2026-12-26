import {appearanceVars, contrast, mixColor as mix} from './profile.js';

const presets = {
  Porcelain:['#f7f5f0','#232122','#af4726','#201f21','#ffa17d'],
  Graphite:['#eff0f2','#20232b','#434e64','#191c24','#d3dcf0'],
  Midnight:['#edf1fa','#131f3d','#3152a7','#0a1024','#96baff'],
  Ocean:['#eaf6f9','#10394e','#006c89','#072433','#6bdefc'],
  Forest:['#e4efe9','#162f23','#236444','#11251c','#99deb1'],
  Sage:['#edf2e7','#2a3825','#526832','#20291d','#c0dfa0'],
  Lavender:['#f4f0fc','#2f234b','#6b4aaa','#221934','#cdb5ff'],
  Rose:['#fff1f3','#492130','#ab315a','#331726','#ffabcb'],
  Amber:['#fff5df','#462713','#a44b00','#302115','#ffcd62'],
  Sunset:['#ffefe7','#45201b','#ae3721','#341b1a','#ff927b'],
  Arctic:['#edf6ff','#162d4a','#0c5896','#0f1e2e','#88d4ff'],
  Monochrome:['#f4f4f4','#141414','#333333','#161616','#dddddd']
};
const colors = {
  orange:'Primary accent',paper:'Background',secondary:'Secondary accent',tertiary:'Tertiary accent',surface:'Elevated surface',reading:'Reading',navigation:'Navigation',sidebar:'Sidebar','dock-surface':'Dock',dialog:'Dialog',tint:'Glass tint',highlight:'Glass highlight',line:'Border',divider:'Divider',ink:'Primary text',muted:'Secondary text',subtle:'Muted text',link:'Links',focus:'Focus',selected:'Selection',wash:'Hover','user-message':'User message','assistant-message':'Assistant message','composer-surface':'Composer','agent-accent':'Agent accent',green:'Success',warning:'Warning',danger:'Error',info:'Info'
};
const glass = {
  'Solid':[100,0,100,0,0,65,15,0],'Subtle glass':[92,12,115,24,10,45,35,8],
  'Balanced glass':[86,24,145,54,26,36,55,28],'Liquid glass':[72,32,165,80,42,30,67,60]
};
const motion = {Minimal:[0,0,100,0],Balanced:[75,30,100,40],Expressive:[100,80,90,90]};
const materialRanges={opacity:[55,100],blur:[0,40],saturation:[50,200],edge:[0,100],reflection:[0,100],border:[0,100],depth:[0,100],distortion:[0,100]};
const motionRanges={motion:[0,100],spring:[0,100],speed:[50,200],deformation:[0,100]};
const sceneRanges={angle:[0,360],x:[0,100],y:[0,100],intensity:[0,100],dim:[0,100],softness:[0,24],overlay:[0,100]};
const ranges={...materialRanges,...motionRanges,...sceneRanges};
const zip=(fields,list)=>Object.fromEntries(Object.keys(fields).map((key,i)=>[key,list[i]]));
const scene={background:'Ambient',angle:135,x:50,y:50,intensity:45,dim:5,softness:0,overlay:65,fit:'Cover',stops:[{color:'#7bbfba',at:0,alpha:55},{color:'#ebbf90',at:50,alpha:40},{color:'#dbabcc',at:100,alpha:50}]};
const options={mode:['System','Light','Dark'],background:['Solid','Ambient','Linear','Radial','Mesh','Image'],fit:['Cover','Contain']};
const flags=['linked','character','ambient','auto'];
const black='#000000',white='#ffffff';
const readable=(surface)=>contrast(white,surface)>contrast(black,surface)?white:black;
function palette(paper,ink,orange,dark,surface=mix(paper,white,dark?.06:.8)){
  const secondary=mix(ink,orange,.58),line=mix(surface,ink,.18);
  return {paper,ink,orange,surface,secondary,tertiary:mix(ink,orange,.32),reading:surface,navigation:surface,sidebar:mix(paper,ink,.04),'dock-surface':surface,dialog:surface,tint:surface,highlight:white,line,divider:mix(line,surface,.35),muted:mix(ink,surface,.22),subtle:mix(ink,surface,.32),link:secondary,focus:secondary,selected:mix(surface,orange,.16),wash:mix(surface,orange,.08),'user-message':mix(surface,orange,.12),'assistant-message':surface,'composer-surface':surface,'agent-accent':orange,green:dark?'#84dfb9':'#1b6844',warning:dark?'#ffce88':'#864400',danger:dark?'#ffa6a6':'#a62536',info:dark?'#8cd7ff':'#225891'};
}
function pair([paper,ink,accent,night,bright]){
  return {light:palette(paper,ink,accent,false),dark:palette(night,mix(paper,white,.3),bright,true)};
}
export function migrate(appearance={}){
  const v=appearanceVars(appearance), side=v.scheme;
  return {version:1,name:'My theme',mode:side==='dark'?'Dark':'Light',linked:false,character:true,ambient:false,auto:false,...pair(presets.Porcelain),[side]:palette(v.paper,v.ink,v.orange,side==='dark',v.surface),...structuredClone(scene),...zip(materialRanges,glass['Balanced glass']),...zip(motionRanges,motion[appearance.motion==='reduced'?'Minimal':'Balanced']),opacity:v['ui-opacity'],blur:v['ui-blur'],depth:v['ui-depth']};
}
const hex=v=>typeof v==='string' && /^#[\da-f]{6}$/i.test(v);
const keys=(value,template)=>value && Object.getPrototypeOf(value)===Object.prototype && Object.keys(value).length===Object.keys(template).length && Object.keys(template).every(k=>Object.hasOwn(value,k));
export function parseTheme(text){
  if(typeof text!=='string'||text.length>16384||new TextEncoder().encode(text).length>16384) throw Error('Theme exceeds 16 KB.');
  const t=JSON.parse(text),pct=x=>Number.isFinite(x)&&x>=0&&x<=100;
  if(!keys(t,migrate()) || t.version!==1 || typeof t.name!=='string' || !t.name.trim() || t.name.length>48 || /[\u0000-\u001f\u007f]/.test(t.name) ||
    !['dark','light'].every(side=>keys(t[side],colors)&&Object.values(t[side]).every(hex)) ||
    !flags.every(k=>typeof t[k]==='boolean') || !Object.entries(options).every(([k,choices])=>choices.includes(t[k])) ||
    !Object.entries(ranges).every(([k,[min,max]])=>Number.isFinite(t[k])&&t[k]>=min&&t[k]<=max) ||
    !Array.isArray(t.stops)||t.stops.length<2||t.stops.length>8||!t.stops.every(s=>keys(s,scene.stops[0])&&hex(s.color)&&pct(s.at)&&pct(s.alpha)))throw Error('Invalid Odwyn v1 theme.');
  return t;
}

function environmentStops(t,p){
  return t.background==='Ambient'?[{color:p.orange,alpha:25,at:0},{color:p.secondary,alpha:20,at:85}]:t.stops;
}
function contrastChecks(p,t,samples){
  const air=[p.paper];
  if(t.background==='Image'){
    for(const c of samples)air.push(mix(mix(c,p.paper,t.overlay/100),black,t.dim/100));
  }else if(t.background!=='Solid'){
    for(const s of environmentStops(t,p))air.push(mix(p.paper,s.color,s.alpha*t.intensity/10000));
  }
  const glass=['tint','navigation','dock-surface','composer-surface'].flatMap(k=>air.map(c=>mix(c,p[k],t.opacity/100)));
  const panels=[p.surface,p.sidebar,p.reading,p.selected,p.wash,p.dialog];
  const base=[...air,...panels,...glass];
  return {ink:[...base,p['user-message'],p['assistant-message']],muted:base,subtle:[p.surface,p.dialog],secondary:base,
    link:[p.reading,p.surface,p['assistant-message']],focus:[...air,...panels],
    ...Object.fromEntries(['green','danger','info','warning'].map(k=>[k,[p.surface,p.dialog,...air]]))};
}
export function correct(p,t,fix=false,samples=[]){
  const result={...p},issues=[],ratios={},adjusted=[];
  for(const [key,surfaces] of Object.entries(contrastChecks(p,t,samples))){
    const score=c=>Math.min(...surfaces.map(s=>contrast(c,s))),target=key==='focus'?3:4.5;
    const name=colors[key];
    if(score(p[key])<target){
      issues.push(name);
      if(fix){
        const end=score(black)>score(white)?black:white;
        // Mixed dark and light backgrounds can have no common accessible foreground.
        if(score(end)>=target){
          for(let i=1;i<=32;i++){
            const next=mix(p[key],end,i/32);
            if(score(next)>=target){result[key]=next;adjusted.push(name);break;}
          }
        }
      }
    }
    ratios[name]=score(result[key]);
  }
  return {result,issues,ratios,adjusted};
}

function environment(t,p,img){
  if(t.background==='Image'&&img){
    const overlay='color-mix(in srgb,'+p.paper+' '+t.overlay+'%,transparent)',shade='rgb(0 0 0 / '+t.dim+'%)';
    return `linear-gradient(${shade},${shade}),linear-gradient(${overlay},${overlay}),url("${img}") ${t.x}% ${t.y}% / ${t.fit.toLowerCase()} no-repeat ${p.paper}`;
  }
  if(t.background==='Solid'||t.background==='Image')return p.paper;
  const stops=environmentStops(t,p);
  const rgba=s=>`color-mix(in srgb,${s.color} ${s.alpha*t.intensity/100}%,transparent)`;
  if(['Linear','Radial'].includes(t.background)){
    const head=t.background==='Linear'?`linear-gradient(${t.angle}deg`:`radial-gradient(at ${t.x}% ${t.y}%`;
    return head+','+[...stops].sort((a,b)=>a.at-b.at).map(s=>rgba(s)+' '+s.at+'%').join(',')+'),'+p.paper;
  }
  return stops.map((s,i)=>`radial-gradient(at ${s.at}% ${i%2?100-t.y/2:t.y/2}%,${rgba(s)},transparent 68%)`).join(',')+','+p.paper;
}

function paint(node,t,side,image){
  const img=t.background==='Image'&&image?.render(t.softness);
  const report=correct(t[side],t,t.auto,image?.samples);
  const p=report.result;
  const tint=(base,n)=>`color-mix(in srgb,${base} ${n}%,transparent)`;
  const hasBackdrop=globalThis.CSS?.supports?.('backdrop-filter','blur(1px)')||globalThis.CSS?.supports?.('-webkit-backdrop-filter','blur(1px)');
  const opacity=matchMedia('(prefers-reduced-transparency: reduce)').matches||!hasBackdrop?100:t.opacity;
  const spring=`cubic-bezier(.21,.9,.27,${1+t.spring/180})`;
  const vars={...p,scheme:side,'accent-ink':readable(p.orange),'orange-deep':p.secondary,'orange-light':p.selected,'green-light':mix(p.green,p.surface,.85),'shadow-ink':side==='dark'?black:p.ink,
    environment:environment(t,p,img),'ui-opacity':opacity,'ui-depth':t.depth,'ui-blur':opacity===100?0:t.blur,
    'glass-fill':tint(p.tint,opacity),'glass-elevated':tint(p.dialog,(opacity+100)/2),'glass-card-fill':p.reading,
    'glass-blur':opacity===100?'none':`blur(${t.blur}px) saturate(${t.saturation}%)`,
    'glass-border':tint(p.line,t.border),'glass-bevel':`inset 0 1px ${t.distortion/20}px ${tint(p.highlight,t.edge)}`,
    'glass-sheen':`linear-gradient(150deg,${tint(p.highlight,t.reflection)},transparent ${30+t.distortion/3}%)`,
    duration:(t.motion?Math.round((100+t.motion*2)*100/t.speed):0)+'ms',spring,ease:spring,deform:t.deformation/100};
  for(const k of ['dock-surface','composer-surface','navigation'])vars[k]=tint(p[k],opacity);
  for(const [key,v] of Object.entries(vars))node.style.setProperty('--'+key,v,'important');
  node.dataset.scheme=side;
  node.dataset.reduceMotion=String(!t.motion);
  node.dataset.characterMotion=String(t.character);
  node.dataset.ambient=String(t.ambient&&!!t.motion);
  node.dataset.image=String(t.background==="Image");
  return {fields:Object.keys(vars),...report};
}

const prefix='odwyn-studio-v1';
let db={saved:[],use:[],favorites:[],recent:[]},workspace,agent,appearance={},profile=null,applied,appliedProfile='',original={},dark,root,revision=0;
const scopes=()=>['Application',workspace,...agent?['agent/'+workspace+'/'+agent]:[]];
const active=id=>db.saved.find(s=>s.id===db.use.find(u=>u.scope===id)?.id);
const inherited=id=>scopes().slice(0,scopes().indexOf(id)+1).reverse().map(active).find(Boolean);
const randomId=()=>[...crypto.getRandomValues(new Uint8Array(18))].map(n=>n.toString(16).padStart(2,'0')).join('');
const urlFor=record=>'/theme-image/'+(record.asset||record.id);
const preferred=t=>t.mode==='System'?(dark.matches?'dark':'light'):t.mode.toLowerCase();

function readLibrary(){
  const stored=JSON.parse(localStorage.getItem(prefix)),id=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s);
  if(stored?.saved.every(s=>id(s.id)&&(!s.asset||id(s.asset))&&parseTheme(JSON.stringify(s.theme)))&&
    stored.use.every(u=>typeof u.scope==='string'&&id(u.id))&&stored.recent.every(hex)&&stored.favorites.every(hex))db=stored;
}
async function decode(blob,resize=false){
  if(!blob)return;
  const bitmap=await createImageBitmap(blob);
  const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=canvas.getContext('2d');
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  bitmap.close();
  if(resize)blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.9));
  if(!blob)throw Error('Image conversion failed.');
  const sample=document.createElement('canvas');
  sample.width=sample.height=8;
  const pixels=sample.getContext('2d');
  pixels.drawImage(canvas,0,0,8,8);
  const data=pixels.getImageData(0,0,8,8).data;
  const hues=Array.from({length:64},(_,i)=>rgbHex(data.slice(i*4,i*4+3))).sort((a,b)=>contrast(a,black)-contrast(b,black));
  const samples=[hues[0],hues[21],hues[42],hues[63]];
  let softness,url;
  return {blob,hues,samples,render(blur){
    if(softness===blur)return url;
    const output=document.createElement('canvas');
    output.width=canvas.width;output.height=canvas.height;
    const context=output.getContext('2d');
    context.filter='blur('+blur+'px)';
    context.drawImage(canvas,0,0);
    softness=blur;
    return url=output.toDataURL('image/jpeg',.86);
  }};
}
async function readImage(record){
  if(!record||record.asset===null||!globalThis.caches)return;
  const response=await (await caches.open(prefix)).match(urlFor(record));
  if(response)return decode(await response.blob());
}
async function forgetImage(record){
  if(!record||record.asset===null||!globalThis.caches)return;
  await (await caches.open(prefix)).delete(urlFor(record));
}
export function syncTheme(id,a=appearance,p=profile){
  agent=id;appearance=a;profile=p;
  const selected=inherited(scopes().at(-1)),t=selected?.theme;
  const signature=JSON.stringify([id,a,p]);
  if(applied===selected&&appliedProfile===signature&&(!selected||root.style.getPropertyPriority('--ink')))return;
  appliedProfile=signature;const current=++revision;
  if(applied){
    for(const [name,[value,priority]] of original)if(root.style.getPropertyPriority(name)==='important')root.style.setProperty(name,value,priority);
    for(const key of ['reduceMotion','characterMotion','ambient','image'])delete root.dataset[key];
    root.dataset.scheme=root.style.getPropertyValue('--scheme')||'light';
  }
  applied=selected;
  const meta=document.querySelector('meta[name=theme-color]');
  if(!t){meta.content=root.style.getPropertyValue('--paper');return;}
  const before=new Map([...root.style].map(k=>[k,[root.style.getPropertyValue(k),root.style.getPropertyPriority(k)]]));
  const side=preferred(t);
  const legacy=agent&&profile?.overrideWorkspace&&!active(scopes().at(-1))?appearanceVars({...appearance,palette:profile.palette,customColors:{}}):null;
  const actualSide=legacy?.scheme||side;
  const effective=legacy?{...t,[actualSide]:{...palette(legacy.paper,legacy.ink,legacy.orange,actualSide==='dark',legacy.surface),...Object.fromEntries(Object.entries(legacy).filter(([key])=>Object.hasOwn(colors,key)))}}:t;
  const {fields}=paint(root,effective,actualSide);
  const applyLegacy=()=>{if(legacy){
    for(const [key,value] of Object.entries(legacy))if(!key.startsWith('ui-')){root.style.setProperty('--'+key,value,'important');if(!fields.includes(key))fields.push(key);}
    root.dataset.scheme=legacy.scheme;
  }};
  applyLegacy();
  meta.content=root.style.getPropertyValue('--paper');
  original=fields.map(k=>['--'+k,before.get('--'+k)||['','']]);
  if(t.background==='Image')readImage(selected).then(image=>{
    if(image&&current===revision&&selected===applied&&side===preferred(t)){paint(root,effective,actualSide,image);applyLegacy();}
  }).catch(()=>{});
}
function persist(next){
  localStorage.setItem(prefix,JSON.stringify(next));db=next;
  syncTheme(agent);
}


const clamp=(n,max=1)=>Math.max(0,Math.min(max,n));
const rgbHex=rgb=>'#'+Array.from(rgb,n=>Math.round(clamp(n,255)).toString(16).padStart(2,'0')).join('');
const channels=value=>[1,3,5].map(i=>parseInt(value.slice(i,i+2),16)/255);

// OKLab matrices by Björn Ottosson. Preserve lightness and hue by reducing chroma at the sRGB gamut boundary.
export function oklch(hex){
  const [r,g,b]=channels(hex).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
  const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b);
  const m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b);
  const s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
  const a=1.9779984951*l-2.428592205*m+.4505937099*s;
  const d=.0259040371*l+.7827717662*m-.808675766*s;
  return [.2104542553*l+.793617785*m-.0040720468*s,Math.hypot(a,d),(Math.atan2(d,a)*180/Math.PI+360)%360];
}
export function fromLCH(lightness,chroma,hue){
  const L=clamp(lightness),angle=hue*Math.PI/180;
  let high=clamp(chroma,.4),low=0,c=high,values;
  for(let i=0;i<14;i++){
    const a=c*Math.cos(angle),b=c*Math.sin(angle);
    const l=(L+.3963377774*a+.2158037573*b)**3;
    const m=(L-.1055613458*a-.0638541728*b)**3;
    const s=(L-.0894841775*a-1.291485548*b)**3;
    values=[4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s];
    if(values.every(n=>n>=-1e-6 && n<=1.000001)){
      if(i===0)break;
      low=c;
    }else high=c;
    c=(low+high)/2;
  }
  return rgbHex(values.map(n=>255*(n<=.0031308?12.92*n:1.055*n**(1/2.4)-.055)));
}
function asHex(value){
  if(hex(value))return value.toLowerCase();
  const lch=/^oklch\(([\d.]+)(%?)\s+([\d.]+)(%?)\s+([+-]?[\d.]+)(?:deg)?\)$/i.exec(value);
  if(lch&&[1,3,5].every(i=>Number.isFinite(+lch[i])))return fromLCH(+lch[1]/(lch[2]?100:1),+lch[3]/(lch[4]?250:1),+lch[5]%360);
  if(!/^(rgb|hsl)\([+\-\d.%,\s]+\)$/i.test(value)||!CSS.supports('color',value))throw Error('Enter #rrggbb, RGB, HSL or OKLCH.');
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle=value;ctx.fillRect(0,0,1,1);
  const rgb=ctx.getImageData(0,0,1,1).data;
  if(rgb[3]!==255)throw Error('Use opacity on a glass surface or gradient stop.');
  return rgbHex(rgb.slice(0,3));
}
function hsl(value){
  const [r,g,b]=channels(value);
  const hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo,l=(hi+lo)/2;
  const h=!d?0:hi===r?(g-b)/d:hi===g?2+(b-r)/d:4+(r-g)/d;
  return [(h*60+360)%360,d?100*d/(1-Math.abs(2*l-1)):0,100*l].map(Math.round);
}
const schemes={Monochromatic:[0,0],Analogous:[35,-35],Complementary:[180,0],'Split complementary':[150,210],Triadic:[120,240],Neutral:[0,0],Custom:[]};
function harmony(base,name,isDark,shuffle){
  const [l,c,h]=oklch(base.orange),angle=shuffle?Math.random()*360:h;
  const chroma=name==='Neutral'?.014:c, [a,b]=schemes[name];
  const color=(offset,light,amount=chroma)=>fromLCH(light,amount,angle+offset);
  const generated=palette(color(0,isDark?.19:.966,Math.min(.018,chroma)),color(b||0,isDark?.94:.23,Math.min(.04,chroma)),color(0,l),isDark);
  generated.secondary=name==='Custom'?base.secondary:color(a,isDark?.8:.42);
  generated.tertiary=name==='Custom'?base.tertiary:color(b,isDark?.9:.35);
  return generated;
}
function matchColor(v,key,isDark){
  if(key==='highlight')return v;
  const [l,c,h]=oklch(v);
  const target=isDark?clamp(1.12-l,.94):clamp(1.14-l,.99);
  return fromLCH(target,c,h);
}

const select=(id,label,list)=>`<label>${label}<select id="ts-${id}" aria-label="${label}">${list.map(x=>'<option>'+x+'</option>').join('')}</select></label>`;
const buttons=names=>names.map(name=>`<button type="button" data-action="${name}">${name}</button>`).join('');
const toggle=(key,label)=>`<label class="ts-check"><input id="ts-${key}" type="checkbox">${label}</label>`;
const names={opacity:'Opacity',blur:'Blur',saturation:'Saturation',edge:'Edge highlight',reflection:'Reflection',border:'Border',depth:'Shadow',distortion:'Edge diffusion',motion:'Intensity',spring:'Spring',speed:'Speed',deformation:'Deformation',angle:'Angle',x:'Horizontal',y:'Vertical',intensity:'Intensity',dim:'Dimming',softness:'Image blur',overlay:'Overlay'};
const slider=(id,label,[min,max])=>`<label class="ts-slide">${label}<input type="range" min="${min}" max="${max}" id="ts-${id}" aria-label="${label}"><output for="ts-${id}"></output></label>`;
const controls=fields=>Object.entries(fields).map(([k,r])=>`<div data-control="${k}">${slider(k,names[k],r)}<button type="button" data-reset="${k}" aria-label="Reset ${names[k].toLowerCase()}">↺</button></div>`).join('');
const presetsFor=(id,label,map)=>select(id,label,[...Object.keys(map),'Custom']);
function studio(){
  const d=document.createElement('dialog');
  d.id='theme-studio';
  d.setAttribute('aria-label','Theme Studio');
  d.innerHTML=`
  <header class="modal-top">
    <strong>Theme Studio</strong><button type="button" data-action="Undo" aria-label="Undo" title="Undo">↶</button>${buttons(['Cancel','Save'])}
  </header>
  <section>
    <article>
      <div class="ts-preview-controls">${select('device','Preview',['Desktop','Mobile'])}${select('side','Palette',['Light','Dark'])}${select('screen','View',['Chat','Dashboard','Settings'])}</div>
      <div id="ts-demo" aria-hidden="true">
        <aside><b>Odwyn</b><span>Home</span><span>Chats</span><span>Agents</span></aside>
        <main>
          <div class="ts-identity"><img alt="" src="/characters/nori.png">Nori</div>
          <div data-demo="Chat"><span>Plan a walk</span><p>Let's follow the river trail.</p><section>Message Nori… <b>↑</b></section></div>
          <div data-demo="Dashboard" hidden><b>Recent chats</b><p>River trail · Now</p><div class="ts-popover"><span>✓ Available</span><em>! Offline</em></div></div>
          <div data-demo="Settings" hidden><p>Notifications <i></i></p><div class="ts-mock-input">Workspace name</div><span>Cancel</span> <b>Save</b></div>
          <nav>Home<span>Chats</span>Tools · Agents</nav>
        </main>
      </div>
      <div class="ts-compare">${toggle('compare','Compare saved')}<span id="ts-contrast"></span><button type="button" id="ts-expand" aria-expanded="false" aria-controls="ts-demo">Expand</button></div>
      <small id="ts-report"></small>
    </article>
    <form>
      <div>${select('scope','On this device',[])}${select('saved','Theme',[])}</div>
      <div class="ts-parent"><small id="ts-parent"></small>${buttons(['Inherit'])}</div>
      <div>${select('mode','Appearance',options.mode)}${toggle('linked','Link palettes')}</div>
      <div id="ts-presets" role="group" aria-label="Presets">${buttons(Object.keys(presets))}</div>
      <div>${presetsFor('glass','Material',glass)}${presetsFor('movement','Motion',motion)}</div>
      <div class="ts-color-row">${select('color','Color',Object.values(colors))}<input type="color" aria-label="Pick color" id="ts-picker"><input id="ts-hex" aria-label="HEX, RGB, HSL or OKLCH" maxlength="80" spellcheck="false"><button type="button" data-action="Reset color" aria-label="Reset color">↺</button></div>
      <details id="ts-advanced"><summary>Advanced color</summary>
        <small>Type HEX, RGB, HSL or OKLCH above. Pick a shade or use the sliders.</small>
        <div id="ts-spectrum" aria-hidden="true"></div>
        ${['Hue','Saturation','Lightness'].map((x,i)=>slider('h'+i,x,[0,i?100:360])).join('')}
        <div id="ts-alpha-row">${slider('alpha','Glass opacity',materialRanges.opacity)}</div>
        <div id="ts-tones" role="group" aria-label="OKLCH lightness scale"></div>
        <div>${toggle('lock','Lock color')}${buttons(['Favorite',...window.EyeDropper?['Sample']:[]])}</div>
        <small id="ts-history-label">Favorites and recent colors</small><div id="ts-swatches" role="group" aria-labelledby="ts-history-label"></div>
        <div>${select('harmony','Harmony',Object.keys(schemes))}${buttons(['Generate','Shuffle'])}</div>
        <div>${toggle('auto','Auto-adjust text')}${buttons(['Fix contrast'])}</div>
        <small id="ts-audit" aria-live="polite"></small>
      </details>
      <details id="ts-scene"><summary>Background</summary>
        <div>${select('background','Style',options.background)}${buttons(['Reset background'])}</div>
        <section id="ts-gradient"><div id="ts-stops"></div>${buttons(['Add stop','Drop stop'])}</section>
        <section id="ts-photo">
          <label>Local image<input id="ts-image" type="file" accept="image/png,image/jpeg,image/webp"></label>
          <small>Up to 12 MB. Only stored on this device.</small>
          <div>${select('fit','Fit',options.fit)}${buttons(['Extract','Remove'])}</div>
        </section>
        ${controls(sceneRanges)}
      </details>
      <details id="ts-material"><summary>Glass and motion</summary>
        <div>${buttons(Object.keys(glass))}</div>${controls(materialRanges)}
        <div>${buttons(Object.keys(motion))}</div>${controls(motionRanges)}
        ${toggle('character','Character animation')}${toggle('ambient','Ambient movement')}
        <small>Character animation also requires 3D motion in chat. Your device accessibility settings take priority.</small>
      </details>
      <div class="ts-library"><label>Name<input id="ts-name" required maxlength="48"></label>${buttons(['New','Duplicate','Delete'])}</div>
      <div>${buttons(['Reset theme','Export','Import'])}<input hidden id="ts-import" type="file" accept=".json"></div>
    </form>
  </section><footer role="status"></footer>`;
  document.body.append(d);
  const $=id=>d.querySelector('#ts-'+id);
  const button=name=>d.querySelector('[data-action="'+name+'"]');
  const message=text=>d.querySelector('footer').textContent=text;
  const form=d.querySelector('form');
  form.onsubmit=e=>e.preventDefault();
  for(const [name,[light,,accent,dark]] of Object.entries(presets)){
    button(name).style.setProperty('--sample',`linear-gradient(120deg,${light} 34%,${accent} 35% 66%,${dark} 67%)`);
  }
  let t,side,key,id,scope,saved,undo,image,savedImage,favorites,recent,request=0,saving=false;
  const locks=new Set();
  const add=(list,v)=>[v,...list.filter(x=>x!==v)].slice(0,8);
  const label=i=>['Application','Workspace','Agent · '+document.querySelector('#reply-agent').title][i];
  const changed=()=>JSON.stringify(t)!==JSON.stringify(saved)||image!==savedImage||favorites!==db.favorites;
  const discard=()=>!t||!changed()||confirm('Discard unsaved edits?');


  function preview(){
    const comparison=$('compare').checked,theme=comparison?saved:t,node=$('demo');
    const {ratios,issues,adjusted}=paint(node,theme,side,comparison?savedImage:image);
    node.classList.toggle('ts-mobile',$('device').value==='Mobile');
    node.querySelectorAll('[data-demo]').forEach(n=>n.hidden=n.dataset.demo!==$('screen').value);
    const low=issues.filter(name=>!adjusted.includes(name));
    const ratio=ratios['Primary text'].toFixed(1)+':1';
    $('contrast').textContent=low.length?'! Low contrast':'✓ '+ratio;
    $('contrast').classList.toggle('ts-warning',!!low.length);
    $('report').textContent=(adjusted.length?'Adjusted '+adjusted.join(', ')+'. ':'')+
      (low.length?'Check '+low.join(', ')+'. ':'Text meets AA on tested surfaces. ')+
      (theme.background==='Solid'?'':'Background contrast is estimated.');
    $('audit').textContent=$('report').textContent+' '+Object.entries(ratios).map(([name,value])=>name+' '+value.toFixed(1)+':1').join(' · ');
    button('Undo').disabled=!undo.length;
    for(const input of form.querySelectorAll('[type=range]')){
      const k=input.id.slice(3);
      input.nextElementSibling.value=input.value+(['h0','angle'].includes(k)?'°':['softness','blur'].includes(k)?'px':'%');
    }
  }
  function colorDisplay(syncHue=true){
    const value=t[side][key];
    $('picker').value=$('hex').value=value;
    $('hex').setCustomValidity('');
    if(syncHue)hsl(value).forEach((n,i)=>$('h'+i).value=n);
    const spectrum=$('spectrum'),rgb=channels(value),max=Math.max(...rgb);
    spectrum.style.setProperty('--hue',$('h0').value);
    spectrum.style.setProperty('--sx',(max?1-Math.min(...rgb)/max:0)*100+'%');
    spectrum.style.setProperty('--sy',(1-max)*100+'%');
    button('Favorite').setAttribute('aria-pressed',String(favorites.includes(value)));
  }
  function swatches(){
    const [,c,h]=oklch(t[side][key]);
    function chip(color){
      const b=document.createElement('button');b.type='button';
      b.style.backgroundColor=b.dataset.swatch=b.title=color;b.setAttribute('aria-label',color);return b;
    }
    $('tones').replaceChildren(...[.24,.34,.44,.54,.64,.74,.84,.94].map(l=>chip(fromLCH(l,c,h))));
    $('swatches').replaceChildren(...[...new Set([...favorites,...recent])].map(chip));
    $('history-label').hidden=$('swatches').hidden=!$('swatches').childElementCount;
  }
  function presetStatus(){
    for(const [selector,group,keys] of [['glass',glass,materialRanges],['movement',motion,motionRanges]]){
      const match=Object.keys(group).find(name=>Object.keys(keys).every((k,i)=>t[k]===group[name][i]));
      $(selector).value=match||'Custom';
      for(const name in group)button(name).setAttribute('aria-pressed',String(name===match));
    }
    for(const [name,entry] of Object.entries(presets)){
      const colors=pair(entry)[side];
      button(name).setAttribute('aria-pressed',String(Object.keys(colors).every(k=>t[side][k]===colors[k])));
    }
  }
  function sceneControls(){
    const style=t.background,photo=style==='Image',gradient=['Linear','Radial','Mesh'].includes(style);
    $('gradient').hidden=!gradient;
    $('photo').hidden=!photo;
    for(const k of Object.keys(sceneRanges)){
      const visible=k==='angle'?style==='Linear':k==='intensity'?gradient||style==='Ambient':
        k==='x'||k==='y'?photo||style==='Radial'||style==='Mesh'&&k==='y':photo;
      $(k).closest('[data-control]').hidden=!visible;
    }
    button('Extract').disabled=button('Remove').disabled=!image;
    button('Drop stop').disabled=t.stops.length<=2;
    button('Add stop').disabled=t.stops.length>=8;
    $('stops').innerHTML=t.stops.map((s,i)=>`<label>Stop ${i+1}<input data-stop="${i}" data-k="color" type="color" value="${s.color}"></label>${['at','alpha'].map(k=>`<label>${k==='at'?'Position':'Opacity'} %<input type="number" step="any" required min="0" max="100" data-stop="${i}" data-k="${k}" value="${s[k]}"></label>`).join('')}`).join('');
  }
  function refresh(){
    const index=scopes().indexOf(scope),owner=scopes().findIndex(s=>active(s)&&active(s)===inherited(scope));
    $('scope').replaceChildren(...scopes().map((s,i)=>new Option(label(i),s)));
    $('scope').value=scope;
    $('parent').textContent=owner<0?'Using workspace preferences':(owner===index?'Saved in ':'Inherits from ')+label(owner);
    button('Inherit').hidden=owner!==index;
    button('Delete').disabled=!id;
    $('saved').replaceChildren(new Option('New theme',''),...db.saved.map(s=>new Option(s.theme.name,s.id)));
    $('saved').value=id;
    $('side').value=side==='dark'?'Dark':'Light';
    for(const k of ['name',...Object.keys(options),...Object.keys(ranges)])$(k).value=t[k];
    for(const k of flags)$(k).checked=t[k];
    $('lock').checked=locks.has(key);
    $('alpha-row').hidden=!['tint','navigation','dock-surface','composer-surface','dialog'].includes(key);
    $('alpha').value=t.opacity;
    colorDisplay();swatches();presetStatus();sceneControls();preview();
  }
  async function load(record,imported){
    const current=record||inherited(scope);
    id=record?.id||'';
    saved=current?.theme||migrate(appearance);t=imported||structuredClone(saved);
    image=savedImage=null;undo=[];side=preferred(t);
    $('compare').checked=false;
    favorites=db.favorites;recent=db.recent;
    locks.clear();
    message('');
    refresh();
    const token=++request;
    button('Save').disabled=true;
    try {
      const asset=await readImage(current);
      if(token!==request||!t)return;
      savedImage=asset;
      if(!imported)image=asset;
      if(t.background==='Image'&&!image)message('Choose a local background image. Photos stay on the original device.');
      sceneControls();preview();
    }catch{message('Could not load local image.');}
    finally{if(token===request)button('Save').disabled=false;}
  }
  function remember(){
    const last=undo.at(-1);
    if(!last||JSON.stringify(t)!==JSON.stringify(last.t)||last.blob!==image?.blob||last.favorites!==favorites){
      undo.push({t:structuredClone(t),blob:image?.blob,favorites,recent,id,side});
      if(undo.length>40)undo.shift();
    }
    $('compare').checked=false;message('');
  }
  function setColor(k,v){
    t[side][k]=v;
    if(t.linked)t[side==='dark'?'light':'dark'][k]=matchColor(v,k,side==='light');
  }
  function choose(c){
    setColor(key,c);recent=add(recent,c);
  }


  function extract(){
    if(!image)throw Error('Choose a local image first.');
    const chips=image.hues.map(value=>{
      const [l,c,h]=oklch(value),rad=h*Math.PI/180;
      return {value,c,l,a:c*Math.cos(rad),b:c*Math.sin(rad)};
    });
    const chosen=[];
    function score(chip){
      return chip.c+Math.min(1,...chosen.map(p=>Math.hypot(chip.l-p.l,chip.a-p.a,chip.b-p.b)));
    }
    for(const k of ['orange','secondary','tertiary']){
      const next=chips.reduce((a,b)=>score(a)>=score(b)?a:b);
      chosen.push(next);
      if(!locks.has(k))setColor(k,next.value);
    }
  }
  async function save(){
    if(!form.reportValidity())return;
    const next=parseTheme(JSON.stringify(t)),newId=id||randomId();
    const previous=db.saved.find(s=>s.id===id);
    const record={id:newId,theme:next,asset:null};
    const write=!!image&&(!previous||image!==savedImage);
    if(image)record.asset=write?randomId():previous.asset||id;
    saving=true;d.inert=true;
    try{
      if(write)await (await caches.open(prefix)).put(urlFor(record),new Response(image.blob));
      try{
        persist({...db,favorites,recent,saved:[record,...db.saved.filter(s=>s.id!==newId)],use:[{scope,id:newId},...db.use.filter(u=>u.scope!==scope)]});
      }catch(error){
        if(write)await forgetImage(record);
        throw error;
      }
      if(previous&&urlFor(previous)!==urlFor(record))await forgetImage(previous).catch(()=>{});
      d.close();
    }finally{saving=false;d.inert=false;}
  }
  async function action(name){
    if(name==='Cancel'){d.close();return;}
    if(name==='Undo'){
      const last=undo.at(-1);
      if(!last)return;
      const restored=last.blob===image?.blob?image:last.blob===savedImage?.blob?savedImage:await decode(last.blob);
      if(!t||undo.at(-1)!==last)return;
      ({id,t,favorites,recent,side}=undo.pop());image=restored;
      message('');$('compare').checked=false;refresh();return;
    }
    if(name==='Import'){$('import').click();return;}
    if(name==='Export'){
      if(!form.reportValidity())return;
      const link=document.createElement('a');
      link.download='odwyn-theme.json';link.href=URL.createObjectURL(new Blob([JSON.stringify(parseTheme(JSON.stringify(t)),null,2)],{type:'application/json'}));
      link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000);return;
    }
    if(name==='Save'){await save();return;}
    if(name==='Delete'||name==='Inherit'){
      if(name==='Delete'){
        if(!id||!confirm('Delete this theme from every scope on this device?'))return;
        const previous=db.saved.find(s=>s.id===id);
        persist({...db,saved:db.saved.filter(s=>s.id!==id),use:db.use.filter(u=>u.id!==id)});
        await forgetImage(previous).catch(()=>{});
      }else{
        if(!confirm('Remove this override and use the parent appearance?'))return;
        persist({...db,use:db.use.filter(u=>u.scope!==scope)});
      }
      await load(active(scope));return;
    }
    if(name==='New'){if(discard())await load(null,migrate(appearance));return;}
    remember();
    if(name==='Duplicate'){id='';t.name=t.name.slice(0,42)+' copy';}
    else if(Object.hasOwn(presets,name)){
      const next=pair(presets[name]);
      for(const k in colors)if(!locks.has(k)){
        t[side][k]=next[side][k];
        if(t.linked)for(const s of ['light','dark'])t[s][k]=next[s][k];
      }
    }else if(Object.hasOwn(glass,name))Object.assign(t,zip(materialRanges,glass[name]));
    else if(Object.hasOwn(motion,name))Object.assign(t,zip(motionRanges,motion[name]));
    else if(name==='Generate'||name==='Shuffle'){
      const generated=harmony(t[side],$('harmony').value,side==='dark',name==='Shuffle');
      for(const [k,v] of Object.entries(generated))if(!locks.has(k))setColor(k,v);
    }
    else if(name==='Reset color'){
      t[side][key]=saved[side][key];
      if(t.linked)for(const s of ['light','dark'])t[s][key]=saved[s][key];
    }
    else if(name==='Reset theme'){t=migrate(appearance);side=preferred(t);image=null;}
    else if(name==='Favorite'){
      const value=t[side][key];
      favorites=favorites.includes(value)?favorites.filter(c=>c!==value):add(favorites,value);
    }
    else if(name==='Fix contrast'){
      const {issues,result,adjusted}=correct(t[side],t,true,image?.samples);
      t[side]=result;
      message((adjusted.length?'Adjusted '+adjusted.join(', ')+'. ':'')+(issues.length>adjusted.length?'Use surfaces with similar brightness.':!issues.length?'No adjustment needed.':''));
    }
    else if(name==='Sample')choose((await new EyeDropper().open()).sRGBHex);
    else if(name==='Reset background'){Object.assign(t,structuredClone(scene));image=null;}
    else if(name==='Add stop'&&t.stops.length<8)t.stops.push({color:t[side].orange,at:70,alpha:65});
    else if(name==='Drop stop'&&t.stops.length>2)t.stops.pop();
    else if(name==='Remove'){image=null;t.background='Solid';}
    else if(name==='Extract')extract();
    refresh();
  }
  function editSpectrum(event){
    const rect=$('spectrum').getBoundingClientRect();
    const h=+$('h0').value,s=clamp((event.clientX-rect.left)/rect.width),v=1-clamp((event.clientY-rect.top)/rect.height);
    const l=v*(1-s/2),sat=l===0||l===1?0:(v-l)/Math.min(l,1-l);
    setColor(key,asHex(`hsl(${h} ${sat*100}% ${l*100}%)`));
    $('h1').value=sat*100;$('h2').value=l*100;
    colorDisplay(false);preview();
  }
  const spectrum=$('spectrum');
  spectrum.onpointerdown=e=>{
    if(e.button!==0||!e.isPrimary)return;
    spectrum.setPointerCapture(e.pointerId);remember();editSpectrum(e);
  };
  spectrum.onpointermove=e=>{if(spectrum.hasPointerCapture(e.pointerId))editSpectrum(e);};
  spectrum.onlostpointercapture=()=>{
    if(!t)return;
    recent=add(recent,t[side][key]);swatches();presetStatus();
  };
  $('expand').onclick=()=>{
    const expanded=d.classList.toggle('ts-expanded');
    $('expand').setAttribute('aria-expanded',String(expanded));$('expand').textContent=expanded?'Compact':'Expand';
  };
  d.onclick=async e=>{
    const {action:name,swatch,reset}=e.target.dataset;
    if(e.target.closest('button'))e.preventDefault();
    try{
      if(name)await action(name);
      if(swatch){remember();choose(swatch);refresh();}
      if(reset){remember();t[reset]=saved[reset];refresh();}
    }catch(error){if(error.name!=='AbortError')message(error.message);}
  };


  d.oninput=e=>{
    const input=e.target,k=input.id.slice(3),stop=input.dataset.stop;
    if(['device','screen','compare'].includes(k)){preview();return;}
    if(k==='hex'){input.setCustomValidity('');return;}
    if(input.type==='file'||['scope','saved','side','color','lock','harmony'].includes(k))return;
    if(input.dataset.editing!=='true'){remember();input.dataset.editing='true';}
    if(stop!=null){
      const field=input.dataset.k;
      if(input.validity.valid)t.stops[stop][field]=field==='color'?input.value:input.valueAsNumber;
    }else if(k==='picker'||/^h\d$/.test(k)){
      setColor(key,k==='picker'?input.value:asHex(`hsl(${$('h0').value} ${$('h1').value}% ${$('h2').value}%)`));
      colorDisplay(k==='picker');
    }else if(flags.includes(k)){
      t[k]=input.checked;
      if(k==='linked'&&t.linked){
        for(const [k,v] of Object.entries(t[side]))if(!locks.has(k))setColor(k,v);
        message('Generated a matching '+(side==='light'?'dark':'light')+' palette. Undo restores the previous pair.');
      }
    }else if(k==='glass'||k==='movement'){
      if(input.value!=='Custom')void action(input.value);
      else{$('material').open=true;$('material').scrollIntoView({block:'start'});}
      return;
    }else if(k==='name'||Object.hasOwn(options,k)){
      t[k]=input.value;
      if(k==='background')sceneControls();
    }else if(Object.hasOwn(ranges,k)||k==='alpha'){
      t[k==='alpha'?'opacity':k]=input.valueAsNumber;
      $('alpha').value=$('opacity').value=t.opacity;
    }
    preview();
  };
  d.onchange=async e=>{
    const input=e.target,k=input.id.slice(3),v=input.value;
    delete input.dataset.editing;
    try{
      if(k==='scope'||k==='saved'){
        if(!discard()){refresh();return;}
        if(k==='scope'){scope=v;await load(active(scope));}
        else await load(db.saved.find(s=>s.id===v));
        return;
      }
      if(k==='color')key=Object.keys(colors)[input.selectedIndex];
      else if(k==='lock')input.checked?locks.add(key):locks.delete(key);
      else if(k==='hex'){const c=asHex(v.trim());remember();choose(c);}
      else if(k==='side')side=v.toLowerCase();
      else if(k==='mode')side=preferred(t);
      else if(input.type==='file'){
        const file=input.files[0];input.value='';
        if(!file)return;
        if(k==='import'){
          if(file.size>16384)throw Error('Theme exceeds 16 KB.');
          const imported=parseTheme(await file.text());
          if(discard())await load(null,imported);
          return;
        }
        if(!globalThis.caches)throw Error('Use HTTPS for local image storage.');
        if(file.size>12000000||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Choose JPEG, PNG or WebP under 12 MB.');
        const token=++request;
        button('Save').disabled=true;
        try{
          const asset=await decode(file,true);
          if(token!==request)return;
          remember();image=asset;t.background='Image';
        }finally{if(token===request)button('Save').disabled=false;}
      }else if(k==='picker'||/^h\d$/.test(k)){
        recent=add(recent,t[side][key]);swatches();presetStatus();return;
      }else{if(input.type==='range')presetStatus();return;}
      refresh();
    }catch(error){
      if(k==='hex')input.setCustomValidity(error.message);
      message(error.message);
    }
  };
  d.oncancel=e=>{if(saving||!discard())e.preventDefault();};
  d.onclose=()=>{request++;image=savedImage=t=undo=null;$('demo').style.removeProperty('--environment');};
  const legacy=document.querySelector('#settings-palette-choices').closest('fieldset');
  const chooser=document.createElement('fieldset');
  chooser.className='theme-presets';
  chooser.innerHTML='<legend>Theme</legend><p>Preview a preset, then save your settings.</p><div>'+Object.entries(presets).map(([name,[light,,accent,dark]])=>`<label><input type="radio" name="studio-preset" value="${name}"><span class="theme-preset-swatch"></span><span>${name}</span></label>`).join('')+'<label><input type="radio" name="studio-preset" value="custom"><span class="theme-preset-swatch custom"></span><span>Custom theme…</span></label></div>';
  legacy.before(chooser);
  for(const [name,[light,,accent,dark]] of Object.entries(presets)){
    chooser.querySelector(`input[value="${name}"]`).nextElementSibling.style.setProperty('--sample',`linear-gradient(120deg,${light} 34%,${accent} 35% 66%,${dark} 67%)`);
  }
  let pendingTheme,previewFields,previewData;
  function restorePreview(){
    if(!previewFields)return;
    for(const [name,value,priority] of previewFields){
      if(value)root.style.setProperty(name,value,priority);else root.style.removeProperty(name);
    }
    for(const [name,value] of Object.entries(previewData)){
      if(value===undefined)delete root.dataset[name];else root.dataset[name]=value;
    }
    previewFields=previewData=null;
  }
  function previewPreset(name){
    restorePreview();
    const selected=inherited(scopes()[1]);
    pendingTheme=structuredClone(selected?.theme||migrate(appearance));
    const preset=pair(presets[name]),side=preferred(pendingTheme);
    pendingTheme[side]=preset[side];
    if(pendingTheme.linked)pendingTheme[side==='dark'?'light':'dark']=preset[side==='dark'?'light':'dark'];
    const before=new Map([...root.style].map(name=>[name,[root.style.getPropertyValue(name),root.style.getPropertyPriority(name)]]));
    previewData=Object.fromEntries(['scheme','reduceMotion','characterMotion','ambient','image'].map(name=>[name,root.dataset[name]]));
    const {fields}=paint(root,pendingTheme,preferred(pendingTheme));
    previewFields=fields.map(name=>['--'+name,...(before.get('--'+name)||['',''])]);
  }
  async function openStudio(){
    restorePreview();pendingTheme=null;
    scope=scopes()[1];
    key=Object.keys(colors)[$('color').selectedIndex];
    d.classList.remove('ts-expanded');$('expand').textContent='Expand';$('expand').setAttribute('aria-expanded','false');
    $('device').value=matchMedia('(max-width:820px)').matches?'Mobile':'Desktop';
    d.showModal();form.scrollTop=0;
    await load(active(scope));
  }
  chooser.addEventListener('change',event=>{
    if(event.target.name!=='studio-preset')return;
    if(event.target.value!=='custom')previewPreset(event.target.value);
  });
  chooser.addEventListener('click',event=>{
    if(event.target.name==='studio-preset'&&event.target.value==='custom'&&event.target.checked&&!d.open)void openStudio();
  });
  function updateChooser(){
    const selected=inherited(scopes()[1])?.theme;
    const name=selected && Object.keys(presets).find(name=>JSON.stringify(selected[preferred(selected)])===JSON.stringify(pair(presets[name])[preferred(selected)]));
    chooser.querySelectorAll('input').forEach(input=>input.checked=input.value===(name||'custom'));
  }
  const settings=document.querySelector('#settings-dialog');
  settings.addEventListener('settings-open',()=>{restorePreview();pendingTheme=null;updateChooser();});
  settings.addEventListener('settings-saved',event=>{
    if(!pendingTheme)return;
    try{
      const current=inherited(scopes()[1]),theme=parseTheme(JSON.stringify(pendingTheme)),id=randomId();
      restorePreview();
      persist({...db,saved:[{id,theme,asset:current?.asset||null},...db.saved],use:[{scope:scopes()[1],id},...db.use.filter(row=>row.scope!==scopes()[1])]});
      pendingTheme=null;
    }catch{event.preventDefault();}
  });
  settings.addEventListener('close',()=>{restorePreview();pendingTheme=null;updateChooser();});
  d.addEventListener('close',updateChooser);
}
if(typeof document!=='undefined'){
  root=document.documentElement;
  const home=new URLSearchParams(location.search).get('workspace')||'default';
  workspace='workspace/'+home;
  dark=matchMedia('(prefers-color-scheme: dark)');
  try{readLibrary();syncTheme(localStorage.getItem('odwyn-agent'+(home==='default'?'':':'+home)));}catch{}
  for(const media of [dark,matchMedia('(prefers-reduced-transparency: reduce)')])media.addEventListener('change',()=>{
    if(applied){applied={...applied};syncTheme(agent);}
  });
  studio();
}
