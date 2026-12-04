// Applying and recording 'edit' unified undo entries
// (core/edit-undo.ts): the undo for every hand edit surface that
// has no purpose built undo record of its own.
//
// applyEditUndo restores each recorded change under the after
// guard the reflow and weather swap undos already use: a change is
// restored only when the record's current state still matches the
// snapshot the edit left behind (or, for a deletion, when the
// record is still absent). A record edited again since is skipped
// and reported, never silently reverted; a record already back at
// its before state counts as restored. Changes apply in reverse
// order, so an edit that created a day and then items on it unwinds
// items first.
//
// Dependency guard (fix/edit-undo-dependency-guard): when the undo
// is about to remove a record that the same edit created, it first
// checks whether any change in the same payload that references
// that record was skipped. If so, the removal is skipped too: you
// cannot remove a parent record while a child that depends on it
// was left in place because it was edited after the recorded edit.
//
// recordEditUndo is the producer seam: a surface that has just
// written records hands over the changes it made (before and after
// snapshots) and gets back the stored entry, or null when nothing
// actually differed, so a no change save never litters the stack.

import type { Store } from './store';
import {
  differingChanges,
  sameRecordState,
  type EditRecordChange,
  type EditUndoPayload,
} from '../core/edit-undo';
import { unifiedEntryForEditUndo, type UnifiedUndoEntry } from '../core/undo';
import type { UndoHistory } from './undo-history';

export interface EditUndoResult {
  /** Change ids restored to their before state (including changes
   * already there, where the undo's goal state already held). */
  restored: string[];
  /** Change ids left untouched because the record moved on after
   * the recorded edit, or a deleted record's id was taken by a new
   * record. */
  skipped: string[];
}

/**
 * Returns true when the after snapshot of `change` holds a foreign
 * key pointing at `recordId`. The collections that can reference
 * another record are items (dayId, tripId), days (tripId), and
 * field confirmations (itemId, tripId). The check inspects the
 * after snapshot (the state the edit left behind) because that is
 * the state the skipped record currently sits in.
 */
function referencesRecord(change: EditRecordChange, recordId: string): boolean {
  const snapshot = change.after;
  if (snapshot === null) return false;
  const rec = snapshot as Record<string, unknown>;
  if (rec.dayId === recordId) return true;
  if (rec.tripId === recordId) return true;
  if (rec.itemId === recordId) return true;
  return false;
}

export async function applyEditUndo(
  store: Store,
  payload: EditUndoPayload,
): Promise<EditUndoResult> {
  const restored: string[] = [];
  const skipped: string[] = [];
  const changes = [...payload.changes].reverse();
  for (const change of changes) {
    const current = await store.get<Record<string, unknown> & { id: string }>(
      change.collection,
      change.id,
    );
    if (change.after === null) {
      // The edit deleted the record: restore it only while the id
      // is still free. A record sitting there now that matches the
      // before snapshot exactly counts as restored (the undo's goal
      // state already holds), matching the sibling branches; a
      // record that differs is a different, later record, not the
      // deleted one.
      if (current === null) {
        await store.put(change.collection, change.before!);
        restored.push(change.id);
      } else if (change.before !== null && sameRecordState(current, change.before)) {
        restored.push(change.id);
      } else {
        skipped.push(change.id);
      }
      continue;
    }
    if (current === null && change.before === null) {
      // The edit created the record and it is already gone: the
      // undo's goal state already holds.
      restored.push(change.id);
      continue;
    }
    if (current !== null && change.before !== null && sameRecordState(current, change.before)) {
      // Already back at the before state (the change was unwound by
      // hand, or a twin entry restored it): the goal state holds.
      restored.push(change.id);
      continue;
    }
    if (current === null || !sameRecordState(current, change.after)) {
      // Edited again since the recorded edit (or removed since):
      // never clobber the later state.
      skipped.push(change.id);
      continue;
    }
    if (change.before === null) {
      // The edit created the record and it still stands exactly as
      // created: undo removes it — unless another change in the
      // same payload that references this record was skipped
      // (dependency guard). In that case the child record was left
      // in place because it was edited after the recorded edit, and
      // removing the parent would leave the child stored against a
      // record that no longer exists.
      const hasSkippedDependent = payload.changes.some(
        (other) =>
          other !== change &&
          skipped.includes(other.id) &&
          referencesRecord(other, change.id),
      );
      if (hasSkippedDependent) {
        skipped.push(change.id);
      } else {
        await store.remove(change.collection, change.id);
        restored.push(change.id);
      }
    } else {
      await store.put(change.collection, change.before);
      restored.push(change.id);
    }
  }
  return { restored, skipped };
}

/**
 * Record one edit into the trip's unified history. Returns the
 * stored entry, or null when every change was state identical (a
 * save that changed nothing records nothing).
 */
export async function recordEditUndo(
  history: UndoHistory,
  input: {
    tripId: string;
    dayId: string;
    label: string;
    changes: EditRecordChange[];
    createdAtISO?: string;
  },
): Promise<UnifiedUndoEntry | null> {
  const changes = differingChanges(input.changes);
  if (changes.length === 0) return null;
  return history.record(
    unifiedEntryForEditUndo(
      input.tripId,
      input.dayId,
      input.label,
      { changes },
      input.createdAtISO,
    ),
  );
}
