// The type specific fields in the stop editor: a kind picker for a booking
// and the inputs that kind uses (core/booking-fields.ts). Pure HTML in, a
// patched booking out, so it can be tested without a page.

import { BOOKING_KINDS, KIND_LABEL, fieldsFor, isBookingKind, readPartySize } from '../core/booking-fields';
import type { BookingDetails, BookingKind } from '../core/types';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** The inputs for one kind, prefilled from the booking. */
export function kindFieldsHtml(kind: BookingKind | undefined, booking: BookingDetails): string {
  return fieldsFor(kind)
    .map((spec) => {
      const v = booking[spec.key as keyof BookingDetails];
      const value = typeof v === 'number' ? String(v) : typeof v === 'string' ? v : '';
      return (
        '<label>' + esc(spec.label) + ' <input name="bf-' + spec.key + '" type="' + (spec.number ? 'number' : 'text') + '"' +
        (spec.number ? ' min="1" max="99" inputmode="numeric"' : ' maxlength="120"') +
        ' autocomplete="off" value="' + esc(value) + '" /></label>'
      );
    })
    .join('');
}

/** The picker and its fields; empty when the item has no booking. */
export function bookingFormHtml(booking: BookingDetails | null | undefined): string {
  if (!booking) return '';
  const opts =
    '<option value="">Plain booking</option>' +
    BOOKING_KINDS.map((k) => '<option value="' + k + '"' + (booking.bookingKind === k ? ' selected' : '') + '>' + esc(KIND_LABEL[k]) + '</option>').join('');
  return (
    '<label>Booking type <select name="bkind">' + opts + '</select></label>' +
    '<div class="stop-edit__kind" data-kind-fields>' + kindFieldsHtml(booking.bookingKind, booking) + '</div>'
  );
}

/** The booking with the form's kind and fields applied. With no kind
 * picked, nothing changes except that bookingKind is removed, so an
 * older untyped booking keeps the type specific fields it carries.
 * Fields of other kinds are cleared only when the kind actually
 * changed from the stored one. */
export function applyKindForm(booking: BookingDetails, get: (name: string) => string | null): BookingDetails {
  const picked = get('bkind') ?? '';
  const next: BookingDetails = { ...booking };
  const kind = isBookingKind(picked) ? picked : undefined;
  if (!kind) {
    delete next.bookingKind;
    return next;
  }
  next.bookingKind = kind;
  if (booking.bookingKind !== kind) {
    const keep = new Set(fieldsFor(kind).map((s) => s.key as string));
    for (const k of BOOKING_KINDS) {
      for (const spec of fieldsFor(k)) {
        if (!keep.has(spec.key)) delete (next as unknown as Record<string, unknown>)[spec.key];
      }
    }
  }
  for (const spec of fieldsFor(kind)) {
    const raw = (get('bf-' + spec.key) ?? '').trim();
    const rec = next as unknown as Record<string, unknown>;
    if (spec.number) {
      const n = readPartySize(raw);
      if (n !== null) rec[spec.key] = n;
      else delete rec[spec.key];
    } else if (raw) rec[spec.key] = raw.slice(0, 120);
    else delete rec[spec.key];
  }
  return next;
}
