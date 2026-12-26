import {mkdirSync,existsSync,readdirSync,renameSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {recipe,generateCreation} from './scripts/characters/creation.js';

let queue=Promise.resolve(),pending=0;

export function createCharacterCreations({directory}){
 const root=resolve(directory,'character-creations');mkdirSync(root,{recursive:true});
 const asset=(id,kind='model.glb')=>{if(!/^[a-f0-9]{32}$/.test(id)||!['model.glb','portrait.png'].includes(kind))return null;const path=join(root,id+(kind==='model.glb'?'.glb':'.png'));return existsSync(path)?path:null;};
 return {asset,async create(input){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>key!=='prompt'))throw Error('Only a character prompt is supported.');
  const spec=recipe(input.prompt),id=createHash('sha256').update(JSON.stringify(spec)).digest('hex').slice(0,32);
  const result={id,recipe:spec,model:'/api/character-creations/'+id+'/model.glb',portrait:'/api/character-creations/'+id+'/portrait.png'};
  if(asset(id)&&asset(id,'portrait.png'))return result;
  if(pending>=3)throw Error('Character studio is busy. Try again shortly.');
  if(!asset(id)&&readdirSync(root).filter(name=>name.endsWith('.glb')).length>=64)throw Error('Character library is full (64 creations).');
  pending++;
  const task=queue.then(async()=>{if(asset(id)&&asset(id,'portrait.png'))return;if(!asset(id)&&readdirSync(root).filter(name=>name.endsWith('.glb')).length>=64)throw Error('Character library is full (64 creations).');const previous=asset(id),temp=join(root,id+'.tmp');try{await generateCreation(spec,temp);renameSync(temp,join(root,id+'.glb'));const {renderCreationPortrait}=await import('./scripts/characters/creation-portrait.js');await renderCreationPortrait(join(root,id+'.glb'),join(root,id+'.portrait.tmp'));renameSync(join(root,id+'.portrait.tmp'),join(root,id+'.png'));if(!asset(id,'portrait.png'))throw Error('Portrait render did not finish');}catch(error){if(!previous)rmSync(join(root,id+'.glb'),{force:true});throw error;}finally{rmSync(temp,{force:true});rmSync(join(root,id+'.portrait.tmp'),{force:true});}});
  queue=task.catch(()=>{});
  try{await task;return result;}finally{pending--;}
 }};
}
