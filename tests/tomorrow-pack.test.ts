import { describe, expect, it } from 'vitest';
import type { BookingDetails, Check, Day, Item } from '../src/core/types';
import { buildTomorrowPack, deadlineLocalDate, packSummary } from '../src/core/tomorrow-pack';

function makeDay(over: Partial<Day> = {}): Day {
  return {
    id: 'day_1',
    tripId: 'trip_1',
    date: '2025-06-14',
    title: 'Lisbon',
    note: '',
    ...over,
  };
}

function makeBooking(over: Partial<BookingDetails> = {}): BookingDetails {
  return {
    subtype: 'other',
    provider: '',
    reference: '',
    address: '',
    cutoffs: [],
    ...over,
  };
}

function makeItem(over: Partial<Item> & { id: string }): Item {
  return {
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Item ' + over.id,
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2025-06-01T00:00:00.000Z',
    ...over,
  };
}

function makeCheck(over: Partial<Check> & { id: string }): Check {
  return {
    tripId: 'trip_1',
    dayId: null,
    itemId: null,
    title: 'Check ' + over.id,
    deadline: '2025-06-20',
    done: false,
    createdBy: 'user_1',
    createdAtISO: '2025-06-01T00:00:00.000Z',
    ...over,
  };
}

function kinds(entries: { kind: string }[]): string[] {
  return entries.map((e) => e.kind);
}

