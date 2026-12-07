// Energy budget: how much a day asks of the traveler, shown plainly beside the
// money budget. Pure. The score is an estimate from three things the plan
// already knows (how far you walk, how early you start, how little rest there
// is between stops) plus any stop the traveler or the AI marked high energy.
// It is a guide, never a verdict: every number is explained in words, and
// the budget moves with the traveler's pacing setting.

import { formatKm, getPrefs, type EnergyFactorKey } from './prefs';
import { haversineM } from './day-map';
import type { Item } from './types';
import type { Pacing } from './leaveby';

export type LoadLevel = 'light' | 'steady' | 'full' | 'over';

export interface LoadFactor {
  kind: 'walking' | 'early' | 'backToBack' | 'long' | 'highEnergy' | 'many';
  points: number;
  text: string;
}

export interface DayLoad {
  score: number;
  /** The estimate before the traveler's calibration. */
  rawScore: number;
  budget: number;
  /** score divided by budget. */
  ratio: number;
  level: LoadLevel;
  walkKm: number;
  /** Largest first, only the ones that count. */
  factors: LoadFactor[];
  /** Stops that count toward the load. */
  stops: number;
}

// The traveler's own calibration: every score is multiplied by this. 1 is the app's estimate.
// Module level so every surface (Today, Adjust my day, swaps) agrees without threading it through.
let energyScale = 1;
export const ENERGY_SCALE_MIN = 0.2;
export const ENERGY_SCALE_MAX = 5;
export function getEnergyScale(): number {
  return energyScale;
}
export function setEnergyScale(n: number): void {
  energyScale = Number.isFinite(n) && n > 0 ? Math.min(ENERGY_SCALE_MAX, Math.max(ENERGY_SCALE_MIN, n)) : 1;
}
/** The scale that would make `rawScore` read as `felt`, or null when the day has no score to scale. */
export function scaleFor(rawScore: number, felt: number): number | null {
  if (!(rawScore > 0) || !Number.isFinite(felt) || felt < 0) return null;
  return Math.min(ENERGY_SCALE_MAX, Math.max(ENERGY_SCALE_MIN, felt / rawScore));
}

export const LOAD_BUDGET: Record<Pacing, number> = { plenty: 85, balanced: 100, tight: 115 };
/** Straight line to street path: a walk is longer than the crow flies. */
const DETOUR = 1.3;
const UNKNOWN_LEG_M = 400;
const POINTS_PER_KM = 7;

export const LEVEL_LABEL: Record<LoadLevel, string> = {
  light: 'Light',
  steady: 'Steady',
  full: 'Full',
  over: 'Heavy',
};

export const LEVEL_HELP: Record<LoadLevel, string> = {
  light: 'Plenty of room to rest.',
  steady: 'A comfortable day.',
  full: 'About as much as you set out to take on.',
  over: 'More than you set out to take on.',
};

function isActivity(i: Item): boolean {
  if (i.status !== 'planned') return false;
  if (i.kind === 'booking') return i.booking?.subtype === 'tour';
  return i.startMin !== null || i.kind === 'anchor';
}

function isPlaced(i: Item): boolean {
  return i.status === 'planned' && (i.kind !== 'bench' || i.startMin !== null) && !(i.kind === 'booking' && i.booking?.subtype === 'flight');
}

function endOf(i: Item): number {
  return i.endMin ?? (i.startMin as number) + (i.durationMin ?? 60);
}

export interface LoadOptions {
  pacing?: Pacing;
  /** Routed walking metres between two stops, when a router knows them. */
  legMeters?: (a: Item, b: Item) => number | null;
}

export function levelFor(ratio: number): LoadLevel {
  return ratio < 0.6 ? 'light' : ratio < 0.85 ? 'steady' : ratio <= 1 ? 'full' : 'over';
}

