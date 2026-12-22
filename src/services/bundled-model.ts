// The bundled small model: the second on device parse source, for
// phones that have no system model (no Gemini Nano through AICore, no
// Apple Foundation Models). Where the system tier ships no weights at
// all, this tier downloads one small model file, once, with the
// traveler's explicit consent in Settings, and runs it locally through
// the LiteRT-LM runtime behind the BundledModelAI Capacitor plugin
// (Android: android/app/src/main/java/com/improvitinerary/app/
// BundledModelAIPlugin.kt; iOS reports unavailable in this build, see
// the plugin's Swift file for why).
//
// The model file never enters the base app bundle. It is downloaded
// from the model's Hugging Face repository into the app's private Data
// directory, verified against a pinned SHA 256 before it is ever
// loaded, and can be deleted from Settings. Nothing about a document
// leaves the phone: inference is on device, exactly like the system
// tier, and every candidate the model returns is grounded against the
// pasted text by the same verification the system tier uses
// (parse/model-grounding.ts, applied in services/parse.ts). A failure
// at any point (no runtime, no file, bad checksum, model error, reply
// that grounds to nothing) makes this tier report unavailable, and the
// parse pipeline behaves exactly as it did before this tier existed.
//
// Model choice (feasibility record: files/ondevice-bundled-model-
// 2026-11-30.md in the apps goal): Qwen3 0.6B, the no think int4
// LiteRT-LM build from litert-community. 0.6B parameters at int4 is
// 347,251,840 bytes on disk, Apache License 2.0 for both the base
// model (Qwen/Qwen3-0.6B) and the converted file, and the no think
// variant answers directly instead of spending the output budget on
// reasoning text the extraction contract would throw away. Its KV
// cache is 1,280 tokens, which is why this tier chunks far smaller
// than the system tier: the prompt budget below is a design choice
// made from that published limit, not a measured device result.

import type { OnDeviceAvailability, OnDeviceModel } from './ondevice-ai';
import { chunkBookingText, parseDisruptionReply, parseModelReply } from './ondevice-ai';
import { buildDisruptionPrompt, buildExtractionPrompt } from './ondevice-ai';
import { GENERATE_TIMEOUT_MS, generateWithTimeout } from './ondevice-ai';

export const BUNDLED_MODEL = {
  id: 'qwen3-0.6b-nothink-int4-litertlm',
  displayName: 'Qwen3 0.6B (on device, downloaded)',
  fileName: 'qwen3-0.6b-nothink-int4.litertlm',
  url: 'https://huggingface.co/litert-community/Qwen3-0.6B-int4/resolve/main/qwen3_0.6b_nothink_q4_block32_ekv1280.litertlm',
  sizeBytes: 347_251_840,
  // The file's SHA 256, from the LFS pointer published with the file
  // (Hugging Face API tree for litert-community/Qwen3-0.6B-int4).
  sha256: '2df6821ec12702dafd33915e7a1a1adc7c4b053f3672fd9555dfaf3a114c4139',
  license: 'Apache License 2.0',
  licenseSource: 'https://huggingface.co/Qwen/Qwen3-0.6B/blob/main/LICENSE',
} as const;

/** Path of the model file inside the app private Data directory. */
export const BUNDLED_MODEL_PATH = `bundled-model/${BUNDLED_MODEL.fileName}`;
export const BUNDLED_MODEL_PART_PATH = `${BUNDLED_MODEL_PATH}.part`;
/** Path of the verification record written beside the model file. */
export const BUNDLED_MODEL_VERIFICATION_PATH = 'bundled-model/verification.json';

// The bundled model's context is 1,280 tokens in total (prompt plus
// reply). The extraction instructions are about 450 tokens, so chunks
// stay near 250 tokens of source text and the reply keeps the rest.
export const BUNDLED_EXTRACTION_CHUNK_CHARS = 1000;
export const BUNDLED_MAX_OUTPUT_TOKENS = 512;

/**
 * The native runtime bridge. The real implementation is the
 * BundledModelAI Capacitor plugin; tests inject a stub with the same
 * shape, exactly as the system tier's tests inject a fake model.
 */
export interface BundledRuntime {
  /** True when the platform runtime exists in this build at all. */
  isSupported(): Promise<boolean>;
  /** Run one prompt against the downloaded model file. Raw text out. */
  generate(options: { modelPath: string; prompt: string; maxOutputTokens: number }): Promise<{ text: string }>;
  /** Free the loaded engine. The next generate loads it again. Optional: a runtime without it is never released early. */
  release?(): Promise<void>;
}

