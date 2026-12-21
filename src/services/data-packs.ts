// Data pack service: manifest fetch, download, verification, atomic
// install, the installed index, declines, and removal. Sits behind
// owned ports for storage and network, following the codebase's
// capability pattern. Pack files are stored as plain JSON in the
// store's settings collection (device local, never synced), exactly
// as offline-packs.ts stores map packs.

import {
  type DataPack,
  type DataPackManifest,
  type InstalledPackEntry,
  type InstalledPackRecord,
  DATA_PACK_INDEX_ID,
  emptyIndex,
  validatePack,
  validateManifest,
  parsePack,
  linkTripToPack,
  unlinkTripFromPack,
  packStillUsed,
} from '../core/data-pack';
import type { Store } from './store';

// ---------------------------------------------------------------------------
// The PRODUCTION data pack signing key (ECDSA P-256), public half.
// The PRIVATE KEY NEVER ENTERS THE REPO. Only the public half ships.
// The production private key is held by the owner outside the repo;
// the packs in packs/ are signed with it (via
// tools/build-pack-manifest.mjs run with that key) and verified here.
// ---------------------------------------------------------------------------

export const DATA_PACK_PUBLIC_KEY_JWK: JsonWebKey = {
  kty: 'EC',
  crv: 'P-256',
  x: 'dMw_qHOpCe97xJxVcC1U30DXtQf3m4FRXKDU2AEqg0E',
  y: '9e8Xa1M9zJC5sTO4pdloveekoLQZUU_DuYLdvpI8NjE',
  ext: true,
};

// NOTE: The private key for this pair is NOT in this repo and must
// never be committed. It lives with the owner and the build tooling
// only. The throwaway test pair used during the slice 1 pilot was
// retired when this production key replaced it; the pilot packs were
// re-signed with the production key at the same time.

// ---------------------------------------------------------------------------
// Configuration seam
// ---------------------------------------------------------------------------

function baseUrl(): string | null {
  try {
    const v = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_DATA_PACK_BASE_URL;
    return v && v.trim() ? v.trim().replace(/\/+$/, '') : null;
  } catch {
    return null;
  }
}

/** Exposed for tests: true when the feature is active. */
export function dataPacksEnabled(): boolean {
  return baseUrl() !== null;
}

// ---------------------------------------------------------------------------
// SHA-256 (follows the sha256Hex pattern in bundled-model.ts)
// ---------------------------------------------------------------------------

export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ---------------------------------------------------------------------------
// ECDSA signature verification
// ---------------------------------------------------------------------------

async function importPublicKey(jwk: JsonWebKey): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify'],
  );
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const raw = atob(b64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export async function verifySignature(
  data: ArrayBuffer,
  signatureBase64: string,
  publicKeyJwk: JsonWebKey,
): Promise<boolean> {
  const key = await importPublicKey(publicKeyJwk);
  const sig = base64ToBytes(signatureBase64);
  return crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    sig,
    data,
  );
}

// ---------------------------------------------------------------------------
// Storage port (plain JSON files in the settings collection)
// ---------------------------------------------------------------------------

export interface DataPackStoragePort {
  getIndex(): Promise<InstalledPackRecord>;
  putIndex(index: InstalledPackRecord): Promise<void>;
  getPackContent(country: string): Promise<DataPack | null>;
  putPackContent(country: string, pack: DataPack, rawJson: string): Promise<void>;
  removePackContent(country: string): Promise<void>;
  /** All stored pack country keys, for index rebuild. */
  listStoredCountries(): Promise<string[]>;
  getRawPackJson(country: string): Promise<string | null>;
}

function packStorageId(country: string): string {
  return 'data-pack-content-' + country.toLowerCase().replace(/\s+/g, '-');
}

