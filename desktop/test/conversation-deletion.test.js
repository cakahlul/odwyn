import { test, expect } from 'bun:test';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../../server.js';
import { createJob } from '../../store.js';
import { defaults } from '../../public/profile.js';

test.skipIf(process.platform !== 'darwin')('native WebView cancels and then confirms conversation deletion', async () => {
  const directory = mkdtempSync(join(tmpdir(),'odwyn-native-delete-'));
  const binary = join(directory,'check-delete');
  const compile = Bun.spawnSync(['xcrun','clang','-fobjc-arc','-framework','AppKit','-framework','WebKit',
    join(import.meta.dir,'confirm-delete.m'),join(import.meta.dir,'../src-tauri/src/auth.m'),'-o',binary]);
  let app, server;
  try {
    if (compile.exitCode !== 0) throw Error(compile.stderr.toString());
    server = Bun.serve({hostname:'127.0.0.1',port:0,fetch:request=>app.fetch(request)});
    const password = 'native-fixture-password';
    const codex = Object.assign(new EventEmitter(),{request:async()=>({account:null}),stop(){}});
    app = createApp({directory,origin:server.url.origin,user:'owner',password,codex,browser:{close:async()=>{}}});
    const state = app.runtime.state;
    state.customization = {...defaults};
    state.provider.configured = state.globalProvider.configured = true;
    const job = createJob(state,{prompt:'Native deletion fixture'});
    job.status = 'completed';
    app.runtime.changed();
    const fixture = Bun.spawn([binary,server.url.href,'owner',password,job.conversationId],{
      stdout:'inherit',stderr:'pipe',
    });
    const [exitCode, error] = await Promise.all([fixture.exited,new Response(fixture.stderr).text()]);
    if (exitCode !== 0) throw Error(error);
    expect(state.conversations.some(chat=>chat.id === job.conversationId)).toBe(false);
  } finally {
    server?.stop(true);
    await app?.close();
    rmSync(directory,{recursive:true,force:true});
  }
}, 30_000);
