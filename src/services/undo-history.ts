// Persistent unified undo history (core/undo.ts): one stack per
// trip, backed by the Store's 'undoEntries' collection, so an undo
// record survives a reload instead of living only in an app shell
// memory field. Records are validated with parseUnifiedUndoEntry at
// every boundary: a malformed stored record is skipped on read and
// refused on write, never trusted.
//
// The stack is capped per trip (UNDO_HISTORY_CAP): recording past
// the cap drops the oldest entries for that trip. Other trips are
// never touched.
//
// Ordering: entries sort by (createdAtISO, seq), where seq is a
// monotonic per trip sequence record() assigns (the max seq among
// the trip's stored entries, plus one). Two entries recorded in the
// same instant therefore keep their insertion order as newest last,
// instead of falling back to random id order.
//
// Consumption removes the entry (pop, removeEntry, undoLastFrom
// History below). The entry's undoneAtISO field is NOT set on
// consumption: it is reserved for the future synced shape, where
// consuming will be a tombstone style update instead of a delete
// (see the field's note in core/undo.ts).

import type { Store } from './store';
import type { Repo } from './repo';
import {
  editUndoFromEntry,
  parseUnifiedUndoEntry,
  reflowUndoFromEntry,
  type UnifiedUndoEntry,
} from '../core/undo';
import type { ReflowUndo } from '../core/reflow';
import type { EditUndoPayload } from '../core/edit-undo';
import { undoDisruptionPlan } from './apply-disruption';
import { applyEditUndo } from './apply-edit-undo';

export const UNDO_HISTORY_CAP = 50;

export interface UndoOutcome {
  restored: string[];
  skipped: string[];
}

function byNewest(a: UnifiedUndoEntry, b: UnifiedUndoEntry): number {
  return (
    b.createdAtISO.localeCompare(a.createdAtISO) ||
    (b.seq ?? 0) - (a.seq ?? 0) ||
    b.id.localeCompare(a.id)
  );
}

/** The live entries for one trip out of a raw collection read:
 * parsed, this trip only, not yet undone, newest first. Shared by
 * list() and record() so the two can never drift on what counts as
 * a live entry. */
function liveEntries(
  all: readonly (UnifiedUndoEntry | null | undefined)[],
  tripId: string,
): UnifiedUndoEntry[] {
  const parsed: UnifiedUndoEntry[] = [];
  for (const raw of all) {
    const entry = parseUnifiedUndoEntry(raw);
    if (entry && entry.tripId === tripId && entry.undoneAtISO === null) parsed.push(entry);
  }
  return parsed.sort(byNewest);
}

export class UndoHistory {
  private store: Store;

  constructor(store: Store) {
    this.store = store;
  }

  /** Every live (not yet undone) entry for the trip, newest first. */
  async list(tripId: string): Promise<UnifiedUndoEntry[]> {
    const all = await this.store.all<UnifiedUndoEntry>('undoEntries');
    return liveEntries(all, tripId);
  }

  /** The newest live entry for the trip (optionally for one day). */
  async latest(tripId: string, dayId?: string): Promise<UnifiedUndoEntry | null> {
    const entries = await this.list(tripId);
    return entries.find((e) => dayId === undefined || e.dayId === dayId) ?? null;
  }

  /**
   * The newest live entry that actually carries a ReflowUndo
   * (optionally for one day), with the undo rehydrated. Entries of
   * other kinds (branch, generic) are skipped, never treated as the
   * day's reflow undo: taking only the single newest entry would
   * let any non reflow entry sitting on top hide every reflow undo
   * beneath it for that day (head of line blocking). No production
   * writer records branch entries into this history today (branch
   * resolutions keep their undo in the app shell's session map), so
   * the skip is defense for future or synced entries, and it costs
   * nothing while only reflow and disruption entries exist.
   */
  async latestReflow(
    tripId: string,
    dayId?: string,
  ): Promise<{ entry: UnifiedUndoEntry; undo: ReflowUndo } | null> {
    const entries = await this.list(tripId);
    for (const entry of entries) {
      if (dayId !== undefined && entry.dayId !== dayId) continue;
      const undo = reflowUndoFromEntry(entry);
      if (undo) return { entry, undo };
    }
    return null;
  }

