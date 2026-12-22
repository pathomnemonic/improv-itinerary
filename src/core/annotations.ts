// Marks the traveler places over a stop, a ticket or a day: handwriting, stickers,
// stamps, tape. Pure rules only: building, clamping and checking a mark, and the
// small set of sticker keys. Marks sync with the trip and never reach a share view.
import type { Annotation, AnnotationKind } from './types';

export const STICKER_KEYS = ['star', 'heart', 'pin', 'sun', 'cloud', 'coffee', 'fork', 'camera', 'camel', 'check'] as const;
export const STAMP_KEYS = ['visited', 'loved', 'skip', 'booked'] as const;
export const TAPE_KEYS = ['paper', 'stripe', 'dots'] as const;
export const TONES = ['ink', 'accent', 'muted'] as const;
export const MAX_INK_POINTS = 400;
export const MAX_MARKS_PER_SUBJECT = 60;

const KEYS: Record<Exclude<AnnotationKind, 'ink'>, readonly string[]> = {
  sticker: STICKER_KEYS,
  stamp: STAMP_KEYS,
  tape: TAPE_KEYS,
};

const clamp01 = (n: number): number => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);
const round3 = (n: number): number => Math.round(n * 1000) / 1000;

/** Thin a drawn path to at most MAX_INK_POINTS points, keeping the ends. Input is flat x,y. */
export function simplifyInk(flat: number[]): number[] {
  const pts: number[][] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) pts.push([clamp01(flat[i]), clamp01(flat[i + 1])]);
  const step = pts.length > MAX_INK_POINTS ? (pts.length - 1) / (MAX_INK_POINTS - 1) : 1;
  const out: number[] = [];
  for (let k = 0; k < Math.min(pts.length, MAX_INK_POINTS); k++) {
    const p = pts[Math.round(k * step)];
    out.push(round3(p[0]), round3(p[1]));
  }
  return out;
}

export interface NewMark {
  tripId: string;
  subjectKind: Annotation['subjectKind'];
  subjectId: string;
  kind: AnnotationKind;
  x: number;
  y: number;
  rotation?: number;
  ink?: number[];
  key?: string;
  tone?: string;
  createdBy: string;
  now: string;
  id: string;
}

/** A well formed mark, or null when it cannot be one (no points, unknown key). */
export function makeMark(m: NewMark): Annotation | null {
  if (!m.id || !m.tripId || !m.subjectId) return null;
  const rotation = Math.max(-180, Math.min(180, Number.isFinite(m.rotation ?? 0) ? (m.rotation ?? 0) : 0));
  const base = {
    id: m.id,
    tripId: m.tripId,
    subjectKind: m.subjectKind,
    subjectId: m.subjectId,
    kind: m.kind,
    x: round3(clamp01(m.x)),
    y: round3(clamp01(m.y)),
    rotation: Math.round(rotation),
    createdBy: m.createdBy,
    createdAtISO: m.now,
  };
  const tone = (TONES as readonly string[]).includes(m.tone ?? '') ? m.tone : undefined;
  if (m.kind === 'ink') {
    const ink = simplifyInk(m.ink ?? []);
    if (ink.length < 4) return null;
    return tone ? { ...base, ink, tone } : { ...base, ink };
  }
  if (!m.key || !KEYS[m.kind].includes(m.key)) return null;
  return { ...base, key: m.key };
}

/** Marks for one subject, oldest first, so later marks sit on top. */
export function marksFor(all: Annotation[], subjectKind: Annotation['subjectKind'], subjectId: string): Annotation[] {
  return all
    .filter((a) => a.subjectKind === subjectKind && a.subjectId === subjectId)
    .sort((a, b) => a.createdAtISO.localeCompare(b.createdAtISO) || a.id.localeCompare(b.id));
}

export function canAddMark(all: Annotation[], subjectKind: Annotation['subjectKind'], subjectId: string): boolean {
  return marksFor(all, subjectKind, subjectId).length < MAX_MARKS_PER_SUBJECT;
}

/** Plain words for a screen reader. */
export function markLabel(a: Annotation): string {
  if (a.kind === 'ink') return 'Handwriting';
  return (a.kind === 'tape' ? 'Tape, ' : a.kind === 'stamp' ? 'Stamp, ' : 'Sticker, ') + (a.key ?? '');
}
