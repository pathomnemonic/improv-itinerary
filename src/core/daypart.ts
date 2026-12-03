// Loose dayparts for bench picks, and forks made from picks.
//
// A daypart is a preference, not an appointment (panel decision,
// Nov 29, 2026: the GenAI pair, Claude Opus 4.6 and GPT 6.1 Sol,
// unanimous). A pick that carries one keeps startMin null; the
// journey seats it inside its window's free time as a flexible band
// and never prints a clock time for it. The windows are the builder's
// own (DAYPART_WINDOWS in core/builder.ts), so a daypart means the
// same span in the builder, the Plan view, and the journey.
//
// Forks from picks: when two or more of a day's picks share a
// daypart, Plan offers (never imposes) "Make these alternatives?"
// Confirming builds a real Branch through the existing model, the
// same shape the authored sample forks use, with each pick on its
// own option. The fork can be undone back into ordinary picks.
//
// Pure: nothing here writes to storage. Callers apply the returned
// branch and patches through their own store.

import { DAYPART_WINDOWS } from './builder';
import type { Branch, Daypart, Item } from './types';

export const DAYPART_LABEL: Record<Daypart, string> = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
};

export const DAYPARTS: readonly Daypart[] = ['morning', 'afternoon', 'evening'];

/** The builder window a daypart names, in minutes after midnight. */
export function daypartWindow(daypart: Daypart): { startMin: number; endMin: number } {
  const win = DAYPART_WINDOWS.find((w) => w.key === daypart);
  // DAYPART_WINDOWS covers every Daypart by construction; the fall
  // back only satisfies the type checker.
  return win ? { startMin: win.startMin, endMin: win.endMin } : { startMin: 0, endMin: 0 };
}

/** The pick's loose daypart, or null for an Anytime pick. Only bench
 * items carry one; anything else reads as null whatever is stored. */
export function daypartOfPick(item: Item): Daypart | null {
  if (item.kind !== 'bench') return null;
  return item.daypart ?? null;
}

/** A pick that can take a daypart and join a fork: a planned bench
 * item not already on a branch. */
function isLoosePick(item: Item): boolean {
  return item.kind === 'bench' && item.status === 'planned' && item.branchId === null;
}

export interface ForkOfferGroup {
  daypart: Daypart;
  /** The day's picks sharing this daypart, in bench order. */
  picks: Item[];
}

/**
 * The fork offers for one day's items: one group per daypart shared
 * by two or more loose picks. Groups come in daypart order; picks
 * inside a group keep bench order (sortOrder, then id), so the offer
 * the traveler sees is deterministic.
 */
export function forkOfferGroups(items: readonly Item[]): ForkOfferGroup[] {
  const groups: ForkOfferGroup[] = [];
  for (const daypart of DAYPARTS) {
    const picks = items
      .filter((i) => isLoosePick(i) && daypartOfPick(i) === daypart)
      .sort((a, b) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    if (picks.length >= 2) groups.push({ daypart, picks });
  }
  return groups;
}

export interface ItemPatch {
  itemId: string;
  changes: Partial<Item>;
}

export interface ForkFromPicks {
  branch: Branch;
  patches: ItemPatch[];
}

/**
 * Build the fork for one offer group: a Branch in the existing model
 * (scope follows the daypart the way the authored branches scope
 * theirs: an evening fork is an evening branch, the rest are block
 * branches), one option per pick labeled with the pick's title, no
 * selection yet, marked origin 'picks' so Plan can offer its undo.
 * The patches put each pick on its option; the picks keep their
 * daypart and stay untimed, so the journey seats the fork inside
 * the daypart window.
 */
export function buildForkFromPicks(input: {
  tripId: string;
  dayId: string;
  daypart: Daypart;
  picks: readonly Item[];
  createdBy: string;
  makeId: (prefix: string) => string;
}): ForkFromPicks {
  const { tripId, dayId, daypart, picks, createdBy, makeId } = input;
  const branchId = makeId('branch');
  const options = picks.map((p) => ({ id: makeId('option'), label: p.title }));
  const branch: Branch = {
    id: branchId,
    tripId,
    dayId,
    label: DAYPART_LABEL[daypart] + ' choice',
    scope: daypart === 'evening' ? 'evening' : 'block',
    options,
    selectedOptionId: null,
    createdBy,
    origin: 'picks',
  };
  const patches: ItemPatch[] = picks.map((p, idx) => ({
    itemId: p.id,
    changes: { branchId, branchOptionId: options[idx].id },
  }));
  return { branch, patches };
}

/**
 * The patches that undo a fork: every member item comes off the
 * branch and stands as an ordinary pick again (its daypart stays;
 * that was the pick's own preference before the fork existed). The
 * caller deletes the branch record itself.
 */
export function undoForkPatches(
  branch: Branch,
  items: readonly Item[],
): ItemPatch[] {
  return items
    .filter((i) => i.branchId === branch.id)
    .map((i) => ({
      itemId: i.id,
      changes: { branchId: null, branchOptionId: null },
    }));
}
