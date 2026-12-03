// Swappable UI variants (owner direction, Nov 28, 2026): each
// component area of the Today surface renders through a variant id,
// so a design can be turned on or off without new code. This module
// is the registry and the resolution rule; components read their
// active id from here and branch on it. Registering a second
// implementation under a new id never touches the first: the new
// component calls registerVariant for its area and id, and the id
// becomes selectable.
//
// Resolution order: a ?variant=area:id URL parameter wins (previews),
// then a device local setting, then the area's default. An id only
// resolves when it is registered for that area; anything else falls
// through to the next source, so a stale setting or a typo in a
// preview link can never blank a component.

export type VariantArea =
  | 'walker'
  | 'fork'
  | 'gapClouds'
  | 'daySkin'
  | 'stamps'
  | 'nextCard';

export const VARIANT_AREAS: readonly VariantArea[] = [
  'walker',
  'fork',
  'gapClouds',
  'daySkin',
  'stamps',
  'nextCard',
];

// The settled design (Nov 28, 2026) is the default in every area.
const DEFAULTS: Record<VariantArea, string> = {
  walker: 'gaited',
  fork: 'ribbon',
  gapClouds: 'thought',
  daySkin: 'darkTeal',
  stamps: 'passport',
  nextCard: 'standard',
};

const REGISTRY: Record<VariantArea, Set<string>> = {
  walker: new Set([DEFAULTS.walker]),
  fork: new Set([DEFAULTS.fork]),
  gapClouds: new Set([DEFAULTS.gapClouds]),
  daySkin: new Set([DEFAULTS.daySkin]),
  stamps: new Set([DEFAULTS.stamps]),
  nextCard: new Set([DEFAULTS.nextCard]),
};

export function defaultVariant(area: VariantArea): string {
  return DEFAULTS[area];
}

export function registerVariant(area: VariantArea, id: string): void {
  REGISTRY[area].add(id);
}

export function registeredVariants(area: VariantArea): readonly string[] {
  return [...REGISTRY[area]];
}

export function isRegistered(area: VariantArea, id: string): boolean {
  return REGISTRY[area].has(id);
}

const STORAGE_KEY = 'improv-itinerary.variants';

export interface VariantSources {
  /** A query string, with or without the leading '?'. */
  search?: string;
  /** The device local settings, area to variant id. */
  stored?: Partial<Record<VariantArea, string>>;
}

function urlOverrides(search: string): Map<VariantArea, string> {
  const out = new Map<VariantArea, string>();
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const raw: string[] = [];
  for (const value of params.getAll('variant')) raw.push(...value.split(','));
  for (const pair of raw) {
    const idx = pair.indexOf(':');
    if (idx <= 0) continue;
    const area = pair.slice(0, idx).trim();
    const id = pair.slice(idx + 1).trim();
    if ((VARIANT_AREAS as readonly string[]).includes(area) && id !== '') {
      out.set(area as VariantArea, id);
    }
  }
  return out;
}

function storedSettings(): Partial<Record<VariantArea, string>> {
  try {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    if (!store) return {};
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Partial<Record<VariantArea, string>> = {};
    for (const area of VARIANT_AREAS) {
      const value = parsed[area];
      if (typeof value === 'string' && value !== '') out[area] = value;
    }
    return out;
  } catch {
    return {};
  }
}

// The device local setting write path: the settings surface (follow
// on work) calls this; null clears the area back to its default.
export function setStoredVariant(area: VariantArea, id: string | null): void {
  try {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    if (!store) return;
    const current = storedSettings();
    if (id === null) delete current[area];
    else current[area] = id;
    store.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // A device that refuses storage simply keeps the defaults.
  }
}

export function resolveVariant(area: VariantArea, sources?: VariantSources): string {
  const search =
    sources?.search ??
    (typeof globalThis !== 'undefined'
      ? ((globalThis as { location?: Location }).location?.search ?? '')
      : '');
  const fromUrl = urlOverrides(search).get(area);
  if (fromUrl !== undefined && isRegistered(area, fromUrl)) return fromUrl;
  const stored = sources?.stored ?? storedSettings();
  const fromStore = stored[area];
  if (fromStore !== undefined && isRegistered(area, fromStore)) return fromStore;
  return DEFAULTS[area];
}
