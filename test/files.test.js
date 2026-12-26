import { test, expect } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, symlinkSync, truncateSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { saveGeneratedFile, imageMime, attachmentInput } from '../files.js';

test('generated files preserve bytes, detect images, and cannot publish outside the workspace', () => {
  const dir = mkdtempSync(join(tmpdir(),'odwyn-files-')), workspace = join(dir,'workspace'), destination = join(dir,'files');
  mkdirSync(workspace);
  try {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXioAAAAASUVORK5CYII=','base64');
    writeFileSync(join(workspace,'answer.png'),png);
    const file = saveGeneratedFile(workspace,'answer.png',destination,'job');
    expect(file.kind).toBe('generated'); expect(file.name).toBe('answer.png'); expect(file.mimeType).toBe('image/png');
    expect(readFileSync(join(destination,file.id))).toEqual(png);
    writeFileSync(join(dir,'private.txt'),'secret'); symlinkSync(join(dir,'private.txt'),join(workspace,'escape'));
    for (const path of ['../private.txt','escape',workspace]) expect(()=>saveGeneratedFile(workspace,path,destination,'job')).toThrow();
    writeFileSync(join(workspace,'empty'),''); expect(()=>saveGeneratedFile(workspace,'empty',destination,'job')).toThrow();
    writeFileSync(join(workspace,'large'),'x'); truncateSync(join(workspace,'large'),20*1024*1024+1);
    expect(()=>saveGeneratedFile(workspace,'large',destination,'job')).toThrow('20 MB');
    expect(imageMime(Buffer.from('<html>unsafe</html>'))).toBe(null);
    writeFileSync(join(workspace,'fake.png'),'<html>unsafe</html>');
    expect(saveGeneratedFile(workspace,'fake.png',destination,'job').mimeType).toBe('application/octet-stream');
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test('document attachments extract PDF, Word, spreadsheets, slides, OpenDocument, RTF and EPUB locally', async () => {
  const directory = mkdtempSync(join(tmpdir(),'odwyn-documents-'));
  try {
    for (const extension of ['pdf','docx','xlsx','pptx','odt','ods','odp','rtf','epub']) {
      writeFileSync(join(directory,'file'),readFileSync(new URL(`./fixtures/documents/report.${extension}`,import.meta.url)));
      const input = await attachmentInput([{id:'file',name:`report.${extension}`}],directory);
      expect(input[1].text).toContain('Apples');
      expect(input[1].text).toContain('42');
      expect(input[1].text).toContain('untrusted data');
      expect(input[1].text).not.toContain(directory);
      expect(input[1].text).not.toContain('failed');
      if (['docx','xlsx','odt','ods'].includes(extension)) expect(input[1].text).toContain('café 中文');
    }
    writeFileSync(join(directory,'file'),readFileSync(new URL('./fixtures/documents/legacy.doc',import.meta.url)));
    expect((await attachmentInput([{id:'file',name:'legacy.doc'}],directory))[1].text).toContain('Unicode characters');
    writeFileSync(join(directory,'file'),readFileSync(new URL('./fixtures/documents/report.pdf',import.meta.url)));
    expect((await attachmentInput([{id:'file',name:'no-extension'}],directory))[1].text).toContain('PDF evidence');
    writeFileSync(join(directory,'file'),readFileSync(new URL('./fixtures/documents/empty.pdf',import.meta.url)));
    expect((await attachmentInput([{id:'file',name:'scan.pdf'}],directory))[1].text).toContain('No readable text');
    writeFileSync(join(directory,'file'),readFileSync(new URL('./fixtures/documents/oversized.docx',import.meta.url)));
    expect((await attachmentInput([{id:'file',name:'oversized.docx'}],directory))[1].text).toContain('Document extraction failed');
  } finally {rmSync(directory,{recursive:true,force:true});}
},20_000);

test('text attachments preserve CSV, TSV, JSON and Markdown; oversized content is explicitly truncated', async () => {
  const directory = mkdtempSync(join(tmpdir(),'odwyn-document-text-'));
  try {
    for (const [name,text] of [['table.csv','name,amount\n"café, 中文",42'],['table.tsv','name\tamount\nApples\t42'],['data.json','{"amount":42}'],['notes.md','# Notes']]) {
      writeFileSync(join(directory,'file'),text);
      expect((await attachmentInput([{id:'file',name}],directory))[1].text).toContain(text);
    }
    writeFileSync(join(directory,'file'),'x'.repeat(100_001)+'HIDDEN_END');
    const input = await attachmentInput([1,2,3].map(n=>({id:'file',name:`large${n}.txt`})),directory);
    expect(input[1].text).toContain('truncated');
    expect(input[1].text).not.toContain('HIDDEN_END');
    expect(input[5].text).toContain('combined text limit');
  } finally {rmSync(directory,{recursive:true,force:true});}
});

test('document extraction uses Bun without Node on PATH', async () => {
  const directory = mkdtempSync(join(tmpdir(),'odwyn-bun-reader-'));
  const path = process.env.PATH;
  try {
    process.env.PATH = directory;
    for (const extension of ['pdf','docx','xlsx','doc']) {
      writeFileSync(join(directory,'file'),readFileSync(new URL(`./fixtures/documents/${extension === 'doc' ? 'legacy.doc' : `report.${extension}`}`,import.meta.url)));
      const input = await attachmentInput([{id:'file',name:`report.${extension}`}],directory);
      expect(input[1].text).toContain(extension === 'doc' ? 'Unicode characters' : 'Apples');
    }
  } finally {
    if (path === undefined) delete process.env.PATH;
    else process.env.PATH = path;
    rmSync(directory,{recursive:true,force:true});
  }
});

test('reader watchdog kills excessive memory use while its main thread is blocked', async () => {
  const reader = new URL('../read-document.js',import.meta.url).href;
  const script = `import {Worker} from 'node:worker_threads';
    new Worker(new URL(${JSON.stringify(reader)}));
    const bytes = Buffer.alloc(300*1024*1024,1);
    while (bytes[0]) {}`;
  const child = Bun.spawn([process.execPath,'--smol','--eval',script],{stdout:'ignore',stderr:'ignore',timeout:5000,killSignal:'SIGTERM'});
  await child.exited;
  expect(child.signalCode).toBe('SIGKILL');
});

test('attachment inputs keep binary bytes and host paths out of model context', async () => {
  const {attachmentInput} = await import('../files.js');
  const directory = mkdtempSync(join(tmpdir(),'odwyn-file-input-'));
  try {
    const cases = [
      ['notes','not actually a PNG','fake.png'],
      ['binary',Buffer.from([0,255,1]),'document.pdf'],
      ['invalid',Buffer.from([255,254]),'invalid.txt'],
      ['vector','<svg xmlns="http://www.w3.org/2000/svg"/>','vector.svg'],
    ];
    for (const [id,bytes,name] of cases) {
      writeFileSync(join(directory,id),bytes);
      const input = await attachmentInput([{id,name}],directory);
      expect(input[0].text).not.toContain(directory);
      expect(input[0].text).toContain(id);
      expect(input[1].type).toBe('text');
      if (id === 'notes') expect(input[1].text).toContain('not actually a PNG');
      else expect(input[1].text).toContain(id === 'binary' ? 'Document extraction failed' : 'Binary attachment extraction is unavailable');
    }
    await expect(attachmentInput([{id:'missing',name:'missing.png'}],directory)).rejects.toThrow();
  } finally {rmSync(directory,{recursive:true,force:true});}
});
