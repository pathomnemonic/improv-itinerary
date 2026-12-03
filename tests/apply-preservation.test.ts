import { describe, expect, it } from 'vitest';
import { parseTier1, type ParsedFlight } from '../src/parse/tier1';
import type { ParsedEvent, ParsedTrain, ParsedTransport } from '../src/parse/tier1';
import { applyChangedConfirmation, applyParsedBookings } from '../src/parse/apply';
import { reimportDifferenceLines } from '../src/parse/reimport-diff';
import {
  parseStatementCsv,
  planStatementImport,
  statementDedupeKey,
  statementKeyOf,
  statementNote,
} from '../src/core/statement';
import { applyStatementImport } from '../src/parse/apply-statement';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { Day, Item, Trip } from '../src/core/types';

// Slice 19a apply layer fixes: a changed confirmation apply must not
// reset the traveler's own placement and bench state; train,
// transport, and event items must carry a parsed total the way
// flights and stays do; the statement dedupe key must include the
// import's currency; and the reimport cost line must say what a
// changed apply actually does when the new reading states no cost.
// All samples fictional.

const TRIP: Trip = {
  id: 'trip_apply_preservation',
  title: 'Lisbon long weekend',
  startDate: '2027-06-01',
  endDate: '2027-06-30',
  destinations: ['Lisbon'],
  createdBy: 'tester',
  createdAtISO: '2027-01-01T00:00:00.000Z',
};

const FLIGHT_PAID = [
  'ZZ Airways booking confirmation',
  'Booking reference: FLAG01',
  'ZZ100 Lisbon (LIS) to London Heathrow (LHR)',
  'Friday 11 June 2027 10:35 AM - 1:05 PM, Terminal 3',
  'Total paid: USD 240.00',
].join('\n');

const FLIGHT_CHANGED = [
  'ZZ Airways booking confirmation',
  'Booking reference: FLAG01',
  'ZZ100 Lisbon (LIS) to London Heathrow (LHR)',
  'Saturday 12 June 2027 11:40 AM - 2:25 PM, Terminal 3',
  'Total paid: USD 265.00',
].join('\n');

const FLIGHT_CHANGED_NO_TOTAL = FLIGHT_CHANGED.replace('\nTotal paid: USD 265.00', '');

async function setup() {
  const store = new MemoryStore();
  await store.init();
  const repo = new Repo(store);
  await repo.saveTrip(TRIP);
  return repo;
}

function flightOf(text: string): ParsedFlight {
  const found = parseTier1(text).bookings.filter((b): b is ParsedFlight => b.kind === 'flight');
  expect(found).toHaveLength(1);
  return found[0];
}

describe('applyChangedConfirmation preserves traveler owned fields', () => {
  it('branch membership, conditions, hand set duration, and a customized buffer survive', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(FLIGHT_PAID).bookings, 'tester');
    const stored = first.items[0];
    expect(stored.leaveByBufferMin).toBe(120);
    await repo.saveItem({
      ...stored,
      notes: 'Window seat if I can',
      branchId: 'branch_main',
      branchOptionId: 'option_rain',
      conditions: { weather: 'rain', note: 'Only if it pours' },
      durationMin: 200,
      leaveByBufferMin: 45,
    });

    const changed = flightOf(FLIGHT_CHANGED);
    const kept = await applyParsedBookings(repo, TRIP, [changed], 'tester');
    expect(kept.skippedChanged).toEqual([changed]);

    const result = await applyChangedConfirmation(repo, TRIP, changed, 'tester');
    expect(result).not.toBeNull();
    const item = result!.item;
    // The new reading landed.
    expect(item.startMin).toBe(11 * 60 + 40);
    expect(item.costAmount).toBe(265);
    // The traveler's own fields stand.
    expect(item.branchId).toBe('branch_main');
    expect(item.branchOptionId).toBe('option_rain');
    expect(item.conditions).toEqual({ weather: 'rain', note: 'Only if it pours' });
    expect(item.durationMin).toBe(200);
    expect(item.leaveByBufferMin).toBe(45);
    expect(item.notes).toBe('Window seat if I can');
  });

  it('a buffer still at the built default stays at the default', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(FLIGHT_PAID).bookings, 'tester');
    await repo.saveItem({ ...first.items[0], notes: 'My own note' });
    const result = await applyChangedConfirmation(repo, TRIP, flightOf(FLIGHT_CHANGED), 'tester');
    expect(result).not.toBeNull();
    expect(result!.item.leaveByBufferMin).toBe(120);
    expect(result!.item.branchId).toBeNull();
    expect(result!.item.durationMin).toBeNull();
  });
});

