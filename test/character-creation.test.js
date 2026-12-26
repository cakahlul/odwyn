import {test,expect} from 'bun:test';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createCharacterCreations} from '../character-creation.js';
import {recipe} from '../scripts/characters/creation.js';
test('local sculpt recipes validate input and export distinct cached geometry',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'odwyn-creation-'));
 try{
  const service=createCharacterCreations({directory});
  expect(()=>recipe('spaceship')).toThrow();
  await expect(service.create({prompt:'blue rabbit',code:'anything'})).rejects.toThrow();
  const first=await service.create({prompt:'a tall blue rabbit with long ears'}),second=await service.create({prompt:'a short rounded cream rabbit'});
  expect(first.id).not.toBe(second.id);
  expect(first.recipe.height).toBeGreaterThan(second.recipe.height);
  expect(first.recipe.width).toBeLessThan(second.recipe.width);
  expect((await service.create({prompt:'a tall blue rabbit with long ears'})).id).toBe(first.id);
  expect(service.asset('../../anything')).toBeNull();
  const bytes=readFileSync(service.asset(first.id));expect(bytes.subarray(0,4).toString()).toBe('glTF');expect(bytes.readUInt32LE(8)).toBe(bytes.length);
  expect(bytes.equals(readFileSync(service.asset(second.id)))).toBe(false);
 }finally{rmSync(directory,{recursive:true,force:true});}
},60000);
