// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { BOOKING_KINDS, KIND_FIELDS, detailRows, fileKey, readKindFields, readPartySize, writeKindFields } from '../src/core/booking-fields';
import { applyKindForm, bookingFormHtml } from '../src/ui/booking-fields-form';
import { itineraryPromptText, parseItineraryJson } from '../src/parse/itinerary-json';
import { applyImportPlan } from '../src/parse/apply-plan';
import { diffIsEmpty, diffPlanAgainstTrip } from '../src/parse/plan-diff';
import { exportTrip } from '../src/core/trip-export';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { BookingDetails } from '../src/core/types';

const base: BookingDetails = { subtype: 'transport', provider: 'Sample Lines', reference: '', address: '', cutoffs: [] };

describe('booking fields table', () => {
  it('every kind has fields, and each field appears only where it belongs', () => {
    for (const k of BOOKING_KINDS) expect(KIND_FIELDS[k].length).toBeGreaterThan(0);
    expect(KIND_FIELDS.restaurant.map((f) => f.key)).toEqual(['partySize']);
    expect(KIND_FIELDS.train.map((f) => f.key)).not.toContain('cabin');
    expect(KIND_FIELDS.cruise.map((f) => f.key)).toContain('cabin');
  });

  it('reads and writes a kind through the file shape, from and to included', () => {
    const read = readKindFields('cruise', { vessel: 'Sample Star', cabin: 'B214', from: 'Port One', to: 'Port Two', seat: 'ignored' });
    expect(read).toEqual({ vessel: 'Sample Star', cabin: 'B214', fromName: 'Port One', toName: 'Port Two' });
    const written = writeKindFields({ ...base, bookingKind: 'cruise', ...read });
    expect(written).toMatchObject({ mode: 'cruise', vessel: 'Sample Star', from: 'Port One', to: 'Port Two' });
    expect(fileKey('toName')).toBe('to');
  });

  it('party sizes are whole numbers from 1 to 99', () => {
    expect(readPartySize(4)).toBe(4);
    expect(readPartySize('2')).toBe(2);
    for (const bad of [0, 100, 2.5, 'x', null, -1]) expect(readPartySize(bad)).toBeNull();
  });

  it('a card shows only the filled fields of its own kind', () => {
    const rows = detailRows({ ...base, bookingKind: 'event', venue: 'Sample Hall', section: 'B', row: '4', seat: '12', partySize: 2, cabin: 'stray' });
    expect(rows.map((r) => r.label)).toEqual(['Venue', 'Section', 'Row', 'Seat', 'Tickets']);
    expect(detailRows({ ...base })).toEqual([]);
  });
});

describe('the editor form', () => {
  it('offers the kind picker and that kind’s inputs, and nothing for a non booking', () => {
    expect(bookingFormHtml(null)).toBe('');
    const html = bookingFormHtml({ ...base, bookingKind: 'car', vehicle: 'Compact', fromName: 'Depot' });
    expect(html).toContain('name="bkind"');
    expect(html).toContain('name="bf-vehicle"');
    expect(html).not.toContain('name="bf-cabin"');
  });
  it('applies the picked kind, drops fields of the old kind, and keeps the rest', () => {
    const form: Record<string, string> = { bkind: 'restaurant', 'bf-partySize': '4' };
    const out = applyKindForm({ ...base, bookingKind: 'cruise', vessel: 'Sample Star', cabin: 'B214' }, (n) => form[n] ?? null);
    expect(out.bookingKind).toBe('restaurant');
    expect(out.partySize).toBe(4);
    expect(out.vessel).toBeUndefined();
    expect(out.provider).toBe('Sample Lines');
    const plain = applyKindForm(out, (n) => (n === 'bkind' ? '' : null));
    expect(plain.bookingKind).toBeUndefined();
    expect(plain.partySize).toBe(4);
  });
  it('editing an old untyped train booking leaves its seat and coach intact', () => {
    const old: BookingDetails = { ...base, serviceNumber: 'IC 221', fromName: 'North Station', toName: 'South Station', coach: 'B', seat: '14A', platform: '6' };
    const out = applyKindForm(old, (n) => (n === 'bkind' ? '' : null));
    expect(out.bookingKind).toBeUndefined();
    expect(out.seat).toBe('14A');
    expect(out.coach).toBe('B');
    expect(out.serviceNumber).toBe('IC 221');
    expect(out.fromName).toBe('North Station');
    expect(out.toName).toBe('South Station');
    expect(out.platform).toBe('6');
    expect(out.provider).toBe('Sample Lines');
    expect(out.subtype).toBe('transport');
  });
});

