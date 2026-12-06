import {resolve,join} from 'node:path';
import {LocalEmbeddings} from '../embeddings.js';
import {openStore} from '../store.js';
import {openMemory} from '../memory.js';
import {databaseDirectories} from './migrate-storage.js';

const root=resolve(process.argv[2]||'data'),worker=new LocalEmbeddings(join(root,'models')),stores=[];
worker.start();
try{
 const start=Date.now();while(!worker.ready&&!worker.error&&Date.now()-start<30000)await Bun.sleep(100);
 if(!worker.ready)throw Error(worker.error||'Local model did not become ready. Run bun run setup:memory first.');
 for(const directory of databaseDirectories(root)){const store=openStore(directory);store.memory=openMemory(store,worker);stores.push(store);}
 let previous=-1,lastProgress=0;
 while(true){
  let pending=0,ready=0,failed=0;
  for(const store of stores){const status=store.memory.status();pending+=status.pending;ready+=status.ready;failed+=store.db.query("SELECT count(*) AS n FROM embedding_jobs WHERE status='failed' AND attempts>=3").get().n;}
  if(ready!==previous&&Date.now()-lastProgress>5000){console.log(JSON.stringify({indexed:ready,pending}));previous=ready;lastProgress=Date.now();}
  if(failed)throw Error('Some messages could not be indexed after three attempts. Keyword search is still available.');
  if(!pending){console.log(JSON.stringify({indexed:ready,pending:0,complete:true}));break;}
  if(!worker.ready)throw Error(worker.error||'Embedding worker stopped.');
  for(const store of stores)await store.memory.tick();
  await Bun.sleep(10);
 }
}finally{for(const store of stores){store.memory.close();store.close();}worker.close();}
