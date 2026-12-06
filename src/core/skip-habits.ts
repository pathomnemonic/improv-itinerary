// Skip habits: what the traveler tends to let go of, learned only from their
// own choices on this device. Adjust my day records the titles it skipped and
// the titles they finished; a stop whose words have been skipped far more often
// than finished goes a little earlier in the skip order, among stops that are
// otherwise equal (never past what is fixed, must do, or the traveler's own cut
// order). Words only: no category data, nothing leaves the device, and the
// whole record can be cleared.

export interface SkipHabits {
  skipped: Record<string, number>;
  kept: Record<string, number>;
}

export const EMPTY_HABITS: SkipHabits = { skipped: {}, kept: {} };
const MIN_EVIDENCE = 3;
const MAX_WORDS = 400;

const STOP = new Set(
  'with from that this near the and for your visit walk tour stop trip into over after before around lunch dinner breakfast hotel check'.split(' '),
);

export function titleWords(title: string): string[] {
  const words = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 4 && !STOP.has(w));
  return [...new Set(words)];
}

function bump(map: Record<string, number>, words: string[]): Record<string, number> {
  const next = { ...map };
  for (const w of words) next[w] = (next[w] ?? 0) + 1;
  const keys = Object.keys(next);
  if (keys.length > MAX_WORDS) {
    // Keep the most evidenced words.
    keys.sort((a, b) => next[b] - next[a]);
    for (const k of keys.slice(MAX_WORDS)) delete next[k];
  }
  return next;
}

export function recordSkips(h: SkipHabits, titles: string[]): SkipHabits {
  let skipped = h.skipped;
  for (const t of titles) skipped = bump(skipped, titleWords(t));
  return { skipped, kept: h.kept };
}

export function recordKept(h: SkipHabits, titles: string[]): SkipHabits {
  let kept = h.kept;
  for (const t of titles) kept = bump(kept, titleWords(t));
  return { skipped: h.skipped, kept };
}

/** Positive: this kind of stop tends to be skipped. Negative: tends to be
 *  kept. Zero until there is real evidence (at least three times in all). */
export function habitScore(h: SkipHabits, title: string): number {
  let best = 0;
  for (const w of titleWords(title)) {
    const s = h.skipped[w] ?? 0;
    const k = h.kept[w] ?? 0;
    if (s + k < MIN_EVIDENCE) continue;
    const score = (s - k) / (s + k);
    if (Math.abs(score) > Math.abs(best)) best = score;
  }
  return best;
}

/** One plain line for Settings, or null when nothing has been learned. */
export function habitsSummary(h: SkipHabits): string | null {
  const words = Object.keys(h.skipped)
    .filter((w) => (h.skipped[w] ?? 0) + (h.kept[w] ?? 0) >= MIN_EVIDENCE && habitScore(h, w) >= 0.5)
    .sort((a, b) => h.skipped[b] - h.skipped[a])
    .slice(0, 4);
  return words.length ? 'You usually let go of: ' + words.join(', ') + '.' : null;
}

export function parseHabits(raw: string | null): SkipHabits {
  try {
    const v = raw ? (JSON.parse(raw) as Partial<SkipHabits>) : null;
    const clean = (o: unknown): Record<string, number> => {
      const out: Record<string, number> = {};
      if (o && typeof o === 'object') {
        for (const [k, n] of Object.entries(o as Record<string, unknown>)) {
          if (typeof n === 'number' && Number.isFinite(n) && n > 0) out[k] = Math.floor(n);
        }
      }
      return out;
    };
    return { skipped: clean(v?.skipped), kept: clean(v?.kept) };
  } catch {
    return { skipped: {}, kept: {} };
  }
}
