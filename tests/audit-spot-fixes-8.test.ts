// Audit spot fixes 8: the fix on the spot items from the whole tree
// audit settlement for slice 63. Only S63-4 carries pins here: it is
// the one item whose gate is a test (the wipe pins extended to
// assert the queue deletion is requested). S63-1 (fetchLastLocation
// resolving an empty result on a null cached location) and S63-2
// (the same method's SecurityException recorded with Logger.error)
// are Android Java items in the vendored background geolocation
// plugin, and S63-3 (the iOS plugin's addWatcher rejecting an
// already denied or restricted status at once) is a Swift item:
// none of the three carries a TypeScript test, and their gates are
// the next Codemagic build's compile of the app module for the Java
// items and the first iOS build for the Swift item, as their
// settlement names. The wipe pins in tests/audit-spot-fixes-6.test.ts
// and tests/audit-spot-fixes-7.test.ts are extended in this landing
// to name the queue file as well. Each pin below fails on the pre
// fix tree (negative controls run at settlement). All data
// fictional.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ErrorLog } from '../src/services/error-log';
import { wipeDevice, type WipeEnv, type WipeFilesystem } from '../src/services/wipe-device';

let recordSpy: ReturnType<typeof vi.spyOn>;
let contexts: string[];

beforeEach(() => {
  contexts = [];
  recordSpy = vi
    .spyOn(ErrorLog.prototype, 'record')
    .mockImplementation((_kind: unknown, _err: unknown, context: unknown) => {
      contexts.push(String(context));
      return undefined as never;
    });
});

afterEach(() => {
  recordSpy.mockRestore();
});

describe('S63-4: the erase deletes the background geolocation queue file', () => {
  function fakeFilesystem(opts: { failQueue?: boolean } = {}) {
    const fileCalls: string[] = [];
    const dirCalls: string[] = [];
    const fs = {
      deleteFile: async (path: string) => {
        fileCalls.push(path);
        if (opts.failQueue && path === 'background-geolocation-queue.jsonl') {
          throw new Error('queue delete failed (fictional)');
        }
      },
      removeDirectory: async (path: string) => {
        dirCalls.push(path);
      },
    };
    return { fs: fs as WipeFilesystem, fileCalls, dirCalls };
  }

  function envWith(fs: WipeFilesystem): WipeEnv {
    return { localStorage: null, indexedDB: null, caches: null, filesystem: fs } as WipeEnv;
  }

  it('requests the queue deletion alongside the other file deletions', async () => {
    const { fs, fileCalls, dirCalls } = fakeFilesystem();
    const res = await wipeDevice(envWith(fs));
    expect(dirCalls).toEqual(['vault']);
    expect(fileCalls).toEqual([
      'glance.json',
      'lifeline-wallpaper-cache.svg',
      'lifeline-wallpaper-dims.txt',
      'background-geolocation-queue.jsonl',
    ]);
    expect(res.filesDeleted).toEqual([
      'vault',
      'glance.json',
      'lifeline-wallpaper-cache.svg',
      'lifeline-wallpaper-dims.txt',
      'background-geolocation-queue.jsonl',
    ]);
    expect(contexts).toEqual([]);
  });

  it('a failed queue deletion is recorded, and the erase still completes', async () => {
    const { fs, fileCalls } = fakeFilesystem({ failQueue: true });
    const res = await wipeDevice(envWith(fs));
    expect(fileCalls).toContain('background-geolocation-queue.jsonl');
    expect(contexts).toEqual(['wipe background queue file']);
    expect(res.filesDeleted).toEqual([
      'vault',
      'glance.json',
      'lifeline-wallpaper-cache.svg',
      'lifeline-wallpaper-dims.txt',
    ]);
  });
});
