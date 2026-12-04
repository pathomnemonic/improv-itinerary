// Emergency contacts. Pure helpers over EmergencyContact records;
// persistence lives in the repo (the 'emergencyContacts' collection,
// local only, out of SYNC_ORDER like companions: a contact is third
// party personal data and there is no server table for the collection,
// so it never syncs; see services/supabase-store.ts).
//
// The editions that carry contacts (core/editions.ts) take them as
// plain strings, one line per contact. This module is the one place
// that turns records into those lines, and the one place that decides
// whether a stored record is well formed enough to become a line at
// all: a malformed record is dropped here, at the read seam, so it can
// never reach an edition (the fail closed habit every share surface in
// this app follows). The snapshot validation in core/edition-links.ts
// then re checks the lines themselves before a live link renders.

import type { EmergencyContact } from './types';
import { newId } from './types';

export interface EmergencyContactInput {
  tripId: string;
  name: string;
  relationship?: string;
  phone: string;
  email?: string;
  createdBy: string;
  id?: string;
  createdAtISO?: string;
}

// A phone number is the contact: it must be dialable, not merely
// non empty. The characters a traveler writes a number with are
// digits, a leading +, spaces, dashes, parentheses, and dots, and
// among them there must be at least seven digits (the shortest
// national numbers in use). Anything else (letters, a fragment, an
// extension word with no number) is not a number anyone could call
// from the safety surfaces that print these lines, so it throws
// like a missing number does and the form keeps the traveler's
// text. Stored records are not re judged by this rule at the read
// seam: a contact saved before it existed stays readable.
const PHONE_CHARS = /^[+\d(][\d\s().-]*$/;

export function isDialablePhone(phone: string): boolean {
  if (!PHONE_CHARS.test(phone)) return false;
  return phone.replace(/\D/g, '').length >= 7;
}

// Build one contact from entry form values. Name and phone are the
// contact: both are required, and a build without either throws rather
// than storing a contact nobody could reach. Relationship and email
// are optional and are stored only when the traveler wrote something.
export function buildEmergencyContact(input: EmergencyContactInput): EmergencyContact {
  const name = input.name.trim();
  const phone = input.phone.trim();
  if (!name) throw new Error('An emergency contact needs a name');
  if (!phone) throw new Error('An emergency contact needs a phone number');
  if (!isDialablePhone(phone)) {
    throw new Error('An emergency contact needs a dialable phone number');
  }
  const relationship = (input.relationship ?? '').trim();
  const email = (input.email ?? '').trim();
  return {
    id: input.id ?? newId('contact'),
    tripId: input.tripId,
    name,
    relationship,
    phone,
    ...(email ? { email } : {}),
    createdBy: input.createdBy,
    createdAtISO: input.createdAtISO ?? new Date().toISOString(),
  };
}

// Whether an unknown stored value is a contact well formed enough to
// use. Every field the editions rely on must be present with its type;
// email, the one optional field, must be a string when present. Extra
// keys fail the check too: a record carrying fields this app never
// wrote is not one of ours to hand to a trusted contact.
const CONTACT_KEYS: readonly string[] = [
  'id',
  'tripId',
  'name',
  'relationship',
  'phone',
  'email',
  'createdBy',
  'createdAtISO',
];

export function emergencyContactFromRecord(value: unknown): EmergencyContact | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!CONTACT_KEYS.includes(key)) return null;
  }
  if (typeof record.id !== 'string' || record.id === '') return null;
  if (typeof record.tripId !== 'string' || record.tripId === '') return null;
  if (typeof record.name !== 'string' || record.name.trim() === '') return null;
  if (typeof record.relationship !== 'string') return null;
  if (typeof record.phone !== 'string' || record.phone.trim() === '') return null;
  if (record.email !== undefined && typeof record.email !== 'string') return null;
  if (typeof record.createdBy !== 'string') return null;
  if (typeof record.createdAtISO !== 'string') return null;
  return record as unknown as EmergencyContact;
}

// Display order: by name, then id, deterministic across stores (the
// companions order in services/repo.ts).
export function sortEmergencyContacts(
  contacts: readonly EmergencyContact[],
): EmergencyContact[] {
  return contacts
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

// The one line an edition carries for a contact: the name, the
// relationship in parentheses when there is one, then the phone, then
// the email. The shape matches the contact lines the edition tests
// have always used ("Emergency contact, +1 520-555-0142").
export function formatEmergencyContact(contact: EmergencyContact): string {
  const head = contact.relationship
    ? contact.name + ' (' + contact.relationship + ')'
    : contact.name;
  const parts = [head, contact.phone];
  if (contact.email) parts.push(contact.email);
  return parts.join(', ');
}

export function formatEmergencyContacts(
  contacts: readonly EmergencyContact[],
): string[] {
  return sortEmergencyContacts(contacts).map(formatEmergencyContact);
}
