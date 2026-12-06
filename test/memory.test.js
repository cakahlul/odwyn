import {test,expect} from 'bun:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openStore,createJob} from '../store.js';
import {openMemory} from '../memory.js';
const vector=text=>{const v=Array(384).fill(0);v[/language|bahasa|Indones/i.test(text)?0:1]=1;return v;};
const embedder={ready:true,embed:async text=>[{text,position:0,embedding:vector(text)}]};

test('workspace memory falls back without a model and shares recall across agents, never databases',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'odwyn-memory-')),store=openStore(join(directory,'one')),other=openStore(join(directory,'two'));let memory,peer;
 try{
  store.state.agents.push({id:'peer',customization:{name:'Peer'}});createJob(store.state,{prompt:'Preferred language is Bahasa Indonesia',agentId:'peer'});createJob(store.state,{prompt:'The flight is ready'});store.save();
  createJob(other.state,{prompt:'Language belongs to another workspace'});other.save();
  memory=openMemory(store,null);peer=openMemory(other,null);
  expect((await memory.recall('language')).mode).toBe('keyword');
  expect((await memory.recall('What is the language?')).references).toHaveLength(1);
  expect((await memory.recall('language')).references[0].text).toContain('Bahasa Indonesia');
  expect((await memory.recall('language')).references.some(row=>row.text.includes('another workspace'))).toBe(false);
 }finally{memory?.close();peer?.close();store.close();other.close();rmSync(directory,{recursive:true,force:true});}
});
test('semantic indexing persists source versions and stale work cannot resurrect an edited or deleted source',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'odwyn-vector-')),store=openStore(directory);let memory;
 try{
  const job=createJob(store.state,{prompt:'Preferred language is Bahasa Indonesia'});job.status='completed';store.save();
  memory=openMemory(store,embedder);await memory.tick();expect(memory.status().ready).toBe(1);
  const result=await memory.recall('language preference');expect(result.mode).toBe('hybrid');expect(result.references[0].conversationId).toBe(job.conversationId);
  let release;const gate=new Promise(resolve=>{release=resolve;});const delayed={ready:true,embed:async text=>{await gate;return [{text,position:0,embedding:vector(text)}];}};
  memory.close();memory=openMemory(store,delayed);
  store.state.conversations[0].messages[0].text='Updated preference';store.save();
  const task=memory.tick();await Bun.sleep(1);store.deleteConversation(job.conversationId);release();await task;
  expect((await memory.recall('language preference')).references).toEqual([]);
  expect(store.db.query('SELECT count(*) AS n FROM embedding_jobs').get().n).toBe(0);
 }finally{memory?.close();store.close();rmSync(directory,{recursive:true,force:true});}
});

test('an unavailable vector extension keeps keyword recall usable',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'odwyn-keyword-only-')),store=openStore(directory);let memory;
 try{
  createJob(store.state,{prompt:'Use SQLite transactions for durable storage'});store.save();
  store.db.loadExtension=()=>{throw Error('Extensions unavailable');};memory=openMemory(store,embedder);
  expect(memory.status().mode).toBe('keyword');
  const result=await memory.recall('durable storage');expect(result.mode).toBe('keyword');expect(result.references[0].text).toContain('SQLite transactions');
 }finally{memory?.close();store.close();rmSync(directory,{recursive:true,force:true});}
});