/**
 * The record a successful download leaves beside the committed model:
 * the size and SHA 256 of the file that passed verification. Readiness
 * trusts this record, not the committed bytes themselves: the file is
 * hashed exactly once, at download time, and subsequent readiness
 * checks compare the record against the pinned checksum without
 * re-hashing the file. An attacker with write access to the app's
 * private storage could therefore replace the file after verification
 * and the record would still read as valid. That exposure requires
 * a compromised device, so it is an accepted residual risk, not an
 * open hole; re-hashing 347 MB on every readiness check is the
 * alternative and would need a stated caching policy.
 */
export interface BundledVerification {
  sizeBytes: number;
  sha256: string;
}

/** Storage for the model file, in app private storage. */
export interface BundledModelStore {
  /** Size in bytes of the stored model file, or null when absent. */
  stat(): Promise<number | null>;
  /** Absolute on disk path the native runtime can open. */
  absolutePath(): Promise<string>;
  /** Download the model to a partial file, reporting progress. */
  downloadPart(url: string, onProgress: (fraction: number) => void): Promise<void>;
  /** SHA 256 of the partial file, lowercase hex. */
  hashPart(): Promise<string>;
  /** Move the verified partial file into place. */
  commitPart(): Promise<void>;
  /** Remove only the partial file, never the committed model. */
  removePart(): Promise<void>;
  /** The verification record of the committed model, or null. */
  readVerification(): Promise<BundledVerification | null>;
  /** Persist the verification record of a freshly committed model. */
  writeVerification(record: BundledVerification): Promise<void>;
  /** Remove the model file, any partial file, and the record. */
  remove(): Promise<void>;
}

export type BundledConnection = 'wifi' | 'cellular' | 'offline' | 'unknown';

export interface BundledModelDeps {
  runtime: BundledRuntime;
  store: BundledModelStore;
  connection: () => BundledConnection | Promise<BundledConnection>;
  /** Defaults to false: the download waits for WiFi. */
  allowMetered?: boolean;
  /** The bound on one generation (see GENERATE_TIMEOUT_MS in
   *  ondevice-ai.ts); a generation past it ends the extraction run
   *  with whatever earlier chunks produced. */
  generateTimeoutMs?: number;
}

export type BundledDownloadState =
  | 'unsupported'
  | 'not-downloaded'
  | 'downloading'
  | 'verifying'
  | 'ready'
  | 'error';

export interface BundledStatus {
  state: BundledDownloadState;
  /** 0 to 1 while downloading, otherwise null. */
  progress: number | null;
  /** Bytes on disk for the committed model file, otherwise null. */
  sizeBytes: number | null;
  /** Plain words for the last failure, otherwise null. */
  error: string | null;
}

/** SHA 256 of bytes, lowercase hex, via WebCrypto where available. */
export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function checksumMatches(actual: string, expected: string = BUNDLED_MODEL.sha256): boolean {
  return actual.trim().toLowerCase() === expected.toLowerCase();
}

/**
 * Owns the bundled model's life cycle: detection, the consented
 * download, verification, and deletion. Deliberately separate from
 * inference so Settings can drive it and tests can cover every state
 * without a runtime.
 */
export class BundledModelManager {
  private readonly deps: BundledModelDeps;
  private state: BundledDownloadState | null = null;
  private progress: number | null = null;
  private error: string | null = null;

  /**
   * Guard for serializing download and remove operations. When an
   * operation is in flight this holds its promise; a second caller
   * joins the in flight promise instead of starting a competing one.
   * Cleared when the operation settles.
   */
  private inflight: Promise<BundledStatus> | null = null;

  constructor(deps: BundledModelDeps) {
    this.deps = deps;
  }

  /**
   * True when a committed file of `size` bytes is the file the
   * download verified: a verification record was written beside it at
   * commit time and names this size and the pinned checksum. A file
   * with no matching record is not ready, whatever its size.
   */
  private async hasVerifiedFile(size: number): Promise<boolean> {
    let record: BundledVerification | null;
    try {
      record = await this.deps.store.readVerification();
    } catch {
      return false;
    }
    return record !== null && record.sizeBytes === size && checksumMatches(record.sha256);
  }

