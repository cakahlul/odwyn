import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { Worker, isMainThread } from 'node:worker_threads';

// A separate thread can stop memory growth even while the parser blocks its event loop.
if (!isMainThread) {
  setInterval(() => {
    if (process.memoryUsage.rss() > 256*1024*1024) process.kill(process.pid,'SIGKILL');
  },25);
} else {
  const watchdog = new Worker(new URL(import.meta.url));
  // Parse untrusted documents outside the server, with parent-enforced time/output limits.
  console.log = console.error;
  try {
    const bytes = readFileSync(process.argv[2]);
    let text, partial = false;
    if (process.argv[3] === 'doc' && bytes.subarray(0,8).equals(Buffer.from([208,207,17,224,161,177,26,225]))) {
      const {default:WordExtractor} = await import('word-extractor');
      const doc = await new WordExtractor().extract(bytes);
      text = [doc.getBody(),doc.getHeaders(),doc.getFootnotes(),doc.getEndnotes(),doc.getTextboxes(),doc.getAnnotations()].filter(Boolean).join('\n');
    } else {
      const {OfficeParser} = createRequire(import.meta.url)('officeparser');
      const ast = await OfficeParser.parseOffice(bytes,{
        ocr:false,extractAttachments:false,includeRawContent:false,allowRemoteAssets:false,
        pdfParserConfig:{separateProcess:false},
        decompressionLimits:{maxUncompressedBytes:32*1024*1024,maxZipEntries:2000,maxXmlElements:200_000,maxTableCells:50_000,maxRepeatedContent:1_000_000},
      });
      const result = await ast.to('text');
      text = result.value;
      partial = !!(ast.warnings.length || result.messages?.length);
    }
    process.stdout.write(JSON.stringify({text:text.slice(0,100_000),partial:partial || text.length>100_000}));
  } catch {
    process.exitCode = 1;
  } finally {
    await watchdog.terminate();
  }
}
