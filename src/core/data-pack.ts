// Data pack types, schema validation, and pure logic for the country
// facts packs (slice 1). No I/O, no store, no fetch: everything here
// is portable and testable. The service layer (services/data-packs.ts)
// owns the network and storage side.

import { canonicalCountry } from '../data/gazetteer';

// ---------------------------------------------------------------------------
// Topic keys (slice 1: practical country facts only)
// ---------------------------------------------------------------------------

export const DATA_PACK_TOPIC_KEYS = ['plugs', 'connectivity', 'driving', 'money'] as const;
export type DataPackTopicKey = (typeof DATA_PACK_TOPIC_KEYS)[number];

const TOPIC_KEY_SET: ReadonlySet<string> = new Set(DATA_PACK_TOPIC_KEYS);

// ---------------------------------------------------------------------------
// Pack schema
// ---------------------------------------------------------------------------

export interface DataPackTopic {
  topic: DataPackTopicKey;
  title: string;
  body: string | string[];
  source: string;
  checkedAt: string; // ISO date
}

export interface DataPack {
  format: number;
  country: string;
  countryCode: string;
  version: string;
  publishedAt: string;
  minAppVersion: string;
  topics: DataPackTopic[];
}

// ---------------------------------------------------------------------------
// Manifest schema
// ---------------------------------------------------------------------------

export interface ManifestFilePart {
  part: string;
  version: string;
  hash: string;
  size: number;
}

export interface ManifestEntry {
  name: string;
  countryCode: string;
  version: string;
  size: number;
  sha256: string;
  signature: string;
  publishedAt: string;
  minAppVersion: string;
  withdrawn: boolean;
  severity: 'routine' | 'important' | 'safety';
  files: ManifestFilePart[];
}

export interface DataPackManifest {
  manifestVersion: number;
  generatedAt: string;
  packs: ManifestEntry[];
}

// ---------------------------------------------------------------------------
// Installed index (device local, in the settings collection)
// ---------------------------------------------------------------------------

export interface InstalledPackRecord {
  id: string; // 'data-pack-index'
  installedPacks: InstalledPackEntry[];
  /** Trip ID to country codes the traveler declined on that trip. */
  declines: Record<string, string[]>;
  /** Whether the traveler consents to pack downloads on mobile data. */
  allowMobileData: boolean;
}

export interface InstalledPackEntry {
  country: string;
  countryCode: string;
  version: string;
  hash: string;
  size: number;
  installedAt: string;
  manifestVersion: number;
  withdrawn: boolean;
  tripIds: string[];
}

export const DATA_PACK_INDEX_ID = 'data-pack-index';

export function emptyIndex(): InstalledPackRecord {
  return {
    id: DATA_PACK_INDEX_ID,
    installedPacks: [],
    declines: {},
    allowMobileData: false,
  };
}

// ---------------------------------------------------------------------------
// Severity ordering
// ---------------------------------------------------------------------------

const SEVERITY_RANK: Record<string, number> = { safety: 3, important: 2, routine: 1 };

export function severityAtLeast(severity: string, threshold: string): boolean {
  return (SEVERITY_RANK[severity] ?? 0) >= (SEVERITY_RANK[threshold] ?? 0);
}

// ---------------------------------------------------------------------------
// Validator
// ---------------------------------------------------------------------------

