// Tuning: the traveler's own settings for how the app speaks and scores. Every one is device local,
// has an honest default that reproduces the app's original behaviour exactly, and can be reset. Held
// in one module level object (like the energy scale) so every surface, pure core code included, reads
// the same value without it being threaded through. Nothing here ever syncs or enters a share.

import { normalizeSoundMode, type SoundMode } from './sound-language';
import { normalizeMapArt, type MapArt } from './map-art';
export type TimeFormat = '12' | '24';
export type DistanceUnit = 'km' | 'mi';
export type TempUnit = 'c' | 'f';
export type WalkPace = 'slow' | 'average' | 'fast';
/** full: confetti and the backpacker. quiet: the cards, no confetti. off: none of it. */
export type TextSize = 'standard' | 'large' | 'larger' | 'largest';
export type Contrast = 'standard' | 'high';
export type MotionPref = 'system' | 'calm';
export type Surfaces = 'paper' | 'plain';
export type Targets = 'standard' | 'large';
export type Density = 'comfortable' | 'standard' | 'compact';
export type Celebrations = 'full' | 'quiet' | 'off';
/** Ideas under each itinerary day: auto folds them on long trips, open or folded forces it. */
export type BenchFold = 'auto' | 'open' | 'folded';
/** A trip this many days or longer folds its Ideas by default. */
export const LONG_TRIP_DAYS = 8;

export type InterestKey = 'food' | 'culture' | 'outdoors' | 'nightlife' | 'shopping' | 'quiet';
export const INTEREST_KEYS: readonly InterestKey[] = ['food', 'culture', 'outdoors', 'nightlife', 'shopping', 'quiet'];

export type EnergyFactorKey = 'walking' | 'early' | 'backToBack' | 'long' | 'highEnergy' | 'many';

export interface Prefs {
  timeFormat: TimeFormat;
  distanceUnit: DistanceUnit;
  tempUnit: TempUnit;
  walkPace: WalkPace;
  /** How the map is drawn: the standard look, a sketch, a watercolor or a blueprint. Device local. */
  mapArt: MapArt;
  /** Buzz the phone for turns while following a walking route. Device local. */
  turnHaptics: boolean;
  /** Soft chimes that mirror the haptic words. Off unless chosen. Device local. */
  sounds: SoundMode;
  celebrations: Celebrations;
  /** Minutes after midnight the traveler usually gets going; earlier starts cost extra energy. */
  wakeMin: number;
  /** Minutes after midnight the traveler usually winds down; later finishes cost extra energy. */
  windDownMin: number;
  /** When lunch and dinner usually start, in minutes after midnight. Each is a window of about two hours. */
  lunchMin: number;
  dinnerMin: number;
  /** Per factor multiplier on energy points, 0 (ignore it) to 3 (it hits me hard). 1 is the estimate. */
  energyWeights: Record<EnergyFactorKey, number>;
  /** How much each kind of idea appeals, 0 (not for me) to 2 (more of this). 1 leaves the ranking alone. */
  interestWeights: Record<InterestKey, number>;
  showEnergy: boolean;
  showGreeting: boolean;
  /** Send a stripped copy of a day (times and places only) to the cloud helper for AI replans. */
  cloudReplan: boolean;
  /** How much air the screens give: roomy, as designed, or tighter. */
  density: Density;
  /** The app's own text size, for a traveler who wants it bigger than the phone gives. */
  textSize: TextSize;
  /** Stronger text and borders than the designed palette. */
  contrast: Contrast;
  /** Follow the phone's reduce motion setting, or keep the app calm whatever the phone says. */
  motion: MotionPref;
  /** Paper grain, creases, tear lines and cut corners, or plain flat surfaces. */
  surfaces: Surfaces;
  /** Touch targets at the designed size, or larger. */
  targets: Targets;
  /** One switch for a calmer app: no greeting, seasonal or phrase lines, tips, Energy, or celebrations. */
  quiet: boolean;
  benchFold: BenchFold;
}

