// Audit spot fixes, sixth landing (whole tree audit settlement,
// slice 61, Dec 22, 2026): the trivially easy confirmed fixes,
// pinned. S61-1 is pinned by behavior against a recording vault
// service (a backup whose packed document omits linkedItemId hands
// attach null, never undefined). S61-2 and S61-3 are pinned by
// behavior against rejecting plugin fakes (the failure lands in the
// on device error log under its named context while the result the
// traveler sees is unchanged). S61-4 is pinned by behavior against a
// fake filesystem step in the wipe environment (the erase requests
// the vault directory, the glance file and the wallpaper cache, and
// a failed deletion is recorded, not swallowed). Each pin fails on
// the pre fix tree, one file at a time (negative controls run at
// settlement). All data fictional.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fakes = vi.hoisted(() => {
  const watch = {
    publish: async () => ({ written: true }),
    clear: async () => undefined,
    publishFollow: async () => {
      throw new Error('no watch paired (fictional)');
    },
    clearFollow: async () => {
      throw new Error('no watch paired (fictional)');
    },
    sendHaptic: async () => {
      throw new Error('no watch paired (fictional)');
    },
    isReachable: async () => {
      throw new Error('no watch paired (fictional)');
    },
  };
  const wallpaperState = { cacheFails: true };
  const wallpaper = {
    setLockScreen: async () => undefined,
    cacheSvg: async () => {
      if (wallpaperState.cacheFails) throw new Error('cache write failed (fictional)');
    },
    enableDaily: async () => undefined,
    disableDaily: async () => undefined,
  };
  return { watch, wallpaper, wallpaperState };
});

vi.mock('@capacitor/core', () => ({
  WebPlugin: class {},
  registerPlugin: (name: string) => (name === 'Wallpaper' ? fakes.wallpaper : fakes.watch),
  Capacitor: { isNativePlatform: () => false, getPlatform: () => 'web' },
}));

import { ErrorLog } from '../src/services/error-log';
import {
  restoreVaultBackup,
  VAULT_BACKUP_FORMAT,
  VAULT_BACKUP_VERSION,
} from '../src/services/vault-backup';
import type { AttachInput, VaultDocument, VaultService } from '../src/services/vault';
import {
  clearFollow,
  isWatchReachable,
  publishFollow,
  readPublishedFollow,
  sendWatchHaptic,
} from '../src/services/watch-bridge';
import type { Follow } from '../src/core/navigation';
import { setWallpaper } from '../src/services/wallpaper';
import type { Lifeline } from '../src/core/lifeline';
import { wipeDevice, type WipeEnv, type WipeFilesystem } from '../src/services/wipe-device';

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(k: string): string | null {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.map.set(k, v);
  }
  removeItem(k: string): void {
    this.map.delete(k);
  }
}

let recordSpy: ReturnType<typeof vi.spyOn>;
let contexts: string[];
let recordedErrors: unknown[];

beforeEach(() => {
  contexts = [];
  recordedErrors = [];
  recordSpy = vi
    .spyOn(ErrorLog.prototype, 'record')
    .mockImplementation((_kind: unknown, err: unknown, context: unknown) => {
      contexts.push(String(context));
      recordedErrors.push(err);
      return undefined as never;
    });
});

afterEach(() => {
  recordSpy.mockRestore();
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

describe('S61-1: restore hands attach a null linkedItemId, never undefined', () => {
  function b64(bytes: Uint8Array): string {
    let s = '';
    bytes.forEach((b) => {
      s += String.fromCharCode(b);
    });
    return btoa(s);
  }

  async function envelopeFor(docsJson: string, passphrase: string): Promise<string> {
    const salt = new Uint8Array(16).map((_, i) => i + 1);
    const iv = new Uint8Array(12).map((_, i) => i + 41);
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: 1000 },
      base,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
    const cipher = new Uint8Array(
      await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, new TextEncoder().encode(docsJson) as BufferSource),
    );
    return JSON.stringify({
      format: VAULT_BACKUP_FORMAT,
      version: VAULT_BACKUP_VERSION,
      createdISO: '2026-01-01T00:00:00.000Z',
      kdf: { name: 'PBKDF2-SHA256', iterations: 1000, salt: b64(salt) },
      iv: b64(iv),
      data: b64(cipher),
    });
  }

  it('a packed document that omits linkedItemId restores with null recorded at attach', async () => {
    // No linkedItemId property at all: a file this version's pack side
    // never produced (hand edited, or written by a future version).
    const doc = {
      tripId: 't1',
      dayId: null,
      itemId: null,
      name: 'passport.png',
      mimeType: 'image/png',
      sizeBytes: 3,
      createdBy: 'me',
      b64: b64(new Uint8Array([1, 2, 3])),
    };
    const text = await envelopeFor(JSON.stringify({ docs: [doc] }), 'correct horse battery');
    const attachInputs: AttachInput[] = [];
    const vault = {
      list: async () => [],
      attach: async (_file: Blob, input: AttachInput) => {
        attachInputs.push(input);
        return {} as VaultDocument;
      },
    } as unknown as VaultService;
    const r = await restoreVaultBackup(vault, text, 'correct horse battery');
    expect(r).toEqual({ ok: true, added: 1, kept: 0, skipped: 0 });
    expect(attachInputs).toHaveLength(1);
    expect(attachInputs[0].linkedItemId).toBeNull();
  });
});

