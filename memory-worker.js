import {createInterface} from 'node:readline';
import {pipeline,env} from '@huggingface/transformers';

const directory=process.argv[2];
env.allowRemoteModels=false;
const model=await pipeline('feature-extraction',directory,{dtype:'q8',device:'cpu',session_options:{intraOpNumThreads:1,interOpNumThreads:1,enableCpuMemArena:false,enableMemPattern:false}});
const input=createInterface({input:process.stdin,crlfDelay:Infinity});
process.stdout.write(JSON.stringify({ready:true})+'\n');
for await(const line of input){
  let request;
  try{
    request=JSON.parse(line);const text=String(request.text||'');
    const tokens=model.tokenizer.encode(text,{add_special_tokens:false});
    const pieces=[];
    if(request.query)pieces.push({text:model.tokenizer.decode(tokens.slice(0,384),{skip_special_tokens:true}),position:0});
    else for(let start=0;start<tokens.length;start+=344){pieces.push({text:model.tokenizer.decode(tokens.slice(start,start+384),{skip_special_tokens:true}),position:start});if(start+384>=tokens.length)break;}
    // A source is indexed in bounded batches; long messages still keep every chunk.
    const chunks=[];
    for(let index=0;index<pieces.length;index++){
      const batch=pieces.slice(index,index+1),vectors=await model(batch.map(piece=>(request.query?'query: ':'passage: ')+piece.text),{pooling:'mean',normalize:true});
      for(let i=0;i<batch.length;i++)chunks.push({...batch[i],embedding:Array.from(vectors.data.slice(i*384,(i+1)*384))});
    }
    process.stdout.write(JSON.stringify({id:request.id,chunks,rss:process.memoryUsage().rss})+'\n');
  }catch{process.stdout.write(JSON.stringify({id:request?.id,error:'Local embedding failed.'})+'\n');}
}
await model.dispose();
