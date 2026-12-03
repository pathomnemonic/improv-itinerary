// Native wiring for the bundled small model (services/bundled-
// model.ts holds the logic; this file holds the Capacitor pieces).
// The runtime bridge is an owned plugin named BundledModelAI, with
// implementations inside the app projects, mirroring OnDeviceAI:
//   android/app/src/main/java/com/improvitinerary/app/
//     BundledModelAIPlugin.kt  (LiteRT-LM, .litertlm model file)
//   ios/App/App/BundledModelAIPlugin.swift (reports unavailable in
//     this build; the LiteRT-LM Swift package integration is a Mac
//     only step, recorded in the feasibility record)
// On web the plugin reports unsupported and the whole tier is inert.
//
// The model file lives in the app's private Data directory through
// the Filesystem plugin that already ships with the app: downloadFile
// streams it to disk with progress events (the file never passes
// through JS memory), stat and getUri locate it, deleteFile removes
// it. The SHA 256 check runs natively in the plugin, streaming the
// file, for the same reason.

import { registerPlugin, WebPlugin } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import type { OnDeviceModel } from './ondevice-ai';
import { createOnDeviceModel } from './ondevice-ai';
import type {
  BundledConnection,
  BundledModelDeps,
  BundledModelStore,
  BundledRuntime,
  BundledVerification,
} from './bundled-model';
import {
  BUNDLED_MODEL_PART_PATH,
  BUNDLED_MODEL_PATH,
  BUNDLED_MODEL_VERIFICATION_PATH,
  BundledModelManager,
  BundledOnDeviceModel,
  selectOnDeviceModel,
} from './bundled-model';

interface BundledModelAIPlugin {
  isSupported(): Promise<{ supported: boolean }>;
  generate(options: { modelPath: string; prompt: string; maxOutputTokens: number }): Promise<{ text: string }>;
  sha256(options: { path: string }): Promise<{ hash: string }>;
}

class BundledModelAIWeb extends WebPlugin implements BundledModelAIPlugin {
  isSupported(): Promise<{ supported: boolean }> {
    return Promise.resolve({ supported: false });
  }
  generate(): Promise<{ text: string }> {
    return Promise.reject(new Error('BundledModelAI is native only'));
  }
  sha256(): Promise<{ hash: string }> {
    return Promise.reject(new Error('BundledModelAI is native only'));
  }
}

const BundledModelAINative = registerPlugin<BundledModelAIPlugin>('BundledModelAI', {
  web: () => new BundledModelAIWeb(),
});

class NativeBundledRuntime implements BundledRuntime {
  private readonly plugin: BundledModelAIPlugin;
  private supported: boolean | null = null;

  constructor(plugin: BundledModelAIPlugin = BundledModelAINative) {
    this.plugin = plugin;
  }

  async isSupported(): Promise<boolean> {
    if (this.supported !== null) return this.supported;
    try {
      const { supported } = await this.plugin.isSupported();
      this.supported = supported;
      return supported;
    } catch {
      this.supported = false;
      return false;
    }
  }

  async generate(options: { modelPath: string; prompt: string; maxOutputTokens: number }): Promise<{ text: string }> {
    return this.plugin.generate(options);
  }

  async sha256(path: string): Promise<string> {
    const { hash } = await this.plugin.sha256({ path });
    return hash;
  }
}

class FilesystemBundledStore implements BundledModelStore {
  private readonly runtime: NativeBundledRuntime;

  constructor(runtime: NativeBundledRuntime) {
    this.runtime = runtime;
  }

  async stat(): Promise<number | null> {
    try {
      const info = await Filesystem.stat({ path: BUNDLED_MODEL_PATH, directory: Directory.Data });
      return info.size;
    } catch {
      return null;
    }
  }

  async absolutePath(): Promise<string> {
    return this.toDiskPath(BUNDLED_MODEL_PATH);
  }

  private async toDiskPath(path: string): Promise<string> {
    const { uri } = await Filesystem.getUri({ path, directory: Directory.Data });
    return uri.startsWith('file://') ? uri.slice('file://'.length) : uri;
  }

