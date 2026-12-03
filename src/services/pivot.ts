// Applies and undoes weather pivot resolutions (core/pivot.ts)
// through the repo. Applying is exactly the ordinary branch
// resolution path (core/branches.ts resolveBranch): the branch
// record takes the chosen option, the losing side's planned items
// demote or move to the bench, bookings on the losing side are kept
// and flagged, and the resolution's exact undo record comes back
// for the caller to hold. Undoing is the mirror discipline of
// swapBranchResolution without the second resolution: the record is
// validated (provenance, shape, completeness), the baseline is
// restored by replay (an item edited since the resolution is
// skipped and reported, never clobbered), and the branch returns
// to unselected, an open fork again. Nothing here invents a state:
// a record that fails validation refuses the undo whole, with its
// reason, rather than restoring a guessed subset.

import {
  planBaselineRestore,
  resolveBranch,
  validateBranchUndo,
  type BranchResolution,
  type BranchResolutionUndo,
  type SkippedItem,
} from '../core/branches';
import type { Branch, Day, Item, ItemEvent } from '../core/types';
import type { Repo } from './repo';

/**
 * Apply a pivot resolution: resolve the branch to the chosen
 * option and persist every piece of it (branch patch, item
 * patches, events), the same writes the evening pack's resolve
 * makes. Returns the resolution, whose undo record and flagged
 * bookings the caller keeps for the card.
 */
export async function applyPivotResolution(
  repo: Repo,
  args: {
    branch: Branch;
    optionId: string;
    items: readonly Item[];
    events: readonly ItemEvent[];
  },
): Promise<BranchResolution> {
  const resolution = resolveBranch(
    args.branch,
    args.optionId,
    args.items as Item[],
    args.events as ItemEvent[],
  );
  await repo.saveBranch({ ...args.branch, ...resolution.branchPatch.changes });
  const byId = new Map(args.items.map((i) => [i.id, i] as const));
  for (const patch of resolution.itemPatches) {
    const target = byId.get(patch.itemId);
    if (target) await repo.saveItem({ ...target, ...patch.changes });
  }
  for (const event of resolution.events) {
    await repo.logEvent(event.tripId, event.itemId, event.type, event.detail);
  }
  return resolution;
}

export type PivotUndoResult =
  | { ok: true; restoredItemIds: string[]; skipped: SkippedItem[] }
  | { ok: false; reason: string };

/**
 * Undo a pivot resolution inside its window: restore the recorded
 * baseline exactly and reopen the fork. The caller gates the
 * window itself (core pivotUndoGate); this function revalidates
 * the record against the branch and items as they stand now, so a
 * stale or altered record refuses rather than restoring wrongly.
 */
export async function undoPivotResolution(
  repo: Repo,
  args: {
    day: Day;
    branch: Branch;
    items: readonly Item[];
    undo: BranchResolutionUndo;
  },
): Promise<PivotUndoResult> {
  const { day, branch, items, undo } = args;
  if (branch.dayId !== day.id || branch.tripId !== day.tripId) {
    return { ok: false, reason: 'This branch does not belong to this day.' };
  }
  if (branch.selectedOptionId === null || undo.chosenOptionId !== branch.selectedOptionId) {
    return {
      ok: false,
      reason: 'There is no exact record of what this resolution changed, so it cannot be undone without guessing.',
    };
  }
  const invalid = validateBranchUndo(branch, undo, items as Item[]);
  if (invalid) return { ok: false, reason: invalid };
  const plan = planBaselineRestore(branch, items as Item[], undo);
  const currentById = new Map(items.map((i) => [i.id, i] as const));
  for (const restored of plan.restoredItems) {
    const current = currentById.get(restored.id);
    if (current && JSON.stringify(current) !== JSON.stringify(restored)) {
      await repo.saveItem(restored);
    }
  }
  await repo.saveBranch({ ...branch, selectedOptionId: null });
  for (const itemId of plan.restoredItemIds) {
    await repo.logEvent(
      branch.tripId,
      itemId,
      'restored',
      'Weather pivot choice undone; the fork is open again and this item is back as the resolution found it.',
    );
  }
  return { ok: true, restoredItemIds: plan.restoredItemIds, skipped: plan.skipped };
}
