import {test, expect} from 'bun:test';
import {correct,migrate,parseTheme} from '../public/theme.js';

test('workspace appearance migrates without mutating existing settings',()=>{
  const prefs={palette:'midnight',customColors:{paper:'#152232',orange:'#fab234'},depth:48,motion:'reduced'};
  const t=parseTheme(JSON.stringify(migrate(prefs)));
  expect(t.dark.paper).toBe('#152232');
  expect(t.dark.orange).toBe('#fab234');
  expect(t.mode).toBe('Dark');
  expect(t.motion).toBe(0);
  expect(t.depth).toBe(48);
  expect(prefs.version).toBeUndefined();
});
test('v1 accepts only bounded, complete, non-executable values',()=>{
  const t=migrate();
  for(const data of [{version:2},{mode:'Auto'},{blur:50},{depth:null},{character:0},{name:[]},{name:'x'.repeat(50)},{light:{...t.light,extra:1}},{dark:{...t.dark,tint:'url(https://invalid)'}},{stops:[...t.stops,{...t.stops[0],alpha:-5}]},JSON.parse('{"__proto__":{}}')]){
    expect(()=>parseTheme(JSON.stringify({...t,...data}))).toThrow();
  }
  expect(()=>parseTheme(' '.repeat(16385))).toThrow();
});
test('contrast correction preserves requested accent and original colors',()=>{
  const t=migrate(),p={...t.light,ink:'#ffffff'};
  const {result,issues}=correct(p,t,true);
  expect(issues).toContain('Primary text');
  expect(correct(result,t).issues).not.toContain('Primary text');
  expect(result.orange).toBe(p.orange);
  expect(p.ink).toBe('#ffffff');
});