describe('buildParsedBookingItem propagates train, transport, and event totals', () => {
  it('a train, a transport, and an event each land with their parsed cost', async () => {
    const repo = await setup();
    const train: ParsedTrain = {
      kind: 'train',
      operator: 'ZZ Rail',
      trainNumber: 'ZZ9',
      fromStation: 'Lisbon Oriente',
      toStation: 'Porto Campanha',
      dateIso: '2027-06-11',
      departMin: 600,
      arriveMin: 780,
      arriveDateIso: '2027-06-11',
      coach: '',
      seat: '',
      reference: 'RAIL01',
      totalPaidAmount: 42.5,
      totalPaidCurrency: 'EUR',
    };
    const ferry: ParsedTransport = {
      kind: 'transport',
      mode: 'ferry',
      provider: 'ZZ Ferries',
      serviceNumber: 'F7',
      label: '',
      fromName: 'Lisbon',
      toName: 'Almada',
      dateIso: '2027-06-11',
      departMin: 540,
      arriveMin: 570,
      arriveDateIso: '2027-06-11',
      reference: 'FER01',
      departureUtc: null,
      arrivalUtc: null,
      totalPaidAmount: 12,
      totalPaidCurrency: 'EUR',
    };
    const event: ParsedEvent = {
      kind: 'event',
      title: 'Fado Night',
      venue: 'Clube ZZ',
      provider: 'TicketZZ',
      dateIso: '2027-06-11',
      startMin: 1200,
      endMin: 1380,
      doorsMin: null,
      section: '',
      row: '',
      seat: '',
      reference: 'EVT01',
      totalPaidAmount: 30,
      totalPaidCurrency: 'EUR',
    };
    const result = await applyParsedBookings(repo, TRIP, [train, ferry, event], 'tester');
    expect(result.items).toHaveLength(3);
    const byTitle = new Map(result.items.map((i) => [i.title, i]));
    expect(byTitle.get('ZZ9 Lisbon Oriente to Porto Campanha')?.costAmount).toBe(42.5);
    expect(byTitle.get('ZZ9 Lisbon Oriente to Porto Campanha')?.costCurrency).toBe('EUR');
    expect(byTitle.get('F7 Lisbon to Almada')?.costAmount).toBe(12);
    expect(byTitle.get('F7 Lisbon to Almada')?.costCurrency).toBe('EUR');
    expect(byTitle.get('Fado Night')?.costAmount).toBe(30);
    expect(byTitle.get('Fado Night')?.costCurrency).toBe('EUR');
  });

  it('a train with no total read still lands with no cost', async () => {
    const repo = await setup();
    const train: ParsedTrain = {
      kind: 'train',
      operator: 'ZZ Rail',
      trainNumber: 'ZZ9',
      fromStation: 'Lisbon Oriente',
      toStation: 'Porto Campanha',
      dateIso: '2027-06-11',
      departMin: 600,
      arriveMin: 780,
      arriveDateIso: '2027-06-11',
      coach: '',
      seat: '',
      reference: 'RAIL01',
    };
    const result = await applyParsedBookings(repo, TRIP, [train], 'tester');
    expect(result.items).toHaveLength(1);
    expect(result.items[0].costAmount).toBeNull();
    expect(result.items[0].costCurrency).toBeNull();
  });
});

describe('the reimport cost line when the new reading states no cost', () => {
  it('says the cost was not read this time and the stored cost stays', async () => {
    const repo = await setup();
    const first = await applyParsedBookings(repo, TRIP, parseTier1(FLIGHT_PAID).bookings, 'tester');
    const stored = first.items[0];
    const days = await repo.listDays(TRIP.id);
    const dateByDayId = new Map(days.map((d) => [d.id, d.date]));
    const changed = flightOf(FLIGHT_CHANGED_NO_TOTAL);
    expect(changed.totalPaidAmount).toBeUndefined();
    const lines = reimportDifferenceLines(changed, stored, dateByDayId);
    expect(lines).toContain('Cost: 240.00 USD (no cost read this time; the stored cost stays)');
    expect(lines.some((l) => l.includes('to no cost read'))).toBe(false);
  });
});

const STMT_TRIP: Trip = {
  id: 'trip_stmt_preservation',
  title: 'Fictional Break',
  startDate: '2027-03-10',
  endDate: '2027-03-12',
  destinations: ['Testville'],
  createdBy: 'user_1',
  createdAtISO: '2026-11-01T00:00:00Z',
};

const STMT_DAYS: Day[] = [
  { id: 'sday_10', tripId: STMT_TRIP.id, date: '2027-03-10', title: '', note: '' },
  { id: 'sday_11', tripId: STMT_TRIP.id, date: '2027-03-11', title: '', note: '' },
  { id: 'sday_12', tripId: STMT_TRIP.id, date: '2027-03-12', title: '', note: '' },
];

const RANGE = { startDate: STMT_TRIP.startDate, endDate: STMT_TRIP.endDate };

