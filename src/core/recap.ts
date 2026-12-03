// src/core/recap.ts
//
// Evening recap for one Improv Itinerary day. Every function here is pure. Inputs are
// explicit, and nothing reads the clock. No instant is needed, because the
// recap reports the current state of the day's records. The traveler's
// own additions (one journal line, one picked photo) live on a stored
// DayRecapRecord (core/types.ts) that the caller hands in; this module
// only exposes them, validated, on the derived recap.
//
// SWAP COUNTING NOTE: swaps and bench promotions are counted through
// core/heuristics.ts, the one definition the evening recap and the trip
// wrapped share, so the two can never tell different stories about the
// same day. See that module for the heuristic and its limits.
//
// Other derivations:
//   - Day items: items whose dayId is day.id and whose tripId is day.tripId.
//     itemsDone and itemsDropped read the item's current status.
//   - Day events: events for the day's trip whose itemId points at a day
//     item. ItemEvent has no dayId. Events with a duplicate id count once.
//   - Checks: a check belongs to the day by checkTouchesDay in checks.ts,
//     the same rule the tomorrow pack uses. Completed checks are included
//     here, unlike forDay, so that totals can be reported.

import type { Check, Day, DayRecapRecord, Item, ItemEvent } from './types';
import { checkTouchesDay } from './checks';
import { countBenchPromotions, countSwaps } from './heuristics';
import { costForDay, type CostRollup, type CurrencyTotal } from './rollup';

// The structural slice of a photo record the recap needs: the services
// layer's PhotoRecord satisfies this shape. The recap only ever names a
// photo by id; the bytes stay in the vault.
export interface RecapPhoto {
  id: string;
  dayId: string;
}

export interface DayRecap {
  dayId: string;
  date: string;
  itemsDone: number;
  itemsDropped: number;
  // Every item on the day, any status: the denominator the all dropped
  // wording and the album caption need.
  itemsTotal: number;
  swaps: number;
  checksCompleted: number;
  checksTotal: number;
  benchPromotions: number;
  photoPrompt: { needed: boolean };
  // The traveler's own journal line for the day, from the day's recap
  // record, trimmed. Null when no record exists or the line is blank:
  // a day with no journal line behaves exactly as it did before recap
  // records existed. The album reads this (see core/album.ts recaps).
  journalLine: string | null;
  // The photo the traveler picked as the day's recap photo, from the
  // recap record, kept only when the caller supplied the day's photos
  // and the pick is one of them: a pick that names a photo of another
  // day, or no photo at all, is not a recap photo. Null when there is
  // no valid pick. The album reads this (see core/album.ts recaps).
  recapPhotoId: string | null;
}

export interface DayRecapInput {
  day: Day;
  items: Item[];
  events: ItemEvent[];
  checks: Check[];
  // The day's stored recap record (journal line and photo pick), when
  // one exists. Omitted, the recap is exactly the derived recap.
  record?: DayRecapRecord | null;
  // The day's photos, used only to validate the record's photo pick.
  // Omitted, no pick can be validated and recapPhotoId is null.
  photos?: readonly RecapPhoto[];
}

export function buildDayRecap(input: DayRecapInput): DayRecap {
  const { day, items, events, checks } = input;
  const record =
    input.record && input.record.dayId === day.id && input.record.tripId === day.tripId
      ? input.record
      : null;
  const journalText = record ? record.journalLine.trim() : '';
  const journalLine = journalText === '' ? null : journalText;
  const recapPhotoId =
    record && record.photoId !== null &&
    (input.photos ?? []).some((p) => p.id === record.photoId && p.dayId === day.id)
      ? record.photoId
      : null;

  const itemsById = new Map<string, Item>();
  for (const item of items) {
    if (item.tripId === day.tripId) itemsById.set(item.id, item);
  }

  const dayItems = items.filter((i) => i.dayId === day.id && i.tripId === day.tripId);
  const dayItemsById = new Map(dayItems.map((i) => [i.id, i] as const));

  const itemsDone = dayItems.filter((i) => i.status === 'done').length;
  const itemsDropped = dayItems.filter((i) => i.status === 'dropped').length;

  const dayEvents = events.filter(
    (e) => e.tripId === day.tripId && dayItemsById.has(e.itemId),
  );
  const swaps = countSwaps(dayEvents, dayItemsById);
  const benchPromotions = countBenchPromotions(dayEvents, dayItemsById);

  const dayChecks = checks.filter((c) => checkTouchesDay(c, day, itemsById));
  const checksTotal = dayChecks.length;
  const checksCompleted = dayChecks.filter((c) => c.done === true).length;

  return {
    dayId: day.id,
    date: day.date,
    itemsDone,
    itemsDropped,
    itemsTotal: dayItems.length,
    swaps,
    checksCompleted,
    checksTotal,
    benchPromotions,
    // The prompt asks for a photo only until one is picked: a day whose
    // recap photo is already chosen does not need asking again.
    photoPrompt: { needed: itemsDone > 0 && recapPhotoId === null },
    journalLine,
    recapPhotoId,
  };
}

