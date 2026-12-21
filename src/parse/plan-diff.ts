// Re-importing into a trip: what the new reply would add, change and take out.
// The traveler sees all three before anything is written. Nothing here writes;
// removals are only ever suggestions, and applying one drops the stop to
// Backup plans (it is never deleted).
//
// Matching is by day and normalised title, so a re-sent plan lines up with the
// stops already on the trip instead of doubling them.
import type { Item } from '../core/types';
import type { Day } from '../core/types';
import type { ImportPlan, PlanEntry, PlanItem } from './itinerary-json';
import { dateLabel, minutesToLabel } from '../core/time';
import type { Repo } from '../services/repo';

export function normTitle(t: string): string {
  return t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * The shared rank selection: pick the suggest entry with the lowest rank
 * (rank 1 is best). Ties broken by list order. Returns undefined when the
 * list is empty or absent.
 */
export function bestSuggestion(suggest: readonly { date: string; rank: number; startMin?: number | null }[] | undefined): { date: string; rank: number; startMin?: number | null } | undefined {
  if (!suggest || suggest.length === 0) return undefined;
  let best = suggest[0];
  for (let i = 1; i < suggest.length; i++) {
    if (suggest[i].rank < best.rank) best = suggest[i];
  }
  return best;
}

export interface DiffAdd {
  date: string;
  title: string;
  when: string;
  idea: boolean;
}
export interface DiffChange {
  itemId: string;
  title: string;
  date: string;
  lines: string[];
  startMin: number | null;
  endMin: number | null;
}
export interface DiffRemoval {
  itemId: string;
  title: string;
  date: string;
  booking: boolean;
  /** The reply asked for this removal itself (an update marking it dropped). */
  requested?: boolean;
}
export interface DiffMove {
  itemId: string;
  title: string;
  fromDate: string;
  toDate: string;
  /** The incoming idea's suggest list, for updating the stored item. */
  incomingSuggest: PlanItem['suggest'];
  /** True when the stored item may have been moved by hand (case 2). */
  mayBeManual: boolean;
}
export interface PlanDiff {
  adds: DiffAdd[];
  changes: DiffChange[];
  removals: DiffRemoval[];
  moves: DiffMove[];
  unchangedCount: number;
  /** Plan entry objects already on the trip, to leave out of the add. */
  matchedEntries: Set<PlanItem>;
}

function timeLabel(start: number | null, end: number | null): string {
  if (start === null) return 'no set time';
  return end !== null && end !== start ? minutesToLabel(start) + ' to ' + minutesToLabel(end) : minutesToLabel(start);
}

export function diffPlanAgainstTrip(plan: ImportPlan, days: readonly Day[], items: readonly Item[]): PlanDiff {
  const dayById = new Map(days.map((d) => [d.id, d]));
  const byKey = new Map<string, Item>();
  // Stops already in Backup plans: a re-sent plan that still carries them
  // as dropped is not new.
  const droppedKeys = new Set<string>();
  for (const it of items) {
    const day = dayById.get(it.dayId);
    if (!day) continue;
    const key = day.date + '|' + normTitle(it.title);
    if (it.status === 'dropped') {
      droppedKeys.add(key);
      continue;
    }
    byKey.set(key, it);
  }
  const adds: DiffAdd[] = [];
  const changes: DiffChange[] = [];
  const moves: DiffMove[] = [];
  const matched = new Set<string>();
  const matchedEntries = new Set<PlanItem>();
  let unchanged = 0;
  const removals: DiffRemoval[] = [];

  const consider = (date: string, p: PlanItem): void => {
    const found = byKey.get(date + '|' + normTitle(p.title));
    if (!found && droppedKeys.has(date + '|' + normTitle(p.title))) {
      unchanged += 1;
      return;
    }
    if (!found) {
      adds.push({ date, title: p.title, when: p.type === 'idea' ? 'idea' : timeLabel(p.startMin, p.endMin), idea: p.type === 'idea' });
      return;
    }
    matched.add(found.id);
    matchedEntries.add(p);
    if (plan.delta && p.dropped) {
      // An update that marks a stop dropped is a request to remove it.
      removals.push({ itemId: found.id, title: found.title, date, booking: found.kind === 'booking', requested: true });
      return;
    }
    if (p.type !== 'idea' && found.kind !== 'bench' && (p.startMin !== found.startMin || p.endMin !== found.endMin) && p.startMin !== null) {
      changes.push({
        itemId: found.id,
        title: found.title,
        date,
        lines: [timeLabel(found.startMin, found.endMin) + ' to ' + timeLabel(p.startMin, p.endMin)],
        startMin: p.startMin,
        endMin: p.endMin,
      });
    } else unchanged += 1;
  };

  const planDates = new Set<string>();
  for (const d of plan.days) {
    planDates.add(d.date);
    for (const e of d.entries as PlanEntry[]) {
      if ('item' in e) consider(d.date, e.item);
      else for (const o of e.choice.options) consider(d.date, o);
    }
  }
  for (const idea of plan.ideas) {
    const best = bestSuggestion(idea.suggest);
    const date = best?.date ?? plan.startDate;
    // Ideas match on title anywhere on the trip: they may have been scheduled.
    const hit = items.find((i) => i.status !== 'dropped' && normTitle(i.title) === normTitle(idea.title));
    if (hit) {
      matched.add(hit.id);
      matchedEntries.add(idea);

      // An idea sent as dropped is an explicit request to take it off the bench.
      if (idea.dropped) {
        const hitDate = dayById.get(hit.dayId)?.date ?? date;
        removals.push({ itemId: hit.id, title: hit.title, date: hitDate, booking: hit.kind === 'booking', requested: true });
        continue;
      }

      // Detect a move: only for bench items that are still planned.
      if (best && hit.kind === 'bench' && hit.status === 'planned') {
        const storedDay = dayById.get(hit.dayId);
        const storedDate = storedDay?.date;
        const incomingDate = best.date;
        if (storedDate && storedDate !== incomingDate) {
          // Determine case: check the stored item's own suggest list rank 1 date.
          const storedBest = bestSuggestion(hit.suggest);
          // Case 1: stored rank 1 == stored home => file placed it here, not moved by hand.
          // Case 2: stored rank 1 exists and differs from stored home => may have been moved by hand.
          // Case 3: no stored suggest list => file had none, fallback placed it.
          const mayBeManual = storedBest !== undefined && storedBest.date !== storedDate;
          moves.push({
            itemId: hit.id,
            title: hit.title,
            fromDate: storedDate,
            toDate: incomingDate,
            incomingSuggest: idea.suggest,
            mayBeManual,
          });
          // Do not count as unchanged; it is a move.
          continue;
        }
      }

      unchanged += 1;
    } else adds.push({ date, title: idea.title, when: 'idea', idea: true });
  }

  // Removals: stops on a day the reply covers that the reply no longer has.
  for (const it of plan.delta ? [] : items) {
    if (it.status !== 'planned' || it.kind === 'bench' || matched.has(it.id)) continue;
    const day = dayById.get(it.dayId);
    if (!day || !planDates.has(day.date)) continue;
    removals.push({ itemId: it.id, title: it.title, date: day.date, booking: it.kind === 'booking' });
  }
  return { adds, changes, removals, moves, unchangedCount: unchanged, matchedEntries };
}

/** The plan with everything already on the trip taken out, ready to add. */
export function planAddsOnly(plan: ImportPlan, diff: PlanDiff): ImportPlan {
  const keep = (e: PlanEntry): boolean => {
    if ('item' in e) return !diff.matchedEntries.has(e.item);
    // A choice is kept only for the options not already on the trip; a
    // choice whose options all matched is left out whole.
    return e.choice.options.some((o) => !diff.matchedEntries.has(o));
  };
  return {
    ...plan,
    days: plan.days.map((d) => ({
      ...d,
      entries: d.entries
        .filter(keep)
        .map((e) =>
          'item' in e ? e : { choice: { ...e.choice, options: e.choice.options.filter((o) => !diff.matchedEntries.has(o)) } },
        ),
    })),
    ideas: plan.ideas.filter((i) => !diff.matchedEntries.has(i)),
  };
}

export function diffIsEmpty(d: PlanDiff): boolean {
  return d.adds.length === 0 && d.changes.length === 0 && d.removals.length === 0 && d.moves.length === 0;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** The review: three plain lists. Additions are on, changes are on, removals
 *  are OFF until the traveler ticks them. Moves are on. */
export function diffReviewHtml(d: PlanDiff): string {
  const row = (kind: string, id: string, checked: boolean, title: string, sub: string): string =>
    '<li><label class="plan-diff__row"><input type="checkbox" data-diff="' + kind + '" data-id="' + esc(id) + '"' + (checked ? ' checked' : '') + ' /><span><b>' + esc(title) + '</b><small>' + esc(sub) + '</small></span></label></li>';

  return (
    '<section class="plan-diff">' +
    (d.adds.length
      ? '<h3>Will be added (' + d.adds.length + ')</h3><ul class="plain">' +
        d.adds.map((a) => '<li><b>' + esc(a.title) + '</b> <small class="muted">' + esc(dateLabel(a.date) + ' · ' + a.when) + '</small></li>').join('') + '</ul>'
      : '') +
    (d.changes.length
      ? '<h3>Times that differ (' + d.changes.length + ')</h3><ul class="plain">' +
        d.changes.map((c) => row('change', c.itemId, true, c.title, dateLabel(c.date) + ' · ' + c.lines[0])).join('') + '</ul>'
      : '') +
    (d.moves.length
      ? '<h3>Days that differ (' + d.moves.length + ')</h3><ul class="plain">' +
        d.moves.map((m) => row('move', m.itemId, true, m.title, 'moves from ' + dateLabel(m.fromDate) + ' to ' + dateLabel(m.toDate) + (m.mayBeManual ? ' (you may have moved this by hand)' : ''))).join('') + '</ul>'
      : '') +
    (d.removals.some((r) => r.requested)
      ? '<h3>Removed as you asked (' + d.removals.filter((r) => r.requested).length + ')</h3><p class="muted">A removed stop moves to Backup plans, and you can put it back.</p><ul class="plain">' +
        d.removals.filter((r) => r.requested).map((r) => row('remove', r.itemId, true, r.title, dateLabel(r.date) + (r.booking ? ' · booking (removing it never cancels it)' : ''))).join('') + '</ul>'
      : '') +
    (d.removals.some((r) => !r.requested)
      ? '<h3>Your AI left these out (' + d.removals.filter((r) => !r.requested).length + ')</h3><p class="muted">Nothing is removed unless you tick it. A ticked stop moves to Backup plans, and you can put it back.</p><ul class="plain">' +
        d.removals.filter((r) => !r.requested).map((r) => row('remove', r.itemId, false, r.title, dateLabel(r.date) + (r.booking ? ' · booking (removing it never cancels it)' : ''))).join('') + '</ul>'
      : '') +
    (d.unchangedCount ? '<p class="muted">' + d.unchangedCount + ' already on the trip and unchanged.</p>' : '') +
    '</section>'
  );
}

/**
 * Apply ticked moves after the import apply step has run. Factored out of the
 * confirm handler so automated tests can drive it without a DOM.
 *
 * tickedMoveIds: the item ids whose move checkboxes are ticked.
 * diff: the PlanDiff that carries the moves.
 * repo: the Repo to read and write through.
 * tripId: the trip whose items are being moved.
 */
export async function applyTickedMoves(
  tickedMoveIds: string[],
  diff: PlanDiff,
  repo: Repo,
  tripId: string,
): Promise<void> {
  if (tickedMoveIds.length === 0) return;
  const items = await repo.listTripItems(tripId);
  const days = await repo.listDays(tripId);
  const dayByDate = new Map(days.map((d) => [d.date, d]));

  for (const id of tickedMoveIds) {
    const m = diff.moves.find((x) => x.itemId === id);
    const it = items.find((x) => x.id === id);
    if (!m || !it) continue;
    const targetDay = dayByDate.get(m.toDate);
    if (!targetDay) continue; // no Day record for the target date; skip

    // Determine sortOrder: after the target day's existing bench items.
    const targetItems = items.filter((x) => x.dayId === targetDay.id && x.kind === 'bench');
    let maxOrder = 1000;
    for (const ti of targetItems) {
      if (ti.sortOrder > maxOrder) maxOrder = ti.sortOrder;
    }
    const newOrder = maxOrder + 10;

    // Build the updated item: only dayId, sortOrder, and suggest change.
    const updated: typeof it = {
      ...it,
      dayId: targetDay.id,
      sortOrder: newOrder,
      suggest: m.incomingSuggest.map((x) => ({
        date: x.date,
        rank: x.rank,
        ...(x.startMin !== null ? { startMin: x.startMin } : {}),
      })),
    };

    await repo.saveItem(updated);
    it.dayId = targetDay.id;
    it.sortOrder = newOrder;
    await repo.logEvent(tripId, it.id, 'moved', 'Moved to ' + dateLabel(m.toDate) + ' by import');
  }
}
