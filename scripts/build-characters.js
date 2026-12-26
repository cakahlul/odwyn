import * as T from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {mkdirSync,writeFileSync,copyFileSync,readFileSync,existsSync,statSync} from 'node:fs';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {joint,sculpt,sides} from './characters/sculpt.js';
import {clips} from './characters/animation.js';
import {finish} from './characters/relief.js';
import {woodland} from './characters/woodland.js';
import {rabbit} from './characters/rabbit.js';
import {owl} from './characters/owl.js';
import {tavi,classic} from './characters/precision.js';
globalThis.FileReader=class {readAsArrayBuffer(blob){blob.arrayBuffer().then(result=>{this.result=result;this.onloadend?.();});}};
const directory=new URL('../public/characters/',import.meta.url);mkdirSync(directory,{recursive:true});

for(const [id,build] of Object.entries({moro:woodland,nori:woodland,tavi,classic,rabbit,owl})){
 const sources=['build-characters.js','characters/relief.js','characters/animation.js','characters/sculpt.js','characters/face.js',build===woodland?'characters/woodland.js':build===rabbit?'characters/rabbit.js':build===owl?'characters/owl.js':'characters/precision.js','../bun.lock'];
 const updated=Math.max(...sources.map(f=>statSync(new URL(f,import.meta.url)).mtimeMs));
 for(const detail of process.argv.includes('--master')?[1.6]:[1,.49]){
  const output=detail>1?new URL('../../artifacts/master/',directory):directory;
  mkdirSync(output,{recursive:true});
  const file=new URL(id+(detail<1?'-low':'')+'.glb',output);
  const dependencies=detail<1?[file]:[file,new URL(id+'-normal.png',output)];
  if(!process.argv.includes('--force')&&dependencies.every(f=>existsSync(f)&&statSync(f).mtimeMs>updated))continue;
  const root=joint(null,id),body=joint(root,id+'-body',0,.211),head=joint(body,id+'-head',0,id==='classic'?.21:.877);
  const arms=sides.map((s,i)=>joint(id==='classic'?head:body,id+'-arm-'+i,.505*s,.641));
  const eyes=sides.map((_,i)=>joint(head,id+'-eye-'+i));
  const rig={id,root,body,head,arms,eyes,...sculpt(detail)};
  build(rig);rig.bake();
  // Clear the collar and shoulders throughout Tavi's servo stroke.
  if(id==='tavi')head.position.y+=.083;
  let triangles=0,calls=0;
  root.traverse(o=>{
   if(!o.isMesh)return;
   const g=o.geometry;
   for(const a of Object.values(g.attributes))assert(a.array.every(Number.isFinite));
   assert(g.index.array.every(i=>i<g.attributes.position.count));
   triangles+=g.index.count/3;calls++;
  });
  const animations=clips(rig);
  assert(animations.every(a=>a.validate()));
  const exporter=new GLTFExporter();
  if(detail>=1)finish(exporter,id,detail,output);
  const bytes=Buffer.from(await exporter.parseAsync(root,{binary:true,animations}));
  assert.equal(bytes.readUInt32LE(8),bytes.length);
  writeFileSync(file,bytes);
  console.log(file.pathname.split('/').pop(),{triangles,calls,bytes:bytes.length});
 }
}
copyFileSync(new URL('../node_modules/three/LICENSE',import.meta.url),new URL('THREE-LICENSE.txt',directory));
writeFileSync(new URL('PROVENANCE.txt',directory),'Moro, Nori, Tavi, Classic, Lumi and Kiko are original Odwyn meshes, vertex colors, procedural normal maps, materials and clips authored in scripts/characters and scripts/build-characters.js. Portraits rendered from the GLB models. No external artwork or textures. Three.js MIT license included.\n');
if(process.argv.includes('--models-only'))process.exit(0);
const license=readFileSync(new URL('THREE-LICENSE.txt',directory),'utf8');
const build=await Bun.build({entrypoints:[fileURLToPath(new URL('../public/character-renderer.js',import.meta.url))],target:'browser',minify:true,banner:'/*! Three.js\n'+license+'*/'});
assert(build.success,build.logs.join('\n'));
writeFileSync(new URL('../public/character-renderer.bundle.js',import.meta.url),await build.outputs[0].text());