describe('buildTomorrowPack', () => {
  it('yields a ticket entry for a flight booking and item entries for other visible items', () => {
    const flight = makeItem({
      id: 'item_flight',
      kind: 'booking',
      title: 'Flight to Porto',
      sortOrder: 1,
      booking: makeBooking({
        subtype: 'flight',
        provider: 'TAP',
        reference: 'ABC123',
        carrier: 'TP',
        flightNumber: '1948',
        fromCode: 'LIS',
        toCode: 'OPO',
        departureUtc: '2025-06-14T08:00:00.000Z',
      }),
    });
    const museum = makeItem({ id: 'item_museum', kind: 'anchor', title: 'Museum', sortOrder: 2 });
    const bench = makeItem({ id: 'item_bench', kind: 'bench', title: 'Tile walk', sortOrder: 3 });
    const dropped = makeItem({ id: 'item_dropped', status: 'dropped', sortOrder: 4 });
    const otherDay = makeItem({ id: 'item_other', dayId: 'day_2', sortOrder: 5 });

    const pack = buildTomorrowPack({
      day: makeDay(),
      items: [bench, otherDay, museum, dropped, flight],
      checks: [],
      documentIds: [],
    });

    const tickets = pack.entries.filter((e) => e.kind === 'ticket');
    expect(tickets).toHaveLength(1);
    expect(tickets[0].refId).toBe('item_flight');
    expect(tickets[0].label).toBe('Flight to Porto');
    expect(tickets[0].reason).toContain('flight');

    expect(pack.entries.some((e) => e.kind === 'item' && e.refId === 'item_flight')).toBe(false);
    expect(pack.entries.filter((e) => e.kind === 'item').map((e) => e.refId)).toEqual([
      'item_museum',
      'item_bench',
    ]);
    expect(pack.entries.some((e) => e.refId === 'item_dropped')).toBe(false);
    expect(pack.entries.some((e) => e.refId === 'item_other')).toBe(false);
    expect(pack.dayId).toBe('day_1');
    expect(pack.date).toBe('2025-06-14');
  });

  it('falls back to flight details when a booking has no title', () => {
    const flight = makeItem({
      id: 'item_flight',
      kind: 'booking',
      title: '  ',
      booking: makeBooking({ subtype: 'flight', carrier: 'TP', flightNumber: '1948', fromCode: 'LIS', toCode: 'OPO' }),
    });
    const pack = buildTomorrowPack({ day: makeDay(), items: [flight], checks: [], documentIds: [] });
    expect(pack.entries[0].label).toBe('TP 1948 LIS to OPO');
  });

  it('includes only incomplete checks tied to the day by dayId or deadline', () => {
    const checks: Check[] = [
      makeCheck({ id: 'chk_day', dayId: 'day_1', deadline: '2025-06-30' }),
      makeCheck({ id: 'chk_deadline', dayId: null, deadline: '2025-06-14' }),
      makeCheck({ id: 'chk_other_day_due_today', dayId: 'day_2', deadline: '2025-06-14' }),
      makeCheck({ id: 'chk_done', dayId: 'day_1', done: true }),
      makeCheck({ id: 'chk_done_due', deadline: '2025-06-14', done: true }),
      makeCheck({ id: 'chk_unrelated', dayId: 'day_2', deadline: '2025-06-15' }),
      makeCheck({ id: 'chk_other_trip', tripId: 'trip_2', deadline: '2025-06-14' }),
    ];

    const pack = buildTomorrowPack({ day: makeDay(), items: [], checks, documentIds: [] });
    const checkIds = pack.entries.filter((e) => e.kind === 'check').map((e) => e.refId);

    expect(checkIds.sort()).toEqual(['chk_day', 'chk_deadline', 'chk_other_day_due_today'].sort());
    const byId = new Map(pack.entries.map((e) => [e.refId, e]));
    expect(byId.get('chk_day')?.reason).toBe('Open check attached to this day');
    expect(byId.get('chk_deadline')?.reason).toBe('Open check due on this day');
  });

  it('adds exactly one phrase entry when any visible item has an address', () => {
    const hotel = makeItem({
      id: 'item_hotel',
      kind: 'booking',
      booking: makeBooking({ subtype: 'hotel', address: 'Rua Augusta 1, Lisbon' }),
    });
    const tour = makeItem({
      id: 'item_tour',
      kind: 'booking',
      booking: makeBooking({ subtype: 'tour', address: 'Praça do Comércio' }),
    });

    const pack = buildTomorrowPack({ day: makeDay(), items: [hotel, tour], checks: [], documentIds: [] });
    const phrases = pack.entries.filter((e) => e.kind === 'phrase');

    expect(phrases).toHaveLength(1);
    expect(phrases[0].refId).toBe('day_1');
    expect(phrases[0].reason).toBe("Key phrases for the day's places");
  });

  it('omits the phrase entry when no visible item has an address', () => {
    const blankAddress = makeItem({
      id: 'item_blank',
      kind: 'booking',
      booking: makeBooking({ subtype: 'transport', address: '   ' }),
    });
    const anchor = makeItem({ id: 'item_anchor', kind: 'anchor' });
    const droppedWithAddress = makeItem({
      id: 'item_dropped',
      kind: 'booking',
      status: 'dropped',
      booking: makeBooking({ subtype: 'hotel', address: 'Rua Augusta 1' }),
    });
    const otherDayWithAddress = makeItem({
      id: 'item_other',
      kind: 'booking',
      dayId: 'day_2',
      booking: makeBooking({ subtype: 'hotel', address: 'Rua Augusta 1' }),
    });

    const pack = buildTomorrowPack({
      day: makeDay(),
      items: [blankAddress, anchor, droppedWithAddress, otherDayWithAddress],
      checks: [],
      documentIds: [],
    });

    expect(kinds(pack.entries)).not.toContain('phrase');
  });

  it('adds one document entry per distinct document id', () => {
    const pack = buildTomorrowPack({
      day: makeDay(),
      items: [],
      checks: [],
      documentIds: ['doc_a', 'doc_b', 'doc_a', ''],
    });
    expect(pack.entries.filter((e) => e.kind === 'document').map((e) => e.refId)).toEqual([
      'doc_a',
      'doc_b',
    ]);
  });

  it('returns an empty pack for an empty day', () => {
    const pack = buildTomorrowPack({ day: makeDay(), items: [], checks: [], documentIds: [] });
    expect(pack.entries).toEqual([]);

    const summary = packSummary(pack);
    expect(summary.total).toBe(0);
    expect(summary.byKind).toEqual({ item: 0, ticket: 0, check: 0, document: 0, phrase: 0 });
  });

  it('does not mutate its inputs', () => {
    const items = Object.freeze([
      makeItem({ id: 'item_b', sortOrder: 2 }),
      makeItem({ id: 'item_a', sortOrder: 1 }),
    ]) as unknown as Item[];
    const checks = Object.freeze([makeCheck({ id: 'chk', dayId: 'day_1' })]) as unknown as Check[];
    const documentIds = Object.freeze(['doc_a']) as unknown as string[];

    expect(() => buildTomorrowPack({ day: makeDay(), items, checks, documentIds })).not.toThrow();
    expect(items.map((i) => i.id)).toEqual(['item_b', 'item_a']);
  });
});

describe('packSummary', () => {
  it('counts entries by kind', () => {
    const flight = makeItem({
      id: 'item_flight',
      kind: 'booking',
      booking: makeBooking({ subtype: 'flight', address: 'Humberto Delgado Airport' }),
    });
    const anchor = makeItem({ id: 'item_anchor', kind: 'anchor' });
    const pack = buildTomorrowPack({
      day: makeDay(),
      items: [flight, anchor],
      checks: [makeCheck({ id: 'chk', dayId: 'day_1' })],
      documentIds: ['doc_a', 'doc_b'],
    });

    const summary = packSummary(pack);
    expect(summary.total).toBe(6);
    expect(summary.byKind).toEqual({ item: 1, ticket: 1, check: 1, document: 2, phrase: 1 });
  });
});

