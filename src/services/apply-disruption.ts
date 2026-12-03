// Applies a disruption plan (core/disruption.ts) through the repo, and
// undoes one. The plan itself is pure: it carries the day's full item
// list with changes applied, the events to log, and the exact undo
// record. Applying writes only the items that actually changed and logs
// the plan's events; undoing runs undoReflow over the day's current
// items and writes back only what the undo restores.
//
// The event log is append only: undo does not erase the disruption's
// events, it adds the undo's own 'restored' events, exactly like the
// stay longer undo on the Today view.

import type { Repo } from './repo';
import type { Item } from '../core/types';
import { undoReflow, type ReflowUndo } from '../core/reflow';
import type { DisruptionPlan } from '../core/disruption';
import type { MultiDayDisruptionPlan } from '../core/multiday-disruption';

function changed(before: Item, after: Item): boolean {
  return (
    before.startMin !== after.startMin ||
    before.endMin !== after.endMin ||
    before.status !== after.status
  );
}

/**
 * Returns true when the item in the repo still matches the snapshot
 * the preview was built from, on the fields a reflow touches.
 * A missing item (deleted since the render) counts as a mismatch.
 */
function snapshotMatches(snapshot: Item, current: Item | undefined): boolean {
  if (!current) return false;
  return (
    snapshot.startMin === current.startMin &&
    snapshot.endMin === current.endMin &&
    snapshot.status === current.status
  );
}

export interface ApplyDisruptionResult {
  applied: true;
  undo: ReflowUndo;
}

export interface ApplyDisruptionStale {
  applied: false;
  staleIds: string[];
}

export async function applyDisruptionPlan(
  repo: Repo,
  before: Item[],
  plan: DisruptionPlan,
): Promise<ReflowUndo>;
export async function applyDisruptionPlan(
  repo: Repo,
  before: Item[],
  plan: DisruptionPlan,
  options: { revisionCheck: true },
): Promise<ApplyDisruptionResult | ApplyDisruptionStale>;
export async function applyDisruptionPlan(
  repo: Repo,
  before: Item[],
  plan: DisruptionPlan,
  options?: { revisionCheck: true },
): Promise<ReflowUndo | ApplyDisruptionResult | ApplyDisruptionStale> {
  // When revision check is requested, re-read the affected items from
  // the repo and verify each still matches the snapshot the preview was
  // built from. On mismatch, abandon the apply so the caller can
  // re-render a fresh preview instead of silently overwriting an item
  // the traveler (or another flow) changed after the render.
  if (options?.revisionCheck) {
    const beforeById = new Map(before.map((i) => [i.id, i] as const));
    const affectedIds = plan.result.items
      .filter((item) => {
        const prior = beforeById.get(item.id);
        return prior && changed(prior, item);
      })
      .map((item) => item.id);

    if (affectedIds.length > 0) {
      // Re-read the day's items once; the set of affected ids is
      // typically small but a single list read is cheaper than N
      // individual reads and consistent within itself.
      const dayId = before[0]?.dayId;
      const currentItems = dayId ? await repo.listItems(dayId) : [];
      const currentById = new Map(currentItems.map((i) => [i.id, i] as const));

      const staleIds: string[] = [];
      for (const id of affectedIds) {
        const snapshot = beforeById.get(id);
        if (snapshot && !snapshotMatches(snapshot, currentById.get(id))) {
          staleIds.push(id);
        }
      }
      if (staleIds.length > 0) {
        return { applied: false, staleIds };
      }
    }

    // Snapshot is still current; proceed with the write.
    const beforeByIdFinal = new Map(before.map((i) => [i.id, i] as const));
    for (const item of plan.result.items) {
      const prior = beforeByIdFinal.get(item.id);
      if (prior && changed(prior, item)) await repo.saveItem(item);
    }
    for (const event of plan.result.events) {
      await repo.logEvent(event.tripId, event.itemId, event.type, event.detail);
    }
    return { applied: true, undo: plan.result.undo };
  }

  // Legacy path (no revision check): write unconditionally, as before.
  const beforeById = new Map(before.map((i) => [i.id, i] as const));
  for (const item of plan.result.items) {
    const prior = beforeById.get(item.id);
    if (prior && changed(prior, item)) await repo.saveItem(item);
  }
  for (const event of plan.result.events) {
    await repo.logEvent(event.tripId, event.itemId, event.type, event.detail);
  }
  return plan.result.undo;
}

export interface MultiDayApplyResult {
  /** One undo per day that applied, in plan order. */
  undos: { dayId: string; undo: ReflowUndo }[];
  /** Days left exactly as they now stand because an item on the
   * day changed after the preview was rendered. */
  staleDays: { dayId: string; staleIds: string[] }[];
}

export async function applyMultiDayDisruptionPlan(
  repo: Repo,
  items: Item[],
  multi: MultiDayDisruptionPlan,
): Promise<MultiDayApplyResult> {
  const undos: { dayId: string; undo: ReflowUndo }[] = [];
  const staleDays: { dayId: string; staleIds: string[] }[] = [];
  for (const dayPlan of multi.dayPlans) {
    const before = items.filter((i) => i.dayId === dayPlan.day.id);
    // The revision check the single day path runs, per day (pass 3
    // slice 21): this path used to write through the legacy overload,
    // so an edit the traveler made on a later day while reviewing
    // the plan was silently overwritten by the apply. A stale day is
    // now skipped and reported, never written; the days around it
    // still apply, and the caller re-renders the stale day's preview.
    const result = await applyDisruptionPlan(repo, before, dayPlan.plan, {
      revisionCheck: true,
    });
    if (result.applied) {
      undos.push({ dayId: dayPlan.day.id, undo: result.undo });
    } else {
      staleDays.push({ dayId: dayPlan.day.id, staleIds: result.staleIds });
    }
  }
  return { undos, staleDays };
}

export async function undoMultiDayDisruptionPlan(
  repo: Repo,
  undos: { dayId: string; undo: ReflowUndo }[],
): Promise<{ restored: string[]; skipped: string[] }> {
  const restored: string[] = [];
  const skipped: string[] = [];
  for (const entry of [...undos].reverse()) {
    const result = await undoDisruptionPlan(repo, entry.dayId, entry.undo);
    restored.push(...result.restored);
    skipped.push(...result.skipped);
  }
  return { restored, skipped };
}

/**
 * Undo one day's disruption plan. The result names what happened:
 * the ids actually written back, and the ids undoReflow skipped
 * because the item was edited after the disruption (its after
 * snapshot no longer matches). Skips are the caller's to surface:
 * a skipped item stays exactly as the traveler last left it, and
 * an undo that reports nothing reads as one that restored
 * everything.
 */
export async function undoDisruptionPlan(
  repo: Repo,
  dayId: string,
  undo: ReflowUndo,
): Promise<{ restored: string[]; skipped: string[] }> {
  const current = await repo.listItems(dayId);
  const { items: restored, events, skipped } = undoReflow(current, undo);
  const currentById = new Map(current.map((i) => [i.id, i] as const));
  const restoredIds: string[] = [];
  for (const item of restored) {
    const prior = currentById.get(item.id);
    if (prior && changed(prior, item)) {
      await repo.saveItem(item);
      restoredIds.push(item.id);
    }
  }
  for (const event of events) {
    await repo.logEvent(event.tripId, event.itemId, event.type, event.detail);
  }
  return { restored: restoredIds, skipped };
}