export function dayLoad(items: readonly Item[], opts: LoadOptions = {}): DayLoad {
  const budget = LOAD_BUDGET[opts.pacing ?? 'balanced'];
  const placed = items
    .filter((i) => isPlaced(i) && i.startMin !== null)
    .sort((a, b) => (a.startMin as number) - (b.startMin as number));
  const acts = placed.filter(isActivity);
  const factors: LoadFactor[] = [];

  // Walking: between consecutive placed stops.
  let meters = 0;
  for (let k = 1; k < placed.length; k++) {
    const a = placed[k - 1];
    const b = placed[k];
    const routed = opts.legMeters?.(a, b);
    if (routed != null && Number.isFinite(routed)) meters += routed;
    else if (a.coords && b.coords) meters += haversineM(a.coords, b.coords) * DETOUR;
    else meters += UNKNOWN_LEG_M;
  }
  const walkKm = Math.round((meters / 1000) * 10) / 10;
  const wt = getPrefs().energyWeights;
  const w = (k: EnergyFactorKey, pts: number): number => Math.round(pts * wt[k]);
  const walkPts = w('walking', Math.round(walkKm * POINTS_PER_KM));
  if (walkPts > 0) factors.push({ kind: 'walking', points: walkPts, text: 'About ' + formatKm(walkKm) + ' of walking between stops.' });

  // An early start.
  const first = acts[0] ?? placed[0];
  const wake = getPrefs().wakeMin;
  if (first && (first.startMin as number) < wake) {
    const pts = w('early', Math.min(20, Math.round((((wake - (first.startMin as number)) / 30) * 4))));
    if (pts > 0) factors.push({ kind: 'early', points: pts, text: 'An early start.' });
  }

  // Back to back: little or no rest between stops.
  let tight = 0;
  let pts = 0;
  for (let k = 1; k < acts.length; k++) {
    const gap = (acts[k].startMin as number) - endOf(acts[k - 1]);
    if (gap < 15) {
      tight++;
      pts += 6;
    } else if (gap < 30) {
      tight++;
      pts += 3;
    }
  }
  pts = w('backToBack', Math.min(30, pts));
  if (pts > 0) factors.push({ kind: 'backToBack', points: pts, text: tight + (tight === 1 ? ' stop follows' : ' stops follow') + ' the one before with under half an hour of rest.' });

  // A long day, and a late finish.
  if (acts.length) {
    const lastEnd = Math.max(...acts.map(endOf));
    const span = lastEnd - (acts[0].startMin as number);
    const extraHours = Math.max(0, span / 60 - 10);
    const late = lastEnd > getPrefs().windDownMin ? 5 : 0;
    const p = w('long', Math.round(extraHours * 3) + late);
    if (p > 0) factors.push({ kind: 'long', points: p, text: 'A long day' + (late ? ', finishing late.' : '.') });
  }

  const high = acts.filter((i) => i.conditions?.energy === 'high').length;
  if (high > 0) factors.push({ kind: 'highEnergy', points: w('highEnergy', high * 8), text: high + (high === 1 ? ' stop is' : ' stops are') + ' marked high energy.' });
  const many = Math.max(0, acts.length - 6);
  if (many > 0) factors.push({ kind: 'many', points: w('many', many * 2), text: acts.length + ' stops in one day.' });

  const rawScore = factors.reduce((n, f) => n + f.points, 0);
  const score = Math.round(rawScore * energyScale);
  const ratio = score / budget;
  return {
    score,
    rawScore,
    budget,
    ratio,
    level: levelFor(ratio),
    walkKm,
    factors: factors.filter((f) => f.points > 0).sort((a, b) => b.points - a.points),
    stops: acts.length,
  };
}

/** What adding a stop would do to the day, or null when it stays within budget. */
export function warnBeforeAdding(
  before: readonly Item[],
  added: Item,
  opts: LoadOptions = {},
): { before: DayLoad; after: DayLoad; message: string } | null {
  const b = dayLoad(before, opts);
  const a = dayLoad([...before, added], opts);
  if (a.level !== 'over' || a.score <= b.score) return null;
  return {
    before: b,
    after: a,
    message:
      b.level === 'over'
        ? 'This day is already heavy (' + b.score + ' of ' + b.budget + '). Adding this makes it ' + a.score + '.'
        : 'Adding this takes the day from ' + b.score + ' to ' + a.score + ' of ' + b.budget + ', which is heavy.',
  };
}

/** The one line shown beside the money budget. */
export function loadLine(l: DayLoad): string {
  return 'Energy ' + l.score + ' of ' + l.budget + ': ' + LEVEL_LABEL[l.level].toLowerCase() + '.';
}