describe('panel 24 pack rules', () => {
  it('packs a stay on every day it covers, including check out day', () => {
    const stay = makeItem({
      id: 'stay',
      kind: 'booking',
      title: 'Hotel',
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'TestStays',
        checkInDate: '2025-06-14',
        checkOutDate: '2025-06-16',
      }),
    });
    const middle = makeDay({ id: 'day_2', date: '2025-06-15' });
    const checkout = makeDay({ id: 'day_3', date: '2025-06-16' });
    const after = makeDay({ id: 'day_4', date: '2025-06-17' });
    const packFor = (d: Day) =>
      buildTomorrowPack({ day: d, items: [stay], checks: [], documentIds: [] });
    expect(packFor(middle).entries.map((e) => e.refId)).toContain('stay');
    expect(packFor(checkout).entries.map((e) => e.refId)).toContain('stay');
    expect(packFor(after).entries).toHaveLength(0);
  });

  it('carries an overdue trip level check into the next pack', () => {
    const overdue = makeCheck({ id: 'c_over', deadline: '2025-06-13' });
    const dayBound = makeCheck({ id: 'c_day', dayId: 'day_0', deadline: '2025-06-13' });
    const pack = buildTomorrowPack({
      day: makeDay(),
      items: [],
      checks: [overdue, dayBound],
      documentIds: [],
    });
    const found = pack.entries.filter((e) => e.kind === 'check');
    expect(found.map((e) => e.refId)).toEqual(['c_over']);
    expect(found[0].reason).toBe('Open check overdue, still to do');
  });

  it('matches a check through its item on the day, the shared touches rule', () => {
    const itemOnDay = makeItem({ id: 'i1' });
    const linked = makeCheck({ id: 'c_link', itemId: 'i1', deadline: '2025-06-20' });
    const pack = buildTomorrowPack({
      day: makeDay(),
      items: [itemOnDay],
      checks: [linked],
      documentIds: [],
    });
    const found = pack.entries.find((e) => e.refId === 'c_link');
    expect(found?.reason).toBe('Open check attached to this day');
  });

  it('never says booking booking in a ticket reason', () => {
    const bare = makeItem({ id: 'bare', kind: 'booking', title: 'Pass', booking: null });
    const pack = buildTomorrowPack({
      day: makeDay(),
      items: [bare],
      checks: [],
      documentIds: [],
    });
    expect(pack.entries[0].reason).toBe('Cache the in app ticket for this booking');
  });

  it('reads a datetime deadline in the supplied time zone', () => {
    const check = makeCheck({ id: 'c_tz', deadline: '2025-06-14T23:30:00Z' });
    // 23:30 UTC is already June 15 in Tokyo.
    expect(deadlineLocalDate(check, 'Asia/Tokyo')).toBe('2025-06-15');
    expect(deadlineLocalDate(check)).toBe('2025-06-14');
    expect(deadlineLocalDate(makeCheck({ id: 'c_d', deadline: '2025-06-14' }), 'Asia/Tokyo')).toBe(
      '2025-06-14',
    );
  });
});

describe('pack trip scoping', () => {
  it('never packs another trip\u2019s hotel whose dates cover the day', () => {
    const foreignStay = makeItem({
      id: 'foreign_stay',
      tripId: 'trip_2',
      dayId: 'day_foreign',
      kind: 'booking',
      title: 'Other Trip Hotel',
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'ForeignStays',
        reference: 'FOREIGN1',
        checkInDate: '2025-06-13',
        checkOutDate: '2025-06-15',
      }),
    });
    const pack = buildTomorrowPack({
      day: makeDay(),
      items: [foreignStay],
      checks: [],
      documentIds: [],
    });
    expect(pack.entries).toHaveLength(0);
  });

  it('still packs this trip\u2019s own stay on a covered middle day', () => {
    const ownStay = makeItem({
      id: 'own_stay',
      dayId: 'day_0',
      kind: 'booking',
      title: 'Own Hotel',
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'TestStays',
        checkInDate: '2025-06-13',
        checkOutDate: '2025-06-15',
      }),
    });
    const pack = buildTomorrowPack({
      day: makeDay(),
      items: [ownStay],
      checks: [],
      documentIds: [],
    });
    expect(pack.entries.map((e) => e.refId)).toContain('own_stay');
  });
});