// ---------------------------------------------------------------------------
// Recap money reconciliation
// ---------------------------------------------------------------------------
//
// Two figures, both read straight from the stored money, never from a
// plan: what today cost so far (the day's cost rollup from
// core/rollup.ts, dropped items excluded by that module's standing
// rule), and what is still due tomorrow (the balances due on
// tomorrow's bookings, from
// BookingDetails.balanceDueAmount, summed per currency). There is no
// daily budget figure anywhere in the model, so nothing here compares
// either figure against a day plan: no over or under is computed, and
// none may be invented by a caller from these numbers alone.
//
// A balance belongs to tomorrow when its booking sits on tomorrow's
// day, or when its check in date is tomorrow's date (a stay's record
// can sit on an earlier day while the stay itself starts tomorrow).
// The balance rules are money.ts's: only a finite amount above zero
// is a balance due, and a balance recorded without a currency is
// reported by item id, never assigned a guessed currency.

export interface RecapMoney {
  dayId: string;
  // Costed items on the recap day, per currency (core/rollup.ts).
  spentToday: CostRollup;
  tomorrowDayId: string | null;
  tomorrowDate: string | null;
  // Balances due on tomorrow's bookings, per currency, sorted by
  // currency code. Empty when tomorrow has no booking with a balance,
  // or when there is no tomorrow.
  dueTomorrow: CurrencyTotal[];
  // Tomorrow bookings carrying a balance due but no currency for it.
  dueTomorrowMissingCurrencyItemIds: string[];
}

export interface RecapMoneyInput {
  day: Day;
  items: Item[];
  // Minutes after local midnight on the recap day, when the caller
  // is reporting a day still in progress. When supplied, spentToday
  // counts only money whose time has come: an item counts when it is
  // marked done, or when its start time has passed (startMin at or
  // before nowMin). A future booking's price is not spent yet: at
  // 09:20 the 20:30 dinner's price once read as "SPENT TODAY"
  // (phase 1 capture). An untimed item that is not done has no time
  // that has passed, so it does not count. Omitted, spentToday is
  // the whole day rollup, the end of day reading.
  nowMin?: number;
  // Tomorrow's day record and the due side pool, when the trip has a
  // tomorrow. The pool may be wider than tomorrow's own day items
  // (the app passes the trip's items): a booking counts when it sits
  // on tomorrow's day OR its check in date is tomorrow's date, and
  // ids are deduped, so a wider pool never counts a booking twice.
  // Omitted, the due side is empty: there is no tomorrow to owe on.
  tomorrowDay?: Day | null;
  tomorrowItems?: Item[];
}

function normalizeCurrency(code: string | null | undefined): string | null {
  if (code === null || code === undefined) return null;
  const trimmed = code.trim().toUpperCase();
  return trimmed === '' ? null : trimmed;
}