  async status(): Promise<BundledStatus> {
    if (this.state === 'downloading' || this.state === 'verifying') {
      return { state: this.state, progress: this.progress, sizeBytes: null, error: null };
    }
    if (!(await this.deps.runtime.isSupported())) {
      this.state = 'unsupported';
      return { state: 'unsupported', progress: null, sizeBytes: null, error: null };
    }
    const size = await this.deps.store.stat();
    if (size !== null && size === BUNDLED_MODEL.sizeBytes && (await this.hasVerifiedFile(size))) {
      this.state = 'ready';
      return { state: 'ready', progress: null, sizeBytes: size, error: null };
    }
    // A file of the wrong size, or of the right size with no matching
    // verification record, is a failed or foreign download: it is
    // never loaded, and the state reads as not downloaded (with the
    // error kept when this manager just produced it).
    this.state = 'not-downloaded';
    return { state: 'not-downloaded', progress: null, sizeBytes: null, error: this.error };
  }

  /**
   * Download, verify, and commit the model. The caller is the
   * Settings consent action; parsing never calls this. Returns the
   * resulting status; failures land in state error with plain words.
   * A failed verification deletes only the partial file: a model that
   * is already installed and verified is never removed by a download
   * that did not replace it.
   *
   * Serialized: if a download or remove is already in flight, the
   * caller joins that operation instead of starting a second one.
   */
  async download(): Promise<BundledStatus> {
    if (this.inflight) return this.inflight;
    const op = this.doDownload();
    this.inflight = op;
    try {
      return await op;
    } finally {
      this.inflight = null;
    }
  }

  private async doDownload(): Promise<BundledStatus> {
    this.error = null;
    if (!(await this.deps.runtime.isSupported())) {
      this.state = 'unsupported';
      return this.status();
    }
    const connection = await this.deps.connection();
    if (connection === 'offline') {
      this.state = 'error';
      this.error = 'You are offline. The model download needs a connection.';
      return { state: 'error', progress: null, sizeBytes: null, error: this.error };
    }
    if (connection === 'cellular' && !this.deps.allowMetered) {
      this.state = 'error';
      this.error = 'The model download waits for WiFi, so it never uses your mobile data by surprise.';
      return { state: 'error', progress: null, sizeBytes: null, error: this.error };
    }
    if (connection === 'unknown' && !this.deps.allowMetered) {
      this.state = 'error';
      this.error = 'The connection could not be identified. The model download needs WiFi to avoid using your mobile data by surprise.';
      return { state: 'error', progress: null, sizeBytes: null, error: this.error };
    }
    this.state = 'downloading';
    this.progress = 0;
    try {
      await this.deps.store.downloadPart(BUNDLED_MODEL.url, (fraction) => {
        this.progress = Math.min(1, Math.max(0, fraction));
      });
      this.state = 'verifying';
      this.progress = null;
      const hash = await this.deps.store.hashPart();
      if (!checksumMatches(hash)) {
        await this.deps.store.removePart();
        this.state = 'error';
        this.error = 'The downloaded file did not match its checksum, so it was deleted. Nothing was installed.';
        return { state: 'error', progress: null, sizeBytes: null, error: this.error };
      }
      await this.deps.store.commitPart();
      // The record is what later readiness checks trust: it is
      // written only here, after the checksum passed and the file is
      // in place, and it names the size and hash that were verified.
      await this.deps.store.writeVerification({
        sizeBytes: BUNDLED_MODEL.sizeBytes,
        sha256: hash.trim().toLowerCase(),
      });
      this.state = 'ready';
      return { state: 'ready', progress: null, sizeBytes: BUNDLED_MODEL.sizeBytes, error: null };
    } catch (e) {
      // Clean up the partial file on every failure path, as the
      // checksum mismatch path above already does. No resume logic
      // exists, so a retained partial only wastes storage.
      try {
        await this.deps.store.removePart();
      } catch {
        // Best effort: if the partial is already gone or the
        // filesystem call fails, the original error still reports.
      }
      this.state = 'error';
      this.error = e instanceof Error ? e.message : 'The model download failed.';
      return { state: 'error', progress: null, sizeBytes: null, error: this.error };
    }
  }

  /**
   * Remove the model, its partial file, and verification record.
   *
   * Serialized: if a download or remove is already in flight, the
   * caller joins that operation instead of starting a second one.
   */
  async remove(): Promise<BundledStatus> {
    if (this.inflight) return this.inflight;
    const op = this.doRemove();
    this.inflight = op;
    try {
      return await op;
    } finally {
      this.inflight = null;
    }
  }

  private async doRemove(): Promise<BundledStatus> {
    await this.deps.store.remove();
    this.state = null;
    this.error = null;
    return this.status();
  }

