// The structured fields each kind of booking carries, in one table. A field
// shows (on the card, in the editor, in the AI file) only for the kinds that
// use it, so a flight never grows a cabin row and a table never asks for a
// platform. Everything that reads or writes these fields goes through here,
// so adding a field is one line.

import type { BookingDetails, BookingKind } from './types';

export type FieldKey =
  | 'serviceNumber'
  | 'fromName'
  | 'toName'
  | 'vessel'
  | 'cabin'
  | 'deck'
  | 'platform'
  | 'vehicle'
  | 'fareClass'
  | 'entrance'
  | 'ticketType'
  | 'partySize'
  | 'language'
  | 'venue'
  | 'coach'
  | 'seat'
  | 'section'
  | 'row';

export interface FieldSpec {
  key: FieldKey;
  label: string;
  number?: boolean;
}

const f = (key: FieldKey, label: string, number = false): FieldSpec => ({ key, label, ...(number ? { number } : {}) });

export const BOOKING_KINDS: readonly BookingKind[] = ['train', 'bus', 'ferry', 'cruise', 'car', 'taxi', 'transfer', 'event', 'restaurant', 'activity'];

export const KIND_LABEL: Record<BookingKind, string> = {
  train: 'Train',
  bus: 'Bus or coach',
  ferry: 'Ferry',
  cruise: 'Cruise',
  car: 'Rental car',
  taxi: 'Taxi',
  transfer: 'Transfer',
  event: 'Event or ticket',
  restaurant: 'Table reservation',
  activity: 'Tour or activity',
};

export const KIND_FIELDS: Record<BookingKind, readonly FieldSpec[]> = {
  train: [f('serviceNumber', 'Train number'), f('fromName', 'From'), f('toName', 'To'), f('coach', 'Coach'), f('seat', 'Seat'), f('fareClass', 'Class'), f('platform', 'Platform')],
  bus: [f('serviceNumber', 'Route'), f('fromName', 'From'), f('toName', 'To'), f('seat', 'Seat'), f('platform', 'Stop or bay')],
  ferry: [f('serviceNumber', 'Sailing'), f('vessel', 'Vessel'), f('fromName', 'From port'), f('toName', 'To port'), f('deck', 'Deck'), f('seat', 'Seat'), f('cabin', 'Cabin')],
  cruise: [f('vessel', 'Ship'), f('serviceNumber', 'Voyage'), f('fromName', 'Embarks at'), f('toName', 'Disembarks at'), f('cabin', 'Cabin'), f('deck', 'Deck')],
  car: [f('vehicle', 'Car'), f('fromName', 'Pick up'), f('toName', 'Drop off')],
  taxi: [f('fromName', 'Pick up'), f('toName', 'Drop off'), f('vehicle', 'Vehicle'), f('partySize', 'Passengers', true)],
  transfer: [f('fromName', 'Pick up'), f('toName', 'Drop off'), f('vehicle', 'Vehicle'), f('partySize', 'Passengers', true)],
  event: [f('venue', 'Venue'), f('section', 'Section'), f('row', 'Row'), f('seat', 'Seat'), f('entrance', 'Entrance'), f('ticketType', 'Ticket type'), f('partySize', 'Tickets', true)],
  restaurant: [f('partySize', 'Party of', true)],
  activity: [f('venue', 'Meeting point'), f('language', 'Language'), f('partySize', 'Group size', true)],
};

export function isBookingKind(v: unknown): v is BookingKind {
  return typeof v === 'string' && (BOOKING_KINDS as readonly string[]).includes(v);
}

export function fieldsFor(kind: BookingKind | undefined): readonly FieldSpec[] {
  return kind ? KIND_FIELDS[kind] : [];
}

/** A party size: a whole number from 1 to 99, else null. */
export function readPartySize(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d{1,2}$/.test(v.trim()) ? Number(v.trim()) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 99 ? n : null;
}

/** Label and value for each filled field of the booking's own kind, in table order. */
export function detailRows(b: BookingDetails | null | undefined): { label: string; value: string }[] {
  if (!b) return [];
  const out: { label: string; value: string }[] = [];
  for (const spec of fieldsFor(b.bookingKind)) {
    const v = b[spec.key as keyof BookingDetails];
    if (typeof v === 'number' && v > 0) out.push({ label: spec.label, value: String(v) });
    else if (typeof v === 'string' && v.trim()) out.push({ label: spec.label, value: v.trim() });
  }
  return out;
}

/** The AI file's name for a field: the same key, except the two port or place pairs read as from and to. */
export function fileKey(key: FieldKey): string {
  return key === 'fromName' ? 'from' : key === 'toName' ? 'to' : key;
}

/** Read this kind's fields from a loosely typed file object. */
export function readKindFields(kind: BookingKind | undefined, obj: Record<string, unknown>): Partial<BookingDetails> {
  const out: Record<string, string | number> = {};
  for (const spec of fieldsFor(kind)) {
    const raw = obj[fileKey(spec.key)] ?? obj[spec.key];
    if (spec.number) {
      const n = readPartySize(raw);
      if (n !== null) out[spec.key] = n;
    } else if (typeof raw === 'string' && raw.trim()) out[spec.key] = raw.trim().slice(0, 120);
    else if (typeof raw === 'number' && Number.isFinite(raw)) out[spec.key] = String(raw);
  }
  return out as Partial<BookingDetails>;
}

/** The inverse, for the file the app writes: only filled fields of the kind. */
export function writeKindFields(b: BookingDetails): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!b.bookingKind) return out;
  out.mode = b.bookingKind;
  for (const spec of fieldsFor(b.bookingKind)) {
    const v = b[spec.key as keyof BookingDetails];
    if ((typeof v === 'string' && v) || (typeof v === 'number' && v > 0)) out[fileKey(spec.key)] = v;
  }
  return out;
}