const FILE = JSON.stringify({
  format: 'improv-itinerary',
  version: 1,
  title: 'Sample fields trip',
  startDate: '2027-04-01',
  endDate: '2027-04-02',
  days: [
    {
      date: '2027-04-01',
      entries: [
        { title: 'Sample ferry crossing', type: 'booking', start: '09:00', end: '11:00', flex: 'fixed', matters: 'high', booking: { kind: 'transport', mode: 'ferry', provider: 'Sample Ferries', vessel: 'Sample Wave', from: 'North Pier', to: 'South Pier', deck: '3' } },
        { title: 'Sample dinner table', type: 'booking', start: '19:00', end: '20:30', flex: 'fixed', matters: 'high', booking: { kind: 'other', mode: 'restaurant', provider: 'Sample Bistro', partySize: 3 } },
        { title: 'Sample concert', type: 'booking', start: '20:00', end: '22:00', flex: 'fixed', matters: 'high', booking: { kind: 'other', mode: 'event', venue: 'Sample Hall', section: 'C', seat: '8', ticketType: 'Standard' } },
        { title: 'Sample hire car', type: 'booking', start: '12:00', end: '12:30', flex: 'fixed', matters: 'high', booking: { kind: 'transport', mode: 'car', vehicle: 'Compact', from: 'Depot', to: 'Depot' } },
      ],
    },
  ],
});

describe('the AI file carries the fields', () => {
  it('the prompt names every mode and its fields', () => {
    const prompt = itineraryPromptText();
    for (const k of BOOKING_KINDS) expect(prompt).toContain('"' + k + '": ');
    expect(prompt).toContain('"vessel"');
    expect(prompt).toContain('"partySize"');
  });

  it('imports into the booking, exports back, and reads back as no change', async () => {
    const repo = new Repo(new MemoryStore());
    const parsed = parseItineraryJson(FILE);
    if (!parsed.ok) throw new Error(JSON.stringify(parsed));
    const res = await applyImportPlan(repo, parsed.plan, 'tester');
    const items = await repo.listTripItems(res.trip.id);
    const by = (t: string) => items.find((i) => i.title === t)!.booking!;
    expect(by('Sample ferry crossing')).toMatchObject({ bookingKind: 'ferry', vessel: 'Sample Wave', fromName: 'North Pier', deck: '3' });
    expect(by('Sample dinner table')).toMatchObject({ bookingKind: 'restaurant', partySize: 3 });
    expect(by('Sample concert')).toMatchObject({ bookingKind: 'event', venue: 'Sample Hall', ticketType: 'Standard' });
    expect(by('Sample hire car')).toMatchObject({ bookingKind: 'car', vehicle: 'Compact' });
    const exported = JSON.stringify(await exportTrip(repo, res.trip.id));
    expect(exported).toContain('"mode":"ferry"');
    expect(exported).toContain('"partySize":3');
    const again = parseItineraryJson(exported);
    if (!again.ok) throw new Error('reparse');
    const days = await repo.listDays(res.trip.id);
    expect(diffIsEmpty(diffPlanAgainstTrip(again.plan, days, await repo.listTripItems(res.trip.id)))).toBe(true);
  });

  it('an unknown mode is read as a plain booking with a warning', () => {
    const bad = FILE.replace('"mode":"ferry"', '"mode":"hovercraft"');
    const parsed = parseItineraryJson(bad);
    if (!parsed.ok) throw new Error('parse');
    expect(parsed.plan.warnings.join(' ')).toContain('hovercraft');
  });
});

describe('the share view never carries the new fields', () => {
  it('a shared trip holds none of a booking’s structured detail', async () => {
    const { sanitizeTripForShare } = await import('../src/core/share');
    const repo = new Repo(new MemoryStore());
    const parsed = parseItineraryJson(FILE);
    if (!parsed.ok) throw new Error('parse');
    const res = await applyImportPlan(repo, parsed.plan, 'tester');
    const days = await repo.listDays(res.trip.id);
    const items = await repo.listTripItems(res.trip.id);
    const text = JSON.stringify(sanitizeTripForShare(res.trip, days, items));
    for (const secret of ['Sample Wave', 'North Pier', 'Sample Hall', 'Standard', 'Compact', '"partySize"']) expect(text).not.toContain(secret);
  });
});