  /**
   * True only when the runtime exists and the verified file is in
   * place: a committed file of the pinned size whose verification
   * record, written at download time, names that size and checksum.
   */
  async isReady(): Promise<boolean> {
    if (!(await this.deps.runtime.isSupported())) return false;
    const size = await this.deps.store.stat();
    if (size !== BUNDLED_MODEL.sizeBytes) return false;
    return this.hasVerifiedFile(size);
  }
}

/**
 * The bundled model behind the same OnDeviceModel interface the
 * system tier implements, so services/parse.ts treats both sources
 * identically: availability, chunked extraction with the shared
 * prompts, and reply parsing. Verification stays in the caller.
 */
export class BundledOnDeviceModel implements OnDeviceModel {
  private readonly manager: BundledModelManager;
  private readonly runtime: BundledRuntime;
  private readonly store: BundledModelStore;
  private readonly generateTimeoutMs: number;

  constructor(deps: BundledModelDeps) {
    this.manager = new BundledModelManager(deps);
    this.runtime = deps.runtime;
    this.store = deps.store;
    this.generateTimeoutMs =
      deps.generateTimeoutMs !== undefined &&
      Number.isFinite(deps.generateTimeoutMs) &&
      deps.generateTimeoutMs > 0
        ? deps.generateTimeoutMs
        : GENERATE_TIMEOUT_MS;
  }

  get downloadManager(): BundledModelManager {
    return this.manager;
  }

  async availability(): Promise<OnDeviceAvailability> {
    const status = await this.manager.status();
    switch (status.state) {
      case 'ready':
        return 'available';
      case 'downloading':
      case 'verifying':
        return 'downloading';
      case 'not-downloaded':
      case 'error':
        // The model can be fetched, but only by the traveler's
        // explicit choice in Settings; parsing never downloads.
        return 'downloadable';
      default:
        return 'unavailable';
    }
  }

  async prepareDownload(): Promise<OnDeviceAvailability> {
    await this.manager.download();
    return this.availability();
  }

  /** One generation, bounded like the system tier's: the reply
   *  text, or null when the generation outran its bound. */
  private async generate(prompt: string): Promise<string | null> {
    const modelPath = await this.store.absolutePath();
    const result = await generateWithTimeout(
      () =>
        this.runtime.generate({
          modelPath,
          prompt,
          maxOutputTokens: BUNDLED_MAX_OUTPUT_TOKENS,
        }),
      this.generateTimeoutMs,
    );
    return result === null ? null : result.text;
  }

  async extractCandidates(text: string): Promise<unknown[]> {
    const candidates: unknown[] = [];
    for (const chunk of chunkBookingText(text, BUNDLED_EXTRACTION_CHUNK_CHARS)) {
      const reply = await this.generate(buildExtractionPrompt(chunk));
      // A timed out generation ends the run, as on the system
      // tier: the candidates gathered so far still ground (or
      // not) as usual, and later chunks do not each wait out the
      // bound against a stalled runtime.
      if (reply === null) break;
      candidates.push(...parseModelReply(reply));
    }
    return candidates;
  }

  async extractDisruptionCandidates(text: string): Promise<unknown[]> {
    const reply = await this.generate(buildDisruptionPrompt(text));
    if (reply === null) return [];
    return parseDisruptionReply(reply);
  }
}

/**
 * Capability detection across the on device sources, in the order
 * the parse pipeline tries them: the system model first (it costs
 * the traveler nothing and no storage), then the bundled model (only
 * when its verified file is in place), then neither, which is
 * exactly today's behavior. Both sources answer behind the same
 * OnDeviceModel interface; this helper exists so the choice is one
 * tested place instead of branching inside the parser.
 */
export async function selectOnDeviceModel(
  system: OnDeviceModel | null,
  bundled: OnDeviceModel | null,
): Promise<OnDeviceModel | null> {
  if (system) {
    try {
      if ((await system.availability()) === 'available') return system;
    } catch {
      // A broken system bridge must not block the bundled source.
    }
  }
  if (bundled) {
    try {
      if ((await bundled.availability()) === 'available') return bundled;
    } catch {
      // Fall through to no model tier.
    }
  }
  // Neither source is ready. Return the system model when one exists
  // so the pipeline's availability checks still see downloadable
  // states exactly as before; otherwise the bundled model, whose
  // availability reports downloadable; otherwise null.
  return system ?? bundled ?? null;
}