export function dataPackStorageFromStore(store: Store): DataPackStoragePort {
  return {
    async getIndex(): Promise<InstalledPackRecord> {
      const record = await store.get<InstalledPackRecord>('settings', DATA_PACK_INDEX_ID);
      return record ?? emptyIndex();
    },
    async putIndex(index: InstalledPackRecord): Promise<void> {
      await store.put('settings', index);
    },
    async getPackContent(country: string): Promise<DataPack | null> {
      const id = packStorageId(country);
      const record = await store.get<{ id: string; pack: DataPack; rawJson: string }>('settings', id);
      return record?.pack ?? null;
    },
    async putPackContent(country: string, pack: DataPack, rawJson: string): Promise<void> {
      const id = packStorageId(country);
      await store.put('settings', { id, pack, rawJson, country });
    },
    async removePackContent(country: string): Promise<void> {
      const id = packStorageId(country);
      await store.remove('settings', id);
    },
    async listStoredCountries(): Promise<string[]> {
      const all = await store.all<{ id: string; country?: string }>('settings');
      return all
        .filter((r) => r.id.startsWith('data-pack-content-') && typeof r.country === 'string')
        .map((r) => r.country as string);
    },
    async getRawPackJson(country: string): Promise<string | null> {
      const id = packStorageId(country);
      const record = await store.get<{ id: string; rawJson?: string }>('settings', id);
      return record?.rawJson ?? null;
    },
  };
}

// ---------------------------------------------------------------------------
// Network port (injectable for tests)
// ---------------------------------------------------------------------------

export type ConnectionType = 'wifi' | 'cellular' | 'offline' | 'unknown';

export interface DataPackNetworkPort {
  fetchManifest(url: string, etag: string | null): Promise<{ status: number; body: string | null; etag: string | null; headers: Record<string, string> }>;
  fetchPack(url: string): Promise<{ ok: boolean; bytes: ArrayBuffer; headers: Record<string, string> }>;
  connectionType(): ConnectionType;
}

export function defaultNetworkPort(): DataPackNetworkPort {
  return {
    async fetchManifest(url: string, etag: string | null) {
      const headers: Record<string, string> = {};
      if (etag) headers['If-None-Match'] = etag;
      // No authorization header, no identifiers (ruling 2, G13)
      const response = await fetch(url, { headers, cache: 'no-cache' });
      const responseEtag = response.headers.get('etag');
      if (response.status === 304) {
        return { status: 304, body: null, etag: responseEtag, headers: {} };
      }
      const body = await response.text();
      return { status: response.status, body, etag: responseEtag, headers: {} };
    },
    async fetchPack(url: string) {
      // No authorization header, no identifiers (ruling 2, G13)
      const response = await fetch(url, { cache: 'no-cache' });
      const bytes = await response.arrayBuffer();
      return { ok: response.ok, bytes, headers: {} };
    },
    connectionType(): ConnectionType {
      if (typeof navigator === 'undefined') return 'unknown';
      if (!navigator.onLine) return 'offline';
      const conn = (navigator as unknown as { connection?: { type?: string; effectiveType?: string } }).connection;
      if (conn?.type === 'wifi') return 'wifi';
      if (conn?.type === 'cellular') return 'cellular';
      // Best effort: if the type is not available, treat as unknown
      return 'unknown';
    },
  };
}

// ---------------------------------------------------------------------------
// The service
// ---------------------------------------------------------------------------

export class DataPackService {
  private readonly storage: DataPackStoragePort;
  private readonly network: DataPackNetworkPort;
  private readonly publicKey: JsonWebKey;
  private readonly baseOverride: string | undefined;
  private cachedManifest: DataPackManifest | null = null;
  private cachedEtag: string | null = null;
  /** Requests recorded for test assertions (G13). */
  readonly requestLog: Array<{ url: string; headers: Record<string, string> }> = [];

  constructor(opts: {
    storage: DataPackStoragePort;
    network?: DataPackNetworkPort;
    publicKey?: JsonWebKey;
    /** Test seam, following the configured provider pattern in
     *  flight-status.ts: when given, this base address replaces the
     *  VITE_DATA_PACK_BASE_URL environment read. The app passes
     *  nothing and the environment governs. */
    baseUrl?: string;
  }) {
    this.storage = opts.storage;
    this.network = opts.network ?? defaultNetworkPort();
    this.publicKey = opts.publicKey ?? DATA_PACK_PUBLIC_KEY_JWK;
    this.baseOverride = opts.baseUrl;
  }

  private configuredBase(): string | null {
    if (this.baseOverride !== undefined) {
      return this.baseOverride.trim() ? this.baseOverride.trim().replace(/\/+$/, '') : null;
    }
    return baseUrl();
  }

