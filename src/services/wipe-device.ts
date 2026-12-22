// Delete everything this app keeps on this device: the trip database, the
// documents vault and its key, every app setting, and any cached files.
// Store requirement (an in app way to erase your data) and a plain privacy
// promise. It never touches the server; account data is deleted through
// the account service (services/auth.ts, deleteMyAppData).
//
// Environment is injected so the function is testable and never reaches
// for globals itself.

export const OWN_DATABASES = ['daybench', 'daybench-vault', 'daybench-vault-key'];
export const OWN_KEY_PREFIXES = ['improv-itinerary.', 'daybench', 'share-circle:'];

export interface WipeEnv {
  localStorage?: Pick<Storage, 'length' | 'key' | 'removeItem'> | null;
  indexedDB?: Pick<IDBFactory, 'deleteDatabase'> & { databases?: () => Promise<{ name?: string }[]> } | null;
  caches?: Pick<CacheStorage, 'keys' | 'delete'> | null;
}

export interface WipeResult {
  keysRemoved: number;
  databasesDeleted: string[];
  cachesDeleted: number;
}

function deleteDb(factory: NonNullable<WipeEnv['indexedDB']>, name: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const req = factory.deleteDatabase(name);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
      req.onblocked = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function wipeDevice(env: WipeEnv): Promise<WipeResult> {
  const result: WipeResult = { keysRemoved: 0, databasesDeleted: [], cachesDeleted: 0 };
  try {
    const ls = env.localStorage;
    if (ls) {
      const names: string[] = [];
      for (let i = 0; i < ls.length; i++) {
        const k = ls.key(i);
        if (k && OWN_KEY_PREFIXES.some((p) => k.startsWith(p))) names.push(k);
      }
      for (const k of names) ls.removeItem(k);
      result.keysRemoved = names.length;
    }
  } catch {
    // A device that refuses storage has nothing to erase there.
  }
  if (env.indexedDB) {
    const names = new Set(OWN_DATABASES);
    try {
      const listed = (await env.indexedDB.databases?.()) ?? [];
      for (const d of listed) if (d.name && OWN_KEY_PREFIXES.some((p) => d.name!.startsWith(p))) names.add(d.name);
    } catch {
      // Listing is a nicety; the known names are always tried.
    }
    for (const name of names) if (await deleteDb(env.indexedDB, name)) result.databasesDeleted.push(name);
  }
  try {
    if (env.caches) {
      for (const key of await env.caches.keys()) if (await env.caches.delete(key)) result.cachesDeleted += 1;
    }
  } catch {
    // Same: best effort.
  }
  return result;
}

/** The real environment, for the app. */
export function browserWipeEnv(): WipeEnv {
  const g = globalThis as unknown as Record<string, unknown>;
  return {
    localStorage: (g.localStorage as WipeEnv['localStorage']) ?? null,
    indexedDB: (g.indexedDB as WipeEnv['indexedDB']) ?? null,
    caches: (g.caches as WipeEnv['caches']) ?? null,
  };
}
