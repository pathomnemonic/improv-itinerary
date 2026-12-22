// Delete everything this app keeps on this device: the trip database, the
// documents vault and its key, every app setting, and any cached files.
// Store requirement (an in app way to erase your data) and a plain privacy
// promise. It never touches the server; account data is deleted through
// the account service (services/auth.ts, deleteMyAppData).
//
// The storage steps reach localStorage, IndexedDB and the cache storage.
// The vault's document files, the glance file, the wallpaper cache and
// the background geolocation plugin's undrained fix queue live in the
// native filesystem instead (the Filesystem Data directory), so the
// wipe carries a filesystem step for them too, behind the same injected
// environment; on the web there is no such directory and the step is
// absent. The step also clears the motion plugin's SharedPreferences
// store (the step baseline and its day stamp), which lives outside that
// directory and is reached through the plugin that owns it. A filesystem
// deletion that fails is recorded in the on device error log, never
// swallowed: the erase promises every saved file is gone.
//
// Environment is injected so the function is testable and never reaches
// for globals itself.

import { Capacitor, registerPlugin } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { getErrorLog } from './error-log';

export const OWN_DATABASES = ['daybench', 'daybench-vault', 'daybench-vault-key'];
export const OWN_KEY_PREFIXES = ['improv-itinerary.', 'daybench', 'share-circle:'];

/** The vault engine's directory inside the Data directory
 *  (services/vault-native.ts, VAULT_DIR). */
export const VAULT_DIRECTORY = 'vault';
/** The glance file in the Data directory (services/widget-bridge.ts,
 *  GLANCE_FILE_NAME). */
export const GLANCE_FILE = 'glance.json';
/** The wallpaper cache files in the app's files directory, which is the
 *  Data directory on Android (WallpaperWorker.SVG_CACHE_FILE and the
 *  dimensions file WallpaperPlugin writes beside it). */
export const WALLPAPER_CACHE_FILES = ['lifeline-wallpaper-cache.svg', 'lifeline-wallpaper-dims.txt'];
/** The background geolocation plugin's undrained fix queue in the
 *  app's files directory (LocationQueue.java, QUEUE_FILE): precise
 *  coordinates and timestamps that otherwise survive the erase. */
export const BACKGROUND_QUEUE_FILE = 'background-geolocation-queue.jsonl';
/** The motion plugin's SharedPreferences store on Android
 *  (MotionBridgePlugin.kt, PREFS_NAME): the step baseline and its
 *  day stamp. */
export const MOTION_PREFS_NAME = 'improv-motion';

/** The native filesystem step of the erase: deletions inside the
 *  Filesystem Data directory, which the storage steps cannot reach.
 *  Paths are relative to that directory. */
export interface WipeFilesystem {
  deleteFile(path: string): Promise<void>;
  removeDirectory(path: string): Promise<void>;
  /** Clear an Android SharedPreferences store by name, through the
   *  app plugin that owns it: the stores live outside the Data
   *  directory, so no file path reaches them. Present only where a
   *  native step can do this (Android); absent elsewhere. */
  clearSharedPreferences?(name: string): Promise<void>;
}

export interface WipeEnv {
  localStorage?: Pick<Storage, 'length' | 'key' | 'removeItem'> | null;
  indexedDB?: Pick<IDBFactory, 'deleteDatabase'> & { databases?: () => Promise<{ name?: string }[]> } | null;
  caches?: Pick<CacheStorage, 'keys' | 'delete'> | null;
  /** Absent on the web and anywhere without a native Data directory. */
  filesystem?: WipeFilesystem | null;
}

export interface WipeResult {
  keysRemoved: number;
  databasesDeleted: string[];
  cachesDeleted: number;
  /** Data directory paths the filesystem step deleted. */
  filesDeleted: string[];
}

// A failed deletion is recorded, not swallowed: the erase's promise is
// that every saved file is gone, so a file that survives has to leave a
// trace. (The shape is widget-bridge.ts's noteFailure.)
function noteFailure(what: string, error: unknown): void {
  try {
    getErrorLog().record('error', error, 'wipe ' + what);
  } catch {
    // Logging a failure must never become one.
  }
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
  const result: WipeResult = { keysRemoved: 0, databasesDeleted: [], cachesDeleted: 0, filesDeleted: [] };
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
  const fs = env.filesystem;
  if (fs) {
    try {
      await fs.removeDirectory(VAULT_DIRECTORY);
      result.filesDeleted.push(VAULT_DIRECTORY);
    } catch (e) {
      noteFailure('vault directory', e);
    }
    try {
      await fs.deleteFile(GLANCE_FILE);
      result.filesDeleted.push(GLANCE_FILE);
    } catch (e) {
      noteFailure('glance file', e);
    }
    for (const path of WALLPAPER_CACHE_FILES) {
      try {
        await fs.deleteFile(path);
        result.filesDeleted.push(path);
      } catch (e) {
        noteFailure('wallpaper cache', e);
      }
    }
    try {
      await fs.deleteFile(BACKGROUND_QUEUE_FILE);
      result.filesDeleted.push(BACKGROUND_QUEUE_FILE);
    } catch (e) {
      noteFailure('background queue file', e);
    }
    if (fs.clearSharedPreferences) {
      try {
        await fs.clearSharedPreferences(MOTION_PREFS_NAME);
      } catch (e) {
        noteFailure('motion preferences', e);
      }
    }
  }
  return result;
}

/** The motion plugin, for the one call the erase makes: clearing its
 *  SharedPreferences store. Registered here rather than through
 *  motion-bridge.ts because the erase means the plugin's store, not
 *  the motion port. The plugin's clear method names its own store;
 *  MOTION_PREFS_NAME is the seam's record of which store that is. */
interface MotionBridgeWipePlugin {
  clearStepBaseline(): Promise<void>;
}

const MotionBridgeWipe = registerPlugin<MotionBridgeWipePlugin>('MotionBridge');

/** The filesystem step over @capacitor/filesystem's Data directory.
 *  Native platforms only: the web has no such directory, and an install
 *  whose vault lives in IndexedDB has no vault directory to delete. */
function nativeWipeFilesystem(): WipeFilesystem | null {
  try {
    if (!Capacitor.isNativePlatform()) return null;
    const step: WipeFilesystem = {
      async deleteFile(path: string): Promise<void> {
        await Filesystem.deleteFile({ path, directory: Directory.Data });
      },
      async removeDirectory(path: string): Promise<void> {
        await Filesystem.rmdir({ path, directory: Directory.Data, recursive: true });
      },
    };
    // SharedPreferences is an Android store; the other platforms'
    // motion plugins keep no such store, so the clear rides only here.
    if (Capacitor.getPlatform() === 'android') {
      step.clearSharedPreferences = async (): Promise<void> => {
        await MotionBridgeWipe.clearStepBaseline();
      };
    }
    return step;
  } catch {
    return null;
  }
}

/** The real environment, for the app. */
export function browserWipeEnv(): WipeEnv {
  const g = globalThis as unknown as Record<string, unknown>;
  return {
    localStorage: (g.localStorage as WipeEnv['localStorage']) ?? null,
    indexedDB: (g.indexedDB as WipeEnv['indexedDB']) ?? null,
    caches: (g.caches as WipeEnv['caches']) ?? null,
    filesystem: nativeWipeFilesystem(),
  };
}