  /**
   * The newest live 'edit' entry for the trip (optionally for one
   * day; the empty dayId matches only trip level entries), with the
   * payload rehydrated.
   */
  async latestEdit(
    tripId: string,
    dayId?: string,
  ): Promise<{ entry: UnifiedUndoEntry; edit: EditUndoPayload } | null> {
    const entries = await this.list(tripId);
    for (const entry of entries) {
      if (dayId !== undefined && entry.dayId !== dayId) continue;
      const edit = editUndoFromEntry(entry);
      if (edit) return { entry, edit };
    }
    return null;
  }

  /**
   * The newest live entry this module's dispatcher can apply
   * (optionally for one day): a reflow or disruption entry with its
   * ReflowUndo, or an edit entry with its EditUndoPayload. Branch
   * and generic entries are skipped, never treated as applicable:
   * a branch swap needs its branch record and day context, which
   * this seam does not have.
   */
  async latestApplicable(
    tripId: string,
    dayId?: string,
  ): Promise<
    | { entry: UnifiedUndoEntry; undo: ReflowUndo; edit: null }
    | { entry: UnifiedUndoEntry; undo: null; edit: EditUndoPayload }
    | null
  > {
    const entries = await this.list(tripId);
    for (const entry of entries) {
      if (dayId !== undefined && entry.dayId !== dayId) continue;
      const undo = reflowUndoFromEntry(entry);
      if (undo) return { entry, undo, edit: null };
      const edit = editUndoFromEntry(entry);
      if (edit) return { entry, undo: null, edit };
    }
    return null;
  }

  /**
   * Apply one entry through the seam matching its kind: reflow and
   * disruption entries through undoDisruptionPlan (the same path
   * undoLastFromHistory uses), edit entries through applyEditUndo
   * over this history's own store. Returns the { restored, skipped }
   * outcome from the apply function, or null for kinds this seam
   * cannot apply (branch, generic) and for entries whose payload no
   * longer parses. Does NOT consume the entry: the caller removes it
   * once the apply has run.
   */
  async applyEntry(entry: UnifiedUndoEntry, repo: Repo): Promise<UndoOutcome | null> {
    const undo = reflowUndoFromEntry(entry);
    if (undo) {
      return undoDisruptionPlan(repo, entry.dayId, undo);
    }
    const edit = editUndoFromEntry(entry);
    if (edit) {
      return applyEditUndo(this.store, edit);
    }
    return null;
  }

  /**
   * Record an entry, then enforce the per trip cap. The entry is
   * stored with the trip's next sequence number (see the header):
   * any seq the caller supplied is replaced, so the stored order is
   * always the order record() was called in. Re recording an id that
   * is already stored keeps that entry's existing seq, so an update
   * never reorders the stack.
   */
  async record(entry: UnifiedUndoEntry): Promise<UnifiedUndoEntry> {
    const parsed = parseUnifiedUndoEntry(entry);
    if (!parsed) throw new Error('Refusing to record a malformed unified undo entry.');
    const stored = await this.store.all<UnifiedUndoEntry>('undoEntries');
    let maxSeq = 0;
    let existingSeq: number | undefined;
    for (const raw of stored) {
      if (!raw || raw.tripId !== parsed.tripId) continue;
      const seq = typeof raw.seq === 'number' && Number.isInteger(raw.seq) ? raw.seq : 0;
      if (seq > maxSeq) maxSeq = seq;
      if (raw.id === parsed.id) existingSeq = seq > 0 ? seq : undefined;
    }
    const withSeq: UnifiedUndoEntry = { ...parsed, seq: existingSeq ?? maxSeq + 1 };
    await this.store.put('undoEntries', withSeq);
    // Enforce the cap from the scan above, updated with the entry
    // just written, instead of reading the whole collection a second
    // time through list() (pass 3 slice 20): record() is on the
    // traveler's apply path, and the collection holds every trip's
    // entries, so the doubled full scan grew with the traveler's
    // whole history, not with this trip's stack.
    const afterWrite = stored.filter((raw) => !raw || raw.id !== withSeq.id);
    afterWrite.push(withSeq);
    const entries = liveEntries(afterWrite, parsed.tripId);
    for (const excess of entries.slice(UNDO_HISTORY_CAP)) {
      await this.store.remove('undoEntries', excess.id);
    }
    return withSeq;
  }