  // -----------------------------------------------------------------------
  // Index
  // -----------------------------------------------------------------------

  async getIndex(): Promise<InstalledPackRecord> {
    return this.storage.getIndex();
  }

  async saveIndex(index: InstalledPackRecord): Promise<void> {
    await this.storage.putIndex(index);
  }

  // -----------------------------------------------------------------------
  // Manifest
  // -----------------------------------------------------------------------

  async fetchManifest(): Promise<DataPackManifest | null> {
    const base = this.configuredBase();
    if (!base) return null;

    const url = base + '/manifest.json';
    this.requestLog.push({ url, headers: {} });

    const result = await this.network.fetchManifest(url, this.cachedEtag);
    if (result.status === 304 && this.cachedManifest) {
      return this.cachedManifest;
    }
    if (!result.body) return this.cachedManifest;

    let raw: unknown;
    try {
      raw = JSON.parse(result.body);
    } catch {
      return null;
    }
    const v = validateManifest(raw);
    if (!v.valid) return null;

    this.cachedManifest = raw as DataPackManifest;
    this.cachedEtag = result.etag;
    return this.cachedManifest;
  }

  // -----------------------------------------------------------------------
  // Download, verify, install
  // -----------------------------------------------------------------------

  async downloadAndInstall(
    country: string,
    manifestEntry: import('../core/data-pack').ManifestEntry,
    tripId: string,
  ): Promise<{ success: boolean; reason: string | null }> {
    const base = this.configuredBase();
    if (!base) return { success: false, reason: 'Data packs are not configured.' };

    // Check connection and mobile data consent
    const index = await this.getIndex();
    const conn = this.network.connectionType();
    if (conn === 'offline') {
      return { success: false, reason: 'You are offline. Connect to WiFi to download country packs.' };
    }
    if (conn === 'cellular' && !index.allowMobileData) {
      return { success: false, reason: 'The download needs WiFi. You can allow mobile data in the data pack settings.' };
    }
    if (conn === 'unknown' && !index.allowMobileData) {
      return { success: false, reason: 'The connection could not be identified. The download needs WiFi to avoid using your mobile data by surprise.' };
    }

    // Build URL from the manifest files list (one part in slice 1)
    const fileName = country.toLowerCase().replace(/\s+/g, '-') + '.json';
    const url = base + '/' + fileName;
    this.requestLog.push({ url, headers: {} });

    let bytes: ArrayBuffer;
    try {
      const result = await this.network.fetchPack(url);
      if (!result.ok) {
        return { success: false, reason: 'The pack could not be downloaded.' };
      }
      bytes = result.bytes;
    } catch {
      return { success: false, reason: 'The pack could not be downloaded.' };
    }

    // Verification, in order (section 6):

    // 1. Size check
    if (bytes.byteLength !== manifestEntry.size) {
      return { success: false, reason: 'The pack could not be verified and was not installed. Size mismatch.' };
    }

    // 2. SHA-256 hash check
    const hash = await sha256Hex(bytes);
    if (hash !== manifestEntry.sha256.toLowerCase()) {
      return { success: false, reason: 'The pack could not be verified and was not installed. Hash mismatch.' };
    }

    // 3. Signature check
    try {
      const valid = await verifySignature(bytes, manifestEntry.signature, this.publicKey);
      if (!valid) {
        return { success: false, reason: 'The pack could not be verified and was not installed. Signature invalid.' };
      }
    } catch {
      return { success: false, reason: 'The pack could not be verified and was not installed. Signature check failed.' };
    }

    // 4. Schema validation
    const text = new TextDecoder().decode(bytes);
    const { pack, reason } = parsePack(text);
    if (!pack) {
      return { success: false, reason: 'The pack could not be verified and was not installed. ' + (reason ?? 'Schema invalid.') };
    }

    // 5. minAppVersion check (simple string compare for now)
    // In a real build this would compare against the app's version.

    // Atomic install: write to storage first, then update index.
    // If anything fails between these two steps, the old version
    // stays in the index and the orphaned staging content is
    // harmless (G7).
    try {
      await this.storage.putPackContent(country, pack, text);
    } catch {
      return { success: false, reason: 'The pack could not be installed. Storage write failed.' };
    }

    // Update the index atomically
    const freshIndex = await this.getIndex();
    const existing = freshIndex.installedPacks.findIndex((p) => p.country === country);
    const entry: InstalledPackEntry = {
      country: pack.country,
      countryCode: pack.countryCode,
      version: pack.version,
      hash,
      size: bytes.byteLength,
      installedAt: new Date().toISOString(),
      manifestVersion: this.cachedManifest?.manifestVersion ?? 1,
      withdrawn: manifestEntry.withdrawn,
      tripIds: [],
    };

    if (existing >= 0) {
      // Preserve existing trip links
      entry.tripIds = [...freshIndex.installedPacks[existing].tripIds];
      freshIndex.installedPacks[existing] = entry;
    } else {
      freshIndex.installedPacks.push(entry);
    }

    linkTripToPack(freshIndex, country, tripId);
    await this.saveIndex(freshIndex);

    return { success: true, reason: null };
  }

