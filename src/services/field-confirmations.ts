// Storage for per field confirmations (core/field-confirmations.ts):
// the 'fieldConfirmations' collection behind two functions the repo
// delegates to. One live record per (trip, item, field): confirming
// a field again replaces the earlier record, so the list a caller
// reads never carries two answers for the same field. Records are
// validated with parseFieldConfirmation at the boundary; malformed
// stored records are skipped on read.
//
// Recording a confirmation also records an 'edit' entry in the
// trip's unified undo history (services/apply-edit-undo.ts): the
// replaced record as a deletion and the new record as a creation,
// so undoing a confirmation restores exactly the confirmation
// state that stood before it, including "none".

import type { Store } from './store';
import {
  fieldConfirmationValue,
  makeFieldConfirmation,
  parseFieldConfirmation,
  type FieldConfirmation,
} from '../core/field-confirmations';
import type { Item } from '../core/types';
import type { NeedsCheckFieldKind } from '../core/needs-check';
import { editChange, type EditRecordChange } from '../core/edit-undo';
import { recordEditUndo } from './apply-edit-undo';
import { UndoHistory } from './undo-history';

export async function recordFieldConfirmation(
  store: Store,
  input: {
    tripId: string;
    itemId: string;
    field: NeedsCheckFieldKind;
    confirmedBy: string;
    confirmedAtISO?: string;
  },
): Promise<FieldConfirmation> {
  const existing = await listFieldConfirmations(store, input.tripId, input.itemId);
  const replaced = existing.find((old) => old.field === input.field) ?? null;

  // Bind the record to the field's value as it stands now, read from
  // the stored item itself: the confirmation expires when that value
  // changes (core/field-confirmations.ts). An item the store does
  // not hold yields an unbound record, which never confers certainty.
  const item = await store.get<Item>('items', input.itemId);
  const record = makeFieldConfirmation({
    ...input,
    value: item ? fieldConfirmationValue(item, input.field) : null,
  });

  // Write the new record before removing the replaced one, so a
  // failure before the write leaves the standing confirmation
  // untouched. The store has no multi-operation transaction at this
  // seam, which is why the order matters.
  await store.put('fieldConfirmations', record);

  for (const old of existing) {
    if (old.field === input.field) await store.remove('fieldConfirmations', old.id);
  }
  // The unified undo entry for this confirmation (see the header):
  // undoing it removes the new record and, when this confirmation
  // replaced an earlier one, restores that earlier record.
  const changes: EditRecordChange[] = [];
  if (replaced) {
    changes.push(
      editChange(
        'fieldConfirmations',
        replaced as unknown as Record<string, unknown> & { id: string },
        null,
      ),
    );
  }
  changes.push(
    editChange('fieldConfirmations', null, record as unknown as Record<string, unknown> & {
      id: string;
    }),
  );
  await recordEditUndo(new UndoHistory(store), {
    tripId: input.tripId,
    dayId: item?.dayId ?? '',
    label: 'Field confirmation',
    changes,
  });
  return record;
}

export async function listFieldConfirmations(
  store: Store,
  tripId: string,
  itemId?: string,
): Promise<FieldConfirmation[]> {
  const all = await store.all<FieldConfirmation>('fieldConfirmations');
  const parsed: FieldConfirmation[] = [];
  for (const raw of all) {
    const record = parseFieldConfirmation(raw);
    if (!record || record.tripId !== tripId) continue;
    if (itemId !== undefined && record.itemId !== itemId) continue;
    parsed.push(record);
  }
  return parsed.sort(
    (a, b) => a.confirmedAtISO.localeCompare(b.confirmedAtISO) || a.id.localeCompare(b.id),
  );
}