export const DEFAULT_PREFS: Prefs = {
  timeFormat: '12',
  distanceUnit: 'km',
  tempUnit: 'c',
  walkPace: 'average',
  mapArt: 'standard',
  turnHaptics: true,
  sounds: 'off',
  celebrations: 'full',
  wakeMin: 8 * 60,
  windDownMin: 22 * 60,
  lunchMin: 12 * 60 + 30,
  dinnerMin: 19 * 60,
  energyWeights: { walking: 1, early: 1, backToBack: 1, long: 1, highEnergy: 1, many: 1 },
  interestWeights: { food: 1, culture: 1, outdoors: 1, nightlife: 1, shopping: 1, quiet: 1 },
  showEnergy: true,
  showGreeting: true,
  cloudReplan: true,
  density: 'standard',
  textSize: 'standard',
  contrast: 'standard',
  motion: 'system',
  surfaces: 'paper',
  targets: 'standard',
  quiet: false,
  benchFold: 'auto',
};

const KEY = 'improv-itinerary.prefs';
let current: Prefs = clonePrefs(DEFAULT_PREFS);

function clonePrefs(p: Prefs): Prefs {
  return { ...p, energyWeights: { ...p.energyWeights }, interestWeights: { ...p.interestWeights } };
}

export function getPrefs(): Readonly<Prefs> {
  return current;
}

const clamp = (n: unknown, lo: number, hi: number, fallback: number): number =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
const oneOf = <T extends string>(v: unknown, all: readonly T[], fallback: T): T =>
  typeof v === 'string' && (all as readonly string[]).includes(v) ? (v as T) : fallback;

/** Read any stored shape defensively: unknown or broken fields fall back to the default. */
export function normalizePrefs(raw: unknown): Prefs {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const w = (typeof r.energyWeights === 'object' && r.energyWeights !== null ? r.energyWeights : {}) as Record<string, unknown>;
  const iw = (typeof r.interestWeights === 'object' && r.interestWeights !== null ? r.interestWeights : {}) as Record<string, unknown>;
  const d = DEFAULT_PREFS;
  return {
    timeFormat: oneOf(r.timeFormat, ['12', '24'], d.timeFormat),
    distanceUnit: oneOf(r.distanceUnit, ['km', 'mi'], d.distanceUnit),
    tempUnit: oneOf(r.tempUnit, ['c', 'f'], d.tempUnit),
    walkPace: oneOf(r.walkPace, ['slow', 'average', 'fast'], d.walkPace),
    mapArt: normalizeMapArt(r.mapArt),
    sounds: normalizeSoundMode(r.sounds),
    turnHaptics: typeof r.turnHaptics === 'boolean' ? r.turnHaptics : d.turnHaptics,
    celebrations: oneOf(r.celebrations, ['full', 'quiet', 'off'], d.celebrations),
    wakeMin: clamp(r.wakeMin, 4 * 60, 12 * 60, d.wakeMin),
    windDownMin: clamp(r.windDownMin, 18 * 60, 26 * 60, d.windDownMin),
    lunchMin: clamp(r.lunchMin, 10 * 60, 16 * 60, d.lunchMin),
    dinnerMin: clamp(r.dinnerMin, 17 * 60, 22 * 60, d.dinnerMin),
    energyWeights: {
      walking: clamp(w.walking, 0, 3, 1),
      early: clamp(w.early, 0, 3, 1),
      backToBack: clamp(w.backToBack, 0, 3, 1),
      long: clamp(w.long, 0, 3, 1),
      highEnergy: clamp(w.highEnergy, 0, 3, 1),
      many: clamp(w.many, 0, 3, 1),
    },
    interestWeights: {
      food: clamp(iw.food, 0, 2, 1),
      culture: clamp(iw.culture, 0, 2, 1),
      outdoors: clamp(iw.outdoors, 0, 2, 1),
      nightlife: clamp(iw.nightlife, 0, 2, 1),
      shopping: clamp(iw.shopping, 0, 2, 1),
      quiet: clamp(iw.quiet, 0, 2, 1),
    },
    showEnergy: typeof r.showEnergy === 'boolean' ? r.showEnergy : d.showEnergy,
    showGreeting: typeof r.showGreeting === 'boolean' ? r.showGreeting : d.showGreeting,
    cloudReplan: typeof r.cloudReplan === 'boolean' ? r.cloudReplan : d.cloudReplan,
    density: oneOf(r.density, ['comfortable', 'standard', 'compact'], d.density),
    textSize: oneOf(r.textSize, ['standard', 'large', 'larger', 'largest'], d.textSize),
    contrast: oneOf(r.contrast, ['standard', 'high'], d.contrast),
    motion: oneOf(r.motion, ['system', 'calm'], d.motion),
    surfaces: oneOf(r.surfaces, ['paper', 'plain'], d.surfaces),
    targets: oneOf(r.targets, ['standard', 'large'], d.targets),
    quiet: typeof r.quiet === 'boolean' ? r.quiet : d.quiet,
    benchFold: oneOf(r.benchFold, ['auto', 'open', 'folded'], d.benchFold),
  };
}