describe('S61-2: the watch bridge records its native failures', () => {
  const follow: Follow = { stepIndex: 2, toStepM: 45, remainingM: 320, offRouteM: 12, arrived: false };

  it('publishFollow records the failure and still answers written false', async () => {
    (globalThis as { localStorage?: unknown }).localStorage = new MemoryStorage();
    const res = await publishFollow(follow);
    expect(res).toEqual({ written: false });
    expect(contexts).toContain('watch publish follow');
    // The local copy still landed: only the native half failed.
    expect(readPublishedFollow()).toEqual(follow);
  });

  it('clearFollow records the failure and still resolves', async () => {
    (globalThis as { localStorage?: unknown }).localStorage = new MemoryStorage();
    await clearFollow();
    expect(contexts).toContain('watch clear follow');
  });

  it('sendWatchHaptic records the failure and still resolves', async () => {
    await sendWatchHaptic('tick');
    expect(contexts).toContain('watch haptic');
  });

  it('isWatchReachable records the failure and still answers false', async () => {
    expect(await isWatchReachable()).toBe(false);
    expect(contexts).toContain('watch reachable');
  });
});

describe('S61-3: a wallpaper cache failure is recorded, the set stands', () => {
  const lifeline: Lifeline = {
    width: 1080,
    height: 1920,
    date: '2027-05-15',
    dateLabel: 'Thu 15 May',
    dayTitle: 'Lisbon',
    entries: [],
    stay: null,
    emergency: null,
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920"></svg>',
  };

  it('cacheSvg rejecting after a successful set records the error and the result stays ok', async () => {
    fakes.wallpaperState.cacheFails = true;
    const res = await setWallpaper(lifeline);
    expect(res).toEqual({ ok: true, message: 'Lock screen wallpaper set.' });
    expect(contexts).toContain('wallpaper cache');
    expect(recordedErrors[0]).toBeInstanceOf(Error);
  });

  it('a cache write that lands records nothing', async () => {
    fakes.wallpaperState.cacheFails = false;
    const res = await setWallpaper(lifeline);
    expect(res.ok).toBe(true);
    expect(contexts).not.toContain('wallpaper cache');
  });
});

describe('S61-4: the erase deletes the native files too', () => {
  function fakeFilesystem(failOn: string[] = []) {
    const calls: { op: 'file' | 'dir'; path: string }[] = [];
    const fs: WipeFilesystem = {
      deleteFile: async (path: string) => {
        calls.push({ op: 'file', path });
        if (failOn.includes(path)) throw new Error('delete failed (fictional)');
      },
      removeDirectory: async (path: string) => {
        calls.push({ op: 'dir', path });
        if (failOn.includes(path)) throw new Error('delete failed (fictional)');
      },
    };
    return { fs, calls };
  }

  function envWith(fs: WipeFilesystem): WipeEnv {
    // The filesystem field only exists on the fixed seam; the cast
    // keeps this file compiling against the pre fix WipeEnv too, so
    // the negative control is the runtime failure below, not tsc.
    return { localStorage: null, indexedDB: null, caches: null, filesystem: fs } as WipeEnv;
  }

  it('requests the vault directory, the glance file and the wallpaper cache', async () => {
    const { fs, calls } = fakeFilesystem();
    const res = await wipeDevice(envWith(fs));
    expect(calls).toContainEqual({ op: 'dir', path: 'vault' });
    expect(calls).toContainEqual({ op: 'file', path: 'glance.json' });
    expect(calls).toContainEqual({ op: 'file', path: 'lifeline-wallpaper-cache.svg' });
    expect(calls).toContainEqual({ op: 'file', path: 'lifeline-wallpaper-dims.txt' });
    // Extended by audit spot fixes 8 (S63-4): the erase also names
    // the background geolocation queue file.
    expect(calls).toContainEqual({ op: 'file', path: 'background-geolocation-queue.jsonl' });
    expect(res.filesDeleted).toEqual(
      expect.arrayContaining([
        'vault',
        'glance.json',
        'lifeline-wallpaper-cache.svg',
        'lifeline-wallpaper-dims.txt',
        'background-geolocation-queue.jsonl',
      ]),
    );
  });

  it('a failed deletion is recorded and the rest of the erase still runs', async () => {
    const { fs, calls } = fakeFilesystem(['glance.json']);
    const res = await wipeDevice(envWith(fs));
    expect(calls).toHaveLength(5);
    expect(res.filesDeleted).not.toContain('glance.json');
    expect(res.filesDeleted).toEqual(
      expect.arrayContaining([
        'vault',
        'lifeline-wallpaper-cache.svg',
        'lifeline-wallpaper-dims.txt',
        'background-geolocation-queue.jsonl',
      ]),
    );
    expect(contexts.some((c) => c.startsWith('wipe '))).toBe(true);
  });

  it('an environment with no filesystem step wipes storage as before', async () => {
    const res = await wipeDevice({ localStorage: null, indexedDB: null, caches: null });
    expect(res.filesDeleted).toEqual([]);
    expect(contexts).toEqual([]);
  });
});
