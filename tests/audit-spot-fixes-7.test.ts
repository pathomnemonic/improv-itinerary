// Audit spot fixes 7: the fix on the spot items from the whole tree
// audit settlement for slice 62. Only S62-3 carries pins here: it is
// the one item whose gate is a test (the wipe pins extended to assert
// the preferences clear is requested). S62-1 (the wallet pass plugin's
// activity result migration), S62-2 (the wallpaper catches' log
// records) and S62-4 (the instrumented test's package string) are
// native side items with no TypeScript test: their gates are the
// next Codemagic build's compile of the app module, the wallpaper
// wiring suite, and a read against android/app/build.gradle, and
// S62-1's negative control is the pattern diff itself, as its
// settlement names. Each pin below fails on the pre fix tree
// (negative controls run at settlement). All data fictional.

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

describe('S62-3: the erase clears the motion preferences store too', () => {
  function fakeFilesystem(opts: { failPrefs?: boolean; withPrefs?: boolean } = {}) {
    const fileCalls: string[] = [];
    const dirCalls: string[] = [];
    const prefsCalls: string[] = [];
    const fs = {
      deleteFile: async (path: string) => {
        fileCalls.push(path);
      },
      removeDirectory: async (path: string) => {
        dirCalls.push(path);
      },
      ...(opts.withPrefs === false
        ? {}
        : {
            clearSharedPreferences: async (name: string) => {
              prefsCalls.push(name);
              if (opts.failPrefs) throw new Error('prefs clear failed (fictional)');
            },
          }),
    };
    // The cast keeps this file compiling against the pre fix seam as
    // well, so the negative control is the runtime failure below,
    // not tsc.
    return { fs: fs as WipeFilesystem, fileCalls, dirCalls, prefsCalls };
  }

  function envWith(fs: WipeFilesystem): WipeEnv {
    return { localStorage: null, indexedDB: null, caches: null, filesystem: fs } as WipeEnv;
  }

  it('requests the improv-motion clear alongside the file deletions', async () => {
    const { fs, fileCalls, dirCalls, prefsCalls } = fakeFilesystem();
    const res = await wipeDevice(envWith(fs));
    expect(prefsCalls).toEqual(['improv-motion']);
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

  it('a failed prefs clear is recorded, and the erase still completes', async () => {
    const { fs, prefsCalls } = fakeFilesystem({ failPrefs: true });
    const res = await wipeDevice(envWith(fs));
    expect(prefsCalls).toEqual(['improv-motion']);
    expect(contexts).toEqual(['wipe motion preferences']);
    expect(res.filesDeleted).toEqual([
      'vault',
      'glance.json',
      'lifeline-wallpaper-cache.svg',
      'lifeline-wallpaper-dims.txt',
      'background-geolocation-queue.jsonl',
    ]);
  });

  it('preservation: a filesystem step without the prefs clear wipes as before', async () => {
    const { fs, prefsCalls } = fakeFilesystem({ withPrefs: false });
    const res = await wipeDevice(envWith(fs));
    expect(prefsCalls).toEqual([]);
    expect(res.filesDeleted).toEqual([
      'vault',
      'glance.json',
      'lifeline-wallpaper-cache.svg',
      'lifeline-wallpaper-dims.txt',
      'background-geolocation-queue.jsonl',
    ]);
    expect(contexts).toEqual([]);
  });
});
