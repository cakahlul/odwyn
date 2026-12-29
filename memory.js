import * as vec from 'sqlite-vec';
import {embeddingModel} from './embeddings.js';

export function openMemory(store,embedder){
 const {db}=store;let available=false,error=null,working=false,closed=false;
 try{db.loadExtension(vec.getLoadablePath());available=true;}catch{error='Vector search is unavailable; keyword search remains available.';}
 db.exec(`CREATE TABLE IF NOT EXISTS memory_model(id INTEGER PRIMARY KEY CHECK(id=1),revision TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS memory_chunks(id INTEGER PRIMARY KEY,messageId TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,sourceVersion INTEGER NOT NULL,position INTEGER NOT NULL,text TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS memory_chunk_source ON memory_chunks(messageId);
 CREATE TABLE IF NOT EXISTS vector_deletions(id INTEGER PRIMARY KEY);`);
 if(available){
  db.exec('CREATE VIRTUAL TABLE IF NOT EXISTS message_vectors USING vec0(embedding float[384]);');
  const current=db.query('SELECT revision FROM memory_model WHERE id=1').get();
  if(current?.revision!==embeddingModel.revision)db.transaction(()=>{
   db.exec('DELETE FROM message_vectors;DELETE FROM memory_chunks;');
   db.query('INSERT OR REPLACE INTO memory_model VALUES(1,?)').run(embeddingModel.revision);
   db.exec("INSERT INTO embedding_jobs(messageId,version) SELECT id,version FROM messages WHERE complete=1 AND role IN('user','assistant') ON CONFLICT(messageId) DO UPDATE SET version=excluded.version,status='pending',leaseUntil=0,error=NULL");
  })();
 }
 const stopwords=new Set('a an the is are was were be been to of in on at for from with and or it this that how what when where why can could we i you my our do does did apa yang dan atau di ke dari untuk dengan ini itu saya kamu kita bagaimana apakah'.split(' '));
 function lexical(query,excluded){const terms=(query.match(/[\p{L}\p{N}_]+/gu)||[]).filter(word=>!stopwords.has(word.toLowerCase())).join(' ');return store.search(terms).filter(row=>!excluded.has(row.messageId)).map(row=>({...row,score:0}));}
 function references(matches,mode){
  const seen=new Set(),counts=new Map(),result=[];let characters=0;
  for(const row of matches){
   if(seen.has(row.messageId)||(counts.get(row.conversationId)||0)>=2)continue;
   const text=row.text.slice(0,1800);if(characters+text.length>8000)continue;
   characters+=text.length;seen.add(row.messageId);counts.set(row.conversationId,(counts.get(row.conversationId)||0)+1);result.push({...row,text,author:row.role==='user'?'Owner':store.state.agents.find(agent=>agent.id===row.agentId)?.customization?.name||'Assistant'});if(result.length===6)break;
  }
  return {mode,references:result};
 }
 async function recall(query,{exclude=[]}={}){
  const excluded=new Set(exclude),words=lexical(query,excluded);
  if(!available||!embedder?.ready)return references(words,'keyword');
  let timer;
  try{
   const chunks=await Promise.race([embedder.embed(store.credentials.redact(query),{query:true}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Memory retrieval deadline.')),750);})]);
   const vector=new Float32Array(chunks[0].embedding);
   const nearest=db.query('SELECT rowid,distance FROM message_vectors WHERE embedding MATCH ? AND k=30').all(new Uint8Array(vector.buffer));
   const semantic=[];
   for(const row of nearest){
    const source=db.query(`SELECT m.id AS messageId,m.conversationId,m.agentId,m.role,m.at,c.title,ch.text FROM memory_chunks ch JOIN messages m ON m.id=ch.messageId AND m.version=ch.sourceVersion JOIN conversations c ON c.id=m.conversationId WHERE ch.id=? AND m.complete=1`).get(row.rowid);
    if(source&&!excluded.has(source.messageId)&&row.distance<1.1)semantic.push({...source,score:row.distance});
   }
   const merged=new Map();
   for(const list of [words,semantic])list.forEach((row,index)=>{const previous=merged.get(row.messageId);merged.set(row.messageId,{...row,rank:(previous?.rank||0)+1/(60+index)});});
   return references([...merged.values()].sort((a,b)=>b.rank-a.rank),'hybrid');
  }catch{return references(words,'keyword');}finally{clearTimeout(timer);}
 }
 async function tick(){
  if(working||closed||!available||!embedder?.ready)return;working=true;
  try{
   for(const row of db.query('SELECT id FROM vector_deletions LIMIT 100').all()){db.query('DELETE FROM message_vectors WHERE rowid=?').run(row.id);db.query('DELETE FROM vector_deletions WHERE id=?').run(row.id);}
   const now=Date.now();const source=db.query(`SELECT j.messageId,j.version,m.text FROM embedding_jobs j JOIN messages m ON m.id=j.messageId AND m.version=j.version WHERE m.complete=1 AND (j.status='pending' OR j.status='processing' AND j.leaseUntil<? OR j.status='failed' AND j.attempts<3 AND j.leaseUntil<?) ORDER BY j.attempts,m.at LIMIT 1`).get(now,now);
   if(!source)return;
   db.query("UPDATE embedding_jobs SET status='processing',attempts=attempts+1,leaseUntil=? WHERE messageId=? AND version=?").run(now+120000,source.messageId,source.version);
   try{
    const chunks=await embedder.embed(store.credentials.redact(source.text));
    if(closed)return;
    db.transaction(()=>{
     if(!db.query('SELECT id FROM messages WHERE id=? AND version=? AND complete=1').get(source.messageId,source.version))return;
     for(const row of db.query('SELECT id FROM memory_chunks WHERE messageId=?').all(source.messageId))db.query('DELETE FROM message_vectors WHERE rowid=?').run(row.id);
     db.query('DELETE FROM memory_chunks WHERE messageId=?').run(source.messageId);
     for(const chunk of chunks){
      const result=db.query('INSERT INTO memory_chunks(messageId,sourceVersion,position,text) VALUES(?,?,?,?)').run(source.messageId,source.version,chunk.position,chunk.text);
      const embedding=new Float32Array(chunk.embedding);db.query('INSERT INTO message_vectors(rowid,embedding) VALUES(?,?)').run(Number(result.lastInsertRowid),new Uint8Array(embedding.buffer));
     }
     db.query("UPDATE embedding_jobs SET status='ready',error=NULL,leaseUntil=0 WHERE messageId=? AND version=?").run(source.messageId,source.version);
    })();
   }catch{if(!closed)db.query("UPDATE embedding_jobs SET status='failed',error='Local indexing failed.',leaseUntil=? WHERE messageId=? AND version=?").run(Date.now()+30000,source.messageId,source.version);}
  }finally{working=false;}
 }
 const timer=setInterval(()=>{void tick().catch(()=>{error='Local indexing paused after a database error.';});},250);timer.unref();
 return {recall,tick,
  get embedReview(){return embedder?.ready ? async text=>(await embedder.embed(store.credentials.redact(text),{query:true}))[0]?.embedding : null;},
  status(){const rows=db.query('SELECT status,count(*) AS count FROM embedding_jobs GROUP BY status').all();return {state:!available?'degraded':!embedder?'disabled':embedder.ready?'ready':embedder.error?'degraded':'warming',mode:available&&embedder?.ready?'hybrid':'keyword',model:embeddingModel.id,dimensions:384,ready:rows.find(row=>row.status==='ready')?.count||0,pending:rows.filter(row=>row.status!=='ready').reduce((n,row)=>n+row.count,0),error:error||embedder?.error||null};},close(){closed=true;clearInterval(timer);}};
}