const CARD_CSV = [
  'Transaction Date,Description,Amount,Running Balance',
  '03/10/2027,"NOODLE HOUSE, TESTVILLE",-24.50,975.50',
  '03/11/2027,METRO CARD KIOSK,-7.25,968.25',
  '03/11/2027,REFUND FROM HOTEL,150.00,1118.25',
  '03/09/2027,AIRPORT COFFEE CART,-6.00,981.50',
].join('\n');

async function stmtSetup() {
  const store = new MemoryStore();
  await store.init();
  const repo = new Repo(store);
  await repo.saveTrip(STMT_TRIP);
  for (const day of STMT_DAYS) await repo.saveDay(day);
  return repo;
}

describe('statement dedupe key carries the import currency', () => {
  it('the key names the currency, normalized', () => {
    expect(statementDedupeKey('2027-03-10', 2450, 'Noodle House', 'usd')).toBe(
      '2027-03-10|2450|USD|noodle house',
    );
    expect(statementDedupeKey('2027-03-10', 2450, 'Noodle House', 'EUR')).not.toBe(
      statementDedupeKey('2027-03-10', 2450, 'Noodle House', 'USD'),
    );
  });

  it('a currency corrected reimport is not swallowed by dedupe', async () => {
    const repo = await stmtSetup();
    const first = await applyStatementImport(
      repo,
      STMT_TRIP,
      planStatementImport(parseStatementCsv(CARD_CSV, 'EUR'), RANGE, []),
      'user_1',
    );
    expect(first.items).toHaveLength(2);
    expect(first.items[0].costCurrency).toBe('EUR');

    const stored = await repo.listTripItems(STMT_TRIP.id);
    // Same file, same currency: still a clean dedupe.
    const samePlan = planStatementImport(parseStatementCsv(CARD_CSV, 'EUR'), RANGE, stored);
    expect(samePlan.toImport).toEqual([]);
    expect(samePlan.duplicates).toHaveLength(2);
    // Same file, corrected currency: the rows import again, in USD.
    const correctedPlan = planStatementImport(parseStatementCsv(CARD_CSV, 'USD'), RANGE, stored);
    expect(correctedPlan.duplicates).toEqual([]);
    expect(correctedPlan.toImport).toHaveLength(2);
    const second = await applyStatementImport(repo, STMT_TRIP, correctedPlan, 'user_1');
    expect(second.items).toHaveLength(2);
    expect(second.items.every((i) => i.costCurrency === 'USD')).toBe(true);
    expect(await repo.listTripItems(STMT_TRIP.id)).toHaveLength(4);
  });

  it('a key stored before currency joined it still matches its own currency only', () => {
    const legacy = '2027-03-10|2450|noodle house, testville#0';
    const item = { notes: statementNote(legacy), costCurrency: 'EUR' };
    expect(statementKeyOf(item)).toBe('2027-03-10|2450|EUR|noodle house, testville#0');
    expect(statementKeyOf({ notes: statementNote(legacy), costCurrency: 'USD' })).toBe(
      '2027-03-10|2450|USD|noodle house, testville#0',
    );
    // A current format key reads back unchanged.
    const current = '2027-03-10|2450|EUR|noodle house, testville#0';
    expect(statementKeyOf({ notes: statementNote(current), costCurrency: 'EUR' })).toBe(current);
  });

  it('a legacy stored row dedupes a same currency reimport and not a corrected one', async () => {
    const repo = await stmtSetup();
    const legacyItem: Item = {
      id: 'item_legacy_stmt',
      tripId: STMT_TRIP.id,
      dayId: 'sday_10',
      kind: 'bench',
      title: 'NOODLE HOUSE, TESTVILLE',
      notes: statementNote('2027-03-10|2450|noodle house, testville#0'),
      startMin: null,
      endMin: null,
      durationMin: null,
      leaveByBufferMin: null,
      conditions: null,
      booking: null,
      branchId: null,
      branchOptionId: null,
      status: 'planned',
      sortOrder: 60,
      costAmount: 24.5,
      costCurrency: 'EUR',
      createdBy: 'user_1',
      visibility: 'private',
      createdAtISO: '2026-11-01T00:00:00Z',
    };
    await repo.saveItem(legacyItem);
    const stored = await repo.listTripItems(STMT_TRIP.id);
    const eurPlan = planStatementImport(parseStatementCsv(CARD_CSV, 'EUR'), RANGE, stored);
    expect(eurPlan.duplicates.map((d) => d.description)).toEqual(['NOODLE HOUSE, TESTVILLE']);
    expect(eurPlan.toImport.map((r) => r.description)).toEqual(['METRO CARD KIOSK']);
    const usdPlan = planStatementImport(parseStatementCsv(CARD_CSV, 'USD'), RANGE, stored);
    expect(usdPlan.duplicates).toEqual([]);
    expect(usdPlan.toImport).toHaveLength(2);
  });
});
