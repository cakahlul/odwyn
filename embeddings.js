import {spawn} from 'node:child_process';
import {join} from 'node:path';
import {existsSync,readFileSync} from 'node:fs';

export const embeddingModel={id:'Xenova/multilingual-e5-small',revision:'761b726dd34fb83930e26aab4e9ac3899aa1fa78',dimensions:384,dtype:'q8'};
export class LocalEmbeddings{
  constructor(directory){this.directory=directory;this.queue=[];this.current=null;this.child=null;this.ready=false;this.nextId=1;this.error=null;this.closed=false;}
  start(){
    if(this.child||this.closed)return;
    const manifest=join(this.directory,'model.json');
    if(!existsSync(manifest)){this.error='Local memory model is not installed.';return;}
    try{const installed=JSON.parse(readFileSync(manifest,'utf8'));if(installed.revision!==embeddingModel.revision||installed.dimensions!==384){this.error='Local memory model version does not match.';return;}}catch{this.error='Local memory model manifest could not be read.';return;}
    const child=spawn('node',[join(import.meta.dir,'memory-worker.js'),join(this.directory,embeddingModel.id)],{stdio:['pipe','pipe','pipe'],env:{...process.env,OMP_NUM_THREADS:'1',TOKENIZERS_PARALLELISM:'false'}});
    this.child=child;child.stdin.on('error',()=>this.fail('Local embedding worker disconnected.'));child.stderr.resume();let buffer='';
    child.stdout.setEncoding('utf8');child.stdout.on('data',text=>{
      buffer+=text;let end;
      while((end=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,end);buffer=buffer.slice(end+1);try{
        const result=JSON.parse(line);
        if(result.ready){this.ready=true;this.error=null;this.drain();continue;}
        if(result.id!==this.current?.id)continue;
        const request=this.current;this.current=null;
        if(result.rss>768*1024*1024){request.reject(Error('Local embedding exceeded its memory budget.'));this.error='Local embedding exceeded its memory budget.';child.kill();continue;}
        if(result.error)request.reject(Error(result.error));else request.resolve(result.chunks);
        this.drain();
      }catch{this.fail('Local embedding worker returned invalid output.');}}
    });
    child.on('error',()=>this.fail('Local embedding worker could not start.'));
    child.on('exit',()=>{if(this.child!==child)return;this.child=null;this.ready=false;this.fail(this.error||'Local embedding worker stopped.');});
  }
  fail(message){this.error=message;this.ready=false;this.current?.reject(Error(message));this.current=null;for(const request of this.queue.splice(0))request.reject(Error(message));}
  drain(){if(!this.ready||this.current||!this.queue.length)return;this.current=this.queue.shift();this.child.stdin.write(JSON.stringify({id:this.current.id,text:this.current.text,query:this.current.query})+'\n');}
  embed(text,{query=false}={}){
    if(!this.ready)return Promise.reject(Error(this.error||'Local embedding model is warming up.'));
    return new Promise((resolve,reject)=>{const request={id:this.nextId++,text,query,resolve,reject};if(query)this.queue.unshift(request);else this.queue.push(request);this.drain();});
  }
  close(){this.closed=true;const child=this.child;this.child=null;this.ready=false;this.fail('Local embeddings stopped.');child?.kill();}
}
