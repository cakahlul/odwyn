import {openRoomRecords} from './room-records.js';

const collections={agents:'agents',conversations:'conversations',jobs:'jobs',schedules:'schedules',files:'files',workflows:'workflows',skills:'skills',connections:'connections',knowledge:'knowledge_documents',workflowRuns:'workflow_runs',workspaces:'workspaces'};
const columns=['agentId','conversationId','status','createdAt','kind','title'];
const omit=(value,keys)=>Object.fromEntries(Object.keys(value).filter(key=>!keys.includes(key)).map(key=>[key,value[key]]));
const encode=value=>JSON.stringify(value);
const active=new Set(['queued','running','waiting','takeover','stopping']);

export function openRecords(db,credentials){
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY,appliedAt TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS command_receipts(requestId TEXT PRIMARY KEY,path TEXT NOT NULL,hash TEXT NOT NULL,jobIds TEXT NOT NULL,createdAt TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY,conversationId TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,agentId TEXT,jobId TEXT,role TEXT NOT NULL,text TEXT NOT NULL,at TEXT,position INTEGER NOT NULL,version INTEGER NOT NULL DEFAULT 1,complete INTEGER NOT NULL DEFAULT 1,data TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS messages_conversation ON messages(conversationId,position,id);
    CREATE INDEX IF NOT EXISTS messages_job ON messages(jobId);
    CREATE TABLE IF NOT EXISTS message_attachments(messageId TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,fileId TEXT NOT NULL,position INTEGER NOT NULL,PRIMARY KEY(messageId,fileId));
    CREATE INDEX IF NOT EXISTS attachment_file ON message_attachments(fileId);
    CREATE TABLE IF NOT EXISTS embedding_jobs(messageId TEXT PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,version INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'pending',attempts INTEGER NOT NULL DEFAULT 0,leaseUntil INTEGER NOT NULL DEFAULT 0,error TEXT);
    CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(messageId UNINDEXED,conversationId UNINDEXED,text);
    CREATE TABLE IF NOT EXISTS provider_sessions(conversationId TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,agentId TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(conversationId,agentId));`);
  for(const table of Object.values(collections)){
    db.exec(`CREATE TABLE IF NOT EXISTS ${table}(id TEXT PRIMARY KEY,${columns.map(name=>name+' TEXT').join(',')},position INTEGER NOT NULL,data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS ${table}_conversation ON ${table}(conversationId,createdAt,id);
      CREATE INDEX IF NOT EXISTS ${table}_status ON ${table}(status,createdAt);`);
  }
  const rooms=openRoomRecords(db);
  const cache=new Map(),loaded=new Map(),settingsCache=new Map(),sessionCache=new Map(),loadedEvents=new Map(),sessionPresence=new WeakSet();
  const decode=row=>({...JSON.parse(row.data),id:row.id,...Object.fromEntries(columns.filter(key=>row[key]!==null).map(key=>[key,row[key]]))});
  const message=row=>({...JSON.parse(row.data),id:row.id,...(row.agentId?{agentId:row.agentId}:{}),...(row.jobId?{jobId:row.jobId}:{}),role:row.role,text:row.text,...(row.at?{at:row.at}:{})});
  const readMessages=(id,{before,limit=50}={})=>{
    if(!Number.isInteger(limit)||limit<1||limit>100)throw Error('Message page size must be between 1 and 100.');
    let position=Number.MAX_SAFE_INTEGER;
    if(before){const row=db.query('SELECT position FROM messages WHERE conversationId=? AND id=?').get(id,before);if(!row)throw Error('Message cursor not found.');position=row.position;}
    const rows=db.query('SELECT * FROM messages WHERE conversationId=? AND position<? ORDER BY position DESC,id DESC LIMIT ?').all(id,position,limit+1);
    const more=rows.length>limit;rows.length=Math.min(rows.length,limit);
    return {messages:rows.reverse().map(message),nextCursor:more?rows[0]?.id:null};
  };
  function attachConversation(conversation){
    const id=conversation.id;
    Object.defineProperty(conversation,'messages',{enumerable:true,configurable:true,get(){
      if(!loaded.has(id)){
        const rows=db.query('SELECT * FROM messages WHERE conversationId=? ORDER BY position DESC,id DESC LIMIT 100').all(id).reverse();
        loaded.set(id,{items:rows.map(message),original:new Map(rows.map(row=>[row.id,row])),replace:false});
      }
      return loaded.get(id).items;
    },set(items){const previous=loaded.get(id);loaded.set(id,{items,original:previous?.original||new Map(),replace:!previous});}});
    let sessions;if(conversation._hasSessions)sessionPresence.add(conversation);delete conversation._hasSessions;
    Object.defineProperty(conversation,'sessions',{enumerable:true,configurable:true,get(){if(sessions===undefined){const rows=db.query('SELECT agentId,data FROM provider_sessions WHERE conversationId=?').all(id);if(rows.length||sessionPresence.has(conversation))sessions=Object.fromEntries(rows.map(row=>[row.agentId,JSON.parse(row.data)]));}return sessions;},set(value){sessions=value;if(value!==undefined)sessionPresence.add(conversation);}});
    return conversation;
  }
  let savedEvents=new WeakMap();
  function load(){
    const state=Object.fromEntries(db.query('SELECT * FROM settings').all().map(row=>{settingsCache.set(row.key,row.value);return [row.key,JSON.parse(row.value)];}));
    for(const [key,table] of Object.entries(collections)){
      const rows=db.query(`SELECT * FROM ${table} ORDER BY position,id`).all();
      cache.set(key,new Map(rows.map(row=>[row.id,encode(row)])));
      state[key]=rows.map(row=>{
        const item=decode(row);
        if(key==='conversations'){const parts=item._storedParts||[];delete item._storedParts;rooms.attach(item,parts);attachConversation(item);}
        if(key==='jobs'){
          Object.defineProperty(item,'events',{enumerable:true,configurable:true,get(){if(!loadedEvents.has(item.id)){
              const events=db.query('SELECT payload FROM audit_events WHERE jobId=? ORDER BY at DESC,rowid DESC LIMIT 240').all(item.id).reverse().map(row=>JSON.parse(row.payload));
              loadedEvents.set(item.id,events);
              savedEvents.set(item,events.at(-1)?.id);
            }
            return loadedEvents.get(item.id);},set(value){loadedEvents.set(item.id,value);}});
        }
        return item;
      });
    }
    return state;
  }
  const putMessage=db.query('INSERT INTO messages(id,conversationId,agentId,jobId,role,text,at,position,version,complete,data) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET agentId=excluded.agentId,jobId=excluded.jobId,role=excluded.role,text=excluded.text,at=excluded.at,position=excluded.position,version=excluded.version,complete=excluded.complete,data=excluded.data');
  function queueVectorDeletion(messageId,conversationId){
    if(!db.query("SELECT name FROM sqlite_master WHERE name='memory_chunks'").get())return;
    const ids=messageId?db.query('SELECT id FROM memory_chunks WHERE messageId=?').all(messageId):db.query('SELECT ch.id FROM memory_chunks ch JOIN messages m ON m.id=ch.messageId WHERE m.conversationId=?').all(conversationId);
    for(const row of ids)db.query('INSERT OR IGNORE INTO vector_deletions VALUES(?)').run(row.id);
  }
  function saveMessages(state){
    for(const conversation of state.conversations){
      const descriptor=Object.getOwnPropertyDescriptor(conversation,'messages');
      if(!descriptor?.get){if(loaded.has(conversation.id))loaded.get(conversation.id).items=conversation.messages||[];else loaded.set(conversation.id,{items:conversation.messages||[],original:new Map(),replace:true});}
    }
    for(const [conversationId,entry] of loaded){
      if(!state.conversations.some(row=>row.id===conversationId)){loaded.delete(conversationId);continue;}
      const keep=new Set(entry.items.map(row=>row.id));
      for(const id of entry.original.keys())if(!keep.has(id)){queueVectorDeletion(id);db.query('DELETE FROM messages_fts WHERE messageId=?').run(id);db.query('DELETE FROM messages WHERE id=?').run(id);entry.original.delete(id);}
      if(entry.replace){
        const ids=JSON.stringify([...keep]);db.query('DELETE FROM messages_fts WHERE conversationId=? AND messageId NOT IN(SELECT value FROM json_each(?))').run(conversationId,ids);
        db.query('DELETE FROM messages WHERE conversationId=? AND id NOT IN(SELECT value FROM json_each(?))').run(conversationId,ids);
      }
      const conversation=state.conversations.find(row=>row.id===conversationId);
      let position=Math.max(-1,...[...entry.original.values()].map(row=>row.position));
      for(const item of entry.items){
        const previous=entry.original.get(item.id),job=state.jobs.find(row=>row.id===item.jobId);
        const complete=item.role==='user'||!!item.completedAt||!job||!active.has(job.status)?1:0;
        const data=encode(omit(item,['id','conversationId','agentId','jobId','role','text','at']));
        if(previous&&previous.text===item.text&&previous.data===data&&previous.complete===complete)continue;
        const version=(previous?.version||0)+1,pos=previous?.position??++position;
        putMessage.run(item.id,conversationId,item.agentId??conversation.agentId??null,item.jobId??null,item.role,item.text||'',item.at||conversation.createdAt||null,pos,version,complete,data);
        db.query('DELETE FROM message_attachments WHERE messageId=?').run(item.id);
        for(const [index,fileId] of (item.attachments||[]).entries())db.query('INSERT OR IGNORE INTO message_attachments VALUES(?,?,?)').run(item.id,fileId,index);
        db.query('DELETE FROM messages_fts WHERE messageId=?').run(item.id);
        if(complete&&['user','assistant'].includes(item.role)){
          const clean=credentials.redact(item.text||'');
          db.query('INSERT INTO messages_fts VALUES(?,?,?)').run(item.id,conversationId,clean);
          db.query("INSERT INTO embedding_jobs(messageId,version) VALUES(?,?) ON CONFLICT(messageId) DO UPDATE SET version=excluded.version,status='pending',attempts=0,leaseUntil=0,error=NULL").run(item.id,version);
        }
        entry.original.set(item.id,{id:item.id,text:item.text||'',data,complete,position:pos,version});
      }
      entry.replace=false;
    }
  }
  function save(state,audit){
    const dirtyJobs=[];
    for(const [key,table] of Object.entries(collections)){
      const previous=cache.get(key)||new Map(),keep=new Set();
      const put=db.query(`INSERT INTO ${table}(id,${columns.join(',')},position,data) VALUES(${Array(columns.length+3).fill('?').join(',')}) ON CONFLICT(id) DO UPDATE SET ${[...columns,'position','data'].map(name=>`${name}=excluded.${name}`).join(',')}`);
      for(const [position,item] of (state[key]||[]).entries()){
        keep.add(item.id);
        let value=omit(item,key==='conversations'?['messages','sessions',...rooms.keys]:key==='jobs'?['events']:[]);
        if(key==='conversations'){value._storedParts=rooms.parts(item);if(sessionPresence.has(item)||Object.getOwnPropertyDescriptor(item,'sessions')?.value!==undefined)value._hasSessions=true;}
        if(key==='agents'&&value.provider)value={...value,provider:credentials.protect(value.provider,'agent/'+item.id)};
        if(key==='connections')value=credentials.protect(value,'connection/'+item.id);
        const row={id:item.id,...Object.fromEntries(columns.map(name=>[name,item[name]??null])),position,data:encode(omit(value,['id',...columns.filter(name=>value[name]!=null)]))};
        const fingerprint=encode(row);
        if(previous.get(item.id)!==fingerprint){put.run(row.id,...columns.map(name=>row[name]),position,row.data);previous.set(item.id,fingerprint);if(key==='jobs')dirtyJobs.push(item);}
        if(key==='jobs'){
          // Events append by ID even when the 240-entry window rolls over.
          const events=Object.getOwnPropertyDescriptor(item,'events')?.value ?? loadedEvents.get(item.id);
          if(events?.length && events.at(-1).id!==savedEvents.get(item))dirtyJobs.push(item);
        }
        if(key==='conversations'){
          rooms.save(item);
          const descriptor=Object.getOwnPropertyDescriptor(item,'sessions');
          if(descriptor?.value||sessionCache.has(item.id)||descriptor?.get){
            const sessions=item.sessions||{},serialized=encode(sessions);
            if(sessionCache.get(item.id)!==serialized){db.query('DELETE FROM provider_sessions WHERE conversationId=?').run(item.id);for(const [agentId,session]of Object.entries(sessions))db.query('INSERT INTO provider_sessions VALUES(?,?,?)').run(item.id,agentId,encode(session));sessionCache.set(item.id,serialized);}
          }
        }
      }
      for(const id of previous.keys())if(!keep.has(id)){if(key==='conversations'){queueVectorDeletion(null,id);db.query('DELETE FROM messages_fts WHERE conversationId=?').run(id);}db.query(`DELETE FROM ${table} WHERE id=?`).run(id);previous.delete(id);}
      cache.set(key,previous);
    }
    const settings=new Set();
    for(const key of Object.keys(state))if(!collections[key]){
      settings.add(key);const value=['provider','globalProvider'].includes(key)?credentials.protect(state[key],key==='provider'?'workspace':'global'):state[key];
      if(value===undefined)continue;const serialized=encode(value);
      if(settingsCache.get(key)!==serialized){db.query('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key,serialized);settingsCache.set(key,serialized);}
    }
    for(const key of settingsCache.keys())if(!settings.has(key)){db.query('DELETE FROM settings WHERE key=?').run(key);settingsCache.delete(key);}
    for(const job of dirtyJobs)if(job.command){
      const jobs=state.jobs.filter(row=>row.command?.requestId===job.command.requestId).sort((a,b)=>(a.command.ordinal||0)-(b.command.ordinal||0));
      db.query('INSERT OR IGNORE INTO command_receipts VALUES(?,?,?,?,?)').run(job.command.requestId,job.command.path,job.command.hash,JSON.stringify(jobs.map(row=>row.id)),job.createdAt);
    }
    saveMessages(state);
    if(audit){
      const jobs=[...new Set(dirtyJobs)];
      audit.sync(jobs);
      for(const job of jobs)savedEvents.set(job,job.events?.at(-1)?.id);
    }
  }
  return {load,save,saveMessages,readMessages,
    invalidate(){savedEvents=new WeakMap();for(const [key,table]of Object.entries(collections))cache.set(key,new Map(db.query(`SELECT * FROM ${table}`).all().map(row=>[row.id,encode(row)])));settingsCache.clear();for(const row of db.query('SELECT * FROM settings').all())settingsCache.set(row.key,row.value);sessionCache.clear();for(const [id,entry]of loaded){const rows=db.query('SELECT * FROM messages WHERE conversationId=?').all(id);entry.original=new Map(rows.map(row=>[row.id,row]));}},
    release(id){loaded.delete(id);},
    message(id,conversationId){const row=db.query('SELECT * FROM messages WHERE id=? AND conversationId=?').get(id,conversationId);return row?message(row):null;},
    allMessages(id){return db.query('SELECT * FROM messages WHERE conversationId=? ORDER BY position,id').all(id).map(message);},
    summary(id){const count=db.query('SELECT count(*) AS count FROM messages WHERE conversationId=?').get(id).count;const row=db.query('SELECT * FROM messages WHERE conversationId=? ORDER BY position DESC LIMIT 1').get(id);return {messageCount:count,preview:row?.text.slice(0,240)||'',activityAt:row?.at,lastRole:row?.role};},
    db,
  };
}