  async downloadPart(url: string, onProgress: (fraction: number) => void): Promise<void> {
    const handle = await Filesystem.addListener('progress', (status) => {
      if (status.contentLength > 0) onProgress(status.bytes / status.contentLength);
    });
    try {
      await Filesystem.downloadFile({
        url,
        path: BUNDLED_MODEL_PART_PATH,
        directory: Directory.Data,
        progress: true,
      });
    } finally {
      await handle.remove();
    }
  }

  async hashPart(): Promise<string> {
    return this.runtime.sha256(await this.toDiskPath(BUNDLED_MODEL_PART_PATH));
  }

  async commitPart(): Promise<void> {
    await Filesystem.rename({
      from: BUNDLED_MODEL_PART_PATH,
      to: BUNDLED_MODEL_PATH,
      directory: Directory.Data,
      toDirectory: Directory.Data,
    });
  }

  async removePart(): Promise<void> {
    try {
      await Filesystem.deleteFile({ path: BUNDLED_MODEL_PART_PATH, directory: Directory.Data });
    } catch {
      // Already absent is the desired end state.
    }
  }

  async readVerification(): Promise<BundledVerification | null> {
    try {
      const { data } = await Filesystem.readFile({
        path: BUNDLED_MODEL_VERIFICATION_PATH,
        directory: Directory.Data,
        encoding: Encoding.UTF8,
      });
      const parsed: unknown = JSON.parse(typeof data === 'string' ? data : await data.text());
      if (typeof parsed !== 'object' || parsed === null) return null;
      const record = parsed as Partial<BundledVerification>;
      if (typeof record.sizeBytes !== 'number' || typeof record.sha256 !== 'string') return null;
      return { sizeBytes: record.sizeBytes, sha256: record.sha256 };
    } catch {
      // No record (or an unreadable one) means no verified download.
      return null;
    }
  }

  async writeVerification(record: BundledVerification): Promise<void> {
    await Filesystem.writeFile({
      path: BUNDLED_MODEL_VERIFICATION_PATH,
      data: JSON.stringify(record),
      directory: Directory.Data,
      encoding: Encoding.UTF8,
    });
  }

  async remove(): Promise<void> {
    for (const path of [BUNDLED_MODEL_PATH, BUNDLED_MODEL_PART_PATH, BUNDLED_MODEL_VERIFICATION_PATH]) {
      try {
        await Filesystem.deleteFile({ path, directory: Directory.Data });
      } catch {
        // Already absent is the desired end state.
      }
    }
  }
}

export function currentConnection(): BundledConnection {
  if (typeof navigator !== 'undefined') {
    if (navigator.onLine === false) return 'offline';
    const connection = (navigator as { connection?: { type?: string } }).connection;
    if (connection?.type === 'wifi' || connection?.type === 'ethernet') return 'wifi';
    if (connection?.type === 'cellular') return 'cellular';
  }
  return 'unknown';
}

let sharedDeps: BundledModelDeps | null = null;

export function bundledModelDeps(): BundledModelDeps {
  if (!sharedDeps) {
    const runtime = new NativeBundledRuntime();
    sharedDeps = {
      runtime,
      store: new FilesystemBundledStore(runtime),
      connection: currentConnection,
    };
  }
  return sharedDeps;
}

let sharedManager: BundledModelManager | null = null;

/** The Settings facing manager; one instance so state stays coherent. */
export function getBundledModelManager(): BundledModelManager {
  if (!sharedManager) sharedManager = new BundledModelManager(bundledModelDeps());
  return sharedManager;
}

/**
 * The parse pipeline's on device source: the system model when it is
 * available, otherwise the bundled model when its verified file is in
 * place, otherwise whichever exists so availability reporting behaves
 * exactly as it did with the system tier alone.
 */
export async function createParseOnDeviceModel(): Promise<OnDeviceModel> {
  const system = createOnDeviceModel();
  const bundled = new BundledOnDeviceModel(bundledModelDeps());
  const selected = await selectOnDeviceModel(system, bundled);
  return selected ?? system;
}