  /** Remove and return the newest live entry for the trip. */
  async pop(tripId: string, dayId?: string): Promise<UnifiedUndoEntry | null> {
    const entry = await this.latest(tripId, dayId);
    if (!entry) return null;
    await this.store.remove('undoEntries', entry.id);
    return entry;
  }

  /** Remove one entry by id, whatever trip it belongs to. */
  async removeEntry(id: string): Promise<void> {
    await this.store.remove('undoEntries', id);
  }

  /** Drop every entry for the trip. */
  async clear(tripId: string): Promise<void> {
    const all = await this.store.all<UnifiedUndoEntry>('undoEntries');
    for (const raw of all) {
      if (raw && raw.tripId === tripId) await this.store.remove('undoEntries', raw.id);
    }
  }
}

/**
 * Undo the newest applicable history entry for a trip, through the
 * repo. Only 'reflow' and 'disruption' entries are applied here:
 * both carry a ReflowUndo, applied by the same undoDisruptionPlan
 * path the session undo uses. The scan skips entries it cannot
 * apply (a 'branch' or 'generic' entry, or a reflow entry whose
 * payload no longer parses) instead of stopping at them: those
 * entries are left in place, exactly the applied entry is consumed
 * by id, and only after its undo applies. Branch swaps need their
 * branch record and day context, which this seam does not have, and
 * are never guessed at.
 *
 * @deprecated Kept only for the reflow-only seam its existing tests
 * pin. The traveler's undo is the unified stack:
 * undoLastUnifiedFromHistory below, which is what the app shell
 * calls. New code must use that one: reaching for this function
 * makes edit undos silently invisible (pass 3 slice 20).
 */
export async function undoLastFromHistory(
  history: UndoHistory,
  repo: Repo,
  tripId: string,
): Promise<{ entry: UnifiedUndoEntry; outcome: UndoOutcome } | null> {
  const found = await history.latestReflow(tripId);
  if (!found) return null;
  const outcome = await undoDisruptionPlan(repo, found.entry.dayId, found.undo);
  await history.removeEntry(found.entry.id);
  return { entry: found.entry, outcome };
}

/**
 * Undo the newest applicable entry for a trip (optionally for one
 * day), whatever applicable kind it is: the single stack the
 * traveler faces. The scan skips entries it cannot apply (branch,
 * generic, or a payload that no longer parses) instead of stopping
 * at them, consumes exactly the entry it applied, and only after
 * its undo applies. An edit entry whose every change is skipped by
 * the after guard still counts as applied and is consumed: its
 * moment has passed, and leaving it would block the stack behind
 * it forever.
 */
export async function undoLastUnifiedFromHistory(
  history: UndoHistory,
  repo: Repo,
  tripId: string,
  dayId?: string,
): Promise<{ entry: UnifiedUndoEntry; outcome: UndoOutcome } | null> {
  const found = await history.latestApplicable(tripId, dayId);
  if (!found) return null;
  const outcome = await history.applyEntry(found.entry, repo);
  if (!outcome) return null;
  await history.removeEntry(found.entry.id);
  return { entry: found.entry, outcome };
}
