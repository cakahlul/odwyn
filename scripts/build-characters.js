// Original Odwyn geometry and authored glTF animation tracks; no external models or textures.
import * as THREE from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mkdirSync,writeFileSync,copyFileSync,readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';

globalThis.FileReader=class {readAsArrayBuffer(blob){blob.arrayBuffer().then(result=>{this.result=result;this.onloadend?.();});}};
const directory=new URL('../public/characters/',import.meta.url);mkdirSync(directory,{recursive:true});
const material=(color,roughness=.85)=>new THREE.MeshStandardMaterial({color,roughness,metalness:0});
const ink=material('#252923',.7),cream=material('#eee1c9'),clay=material('#c9744d'),sage=material('#81946b',1),blue=material('#6e919e'),gold=material('#c6a06b');
const sphere=new THREE.SphereGeometry(1,28,20);
function shape(parent,name,geometry,paint,position,scale=[1,1,1]){
  const mesh=new THREE.Mesh(geometry,paint);mesh.name=name;mesh.position.set(...position);mesh.scale.set(...scale);parent.add(mesh);return mesh;
}
function orb(parent,name,paint,position,scale){return shape(parent,name,sphere,paint,position,scale);}
function arc(parent,name,paint,points,radius=.025){return shape(parent,name,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),24,radius,8,false),paint,[0,0,0]);}
function character(id){
  const root=new THREE.Group();root.name=id;
  const body=new THREE.Group();body.name=id+'-body';root.add(body);
  const left=new THREE.Group(),right=new THREE.Group();left.name=id+'-left';right.name=id+'-right';body.add(left,right);
  if(id==='moro'){
    orb(body,'river-clay',clay,[0,.95,0],[.68,.82,.5]);
    orb(body,'lower-fold',clay,[.03,.45,.02],[.74,.39,.49]);
    const fold=orb(body,'folded-crest',clay,[-.25,1.64,-.03],[.19,.35,.15]);fold.rotation.z=.5;
    const crest=orb(body,'cream-crest',cream,[.08,1.61,-.13],[.14,.24,.13]);crest.rotation.z=-.4;
    orb(left,'left-paw',clay,[-.66,.66,.04],[.15,.31,.2]);left.rotation.z=-.13;
    orb(right,'right-paw',clay,[.65,.69,.02],[.15,.3,.19]);right.rotation.z=.14;
    orb(body,'left-foot',cream,[-.29,.16,.13],[.28,.14,.34]);orb(body,'right-foot',cream,[.3,.16,.13],[.28,.14,.34]);
    arc(body,'clay-seam',cream,[[-.3,.6,.47],[-.02,.55,.51],[.25,.59,.46]],.012);
  }else if(id==='nori'){
    const seed=sphere.clone(),points=seed.getAttribute('position');
    for(let i=0;i<points.count;i++){const y=points.getY(i),taper=.78-.2*y;points.setXYZ(i,points.getX(i)*taper, y*.88,points.getZ(i)*.47);}
    seed.computeVertexNormals();shape(body,'felt-seed',seed,sage,[0,.99,0]);
    const l=orb(left,'folded-left-leaf',sage,[-.56,1.13,-.03],[.25,.51,.16]);l.rotation.z=.45;
    const r=orb(right,'folded-right-leaf',sage,[.55,1.16,-.05],[.23,.5,.16]);r.rotation.z=-.4;
    arc(left,'left-leaf-spine',gold,[[-.64,.83,.11],[-.72,1.14,.09],[-.77,1.45,.04]],.014);
    arc(right,'right-leaf-spine',gold,[[.63,.87,.11],[.7,1.14,.09],[.75,1.46,.03]],.014);
    orb(body,'felt-collar',cream,[0,.48,.04],[.53,.14,.4]);
    orb(body,'left-foot',gold,[-.23,.15,.12],[.23,.15,.29]);orb(body,'right-foot',gold,[.25,.15,.12],[.23,.15,.29]);
  }else{
    shape(body,'blue-lantern',new RoundedBoxGeometry(1.19,1.29,.87,3,.22),blue,[0,.94,0]);
    shape(body,'porcelain-face',new RoundedBoxGeometry(.9,.76,.13,3,.17),cream,[0,1.03,.45]);
    const handle=shape(body,'carrying-loop',new THREE.TorusGeometry(.3,.085,12,40),gold,[0,1.64,-.12]);handle.scale.y=.78;
    orb(left,'left-fin',blue,[-.65,.85,0],[.14,.3,.18]);orb(right,'right-fin',blue,[.65,.85,0],[.14,.3,.18]);
    shape(body,'foot-rim',new RoundedBoxGeometry(1.02,.18,.73,3,.08),gold,[0,.26,0]);
    orb(body,'left-foot',blue,[-.26,.12,.1],[.23,.13,.29]);orb(body,'right-foot',blue,[.26,.12,.1],[.23,.13,.29]);
  }
  const faceZ=id==='tavi'?.535:.47,eyeY=id==='nori'?1.17:1.2;
  const eyes=[-.21,.21].map((x,index)=>orb(body,id+'-eye-'+index,ink,[x,eyeY,faceZ],[.055,.084,.04]));
  const smile=arc(body,'quiet-smile',ink,[[-.12,eyeY-.24,faceZ+.012],[0,eyeY-.29,faceZ+.03],[.12,eyeY-.24,faceZ+.012]],.018);
  const head=new THREE.Group();head.name=id+'-head';
  if(id==='nori'){
    head.position.set(0,.56,0);body.add(head);
    for(const part of [body.getObjectByName('felt-seed'),left,right,...eyes,smile])head.attach(part);
    for(const [leaf,x] of [[left,-.53],[right,.53]]){
      const previous=leaf.position.clone();leaf.position.set(x,.3,0);
      for(const part of leaf.children)part.position.add(previous).sub(leaf.position);
    }
  }
  return {root,body,left,right,head,eyes};
}
const pitch=[1,0,0],roll=[0,0,1];
const rotate=(node,axis,times,angles)=>new THREE.QuaternionKeyframeTrack(node.name+'.quaternion',times,angles.flatMap(angle=>new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...axis),angle).toArray()));
const scale=(node,times,values)=>new THREE.VectorKeyframeTrack(node.name+'.scale',times,values.flat());
const blink=(eyes,start)=>eyes.map(eye=>scale(eye,[0,start,start+.07,start+.13,start+.22],[eye.scale.toArray(),eye.scale.toArray(),[.055,.006,.04],[.055,.013,.04],eye.scale.toArray()]));
const squash=(body,times,heights)=>scale(body,times,heights.map(y=>[1+(1-y)*.7,y,1+(1-y)*.45]));
function moro({body,eyes}){
  return [
    new THREE.AnimationClip('idle',10,[squash(body,[0,1.6,2.2,2.42,2.85,3.3,10],[1,1,.87,1.08,.98,1,1]),...blink(eyes,2.04)]),
    new THREE.AnimationClip('acknowledge',.78,[squash(body,[0,.15,.31,.47,.78],[1,.85,1.13,.96,1]),...blink(eyes,.06)]),
    new THREE.AnimationClip('working',1.3,[squash(body,[0,.22,.53,.85,1.3],[1,.94,1.035,.99,.99]),...blink(eyes,.31)]),
    new THREE.AnimationClip('waiting',.9,[squash(body,[0,.26,.56,.9],[1,.94,.91,.91]),...blink(eyes,.13)]),
    new THREE.AnimationClip('completion',1,[squash(body,[0,.19,.38,.58,.76,1],[1,.82,1.17,.92,1.025,1])]),
  ];
}
function nori({head,left,right,eyes}){
  return [
    new THREE.AnimationClip('idle',11,[rotate(head,roll,[0,1.4,2.15,2.8,4.15,5.05,7.3,8,11],[0,0,-.28,-.23,-.23,.12,.12,0,0]),
      rotate(left,roll,[0,1.65,2.42,3.1,4.6,5.5,7.6,8.35,11],[0,0,.34,.13,.13,-.16,-.08,0,0]),
      rotate(right,roll,[0,1.85,2.58,3.45,4.85,5.66,8.45,11],[0,0,.26,.08,.08,-.27,0,0]),...blink(eyes,5.4)]),
    new THREE.AnimationClip('acknowledge',.8,[rotate(head,pitch,[0,.14,.33,.58,.8],[0,-.08,.26,-.035,0]),rotate(right,roll,[0,.2,.44,.64,.8],[0,0,.41,-.11,0])]),
    new THREE.AnimationClip('working',1.15,[rotate(head,roll,[0,.25,.53,.84,1.15],[0,.21,-.14,-.09,-.09]),rotate(left,roll,[0,.31,.65,1.15],[0,-.3,.17,.06])]),
    new THREE.AnimationClip('waiting',1.2,[rotate(head,roll,[0,.2,.54,.84,1.2],[0,-.06,.33,.27,.27]),rotate(right,roll,[0,.32,.69,.98,1.2],[0,0,-.37,-.16,-.16]),...blink(eyes,.84)]),
    new THREE.AnimationClip('completion',1,[rotate(head,roll,[0,.19,.42,.68,1],[0,.14,-.25,.07,0]),rotate(left,roll,[0,.2,.43,.65,1],[0,-.15,.42,-.15,0]),rotate(right,roll,[0,.31,.59,.75,1],[0,.2,-.35,.09,0])]),
  ];
}
function tavi({body,right,eyes}){
  return [
    new THREE.AnimationClip('idle',12,[rotate(body,pitch,[0,2,2.6,3.25,4.45,5.2,5.65,12],[0,0,-.045,.155,.155,-.019,0,0]),...blink(eyes,7.05)]),
    new THREE.AnimationClip('acknowledge',.8,[rotate(body,pitch,[0,.2,.44,.67,.8],[0,-.065,.22,.045,0])]),
    new THREE.AnimationClip('working',1.25,[rotate(body,pitch,[0,.25,.62,.9,1.25],[0,-.045,.17,.09,.09]),rotate(right,roll,[0,.34,.75,1.25],[0,0,-.15,-.1])]),
    new THREE.AnimationClip('waiting',1.1,[rotate(body,roll,[0,.2,.63,.95,1.1],[0,.03,-.15,-.105,-.105]),...blink(eyes,.68)]),
    new THREE.AnimationClip('completion',1,[rotate(body,pitch,[0,.2,.42,.68,.86,1],[0,-.06,-.14,.095,-.025,0]),rotate(right,roll,[0,.25,.51,.73,1],[0,0,-.3,.08,0])]),
  ];
}
for(const [id,author] of Object.entries({moro,nori,tavi})){
  const model=character(id),{root}=model,clips=author(model);
  const result=await new GLTFExporter().parseAsync(root,{binary:true,animations:clips,onlyVisible:true});
  const bytes=Buffer.from(result);assert.equal(bytes.toString('ascii',0,4),'glTF');assert.equal(bytes.readUInt32LE(4),2);
  writeFileSync(new URL(id+'.glb',directory),bytes);console.log(id,bytes.length,'bytes,',clips.length,'authored clips');
}
copyFileSync(new URL('../node_modules/three/LICENSE',import.meta.url),new URL('THREE-LICENSE.txt',directory));
writeFileSync(new URL('PROVENANCE.txt',directory),'Moro, Nori and Tavi are original Odwyn character geometry and animations authored in scripts/build-characters.js. No third-party models, photographs or textures are used. Portraits are rendered from these same GLB assets. The renderer uses Three.js under the accompanying MIT license.\n');

const license=readFileSync(new URL('THREE-LICENSE.txt',directory),'utf8');
const build=await Bun.build({entrypoints:[fileURLToPath(new URL('../public/character-renderer.js',import.meta.url))],target:'browser',minify:true,banner:'/*! Three.js\n'+license+'*/'});
assert(build.success,build.logs.join('\n'));
writeFileSync(new URL('../public/character-renderer.bundle.js',import.meta.url),await build.outputs[0].text());