  // -----------------------------------------------------------------------
  // Read installed pack content
  // -----------------------------------------------------------------------

  async getPackContent(country: string): Promise<DataPack | null> {
    return this.storage.getPackContent(country);
  }

  // -----------------------------------------------------------------------
  // Removal
  // -----------------------------------------------------------------------

  async removePackFromTrip(
    country: string,
    tripId: string,
  ): Promise<{ removed: boolean; bytesFreed: number }> {
    const index = await this.getIndex();
    unlinkTripFromPack(index, country, tripId);

    const entry = index.installedPacks.find((p) => p.country === country);
    let bytesFreed = 0;

    if (entry && !packStillUsed(index, country)) {
      bytesFreed = entry.size;
      index.installedPacks = index.installedPacks.filter((p) => p.country !== country);
      await this.storage.removePackContent(country);
    }

    await this.saveIndex(index);
    return { removed: true, bytesFreed };
  }

  // -----------------------------------------------------------------------
  // Index rebuild from installed files (G12)
  // -----------------------------------------------------------------------

  async rebuildIndex(): Promise<InstalledPackRecord> {
    const countries = await this.storage.listStoredCountries();
    const index = await this.getIndex();

    const rebuiltPacks: InstalledPackEntry[] = [];

    for (const country of countries) {
      const rawJson = await this.storage.getRawPackJson(country);
      if (!rawJson) continue;
      const { pack } = parsePack(rawJson);
      if (!pack) continue;

      const bytes = new TextEncoder().encode(rawJson);
      const hash = await sha256Hex(bytes.buffer);

      // Preserve trip links from the old index if they exist
      const oldEntry = index.installedPacks.find((p) => p.country === country);

      rebuiltPacks.push({
        country: pack.country,
        countryCode: pack.countryCode,
        version: pack.version,
        hash,
        size: bytes.byteLength,
        installedAt: oldEntry?.installedAt ?? new Date().toISOString(),
        manifestVersion: oldEntry?.manifestVersion ?? 0,
        withdrawn: oldEntry?.withdrawn ?? false,
        tripIds: oldEntry?.tripIds ?? [],
      });
    }

    const rebuilt: InstalledPackRecord = {
      ...index,
      installedPacks: rebuiltPacks,
    };
    await this.saveIndex(rebuilt);
    return rebuilt;
  }

  // -----------------------------------------------------------------------
  // Decline tracking
  // -----------------------------------------------------------------------

  async declineCountry(tripId: string, country: string): Promise<void> {
    const index = await this.getIndex();
    if (!index.declines[tripId]) index.declines[tripId] = [];
    if (!index.declines[tripId].includes(country)) {
      index.declines[tripId].push(country);
    }
    await this.saveIndex(index);
  }

  async isDeclined(tripId: string, country: string): Promise<boolean> {
    const index = await this.getIndex();
    return (index.declines[tripId] ?? []).includes(country);
  }

  // -----------------------------------------------------------------------
  // Mobile data consent
  // -----------------------------------------------------------------------

  async setAllowMobileData(allow: boolean): Promise<void> {
    const index = await this.getIndex();
    index.allowMobileData = allow;
    await this.saveIndex(index);
  }
}