export interface ValidationResult {
  valid: boolean;
  reason: string | null;
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

function isISODate(v: unknown): boolean {
  if (typeof v !== 'string') return false;
  return /^\d{4}-\d{2}-\d{2}/.test(v);
}

export function validatePack(raw: unknown): ValidationResult {
  if (raw === null || typeof raw !== 'object') {
    return { valid: false, reason: 'Pack is not a JSON object.' };
  }
  const pack = raw as Record<string, unknown>;

  if (typeof pack.format !== 'number' || pack.format < 1) {
    return { valid: false, reason: 'Missing or invalid format version.' };
  }
  if (!isNonEmptyString(pack.country)) {
    return { valid: false, reason: 'Missing country name.' };
  }
  if (!canonicalCountry(pack.country as string)) {
    return { valid: false, reason: 'Country "' + (pack.country as string) + '" is not in the gazetteer.' };
  }
  if (!isNonEmptyString(pack.countryCode)) {
    return { valid: false, reason: 'Missing countryCode.' };
  }
  if (!isNonEmptyString(pack.version)) {
    return { valid: false, reason: 'Missing version.' };
  }
  if (!isNonEmptyString(pack.publishedAt)) {
    return { valid: false, reason: 'Missing publishedAt.' };
  }
  if (!isNonEmptyString(pack.minAppVersion)) {
    return { valid: false, reason: 'Missing minAppVersion.' };
  }
  if (!Array.isArray(pack.topics) || pack.topics.length === 0) {
    return { valid: false, reason: 'Missing or empty topics list.' };
  }

  for (let i = 0; i < (pack.topics as unknown[]).length; i++) {
    const t = (pack.topics as unknown[])[i] as Record<string, unknown>;
    if (t === null || typeof t !== 'object') {
      return { valid: false, reason: 'Topic ' + i + ' is not an object.' };
    }
    if (!isNonEmptyString(t.topic)) {
      return { valid: false, reason: 'Topic ' + i + ' has no topic key.' };
    }
    if (!TOPIC_KEY_SET.has(t.topic as string)) {
      return { valid: false, reason: 'Topic ' + i + ' has unknown key "' + (t.topic as string) + '".' };
    }
    if (!isNonEmptyString(t.title)) {
      return { valid: false, reason: 'Topic ' + i + ' ("' + (t.topic as string) + '") has no title.' };
    }
    if (typeof t.body !== 'string' && !Array.isArray(t.body)) {
      return { valid: false, reason: 'Topic ' + i + ' ("' + (t.topic as string) + '") has no body.' };
    }
    if (typeof t.body === 'string' && t.body.trim().length === 0) {
      return { valid: false, reason: 'Topic ' + i + ' ("' + (t.topic as string) + '") has an empty body.' };
    }
    if (Array.isArray(t.body) && t.body.length === 0) {
      return { valid: false, reason: 'Topic ' + i + ' ("' + (t.topic as string) + '") has an empty body list.' };
    }
    if (!isNonEmptyString(t.source)) {
      return { valid: false, reason: 'Topic ' + i + ' ("' + (t.topic as string) + '") has no source.' };
    }
    if (!isISODate(t.checkedAt)) {
      return { valid: false, reason: 'Topic ' + i + ' ("' + (t.topic as string) + '") has no checkedAt date.' };
    }
  }

  return { valid: true, reason: null };
}

export function parsePack(json: string): { pack: DataPack | null; reason: string | null } {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { pack: null, reason: 'Pack is not valid JSON.' };
  }
  const v = validatePack(raw);
  if (!v.valid) return { pack: null, reason: v.reason };
  return { pack: raw as DataPack, reason: null };
}

// ---------------------------------------------------------------------------
// Manifest validation
// ---------------------------------------------------------------------------

export function validateManifest(raw: unknown): ValidationResult {
  if (raw === null || typeof raw !== 'object') {
    return { valid: false, reason: 'Manifest is not a JSON object.' };
  }
  const m = raw as Record<string, unknown>;
  if (typeof m.manifestVersion !== 'number') {
    return { valid: false, reason: 'Missing manifestVersion.' };
  }
  if (!isNonEmptyString(m.generatedAt)) {
    return { valid: false, reason: 'Missing generatedAt.' };
  }
  if (!Array.isArray(m.packs)) {
    return { valid: false, reason: 'Missing packs list.' };
  }
  for (let i = 0; i < (m.packs as unknown[]).length; i++) {
    const e = (m.packs as unknown[])[i] as Record<string, unknown>;
    if (!isNonEmptyString(e.name)) return { valid: false, reason: 'Pack entry ' + i + ' missing name.' };
    if (!isNonEmptyString(e.countryCode)) return { valid: false, reason: 'Pack entry ' + i + ' missing countryCode.' };
    if (!isNonEmptyString(e.version)) return { valid: false, reason: 'Pack entry ' + i + ' missing version.' };
    if (typeof e.size !== 'number') return { valid: false, reason: 'Pack entry ' + i + ' missing size.' };
    if (!isNonEmptyString(e.sha256)) return { valid: false, reason: 'Pack entry ' + i + ' missing sha256.' };
    if (!isNonEmptyString(e.signature)) return { valid: false, reason: 'Pack entry ' + i + ' missing signature.' };
    if (typeof e.withdrawn !== 'boolean') return { valid: false, reason: 'Pack entry ' + i + ' missing withdrawn.' };
    if (!Array.isArray(e.files)) return { valid: false, reason: 'Pack entry ' + i + ' missing files.' };
  }
  return { valid: true, reason: null };
}

// ---------------------------------------------------------------------------
// Pure precedence: installed pack wins over bundled data
// ---------------------------------------------------------------------------

export function installedPackForCountry(
  index: InstalledPackRecord,
  country: string,
): InstalledPackEntry | null {
  return index.installedPacks.find((p) => p.country === country) ?? null;
}

