// Room content has its own rows; conversation metadata never contains draft histories.
export function openRoomRecords(db){
 db.exec(`CREATE TABLE IF NOT EXISTS room_artifacts(conversationId TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,id TEXT NOT NULL,archived INTEGER NOT NULL,position INTEGER NOT NULL,data TEXT NOT NULL,PRIMARY KEY(conversationId,id,archived));
 CREATE TABLE IF NOT EXISTS artifact_versions(conversationId TEXT NOT NULL,artifactId TEXT NOT NULL,archived INTEGER NOT NULL,id TEXT NOT NULL,position INTEGER NOT NULL,data TEXT NOT NULL,PRIMARY KEY(conversationId,artifactId,archived,id),FOREIGN KEY(conversationId,artifactId,archived) REFERENCES room_artifacts(conversationId,id,archived) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS artifact_reviews(conversationId TEXT NOT NULL,artifactId TEXT NOT NULL,archived INTEGER NOT NULL,versionId TEXT NOT NULL,position INTEGER NOT NULL,data TEXT NOT NULL,PRIMARY KEY(conversationId,artifactId,archived,versionId,position),FOREIGN KEY(conversationId,artifactId,archived,versionId) REFERENCES artifact_versions(conversationId,artifactId,archived,id) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS room_handoffs(conversationId TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,kind TEXT NOT NULL,position INTEGER NOT NULL,data TEXT NOT NULL,PRIMARY KEY(conversationId,kind,position));`);
 const keys=['artifacts','archivedArtifacts','handoff','handoffs'],loaded=new Map(),present=new WeakMap();
 function attach(conversation,parts=[]){
  present.set(conversation,new Set(parts));
  for(const key of keys)Object.defineProperty(conversation,key,{enumerable:true,configurable:true,get(){
   const cacheKey=conversation.id+':'+key;
   if(!loaded.has(cacheKey)){
    if(!present.get(conversation).has(key))return undefined;
    if(key==='artifacts'||key==='archivedArtifacts'){
     const archived=key==='archivedArtifacts'?1:0;
     const artifacts=db.query('SELECT * FROM room_artifacts WHERE conversationId=? AND archived=? ORDER BY position').all(conversation.id,archived).map(row=>({...JSON.parse(row.data),id:row.id,versions:db.query('SELECT * FROM artifact_versions WHERE conversationId=? AND artifactId=? AND archived=? ORDER BY position').all(conversation.id,row.id,archived).map(version=>{
      const value={...JSON.parse(version.data),id:version.id};
      const reviews=db.query('SELECT data FROM artifact_reviews WHERE conversationId=? AND artifactId=? AND archived=? AND versionId=? ORDER BY position').all(conversation.id,row.id,archived,version.id).map(review=>JSON.parse(review.data));
      if(value._hasReviews){value.reviews=value._reviewsArray?reviews.map(row=>row.review):Object.fromEntries(reviews.map(row=>[row.key,row.review]));delete value._hasReviews;delete value._reviewsArray;}return value;
     })}));loaded.set(cacheKey,artifacts);
    }else{const rows=db.query('SELECT data FROM room_handoffs WHERE conversationId=? AND kind=? ORDER BY position').all(conversation.id,key).map(row=>JSON.parse(row.data));loaded.set(cacheKey,key==='handoff'?rows[0]:rows);}
   }
   return loaded.get(cacheKey);
  },set(value){loaded.set(conversation.id+':'+key,value);if(value!==undefined)present.get(conversation).add(key);else present.get(conversation).delete(key);}});
 }
 function parts(conversation){const result=new Set(present.get(conversation)||[]);for(const key of keys)if(Object.getOwnPropertyDescriptor(conversation,key)?.value!==undefined)result.add(key);return [...result];}
 function put(table,columns,values,conflict,updates){db.query(`INSERT INTO ${table}(${columns.join(',')}) VALUES(${columns.map(()=>'?').join(',')}) ON CONFLICT(${conflict.join(',')}) DO UPDATE SET ${updates.map(key=>key+'=excluded.'+key).join(',')}`).run(...values);}
 function save(conversation){
  for(const key of keys){
   const descriptor=Object.getOwnPropertyDescriptor(conversation,key);if(descriptor?.get&&!loaded.has(conversation.id+':'+key))continue;
   const value=conversation[key];if(value===undefined)continue;
   if(key==='artifacts'||key==='archivedArtifacts'){
    const archived=key==='archivedArtifacts'?1:0,keep=new Set();
    for(const [position,artifact]of value.entries()){
     keep.add(artifact.id);const {versions=[],...metadata}=artifact;
     const data=JSON.stringify(metadata),old=db.query('SELECT data,position FROM room_artifacts WHERE conversationId=? AND id=? AND archived=?').get(conversation.id,artifact.id,archived);
     if(old?.data!==data||old.position!==position)put('room_artifacts',['conversationId','id','archived','position','data'],[conversation.id,artifact.id,archived,position,data],['conversationId','id','archived'],['position','data']);
     const versionIds=new Set();
     for(const [index,version]of versions.entries()){
      versionIds.add(version.id);const {reviews,...fields}=version;const encoded=JSON.stringify({...fields,...(reviews!==undefined?{_hasReviews:true,_reviewsArray:Array.isArray(reviews)}:{})});
      const previous=db.query('SELECT data,position FROM artifact_versions WHERE conversationId=? AND artifactId=? AND archived=? AND id=?').get(conversation.id,artifact.id,archived,version.id);
      if(previous?.data!==encoded||previous.position!==index)put('artifact_versions',['conversationId','artifactId','archived','id','position','data'],[conversation.id,artifact.id,archived,version.id,index,encoded],['conversationId','artifactId','archived','id'],['position','data']);
      const oldReviews=db.query('SELECT position,data FROM artifact_reviews WHERE conversationId=? AND artifactId=? AND archived=? AND versionId=? ORDER BY position').all(conversation.id,artifact.id,archived,version.id);
      const entries=Object.entries(reviews||{}).map(([key,review])=>({key,review}));
      if(JSON.stringify(oldReviews.map(row=>JSON.parse(row.data)))!==JSON.stringify(entries)){
       db.query('DELETE FROM artifact_reviews WHERE conversationId=? AND artifactId=? AND archived=? AND versionId=?').run(conversation.id,artifact.id,archived,version.id);
       for(const [ordinal,review]of entries.entries())db.query('INSERT INTO artifact_reviews VALUES(?,?,?,?,?,?)').run(conversation.id,artifact.id,archived,version.id,ordinal,JSON.stringify(review));
      }
     }
     for(const row of db.query('SELECT id FROM artifact_versions WHERE conversationId=? AND artifactId=? AND archived=?').all(conversation.id,artifact.id,archived))if(!versionIds.has(row.id))db.query('DELETE FROM artifact_versions WHERE conversationId=? AND artifactId=? AND archived=? AND id=?').run(conversation.id,artifact.id,archived,row.id);
    }
    for(const row of db.query('SELECT id FROM room_artifacts WHERE conversationId=? AND archived=?').all(conversation.id,archived))if(!keep.has(row.id))db.query('DELETE FROM room_artifacts WHERE conversationId=? AND id=? AND archived=?').run(conversation.id,row.id,archived);
   }else{
    const values=key==='handoff'?[value]:value;
    const old=db.query('SELECT data FROM room_handoffs WHERE conversationId=? AND kind=? ORDER BY position').all(conversation.id,key).map(row=>JSON.parse(row.data));
    if(JSON.stringify(old)!==JSON.stringify(values)){db.query('DELETE FROM room_handoffs WHERE conversationId=? AND kind=?').run(conversation.id,key);for(const [index,item]of values.entries())db.query('INSERT INTO room_handoffs VALUES(?,?,?,?)').run(conversation.id,key,index,JSON.stringify(item));}
   }
  }
 }
 return {keys,attach,parts,save};
}