export function buildRecapMoney(input: RecapMoneyInput): RecapMoney {
  const nowMin =
    typeof input.nowMin === 'number' && Number.isFinite(input.nowMin) ? input.nowMin : null;
  const spentItems =
    nowMin === null
      ? input.items
      : input.items.filter(
          (i) =>
            i.dayId !== input.day.id ||
            i.status === 'done' ||
            (i.startMin !== null && Number.isFinite(i.startMin) && i.startMin <= nowMin),
        );
  const spentToday = costForDay(spentItems, input.day.id);
  const tomorrow = input.tomorrowDay ?? null;
  const dueByCurrency = new Map<string, CurrencyTotal>();
  const missing: string[] = [];
  if (tomorrow) {
    const seen = new Set<string>();
    for (const item of input.tomorrowItems ?? []) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      if (item.tripId !== tomorrow.tripId || item.kind !== 'booking') continue;
      if (item.status === 'dropped') continue;
      const onTomorrow =
        item.dayId === tomorrow.id || item.booking?.checkInDate === tomorrow.date;
      if (!onTomorrow) continue;
      const due = item.booking?.balanceDueAmount;
      if (typeof due !== 'number' || !Number.isFinite(due) || due <= 0) continue;
      const currency = normalizeCurrency(item.booking?.balanceDueCurrency ?? null);
      if (currency === null) {
        missing.push(item.id);
        continue;
      }
      const entry = dueByCurrency.get(currency);
      if (entry) {
        entry.amount += due;
        entry.itemCount += 1;
      } else {
        dueByCurrency.set(currency, { currency, amount: due, itemCount: 1 });
      }
    }
  }
  return {
    dayId: input.day.id,
    spentToday,
    tomorrowDayId: tomorrow ? tomorrow.id : null,
    tomorrowDate: tomorrow ? tomorrow.date : null,
    dueTomorrow: Array.from(dueByCurrency.values()).sort((a, b) =>
      a.currency < b.currency ? -1 : a.currency > b.currency ? 1 : 0,
    ),
    dueTomorrowMissingCurrencyItemIds: missing,
  };
}

// Display only: trims float dust without touching stored totals (the
// money.ts formatAmount convention).
function formatMoneyAmount(amount: number): string {
  return amount.toFixed(2);
}

/** One totals list as display text: "120 EUR · 30 USD". */
export function moneyTotalsLabel(totals: readonly CurrencyTotal[]): string {
  return totals
    .map((t) => formatMoneyAmount(t.amount) + ' ' + t.currency)
    .join(' · ');
}

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

/**
 * True while the day still has stops neither done nor dropped: the
 * day is still under way, so its recap counts can only grow. Derived
 * from the day's own records, never from a clock.
 */
export function recapInProgress(recap: DayRecap): boolean {
  return recap.itemsTotal > recap.itemsDone + recap.itemsDropped;
}

/**
 * One plain sentence summarizing the day, used as an album caption
 * seed. With inProgress set (the morning and midday state, when the
 * recap card is already on screen but the day is not over), the
 * sentence reads as a recap that fills as the day progresses, not a
 * final tally. Wording only: what is counted never changes here.
 */
export function recapLine(recap: DayRecap, options?: { inProgress?: boolean }): string {
  const inProgress = options?.inProgress === true && recapInProgress(recap);
  const line = recapLineFinal(recap);
  if (!inProgress) return line;
  if (line === 'Nothing logged for this day.') {
    return 'The day is still under way and nothing is logged yet; this recap will grow as the day goes.';
  }
  return (
    'The day is still under way, so these counts will grow: ' +
    line.charAt(0).toLowerCase() +
    line.slice(1)
  );
}

function recapLineFinal(recap: DayRecap): string {
  // A day where everything was dropped is not "no things done": the
  // plan rewrote itself, and the caption should say so.
  if (recap.itemsTotal > 0 && recap.itemsDropped === recap.itemsTotal && recap.itemsDone === 0) {
    return 'Everything on this day was dropped; the plan rewrote itself.';
  }
  const nothingLogged =
    recap.itemsDone === 0 &&
    recap.itemsDropped === 0 &&
    recap.swaps === 0 &&
    recap.benchPromotions === 0 &&
    recap.checksTotal === 0;
  if (nothingLogged) return 'Nothing logged for this day.';

  const parts: string[] = [];
  parts.push(
    recap.itemsDone > 0
      ? recap.itemsDone + ' ' + plural(recap.itemsDone, 'thing', 'things') + ' done'
      : 'no things done',
  );
  if (recap.itemsDropped > 0) parts.push(recap.itemsDropped + ' dropped');
  if (recap.swaps > 0) parts.push(recap.swaps + ' ' + plural(recap.swaps, 'swap', 'swaps'));
  if (recap.benchPromotions > 0) parts.push(recap.benchPromotions + ' pulled from the bench');
  if (recap.checksTotal > 0) {
    parts.push(
      recap.checksCompleted >= recap.checksTotal
        ? 'all checks complete'
        : recap.checksCompleted + ' of ' + recap.checksTotal + ' checks complete',
    );
  }

  const sentence = parts.join(', ');
  return sentence.charAt(0).toUpperCase() + sentence.slice(1) + '.';
}