export function manifestEntryForCountry(
  manifest: DataPackManifest,
  country: string,
): ManifestEntry | null {
  return manifest.packs.find((p) => p.name === country) ?? null;
}

// ---------------------------------------------------------------------------
// Update comparison
// ---------------------------------------------------------------------------

export function hasUpdate(installed: InstalledPackEntry, manifest: ManifestEntry): boolean {
  return manifest.version !== installed.version && !manifest.withdrawn;
}

export function isWithdrawn(installed: InstalledPackEntry, manifest: ManifestEntry | null): boolean {
  if (!manifest) return installed.withdrawn;
  return manifest.withdrawn;
}

// ---------------------------------------------------------------------------
// Linkage: which trips use a country's pack
// ---------------------------------------------------------------------------

export function linkTripToPack(index: InstalledPackRecord, country: string, tripId: string): void {
  const entry = index.installedPacks.find((p) => p.country === country);
  if (entry && !entry.tripIds.includes(tripId)) {
    entry.tripIds.push(tripId);
  }
}

export function unlinkTripFromPack(index: InstalledPackRecord, country: string, tripId: string): void {
  const entry = index.installedPacks.find((p) => p.country === country);
  if (entry) {
    entry.tripIds = entry.tripIds.filter((id) => id !== tripId);
  }
}

export function packStillUsed(index: InstalledPackRecord, country: string): boolean {
  const entry = index.installedPacks.find((p) => p.country === country);
  return entry ? entry.tripIds.length > 0 : false;
}

// ---------------------------------------------------------------------------
// Decline tracking
// ---------------------------------------------------------------------------

export function declineCountry(index: InstalledPackRecord, tripId: string, country: string): void {
  if (!index.declines[tripId]) index.declines[tripId] = [];
  if (!index.declines[tripId].includes(country)) {
    index.declines[tripId].push(country);
  }
}

export function isDeclined(index: InstalledPackRecord, tripId: string, country: string): boolean {
  return (index.declines[tripId] ?? []).includes(country);
}

// ---------------------------------------------------------------------------
// Country resolution from trip destinations through the gazetteer
// ---------------------------------------------------------------------------

import { countryForPlace } from '../data/gazetteer';

export interface ResolvedCountry {
  country: string;
  guess: boolean;
  transitOnly: boolean;
}

/**
 * Resolve the countries a trip visits from its destinations.
 * Each destination is looked up through the gazetteer. Unknown
 * destinations are skipped. Deduplicates by country name.
 */
export function countriesForTrip(
  destinations: readonly string[],
  opts?: { guessedDestinations?: readonly string[]; transitDestinations?: readonly string[] },
): ResolvedCountry[] {
  const guessed = new Set(opts?.guessedDestinations ?? []);
  const transit = new Set(opts?.transitDestinations ?? []);
  const seen = new Set<string>();
  const out: ResolvedCountry[] = [];
  for (const d of destinations) {
    const country = countryForPlace(d);
    if (!country || seen.has(country)) continue;
    seen.add(country);
    out.push({
      country,
      guess: guessed.has(d),
      transitOnly: transit.has(d),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Pack data state for display
// ---------------------------------------------------------------------------

export type PackDataState =
  | { kind: 'installed'; version: string }
  | { kind: 'update-available'; installedVersion: string; newVersion: string; severity: string }
  | { kind: 'withdrawn'; version: string }
  | { kind: 'not-downloaded' };

export function packStateForCountry(
  index: InstalledPackRecord,
  manifest: DataPackManifest | null,
  country: string,
): PackDataState {
  const installed = installedPackForCountry(index, country);
  const entry = manifest ? manifestEntryForCountry(manifest, country) : null;

  if (!installed) return { kind: 'not-downloaded' };

  if (entry && entry.withdrawn) {
    return { kind: 'withdrawn', version: installed.version };
  }
  if (entry && hasUpdate(installed, entry)) {
    return {
      kind: 'update-available',
      installedVersion: installed.version,
      newVersion: entry.version,
      severity: entry.severity,
    };
  }
  return { kind: 'installed', version: installed.version };
}

// ---------------------------------------------------------------------------
// Topic reading with pack precedence over bundled data
// ---------------------------------------------------------------------------

export function topicFromPack(pack: DataPack, key: DataPackTopicKey): DataPackTopic | null {
  return pack.topics.find((t) => t.topic === key) ?? null;
}

/**
 * Body text, flattened to a single string regardless of whether the
 * pack stored it as a string or a list of lines.
 */
export function topicBodyText(topic: DataPackTopic): string {
  if (Array.isArray(topic.body)) return topic.body.join('\n');
  return topic.body;
}
