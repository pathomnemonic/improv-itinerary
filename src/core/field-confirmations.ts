// Per field confirmation state for stored booking items (owner
// ruling, Nov 29, 2026: uuid keys with real columns for shared and
// synced data; see the NOT APPLIED migration at the end of
// supabase/schema.sql for the remote shape, daybench.field_confirmations).
//
// core/needs-check.ts derives a certainty for a booking's high
// consequence fields from the item alone. That derivation cannot
// know the traveler has since checked a field against the real
// confirmation. A FieldConfirmation is that stored fact: one record
// per (item, field), written when the traveler marks the field as
// checked. Applied over a NeedsCheck (applyConfirmations below, and
// needsCheckForItem's optional confirmations parameter), a confirmed
// field's certainty becomes 'certain' and it leaves the needs check
// list. Every other field keeps its derived certainty exactly.
//
// Purity: inputs are never mutated.

import { newId } from './types';
import type { Item } from './types';
import type { FieldCertainty, NeedsCheck, NeedsCheckFieldKind } from './needs-check';

export const NEEDS_CHECK_FIELDS: readonly NeedsCheckFieldKind[] = [
  'date',
  'time',
  'terminal-or-station',
  'address',
  'cancellation-deadline',
];

export interface FieldConfirmation {
  id: string;
  tripId: string;
  itemId: string;
  field: NeedsCheckFieldKind;
  /** The certainty a confirmation confers: always 'certain'. Kept as
   * a stored column (the remote table's certainty column) so a future
   * state can be represented without a shape change. */
  certainty: Extract<FieldCertainty, 'certain'>;
  confirmedBy: string;
  confirmedAtISO: string;
  /** The confirmed field's value at confirmation time, in the
   * canonical shape fieldConfirmationValue computes. A confirmation
   * is for a value, not for a field name forever: it confers
   * certainty only while the field still holds exactly this value,
   * and expires the moment the field is edited. Records written
   * before value binding existed carry null and never confer
   * certainty: their value cannot be proven, so the field is asked
   * about again rather than trusted. */
  value: string | null;
}

/**
 * The canonical value of one needs check field on an item, the
 * string a confirmation binds to. Deliberately built only from the
 * item itself (and its day id, which a move between days changes),
 * so the value computed when the traveler confirms and the value
 * computed when the confirmation is later applied always agree.
 */
export function fieldConfirmationValue(item: Item, field: NeedsCheckFieldKind): string {
  const b = item.booking;
  switch (field) {
    case 'date':
      return (b?.subtype === 'hotel' ? (b.checkInDate ?? '') : '') + '|' + item.dayId;
    case 'time':
      return [item.startMin ?? '', item.endMin ?? '', b?.departureUtc ?? '', b?.arrivalUtc ?? ''].join(
        '|',
      );
    case 'terminal-or-station':
      return b?.terminal ?? '';
    case 'address':
      return b?.address ?? '';
    case 'cancellation-deadline':
      return b?.cancellationDeadlineISO ?? '';
  }
}

export function makeFieldConfirmation(input: {
  tripId: string;
  itemId: string;
  field: NeedsCheckFieldKind;
  confirmedBy: string;
  confirmedAtISO?: string;
  id?: string;
  /** The field's value at confirmation time
   * (fieldConfirmationValue). Omit only for records that should
   * never confer certainty. */
  value?: string | null;
}): FieldConfirmation {
  return {
    id: input.id ?? newId('confirm'),
    tripId: input.tripId,
    itemId: input.itemId,
    field: input.field,
    certainty: 'certain',
    confirmedBy: input.confirmedBy,
    confirmedAtISO: input.confirmedAtISO ?? new Date().toISOString(),
    value: input.value ?? null,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Strict parse at the storage boundary: the record, or null. */
export function parseFieldConfirmation(raw: unknown): FieldConfirmation | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== 'string' || raw.id === '') return null;
  if (typeof raw.tripId !== 'string' || raw.tripId === '') return null;
  if (typeof raw.itemId !== 'string' || raw.itemId === '') return null;
  if (!NEEDS_CHECK_FIELDS.includes(raw.field as NeedsCheckFieldKind)) return null;
  if (raw.certainty !== undefined && raw.certainty !== 'certain') return null;
  if (typeof raw.confirmedBy !== 'string') return null;
  if (typeof raw.confirmedAtISO !== 'string' || Number.isNaN(Date.parse(raw.confirmedAtISO))) {
    return null;
  }
  return {
    id: raw.id,
    tripId: raw.tripId,
    itemId: raw.itemId,
    field: raw.field as NeedsCheckFieldKind,
    certainty: 'certain',
    confirmedBy: raw.confirmedBy,
    confirmedAtISO: raw.confirmedAtISO,
    value: typeof raw.value === 'string' ? raw.value : null,
  };
}

/**
 * Apply one item's confirmations over a derived needs check. Only
 * records naming `itemId` count: a confirmation for another item
 * never leaks. A confirmation confers certainty only for the value
 * it was made against: `currentValue` supplies each field's current
 * canonical value (fieldConfirmationValue), and a record whose
 * stored value no longer matches, or which carries no value at all,
 * has expired and leaves the field's derived certainty untouched,
 * so the traveler is asked to check the new value. A confirmed
 * field's assessment becomes 'certain' (with the empty message a
 * certain assessment carries), so it leaves `fields`; unconfirmed
 * fields are returned untouched.
 */
export function applyConfirmations(
  needsCheck: NeedsCheck,
  confirmations: readonly FieldConfirmation[],
  itemId: string,
  currentValue?: (field: NeedsCheckFieldKind) => string | null,
): NeedsCheck {
  const confirmed = new Set(
    confirmations
      .filter(
        (c) =>
          c.itemId === itemId &&
          c.value !== null &&
          currentValue !== undefined &&
          currentValue(c.field) === c.value,
      )
      .map((c) => c.field),
  );
  if (confirmed.size === 0) return needsCheck;
  const assessments = needsCheck.assessments.map((a) =>
    confirmed.has(a.field) && a.certainty !== 'certain'
      ? { ...a, certainty: 'certain' as FieldCertainty, message: '' }
      : a,
  );
  const fields = assessments
    .filter((a) => a.certainty !== 'certain')
    .map((a) => ({
      field: a.field,
      label: a.label,
      certainty: a.certainty as Exclude<FieldCertainty, 'certain'>,
      message: a.message,
      value: a.value,
    }));
  return { fields, assessments, hasNeedsCheck: fields.length > 0 };
}
