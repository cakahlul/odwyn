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
  orb(body,'left-eye',ink,[-.21,eyeY,faceZ],[.055,.084,.04]);orb(body,'right-eye',ink,[.21,eyeY,faceZ],[.055,.084,.04]);
  arc(body,'quiet-smile',ink,[[-.12,eyeY-.24,faceZ+.012],[0,eyeY-.29,faceZ+.03],[.12,eyeY-.24,faceZ+.012]],.018);
  return {root,body,left,right};
}
const rotate=(node,axis,times,angles)=>new THREE.QuaternionKeyframeTrack(node.name+'.quaternion',times,angles.flatMap(angle=>new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...axis),angle).toArray()));
const move=(node,times,values)=>new THREE.VectorKeyframeTrack(node.name+'.position',times,values.flat());
for(const [index,id] of ['moro','nori','tavi'].entries()){
  const {root,body,left,right}=character(id),axis=index===1?[0,0,1]:[0,1,0];
  const idle=[rotate(body,axis,[0,2,4],[0,.035+index*.012,0]),move(body,[0,2,4],[[0,0,0],[0,index===2?.022:.009,0],[0,0,0]])];
  if(index===1)idle.push(rotate(left,[0,0,1],[0,1,2,4],[0,.07,-.03,0]),rotate(right,[0,0,1],[0,1,2,4],[0,-.03,.07,0]));
  const clips=[
    new THREE.AnimationClip('idle',4,idle),
    new THREE.AnimationClip('acknowledge',.8,[rotate(body,[1,0,0],[0,.25,.55,.8],[0,.12,-.05,0]),rotate(right,[0,0,1],[0,.25,.55,.8],[0,.17,-.06,0])]),
    new THREE.AnimationClip('working',2.4,[rotate(body,[0,1,0],[0,.6,1.2,1.8,2.4],[0,.09,0,-.09,0]),rotate(left,[0,0,1],[0,1.2,2.4],[0,-.06,0])]),
    new THREE.AnimationClip('waiting',3,[rotate(body,[0,0,1],[0,1.5,3],[-.05,-.025,-.05]),move(body,[0,1.5,3],[[0,0,0],[0,.012,0],[0,0,0]])]),
    new THREE.AnimationClip('completion',1,[move(body,[0,.25,.55,1],[[0,0,0],[0,.09,0],[0,.015,0],[0,0,0]]),rotate(body,[0,0,1],[0,.25,.55,1],[0,-.05,.05,0])]),
  ];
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
