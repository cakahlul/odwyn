import {Box3,Vector3} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {joint,sculpt,sides} from './sculpt.js';
import {rabbit} from './rabbit.js';
import {owl} from './owl.js';
import {woodland} from './woodland.js';
import {tavi} from './precision.js';
import {clips} from './animation.js';
import {writeFileSync} from 'node:fs';

export function recipe(prompt){
 if(typeof prompt!=='string'||prompt.trim().length<3||prompt.length>160)throw Error('Describe a companion in 3–160 characters.');
 const text=prompt.toLowerCase();
 const species=Object.entries({rabbit:/rabbit|bunny|hare/,owl:/owl/,robot:/robot|mechanical/,fox:/fox/,cat:/cat|kitten/,bear:/bear/,spirit:/spirit|botanical|plant/}).find(([,match])=>match.test(text))?.[0];
 if(!species)throw Error('Supported anatomies: rabbit, owl, robot, fox, cat, bear, or botanical spirit.');
 let seed=0;for(const char of text)seed=(seed*31+char.charCodeAt(0))>>>0;
 return {version:4,prompt:prompt.trim(),species,base:species==='robot'?'tavi':species==='owl'?'owl':species==='rabbit'?'rabbit':species==='spirit'?'nori':'moro',width:/slender|slim/.test(text)?.78:/round|plump|chubby/.test(text)?1.2:.94+(seed%13)/100,height:/tall|long/.test(text)?1.18:/small|short/.test(text)?.88:.97+(seed%7)/100,ears:species==='rabbit'?(/long/.test(text)?1.35:.8+(seed%25)/100):species==='bear'?.42:species==='cat'?.72:1,primary:Object.entries({blue:'#558cb5',green:'#79a879',pink:'#d888a0',orange:'#dc824b',cream:'#e7d6bd',purple:'#a58dc0',white:'#edeae2',brown:'#987a68',black:'#404348',yellow:'#e3bc61'}).find(([name])=>new RegExp('\\b'+name+'\\b').test(text))?.[1]};
}
export async function generateCreation(spec,path){
 const {base}=spec,root=joint(null,base),body=joint(root,base+'-body',0,.211),head=joint(body,base+'-head',0,.877),arms=sides.map((s,i)=>joint(body,base+'-arm-'+i,.505*s,.641)),eyes=sides.map((s,i)=>joint(head,base+'-eye-'+i));
 const rig={id:base,root,body,head,arms,eyes,...sculpt(1)};
 (base==='rabbit'?rabbit:base==='owl'?owl:base==='tavi'?tavi:woodland)(rig);rig.bake();if(base==='tavi')head.position.y+=.083;
 root.scale.y=spec.height;head.scale.x=spec.width;head.scale.z=.96+.04*spec.width;arms.forEach(arm=>arm.position.x*=spec.width);
 root.traverse(node=>{
  if(node.name.startsWith('rabbit-ear-')||node.name==='moro-left-ear'||node.name==='moro-right-ear')node.scale.y=spec.ears;
  if(node.name==='moro-tail'&&spec.species==='bear')node.scale.set(.22,.22,.22);
  if(node.name==='moro-tail'&&spec.species==='cat')node.scale.set(.36,1.15,.48);
 });
 let triangles=0;
 root.traverse(node=>{
  if(!node.isMesh)return;
  const position=node.geometry.attributes.position;
  for(let i=0;i<position.count;i++){
   let x=position.getX(i),y=position.getY(i),z=position.getZ(i);
   if(node.parent===head&&base!=='owl'&&base!=='rabbit'&&base!=='tavi'){
    const above=Math.max(0,y-.72);y-=above*(1-spec.ears);
    if(spec.species==='bear'){x*=1.06;z*=.94;}
    if(spec.species==='cat')z*=1.09;
   }
   if(node.parent===body){x*=spec.width;z*=.96+.04*spec.width;}
   position.setXYZ(i,x,y,z);
  }
  node.geometry.computeVertexNormals();node.geometry.computeBoundingBox();node.geometry.computeBoundingSphere();
  if(spec.primary&&node.material.name==='primary')node.material.color.set(spec.primary);
  if(!position.array.every(Number.isFinite))throw Error('Invalid generated geometry');
  triangles+=node.geometry.index.count/3;
 });
 globalThis.FileReader??=class{readAsArrayBuffer(blob){blob.arrayBuffer().then(result=>{this.result=result;this.onloadend?.();});}};
 root.updateMatrixWorld(true);const bounds=new Box3().setFromObject(root),size=bounds.getSize(new Vector3()),fit=2.1/size.y;root.scale.multiplyScalar(fit);root.position.y-=bounds.min.y*fit;root.updateMatrixWorld(true);
 const bytes=Buffer.from(await new GLTFExporter().parseAsync(root,{binary:true,animations:clips(rig)}));
 writeFileSync(path,bytes);return {triangles,bytes:bytes.length};
}
if(import.meta.main){const spec=recipe(process.argv[2]);console.log(await generateCreation(spec,process.argv[3]));}
