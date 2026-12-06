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

export function normTitle(t: string): string {
  return t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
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
}
export interface PlanDiff {
  adds: DiffAdd[];
  changes: DiffChange[];
  removals: DiffRemoval[];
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
  const matched = new Set<string>();
  const matchedEntries = new Set<PlanItem>();
  let unchanged = 0;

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
    const date = idea.suggest[0]?.date ?? plan.startDate;
    // Ideas match on title anywhere on the trip: they may have been scheduled.
    const hit = items.find((i) => i.status !== 'dropped' && normTitle(i.title) === normTitle(idea.title));
    if (hit) {
      matched.add(hit.id);
      matchedEntries.add(idea);
      unchanged += 1;
    } else adds.push({ date, title: idea.title, when: 'idea', idea: true });
  }

  // Removals: stops on a day the reply covers that the reply no longer has.
  const removals: DiffRemoval[] = [];
  for (const it of items) {
    if (it.status !== 'planned' || it.kind === 'bench' || matched.has(it.id)) continue;
    const day = dayById.get(it.dayId);
    if (!day || !planDates.has(day.date)) continue;
    removals.push({ itemId: it.id, title: it.title, date: day.date, booking: it.kind === 'booking' });
  }
  return { adds, changes, removals, unchangedCount: unchanged, matchedEntries };
}

/** The plan with everything already on the trip taken out, ready to add. */
export function planAddsOnly(plan: ImportPlan, diff: PlanDiff): ImportPlan {
  const keep = (e: PlanEntry): boolean => !('item' in e) || !diff.matchedEntries.has(e.item);
  return {
    ...plan,
    days: plan.days.map((d) => ({ ...d, entries: d.entries.filter(keep) })),
    ideas: plan.ideas.filter((i) => !diff.matchedEntries.has(i)),
  };
}

export function diffIsEmpty(d: PlanDiff): boolean {
  return d.adds.length === 0 && d.changes.length === 0 && d.removals.length === 0;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** The review: three plain lists. Additions are on, changes are on, removals
 *  are OFF until the traveler ticks them. */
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
    (d.removals.length
      ? '<h3>Your AI left these out (' + d.removals.length + ')</h3><p class="muted">Nothing is removed unless you tick it. A ticked stop moves to Backup plans, and you can put it back.</p><ul class="plain">' +
        d.removals.map((r) => row('remove', r.itemId, false, r.title, dateLabel(r.date) + (r.booking ? ' · booking (removing it never cancels it)' : ''))).join('') + '</ul>'
      : '') +
    (d.unchangedCount ? '<p class="muted">' + d.unchangedCount + ' already on the trip and unchanged.</p>' : '') +
    '</section>'
  );
}
