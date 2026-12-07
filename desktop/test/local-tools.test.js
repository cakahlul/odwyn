import { test, expect } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

test.skipIf(process.platform !== 'darwin')('Mac shell runs in the local folder and bounds output, runtime, and file reads', () => {
  const directory = mkdtempSync(join(tmpdir(),'odwyn-native-tools-'));
  const binary = join(directory,'check');
  try {
    const compile = Bun.spawnSync(['xcrun','clang','-fobjc-arc','-x','objective-c','-',
      '-I',join(import.meta.dir,'../src-tauri/src'),'-framework','AppKit','-framework','WebKit',
      '-framework','ApplicationServices','-framework','ScreenCaptureKit','-o',binary], {stdin:Buffer.from(`
      #import "computer.m"
      #import <assert.h>

      int main(int argc, char **argv) {
          @autoreleasepool {
              NSString *folder = [NSString stringWithUTF8String:argv[1]];
              NSProgress *progress = [NSProgress discreteProgressWithTotalUnitCount:1];
              NSDictionary *result = runShell(@"printf ok > result.txt; cat result.txt; printf warning >&2; exit 7",folder,3000,progress);
              assert([result[@"stdout"] isEqual:@"ok"] && [result[@"stderr"] isEqual:@"warning"]);
              assert([result[@"exitCode"] isEqual:@7]);
              assert([shareFile([folder stringByAppendingPathComponent:@"result.txt"])[@"data"] isEqual:@"b2s="]);
              assert(shareFile(folder)[@"error"]);
              result = runShell(@"yes x | head -c 65536",folder,3000,progress);
              assert([result[@"truncated"] boolValue] && [result[@"stdout"] length] == 32768);
              assert([runShell(@"sleep 30",folder,50,progress)[@"timedOut"] boolValue]);
              dispatch_after(dispatch_time(DISPATCH_TIME_NOW,50 * NSEC_PER_MSEC),
                  dispatch_get_global_queue(QOS_CLASS_DEFAULT,0), ^{ [progress cancel]; });
              assert([runShell(@"sleep 30",folder,3000,progress)[@"cancelled"] boolValue]);
          }
          return 0;
      }
    `)});
    if (compile.exitCode !== 0) throw Error(compile.stderr.toString());
    const result = Bun.spawnSync([binary,directory]);
    if (result.exitCode !== 0) throw Error(result.stderr.toString());
    expect(result.exitCode).toBe(0);
  } finally {
    rmSync(directory,{recursive:true,force:true});
  }
});
