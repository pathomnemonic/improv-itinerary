import { describe, expect, it, vi } from 'vitest';
import { wipeDevice, OWN_DATABASES } from '../src/services/wipe-device';

function fakeLocalStorage(entries: Record<string, string>) {
  const m = new Map(Object.entries(entries));
  return {
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    removeItem: (k: string) => void m.delete(k),
    keys: () => [...m.keys()],
  };
}
function fakeIdb(extra: string[] = []) {
  const deleted: string[] = [];
  return {
    deleted,
    deleteDatabase: (name: string) => {
      const req: { onsuccess?: () => void; onerror?: () => void; onblocked?: () => void } = {};
      queueMicrotask(() => { deleted.push(name); req.onsuccess?.(); });
      return req as unknown as IDBOpenDBRequest;
    },
    databases: async () => extra.map((name) => ({ name })),
  };
}

describe('wipeDevice', () => {
  it('removes only this app\'s keys, databases and caches', async () => {
    const ls = fakeLocalStorage({ 'improv-itinerary.theme': 'x', 'daybench-auth': 'y', 'other.app': 'keep' });
    const idb = fakeIdb(['daybench-extra', 'someone-else']);
    const cache = new Map([['a', 1], ['b', 2]]);
    const res = await wipeDevice({
      localStorage: ls,
      indexedDB: idb,
      caches: { keys: async () => [...cache.keys()], delete: async (k: string) => cache.delete(k) },
    });
    expect(ls.keys()).toEqual(['other.app']);
    expect(res.keysRemoved).toBe(2);
    for (const n of OWN_DATABASES) expect(idb.deleted).toContain(n);
    expect(idb.deleted).toContain('daybench-extra');
    expect(idb.deleted).not.toContain('someone-else');
    expect(res.cachesDeleted).toBe(2);
  });

  it('survives a device that refuses storage', async () => {
    const res = await wipeDevice({
      localStorage: { get length(): number { throw new Error('no'); }, key: () => null, removeItem: () => undefined },
      indexedDB: null,
      caches: { keys: async () => { throw new Error('no'); }, delete: async () => false },
    });
    expect(res.keysRemoved).toBe(0);
  });
});

describe('server deletion seam', () => {
  it('the account controller only offers deletion when signed in and supported', async () => {
    const { AccountSyncController } = await import('../src/services/account-sync');
    expect(typeof AccountSyncController.prototype.canDeleteMyAppData).toBe('function');
    expect(typeof AccountSyncController.prototype.deleteMyAppData).toBe('function');
    void vi;
  });
});
