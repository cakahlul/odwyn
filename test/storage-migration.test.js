import {test,expect} from 'bun:test';
import {Database} from 'bun:sqlite';
import {mkdtempSync,rmSync,existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {migrateStorage} from '../scripts/migrate-storage.js';
import {LocalEmbeddings} from '../embeddings.js';

test('migration verifies a copy before applying and retains an original recoverable backup',()=>{
 const root=mkdtempSync(join(tmpdir(),'odwyn-migrate-')),source=join(root,'data');mkdirSync(source);
 const db=new Database(join(source,'odwyn.db'));db.exec('CREATE TABLE state(id INTEGER PRIMARY KEY,value TEXT)');
 db.query('INSERT INTO state VALUES(1,?)').run(JSON.stringify({conversations:[{id:'chat',agentId:'a',title:'Preserved',createdAt:'2026-01-01T00:00:00Z',messages:[{id:'message',role:'user',agentId:'a',text:'Original text',at:'2026-01-01T00:00:00Z'}]}],agents:[{id:'a'}],jobs:[]}));db.close();
 try{
  const results=migrateStorage(source,join(root,'backup'),{apply:true});expect(results[0].messages).toBe(1);
  const migrated=new Database(join(source,'odwyn.db'),{readonly:true});expect(migrated.query("SELECT name FROM sqlite_master WHERE name='state'").get()).toBeNull();expect(migrated.query('SELECT text FROM messages').get().text).toBe('Original text');migrated.close();
  const backup=new Database(join(root,'backup/default/odwyn.db'),{readonly:true});expect(backup.query('SELECT value FROM state').get().value).toContain('Original text');backup.close();expect(existsSync(join(root,'backup/migration-report.json'))).toBe(true);
 }finally{rmSync(root,{recursive:true,force:true});}
});
test('missing or malformed model files never prevent keyword fallback',()=>{
 const root=mkdtempSync(join(tmpdir(),'odwyn-model-fallback-'));
 try{
  let worker=new LocalEmbeddings(root);worker.start();expect(worker.ready).toBe(false);expect(worker.error).toContain('not installed');worker.close();
  writeFileSync(join(root,'model.json'),'not JSON');worker=new LocalEmbeddings(root);expect(()=>worker.start()).not.toThrow();expect(worker.ready).toBe(false);worker.close();
 }finally{rmSync(root,{recursive:true,force:true});}
});
