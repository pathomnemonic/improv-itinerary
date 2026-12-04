// Applies a weather swap proposal (core/weather-swap.ts) through
// the repo, and undoes one. The field treatment mirrors the Today
// view's own actions in ui/app.ts exactly: the outdoor item demotes
// the way the 'item-demote' action demotes (bench kind, its slot
// becomes its duration, clock times cleared, conditions defaulted),
// and the alternative promotes the way 'promote-confirm' promotes
// (anchor kind, seated at the slot the outdoor item held for its
// own duration). The event log is append only: undo adds 'restored'
// events rather than erasing the swap's events.

import type { Repo } from './repo';
import type { Item } from '../core/types';
import { DEFAULT_BENCH_DURATION_MIN } from '../core/bench';
import type { WeatherSwapProposal } from '../core/weather-swap';

export interface WeatherSwapUndo {
  dayId: string;
  tripId: string;
  /** The outdoor item's full record before the swap. */
  outdoorBefore: Item;
  /** The alternative item's full record before the swap. */
  alternativeBefore: Item;
  /** The outdoor item's full record as the swap left it. Undo
   * restores the before record only while the item still matches
   * this; an item edited since the swap is skipped, never clobbered,
   * and a deleted item is never resurrected. Optional so undo
   * records written before this field existed still restore (the
   * deletion guard applies to them too). */
  outdoorAfter?: Item;
  /** The alternative item's full record as the swap left it. */
  alternativeAfter?: Item;
}

function snapshot(item: Item): Item {
  return JSON.parse(JSON.stringify(item)) as Item;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return (
      '{' +
      Object.keys(record)
        .sort()
        .map((k) => JSON.stringify(k) + ':' + canonical(record[k]))
        .join(',') +
      '}'
    );
  }
  return JSON.stringify(value) ?? 'null';
}

function sameItem(a: Item, b: Item): boolean {
  return canonical(a) === canonical(b);
}

// Half open overlap, mirroring core/reflow.ts: a zero length window
// occupies one minute, so a point landing on a start still collides.
function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  const aStop = Math.max(aEnd, aStart + 1);
  const bStop = Math.max(bEnd, bStart + 1);
  return aStart < bStop && bStart < aStop;
}

function stale(reason: string): Error {
  return new Error('Weather swap no longer applies: ' + reason);
}

export async function applyWeatherSwap(
  repo: Repo,
  proposal: WeatherSwapProposal,
): Promise<WeatherSwapUndo> {
  const items = await repo.listItems(proposal.dayId);
  const outdoor = items.find((i) => i.id === proposal.outdoorItemId);
  const alternative = items.find((i) => i.id === proposal.alternativeItemId);
  if (!outdoor || !alternative) {
    throw new Error('Weather swap items not found on the day.');
  }
  // Recheck the proposal against the day as it stands now. Proposals
  // are computed at render time, so anything that changed since (an
  // edit, a sync pull, another view) must refuse the swap rather
  // than apply on stale facts: the outdoor item still holding its
  // slot as a planned anchor, the alternative still a planned bench
  // item, its current duration still fitting the slot, and nothing
  // else sitting in the window the promotion would occupy.
  if (
    outdoor.kind !== 'anchor' ||
    outdoor.status !== 'planned' ||
    outdoor.startMin !== proposal.startMin ||
    outdoor.endMin !== proposal.endMin
  ) {
    throw stale(proposal.outdoorTitle + ' has moved or changed since this swap was proposed.');
  }
  if (alternative.kind !== 'bench' || alternative.status !== 'planned') {
    throw stale(proposal.alternativeTitle + ' is no longer a planned bench idea.');
  }
  const duration = alternative.durationMin ?? DEFAULT_BENCH_DURATION_MIN;
  const slotMin = proposal.endMin - proposal.startMin;
  if (duration > slotMin) {
    throw stale(proposal.alternativeTitle + ' no longer fits the time ' + proposal.outdoorTitle + ' held.');
  }
  const promotedEnd = proposal.startMin + duration;
  for (const other of items) {
    if (other.id === outdoor.id || other.id === alternative.id) continue;
    if (other.status === 'dropped') continue;
    if (other.startMin === null) continue;
    const otherEnd = other.endMin ?? other.startMin;
    if (overlaps(proposal.startMin, promotedEnd, other.startMin, otherEnd)) {
      throw stale(other.title + ' is in that time now.');
    }
  }

  // Demote the outdoor item to the bench, exactly as 'item-demote'.
  const demoted: Item = { ...outdoor };
  demoted.kind = 'bench';
  if (demoted.startMin !== null && demoted.endMin !== null) {
    demoted.durationMin = demoted.endMin - demoted.startMin;
  }
  demoted.startMin = null;
  demoted.endMin = null;
  demoted.conditions = demoted.conditions ?? {};

  // Promote the alternative into the outdoor item's slot, exactly
  // as 'promote-confirm', for the alternative's own duration.
  const promoted: Item = { ...alternative };
  promoted.kind = 'anchor';
  promoted.startMin = proposal.startMin;
  promoted.endMin = proposal.startMin + duration;

  const undo: WeatherSwapUndo = {
    dayId: proposal.dayId,
    tripId: outdoor.tripId,
    outdoorBefore: snapshot(outdoor),
    alternativeBefore: snapshot(alternative),
    outdoorAfter: snapshot(demoted),
    alternativeAfter: snapshot(promoted),
  };

  await repo.saveItem(demoted);
  await repo.logEvent(
    demoted.tripId,
    demoted.id,
    'demoted',
    'Weather swap: ' + proposal.forecastLabel + ' forecast',
  );

  await repo.saveItem(promoted);
  await repo.logEvent(
    promoted.tripId,
    promoted.id,
    'promoted',
    'Weather swap: into the time ' + proposal.outdoorTitle + ' held',
  );

  return undo;
}

/**
 * Undo a weather swap, with the same guard the reflow undo uses
 * (core/reflow.ts undoReflow): an item that still matches the after
 * snapshot the swap left is restored to its before record; an item
 * edited since the swap is skipped and reported, never clobbered;
 * an item deleted since the swap is skipped too, never resurrected
 * by the restore's save. Undo records written before after snapshots
 * existed restore unconditionally, as the reflow undo's legacy
 * entries do, except that the deletion guard still applies.
 */
export async function undoWeatherSwap(
  repo: Repo,
  undo: WeatherSwapUndo,
): Promise<{ restored: string[]; skipped: string[] }> {
  const current = await repo.listItems(undo.dayId);
  const byId = new Map(current.map((i) => [i.id, i] as const));
  const restored: string[] = [];
  const skipped: string[] = [];
  const pairs = [
    { before: undo.outdoorBefore, after: undo.outdoorAfter },
    { before: undo.alternativeBefore, after: undo.alternativeAfter },
  ];
  for (const { before, after } of pairs) {
    const now = byId.get(before.id);
    if (!now || (after && !sameItem(now, after))) {
      skipped.push(before.id);
      continue;
    }
    await repo.saveItem(snapshot(before));
    await repo.logEvent(before.tripId, before.id, 'restored', 'Undo weather swap');
    restored.push(before.id);
  }
  return { restored, skipped };
}
