import {test,expect} from 'bun:test';
import {Database} from 'bun:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStore,createJob,messageQuote} from '../store.js';

test('legacy history migrates to message rows, retains credentials, and removes the workspace blob',()=>{
 const directory=mkdtempSync(join(tmpdir(),'odwyn-records-'));const db=new Database(join(directory,'odwyn.db'));
 db.exec('CREATE TABLE state(id INTEGER PRIMARY KEY,value TEXT NOT NULL)');
 const state={agents:[{id:'agent',provider:{type:'openai',apiKey:'migration-private-key'}}],provider:{type:'openai',apiKey:'migration-private-key'},conversations:[{id:'chat',agentId:'agent',createdAt:'2026-01-01T00:00:00Z',title:'Original',messages:[{id:'message',agentId:'agent',role:'user',text:'Original message',at:'2026-01-01T00:00:00Z'}]}],jobs:[]};
 db.query('INSERT INTO state VALUES(1,?)').run(JSON.stringify(state));db.close();let store;
 try{
  store=openStore(directory);
  expect(store.db.query("SELECT name FROM sqlite_master WHERE name='state'").get()).toBeNull();
  expect(store.db.query('SELECT text FROM messages WHERE id=?').get('message').text).toBe('Original message');
  expect(store.state.agents[0].provider.apiKey).toBe('migration-private-key');
  expect(store.db.query('SELECT data FROM agents').get().data).not.toContain('migration-private-key');
  store.state.preferences='Changed only preferences';store.save();
  const original=store.db.query('SELECT version FROM messages WHERE id=?').get('message').version;
  store.state.preferences='Changed again';store.save();expect(store.db.query('SELECT version FROM messages WHERE id=?').get('message').version).toBe(original);
  store.close();store=openStore(directory);expect(store.state.conversations[0].messages[0].text).toBe('Original message');
 }finally{store?.close();rmSync(directory,{recursive:true,force:true});}
});

test('message reads page by cursor and editing one message leaves older history intact',()=>{
 const directory=mkdtempSync(join(tmpdir(),'odwyn-page-')),store=openStore(directory);
 try{
  const job=createJob(store.state,{prompt:'First'}),conversation=store.state.conversations[0];job.status='completed';
  for(let i=0;i<130;i++)conversation.messages.push({id:'m'+i,role:'assistant',agentId:job.agentId,jobId:job.id,text:'Reply '+i,at:new Date().toISOString()});
  store.save();const id=conversation.id;store.records.release(id);
  const page=store.records.readMessages(id,{limit:50});expect(page.messages).toHaveLength(50);expect(page.nextCursor).toBeTruthy();
  expect(store.records.readMessages(id,{limit:50,before:page.nextCursor}).messages).toHaveLength(50);
  store.state.preferences='Unrelated';store.save();expect(store.db.query('SELECT count(*) AS n FROM messages').get().n).toBe(131);
  const reopened=openStore(directory);try{expect(messageQuote(reopened.state,id,conversation.messages[0].id).text).toBe('First');expect(()=>messageQuote(reopened.state,'another',conversation.messages[0].id)).toThrow();}finally{reopened.close();}
 }finally{store.close();rmSync(directory,{recursive:true,force:true});}
});
