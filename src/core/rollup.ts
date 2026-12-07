    import type { Branch, Check, Day, Item, ItemEvent, Trip } from './types';
    import { categoryForItem } from './budget';
    import { dayTimesLabel, deriveDayTimes, visibleUnderBranch } from './derive';
    
    // Money and memory rollups for Improv Itinerary. Every function here is pure: it
    // reads the stored model and returns plain data. Nothing writes state.
    // Money is never summed across currencies. Each currency keeps its own total.
    
    export interface CurrencyTotal {
      currency: string;
      amount: number;
      itemCount: number;
    }
    
    export interface CostRollup {
      // Sorted by currency code. Empty when nothing on the scope carries a cost.
      totals: CurrencyTotal[];
      // Items with a costAmount but no costCurrency. They are kept apart and
      // never assigned a guessed currency.
      missingCurrencyItemIds: string[];
    }
    
    export interface CostOptions {
      // Dropped items are left out of totals unless this is set. A dropped
      // booking that was still paid for can be counted by passing true.
      includeDropped?: boolean;
    }
    
    export interface DayCostRollup {
      dayId: string;
      date: string;
      rollup: CostRollup;
    }

    export interface SpendReconciliation {
      // Costed items whose dayId names one of the given days.
      onDays: CostRollup;
      // Costed items whose dayId names no day in the list: an import or a
      // legacy row pointing at a deleted day. Their money is inside the
      // trip total but inside no per day total, so the per day view and
      // the trip view can disagree silently unless this is surfaced.
      notOnAnyDay: CostRollup;
    }

    export function reconcileSpendByDay(
      days: Day[],
      items: Item[],
      options: CostOptions = {},
    ): SpendReconciliation {
      const dayIds = new Set(days.map((d) => d.id));
      return {
        onDays: sumByCurrency(
          items.filter((i) => dayIds.has(i.dayId)),
          options,
        ),
        notOnAnyDay: sumByCurrency(
          items.filter((i) => !dayIds.has(i.dayId)),
          options,
        ),
      };
    }
    
    // Kept for callers that still name the old single bucket; costByCategory now
    // groups by the budget's categories.
    export const UNCATEGORIZED = 'uncategorized';
    
    export interface CategoryCost {
      category: string;
      totals: CurrencyTotal[];
    }
    
    function normalizeCurrency(code: string | null): string | null {
      if (code === null) return null;
      const trimmed = code.trim().toUpperCase();
      return trimmed === '' ? null : trimmed;
    }
    
    function countsTowardCost(item: Item, options: CostOptions): boolean {
      if (item.costAmount === null || !Number.isFinite(item.costAmount)) return false;
      if (item.status === 'dropped' && !options.includeDropped) return false;
      return true;
    }
    
    function compareText(a: string, b: string): number {
      if (a < b) return -1;
      if (a > b) return 1;
      return 0;
    }
    
    // Totals grouped by currency for any list of items.
    export function sumByCurrency(items: Item[], options: CostOptions = {}): CostRollup {
      const byCurrency = new Map<string, CurrencyTotal>();
      const missingCurrencyItemIds: string[] = [];
      for (const item of items) {
        if (!countsTowardCost(item, options)) continue;
        const currency = normalizeCurrency(item.costCurrency);
        if (currency === null) {
          missingCurrencyItemIds.push(item.id);
          continue;
        }
        const amount = item.costAmount as number;
        const entry = byCurrency.get(currency);
        if (entry) {
          entry.amount += amount;
          entry.itemCount += 1;
        } else {
          byCurrency.set(currency, { currency, amount, itemCount: 1 });
        }
      }
      const totals = Array.from(byCurrency.values()).sort((a, b) => compareText(a.currency, b.currency));
      return { totals, missingCurrencyItemIds };
    }
    
    export function costForDay(items: Item[], dayId: string, options: CostOptions = {}): CostRollup {
      return sumByCurrency(
        items.filter((i) => i.dayId === dayId),
        options,
      );
    }
    
    export function costForTrip(items: Item[], tripId: string, options: CostOptions = {}): CostRollup {
      return sumByCurrency(
        items.filter((i) => i.tripId === tripId),
        options,
      );
    }
    
    // One entry per day in date order. A day with no costs carries an empty
    // totals list, never a zero in an invented currency.
    export function costByDay(days: Day[], items: Item[], options: CostOptions = {}): DayCostRollup[] {
      return days
        .slice()
        .sort((a, b) => compareText(a.date, b.date))
        .map((day) => ({
          dayId: day.id,
          date: day.date,
          rollup: costForDay(items, day.id, options),
        }));
    }
    
    // Per category split, by the same classification the budget uses
    // (categoryForItem: lodging, transport, activities, other). Categories
    // come out in a fixed order and only when something priced is in them.
    export function costByCategory(items: Item[], options: CostOptions = {}): CategoryCost[] {
      const order: string[] = ['lodging', 'transport', 'activities', 'other'];
      const groups = new Map<string, Item[]>();
      for (const item of items) {
        const c = categoryForItem(item);
        groups.set(c, [...(groups.get(c) ?? []), item]);
      }
      const out: CategoryCost[] = [];
      for (const category of order) {
        const rollup = sumByCurrency(groups.get(category) ?? [], options);
        if (rollup.totals.length > 0) out.push({ category, totals: rollup.totals });
      }
      return out;
    }
    
    export interface EventCounts {
      done: number;
      dropped: number;
      promoted: number;
      demoted: number;
    }
    
    // Counts events in the log, not current item state. An item dropped and
    // later restored still counts once under dropped.
    export function countEvents(events: ItemEvent[], tripId?: string): EventCounts {
      const counts: EventCounts = { done: 0, dropped: 0, promoted: 0, demoted: 0 };
      for (const event of events) {
        if (tripId !== undefined && event.tripId !== tripId) continue;
        if (event.type === 'done') counts.done += 1;
        else if (event.type === 'dropped') counts.dropped += 1;
        else if (event.type === 'promoted') counts.promoted += 1;
        else if (event.type === 'demoted') counts.demoted += 1;
      }
      return counts;
    }
    
    const MS_PER_DAY = 86400000;
    
    // ISO date to a whole day number in UTC, so DST never shifts a count.
    function isoDateToDayNumber(iso: string): number | null {
      const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
      if (!match) return null;
      return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / MS_PER_DAY;
    }
    
    // Trip days elapsed as of a date, inclusive of the start day and capped
    // at the trip end. Zero before the trip starts or on unreadable dates.
    export function daysElapsed(trip: Trip, asOfDate: string): number {
      const start = isoDateToDayNumber(trip.startDate);
      const end = isoDateToDayNumber(trip.endDate);
      const asOf = isoDateToDayNumber(asOfDate);
      if (start === null || end === null || asOf === null) return 0;
      const last = Math.min(end, asOf);
      if (last < start) return 0;
      return last - start + 1;
    }
    
    export function tripLengthDays(trip: Trip): number {
      const start = isoDateToDayNumber(trip.startDate);
      const end = isoDateToDayNumber(trip.endDate);
      if (start === null || end === null || end < start) return 0;
      return end - start + 1;
    }
    
    export interface KeptDropped {
      kept: number;
      dropped: number;
    }
    
    export interface UsedUnused {
      used: number;
      unused: number;
    }
    
    export interface CheckOutcome {
      completed: number;
      // Not done with a deadline before asOfDate.
      missed: number;
      // Not done with a deadline on or after asOfDate, or an unreadable deadline.
      pending: number;
    }
    
    export interface LongestDay {
      dayId: string;
      date: string;
      startMin: number;
      endMin: number;
      spanMin: number;
      label: string;
    }
    
    export interface PostTripRecap {
      tripId: string;
      daysElapsed: number;
      daysTotal: number;
      anchors: KeptDropped;
      bookings: KeptDropped;
      bench: UsedUnused;
      checks: CheckOutcome;
      events: EventCounts;
      longestDay: LongestDay | null;
    }
    
    export interface RecapInput {
      trip: Trip;
      days: Day[];
      items: Item[];
      branches: Branch[];
      checks: Check[];
      events: ItemEvent[];
      asOfDate: string;
    }
    
    function branchSelections(branches: Branch[], tripId: string): Map<string, string | null> {
      const selections = new Map<string, string | null>();
      for (const branch of branches) {
        if (branch.tripId === tripId) selections.set(branch.id, branch.selectedOptionId);
      }
      return selections;
    }
    
    function keptDropped(items: Item[], kind: Item['kind']): KeptDropped {
      const ofKind = items.filter((i) => i.kind === kind);
      const dropped = ofKind.filter((i) => i.status === 'dropped').length;
      return { kept: ofKind.length - dropped, dropped };
    }
    
    // Bench usage reads current status. Only bench items marked done count as
    // used. A bench item promoted to an anchor is counted as an anchor.
    export function benchUsage(items: Item[]): UsedUnused {
      const bench = items.filter((i) => i.kind === 'bench');
      const used = bench.filter((i) => i.status === 'done').length;
      return { used, unused: bench.length - used };
    }
    
    export function checkOutcome(checks: Check[], asOfDate: string): CheckOutcome {
      const asOf = isoDateToDayNumber(asOfDate);
      const outcome: CheckOutcome = { completed: 0, missed: 0, pending: 0 };
      for (const check of checks) {
        if (check.done) {
          outcome.completed += 1;
          continue;
        }
        const deadline = isoDateToDayNumber(check.deadline);
        if (asOf !== null && deadline !== null && deadline < asOf) outcome.missed += 1;
        else outcome.pending += 1;
      }
      return outcome;
    }
    
    // Longest day by derived span. Uses deriveDayTimes, so only timed anchors
    // and bookings set the span. Ties go to the earlier date.
    export function longestDay(days: Day[], items: Item[]): LongestDay | null {
      let best: LongestDay | null = null;
      const ordered = days.slice().sort((a, b) => compareText(a.date, b.date));
      for (const day of ordered) {
        const dayItems = items.filter((i) => i.dayId === day.id);
        const t = deriveDayTimes(dayItems);
        if (t.startMin === null || t.endMin === null) continue;
        const spanMin = t.endMin - t.startMin;
        if (best === null || spanMin > best.spanMin) {
          best = {
            dayId: day.id,
            date: day.date,
            startMin: t.startMin,
            endMin: t.endMin,
            spanMin,
            label: dayTimesLabel(dayItems),
          };
        }
      }
      return best;
    }
    
    // Post trip recap. Items on an unselected branch option are left out, the
    // same way the day view hides them; they were never part of the trip taken.
    export function postTripRecap(input: RecapInput): PostTripRecap {
      const { trip, asOfDate } = input;
      const tripItems = input.items.filter((i) => i.tripId === trip.id);
      const visible = visibleUnderBranch(tripItems, branchSelections(input.branches, trip.id));
      const tripDays = input.days.filter((d) => d.tripId === trip.id);
      const tripChecks = input.checks.filter((c) => c.tripId === trip.id);
      return {
        tripId: trip.id,
        daysElapsed: daysElapsed(trip, asOfDate),
        daysTotal: tripLengthDays(trip),
        anchors: keptDropped(visible, 'anchor'),
        bookings: keptDropped(visible, 'booking'),
        bench: benchUsage(visible),
        checks: checkOutcome(tripChecks, asOfDate),
        events: countEvents(input.events, trip.id),
        longestDay: longestDay(tripDays, visible),
      };
    }
    