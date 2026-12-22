// One glance card for every surface: the lock screen widget, the Live Activity,
// the watch, and the top of Today all say the same thing in the same words.
// This is the model; each surface draws it at its own size (docs/glance-card.md).
// Pure: no clock, no storage. The caller says what time it is.
import type { Glance } from './glance';

export type GlanceTone = 'next' | 'now' | 'leave' | 'done' | 'idle';

export interface GlanceCard {
  tone: GlanceTone;
  /** Quiet line above the headline: trip and day. */
  kicker: string;
  /** The block, or the plain state ("Nothing left today"). */
  headline: string;
  /** The big number and its unit: "40" "min". Null when nothing counts. */
  count: { value: number; unit: 'min' | 'h'; verb: 'to go' | 'left' | 'to leave' } | null;
  /** The one line under it: the start time, or what comes then. */
  detail: string;
  /** Ring fill 0..1 (draining for now, filling toward the next start). Null with no count. */
  progress: number | null;
  /** The shortest honest wording, for a one line lock screen or complication. */
  oneLine: string;
}

export interface GlanceCardOptions {
  /** Minutes after local midnight right now. */
  nowMin: number;
  /** Minutes to leave for the next block, when the caller knows. */
  leaveInMin?: number | null;
}

function span(min: number): { value: number; unit: 'min' | 'h' } {
  const m = Math.max(0, Math.round(min));
  return m >= 120 ? { value: Math.floor(m / 60), unit: 'h' } : { value: m, unit: 'min' };
}

export function glanceCardFor(glance: Glance | null, opts: GlanceCardOptions): GlanceCard {
  if (!glance) {
    return { tone: 'idle', kicker: '', headline: 'No trip today', count: null, detail: 'Open Improv Itinerary to plan one', progress: null, oneLine: 'No trip today' };
  }
  const kicker = glance.tripTitle + ' · ' + glance.dayLabel;
  if (glance.state !== 'today') {
    const line = glance.statusLine || glance.dayLabel;
    return { tone: 'idle', kicker: glance.tripTitle, headline: line, count: null, detail: '', progress: null, oneLine: line };
  }
  const { currentBlock: cur, nextBlock: next } = glance;
  if (cur && cur.endMin !== null) {
    const left = Math.max(0, cur.endMin - opts.nowMin);
    const total = Math.max(1, cur.endMin - cur.startMin);
    return {
      tone: 'now', kicker, headline: cur.title,
      count: { ...span(left), verb: 'left' },
      detail: next ? 'Then ' + next.title + ' at ' + next.timeLabel : '',
      progress: Math.min(1, left / total),
      oneLine: cur.title + ' · ' + (left >= 120 ? Math.floor(left / 60) + ' h' : left + ' min') + ' left',
    };
  }
  if (cur) {
    return { tone: 'now', kicker, headline: cur.title, count: null, detail: next ? 'Then ' + next.title + ' at ' + next.timeLabel : '', progress: null, oneLine: 'Now: ' + cur.title };
  }
  if (next) {
    const toStart = Math.max(0, next.startMin - opts.nowMin);
    const leave = opts.leaveInMin ?? null;
    if (leave !== null && leave <= 0) {
      return { tone: 'leave', kicker, headline: 'Time to leave', count: null, detail: next.title + ' at ' + next.timeLabel, progress: null, oneLine: 'Time to leave for ' + next.title };
    }
    const c = span(leave !== null ? leave : toStart);
    const verb = leave !== null ? 'to leave' : 'to go';
    return {
      tone: 'next', kicker, headline: next.title,
      count: { ...c, verb },
      detail: next.timeLabel,
      progress: Math.max(0, Math.min(1, 1 - toStart / 180)),
      oneLine: next.title + ' · in ' + (c.unit === 'h' ? c.value + ' h' : c.value + ' min'),
    };
  }
  return { tone: 'done', kicker, headline: 'Nothing left today', count: null, detail: '', progress: 1, oneLine: 'Nothing left today' };
}
