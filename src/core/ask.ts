// "Ask the app": plain questions answered by rules over the trip's own
// data, with no model. It understands a short list of the questions a
// traveler actually types ("where is my hotel", "what is tomorrow",
// "when is my flight"). Anything else returns null and ordinary search
// takes over.

import { searchTrip, type SearchIndex } from './search';

export interface AskAnswer {
  title: string;
  lines: readonly string[];
  dayId: string | null;
}

function friendly(key: string): string {
  const d = new Date(key + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) return key;
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function nextKey(key: string): string {
  const d = new Date(key + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function dayAnswer(index: SearchIndex, dateKey: string, label: string): AskAnswer | null {
  const day = index.days.find((d) => d.date === dateKey);
  if (!day) return { title: label, lines: ['Nothing is planned for ' + friendly(dateKey) + '.'], dayId: null };
  const lines = index.entries
    .filter((e) => e.dayId === day.id && e.kind !== 'check' && e.kind !== 'bench' && e.status !== 'dropped')
    .map((e) => e.title);
  return {
    title: label,
    lines: lines.length ? lines : ['Nothing is planned yet. The day is open.'],
    dayId: day.id,
  };
}

const TOPICS: readonly { test: RegExp; label: string; terms: readonly string[] }[] = [
  { test: /\b(hotel|accommodation|staying|where.*sleep|check ?in)\b/, label: 'Your stay', terms: ['hotel', 'stay', 'check-in', 'hostel', 'apartment'] },
  { test: /\b(flight|plane|fly|boarding)\b/, label: 'Your flight', terms: ['flight'] },
  { test: /\b(train|rail)\b/, label: 'Your train', terms: ['train'] },
];

/** `todayKey` is the traveler's local date (YYYY-MM-DD). */
export function askTrip(index: SearchIndex, rawQuery: string, todayKey: string): AskAnswer | null {
  const q = rawQuery.toLowerCase().replace(/[?!.']/g, ' ').replace(/\s+/g, ' ').trim();
  if (q.length < 4) return null;
  if (/\b(what|whats|what s)\b.*\btomorrow\b|^tomorrow$/.test(q)) return dayAnswer(index, nextKey(todayKey), 'Tomorrow');
  if (/\b(what|whats|what s)\b.*\btoday\b|\bnext stop\b|^today$/.test(q)) return dayAnswer(index, todayKey, 'Today');
  for (const topic of TOPICS) {
    if (!topic.test.test(q) || !/\b(where|when|what|my|which)\b/.test(q)) continue;
    for (const term of topic.terms) {
      const groups = searchTrip(index, term).filter((g) => g.dayId !== null);
      const hits = groups.flatMap((g) =>
        g.results
          .filter((r) => r.kind !== 'check')
          .map((r) => ({ r, date: g.date, dayId: g.dayId })),
      );
      if (hits.length === 0) continue;
      return {
        title: topic.label,
        lines: hits.slice(0, 3).map((h) => h.r.title + (h.date ? ' · ' + friendly(h.date) : '')),
        dayId: hits[0].dayId,
      };
    }
    return { title: topic.label, lines: ['Nothing like that is in the trip yet.'], dayId: null };
  }
  return null;
}
