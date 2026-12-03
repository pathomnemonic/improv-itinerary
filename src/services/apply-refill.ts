// Places a freed time refill offer (core/disruption.ts RefillOffer)
// through the repo, and undoes one placement. The offer is a proposal
// computed at cancel time, so placement rechecks it against the live
// record: the item must still be a planned bench idea, its current
// duration must still fit the freed span, and nothing else may have
// taken the span in the meantime (the occupancy recheck
// applyWeatherSwap performs for its promotion window). The placed
// record is seated for the item's own current duration, so the span
// it occupies and its durationMin always agree. The field treatment
// mirrors a promote (anchor kind, seated at the placement times, the
// item's own durationMin left as it is). The event log is append
// only: undo restores the record snapshot taken before placement and
// adds a 'restored' event rather than erasing the placement's event,
// and like the weather swap undo it restores only while the item
// still matches the record placement left behind: an item edited
// since placement is skipped and reported, never clobbered, and a
// deleted item is never resurrected.

import type { Repo } from './repo';
import type { Item } from '../core/types';
import { benchFitsGap } from '../core/derive';
import { DEFAULT_BENCH_DURATION_MIN } from '../core/bench';
import type { RefillOffer } from '../core/disruption';

export interface RefillPlacementUndo {
  dayId: string;
  tripId: string;
  /** The bench item's full record before placement. */
  before: Item;
  /** The item's full record as the placement left it. Undo restores
   * the before record only while the item still matches this; an
   * item edited since placement is skipped, never clobbered, and a
   * deleted item is never resurrected. Optional so undo records
   * written before this field existed still restore (the deletion
   * guard applies to them too). */
  after?: Item;
}

export interface RefillPlacement {
  /** The item as placed on the plan. */
  item: Item;
  undo: RefillPlacementUndo;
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

export async function placeRefillOffer(
  repo: Repo,
  tripId: string,
  offer: RefillOffer,
): Promise<RefillPlacement | null> {
  const items = await repo.listItems(offer.dayId);
  const item = items.find((i) => i.id === offer.itemId);
  if (!item || item.tripId !== tripId) return null;
  if (item.kind !== 'bench' || item.status !== 'planned') return null;
  // Recheck the fit against the freed span the offer was computed
  // for, using the item's current duration: the offer's recorded
  // duration is a cancel time fact and no longer gates anything.
  // benchFitsGap tests exactly this duration (the item's own, with
  // the bench default for a null one) against the span's minutes.
  const spanMinutes = offer.spanEndMin - offer.startMin;
  if (
    !benchFitsGap(item, {
      startMin: offer.startMin,
      endMin: offer.spanEndMin,
      minutes: spanMinutes,
    })
  ) {
    return null;
  }
  // Seat the item for its own current duration from the span's
  // start, so the span it occupies and its durationMin agree even
  // when the duration was edited after the offer was computed.
  const duration = item.durationMin ?? DEFAULT_BENCH_DURATION_MIN;
  const placedEndMin = offer.startMin + duration;
  // Revalidate the freed span against the day as it stands now: an
  // item seated since the offer was computed (a booking added, a
  // manual promotion, another placement into the same window)
  // refuses the offer rather than writing an overlapping anchor.
  // Dropped items hold no time on the plan (the cancelled item that
  // freed this span is one of them), and untimed items cannot
  // collide.
  for (const other of items) {
    if (other.id === item.id) continue;
    if (other.status === 'dropped') continue;
    if (other.startMin === null) continue;
    const otherEnd = other.endMin ?? other.startMin;
    if (overlaps(offer.startMin, placedEndMin, other.startMin, otherEnd)) {
      return null;
    }
  }

  const placed: Item = {
    ...item,
    kind: 'anchor',
    startMin: offer.startMin,
    endMin: placedEndMin,
  };

  const undo: RefillPlacementUndo = {
    dayId: offer.dayId,
    tripId: item.tripId,
    before: snapshot(item),
    after: snapshot(placed),
  };

  await repo.saveItem(placed);
  await repo.logEvent(
    placed.tripId,
    placed.id,
    'promoted',
    'Placed into the time freed by a cancellation',
  );

  return { item: placed, undo };
}

/**
 * Undo a refill placement, with the same guard the weather swap
 * undo uses: the item is restored to its before record only while
 * it still matches the after snapshot the placement left; an item
 * edited since placement is skipped and reported, never clobbered;
 * an item deleted since placement is skipped too, never resurrected
 * by the restore's save. Undo records written before after
 * snapshots existed restore unconditionally, except that the
 * deletion guard still applies.
 */
export async function undoRefillPlacement(
  repo: Repo,
  placed: RefillPlacementUndo | RefillPlacement,
): Promise<{ restored: string[]; skipped: string[] }> {
  // Accepts either the undo record itself or the whole placement
  // placeRefillOffer returned; both carry the same snapshot.
  const undo: RefillPlacementUndo = 'before' in placed ? placed : placed.undo;
  const current = await repo.listItems(undo.dayId);
  const now = current.find((i) => i.id === undo.before.id);
  if (!now || (undo.after && !sameItem(now, undo.after))) {
    return { restored: [], skipped: [undo.before.id] };
  }
  await repo.saveItem(snapshot(undo.before));
  await repo.logEvent(undo.before.tripId, undo.before.id, 'restored', 'Undo bench placement');
  return { restored: [undo.before.id], skipped: [] };
}