function persist(): void {
  try {
    (globalThis as { localStorage?: Storage }).localStorage?.setItem(KEY, JSON.stringify(current));
  } catch {
    // Kept for this session only.
  }
}

export function loadPrefs(): void {
  try {
    const raw = (globalThis as { localStorage?: Storage }).localStorage?.getItem(KEY);
    current = raw ? normalizePrefs(JSON.parse(raw)) : clonePrefs(DEFAULT_PREFS);
  } catch {
    current = clonePrefs(DEFAULT_PREFS);
  }
}

export function setPrefs(patch: Partial<Prefs>): void {
  current = normalizePrefs({ ...current, ...patch, energyWeights: { ...current.energyWeights, ...(patch.energyWeights ?? {}) }, interestWeights: { ...current.interestWeights, ...(patch.interestWeights ?? {}) } });
  persist();
}

export function resetPrefs(): void {
  current = clonePrefs(DEFAULT_PREFS);
  persist();
}

/** For tests: set without touching storage. */
export function setPrefsForTest(patch: Partial<Prefs>): void {
  current = normalizePrefs({ ...current, ...patch });
}

export const WALK_SPEED_MPS: Record<WalkPace, number> = { slow: 1.1, average: 1.33, fast: 1.6 };
export function walkSpeedMps(): number {
  return WALK_SPEED_MPS[current.walkPace];
}

const M_PER_MI = 1609.344;
const FT_PER_M = 3.28084;

/** A distance in metres in the traveler's unit: "300 m", "1.3 km", "900 ft", "0.8 mi". */
export function formatDistance(m: number): string {
  if (current.distanceUnit === 'mi') {
    if (m < 0.1 * M_PER_MI) return Math.round((m * FT_PER_M) / 10) * 10 + ' ft';
    return (m / M_PER_MI).toFixed(1) + ' mi';
  }
  if (m < 1000) return Math.round(m) + ' m';
  return (m / 1000).toFixed(1) + ' km';
}

/** Kilometres as a bare number plus unit ("2.4 km" or "1.5 mi"), for sums such as a day's walking. */
export function formatKm(km: number): string {
  return current.distanceUnit === 'mi' ? Math.round((km / 1.609344) * 10) / 10 + ' mi' : km + ' km';
}

export function formatTemp(celsius: number): string {
  return current.tempUnit === 'f' ? Math.round((celsius * 9) / 5 + 32) + '°' : Math.round(celsius) + '°';
}

/** Whether a trip of this many days shows each day's Ideas folded. */
export function benchFolded(dayCount: number, fold: BenchFold = current.benchFold): boolean {
  return fold === 'folded' || (fold === 'auto' && dayCount >= LONG_TRIP_DAYS);
}
