import {Database} from 'bun:sqlite';
import {mkdirSync,existsSync,readdirSync,copyFileSync,chmodSync,rmSync,writeFileSync} from 'node:fs';
import {resolve,join,relative} from 'node:path';
import {createHash} from 'node:crypto';
import {openStore} from '../store.js';

const stable=value=>JSON.stringify(value,(_,value)=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])):value);
const digest=value=>createHash('sha256').update(stable(value)).digest('hex');
export function databaseDirectories(root){return [root,join(root,'oddy'),...(existsSync(join(root,'workspaces'))?readdirSync(join(root,'workspaces')).map(name=>join(root,'workspaces',name)):[])].filter(directory=>existsSync(join(directory,'odwyn.db'))||existsSync(join(directory,'sidekick.db')));}
function databasePath(directory){return join(directory,existsSync(join(directory,'sidekick.db'))?'sidekick.db':'odwyn.db');}
function snapshot(filename){
 const db=new Database(filename,{readonly:true});
 try{
  if(db.query("SELECT name FROM sqlite_master WHERE name='state'").get())return JSON.parse(db.query('SELECT value FROM state WHERE id=1').get().value);
  return null;
 }finally{db.close();}
}
function backupDatabase(directory,destination){
 mkdirSync(destination,{recursive:true,mode:0o700});
 const file=databasePath(directory),target=join(destination,file.endsWith('sidekick.db')?'sidekick.db':'odwyn.db');
 if(existsSync(target))throw Error('Backup destination already exists.');
 const db=new Database(file,{readonly:true});try{db.query('VACUUM INTO ?').run(target);}finally{db.close();}
 chmodSync(target,0o600);
 if(existsSync(join(directory,'broker.key'))){copyFileSync(join(directory,'broker.key'),join(destination,'broker.key'));chmodSync(join(destination,'broker.key'),0o600);}
 return target;
}
function verify(original,store){
 const failures=[];
 for(const key of ['conversations','jobs','agents','files','schedules','workflows','skills','knowledge','connections','workflowRuns','workspaces']){
  if(!Array.isArray(original[key]))continue;
  if(original[key].length!==(store.state[key]||[]).length)failures.push(key+': record count changed');
  for(const item of original[key]){
   const migrated=store.state[key].find(row=>row.id===item.id);if(!migrated){failures.push(key+': missing record');continue;}
   for(const field of Object.keys(item)){
    let actual=migrated[field],expected=item[field];
    if(key==='conversations'&&field==='messages')actual=store.records.allMessages(item.id);
    if(field==='provider'&&actual){actual=store.credentials.protect(actual,'agent/'+item.id);expected=store.credentials.protect(expected,'agent/'+item.id);}
    if(key==='connections'&&field==='credentialRef')actual=store.credentials.protect(migrated,'connection/'+item.id).credentialRef;
    if(stable(actual)!==stable(expected))failures.push(`${key}.${field}: content changed in ${item.id}`);
   }
  }
 }
 for(const key of ['preferences','appearance','owner','currency','timeZone'])if(original[key]!==undefined&&stable(original[key])!==stable(store.state[key]))failures.push(key+': value changed');
 const integrity=store.db.query('PRAGMA integrity_check').get().integrity_check;
 if(integrity!=='ok'||store.db.query('PRAGMA foreign_key_check').all().length)failures.push('SQLite integrity or foreign key check failed');
 if(failures.length)throw Error(failures.slice(0,15).join('\n'));
 const messages=store.db.query('SELECT id,conversationId,role,text,at FROM messages ORDER BY conversationId,position,id').all();
 return {conversations:store.state.conversations.length,messages:messages.length,jobs:store.state.jobs.length,messageHash:digest(messages),integrity};
}
export function migrateStorage(root,backupRoot,{apply=false}={}){
 const results=[];mkdirSync(backupRoot,{recursive:true,mode:0o700});
 for(const directory of databaseDirectories(root)){
  const name=relative(root,directory)||'default',backup=join(backupRoot,name),original=snapshot(databasePath(directory));
  if(!original){results.push({workspace:name,alreadyMigrated:true});continue;}
  if(original.jobs?.some(job=>['running','waiting','queued','takeover','stopping'].includes(job.status)))throw Error('Stop active tasks before migration.');
  backupDatabase(directory,backup);
  const validation=join(backupRoot,'.validation',name);backupDatabase(backup,validation);
  let store;
  try{store=openStore(validation);const verified=verify(original,store);store.close();store=null;
   if(apply){if(stable(snapshot(databasePath(directory)))!==stable(original))throw Error('Source changed while migration was being verified. Stop the service and retry with a new backup.');store=openStore(directory);verify(original,store);store.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');store.close();store=null;}
   results.push({workspace:name,...verified,applied:apply});
  }finally{store?.close();}
 }
 writeFileSync(join(backupRoot,'migration-report.json'),JSON.stringify({createdAt:new Date().toISOString(),results},null,2)+'\n',{mode:0o600});
 rmSync(join(backupRoot,'.validation'),{recursive:true,force:true});
 return results;
}
if(import.meta.main){
 const root=resolve(process.argv[2]||'data'),backup=resolve(process.argv[3]||'../odwyn-storage-backup-'+Date.now());
 console.log(JSON.stringify(migrateStorage(root,backup,{apply:process.argv.includes('--apply')}),null,2));
}
