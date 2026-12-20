// Defect 27 idempotency gate: importing the identical fictional itinerary
// into the same trip twice leaves every stored count unchanged after the
// second import. On the unfixed code the second import appends; that is
// the negative control.
import { describe, expect, it } from 'vitest';
import { parseItineraryJson, type ImportPlan } from '../src/parse/itinerary-json';
import { applyImportPlan, dedupeImportedItems } from '../src/parse/apply-plan';
import { diffPlanAgainstTrip, planAddsOnly } from '../src/parse/plan-diff';
import type { Branch, Check, Day, GuideNote, Item, Trip } from '../src/core/types';

// ---------- In-memory repo for testing ----------

interface PackingItem { id: string; tripId: string; label: string; sortOrder: number; packed: boolean; }
interface EmergencyContact { id: string; tripId: string; name: string; phone: string; relationship: string; email: string; }

function makeRepo() {
  const trips: Trip[] = [];
  const days: Day[] = [];
  const items: Item[] = [];
  const branches: Branch[] = [];
  const checks: Check[] = [];
  const guideNotes: GuideNote[] = [];
  const packingItems: PackingItem[] = [];
  const contacts: EmergencyContact[] = [];
  const events: { tripId: string; itemId: string; action: string; note: string }[] = [];

  return {
    trips, days, items, branches, checks, guideNotes, packingItems, contacts, events,
    saveTrip: async (t: Trip) => { const i = trips.findIndex((x) => x.id === t.id); if (i >= 0) trips[i] = t; else trips.push(t); },
    saveDay: async (d: Day) => { const i = days.findIndex((x) => x.id === d.id); if (i >= 0) days[i] = d; else days.push(d); },
    listDays: async (tripId: string) => days.filter((d) => d.tripId === tripId),
    saveItem: async (it: Item) => { const i = items.findIndex((x) => x.id === it.id); if (i >= 0) items[i] = it; else items.push(it); },
    listItems: async (dayId: string) => items.filter((it) => it.dayId === dayId),
    listTripItems: async (tripId: string) => items.filter((it) => it.tripId === tripId),
    removeItem: async (id: string) => { const i = items.findIndex((x) => x.id === id); if (i >= 0) items.splice(i, 1); },
    saveBranch: async (b: Branch) => { branches.push(b); },
    saveCheck: async (c: Check) => { const i = checks.findIndex((x) => x.id === c.id); if (i >= 0) checks[i] = c; else checks.push(c); },
    listChecks: async (tripId: string) => checks.filter((c) => c.tripId === tripId),
    removeCheck: async (id: string) => { const i = checks.findIndex((x) => x.id === id); if (i >= 0) checks.splice(i, 1); },
    saveGuideNote: async (g: GuideNote) => { guideNotes.push(g); },
    listGuideNotes: async (tripId: string) => guideNotes.filter((g) => g.tripId === tripId),
    removeGuideNote: async (id: string) => { const i = guideNotes.findIndex((x) => x.id === id); if (i >= 0) guideNotes.splice(i, 1); },
    savePackingItem: async (p: PackingItem) => { packingItems.push(p); },
    listPackingItems: async (tripId: string) => packingItems.filter((p) => p.tripId === tripId),
    saveEmergencyContact: async (c: EmergencyContact) => { contacts.push(c); },
    listEmergencyContacts: async (tripId: string) => contacts.filter((c) => c.tripId === tripId),
    removeEmergencyContact: async (id: string) => { const i = contacts.findIndex((x) => x.id === id); if (i >= 0) contacts.splice(i, 1); },
    logEvent: async (tripId: string, itemId: string, action: string, note: string) => { events.push({ tripId, itemId, action, note }); },
  };
}

// ---------- Fictional itinerary JSON ----------

const FICTIONAL_ITINERARY = JSON.stringify({
  format: 'improv-itinerary',
  version: 1,
  trip: { title: 'Fictional Test Trip', startDate: '2027-06-01', endDate: '2027-06-03', destinations: ['Testville'] },
  days: [
    {
      date: '2027-06-01',
      title: 'Arrival',
      note: 'First day note.',
      rest: [{ start: '14:00', end: '16:00', label: 'Nap' }],
      items: [
        { type: 'booking', title: 'Flight TT 101 to Testville', start: '08:00', end: '12:00', booking: { kind: 'flight', provider: 'Test Air', reference: 'ABC123', flightNumber: 'TT 101', from: 'TST', to: 'TVL', cutoffs: [] } },
        { type: 'anchor', title: 'Check in at Test Hotel', start: '15:00', place: 'Main Street, Testville' },
        { type: 'anchor', title: 'Walk around the old town', start: '17:00', durationMin: 90, place: 'Old Town, Testville' },
        { type: 'choice', label: 'Dinner', scope: 'evening', options: [
          { title: 'Pizza Place', start: '20:00' },
          { title: 'Burger Joint', start: '19:30' },
        ] },
      ],
    },
    {
      date: '2027-06-02',
      title: 'Full day',
      note: 'Second day note.',
      rest: [],
      items: [
        { type: 'anchor', title: 'Visit the museum', start: '10:00', durationMin: 120, place: 'Museum Road, Testville', notes: 'Tickets: https://example.com/tickets' },
        { type: 'anchor', title: 'Lunch at the market', start: '13:00', place: 'Market Square, Testville' },
        { type: 'idea', title: 'Sunset viewpoint', daypart: 'evening', idea: { weather: 'dry', energy: 'low' }, suggest: [{ day: '2027-06-02', rank: 1, time: '18:30' }], place: 'Hill Top, Testville' },
      ],
    },
    {
      date: '2027-06-03',
      title: 'Departure',
      note: '',
      rest: [],
      items: [
        { type: 'booking', title: 'Flight TT 102 home', start: '14:00', end: '18:00', booking: { kind: 'flight', provider: 'Test Air', reference: 'DEF456', flightNumber: 'TT 102', from: 'TVL', to: 'TST', cutoffs: [] } },
      ],
    },
  ],
  ideas: [
    { title: 'Cooking class', durationMin: 180, daypart: 'afternoon', idea: { weather: 'any', energy: 'low' }, place: 'Testville', notes: 'Suggested: book ahead.' },
  ],
  checks: [
    { title: 'Check passport validity', deadline: '2027-05-15' },
    { title: 'Online check in for TT 101', deadline: '2027-05-31', day: '2027-06-01' },
  ],
  packing: ['Passport', 'Sunscreen', 'Charger'],
  guide: [
    { section: 'money', title: 'Cards and cash', place: 'Testville', body: 'Cards work everywhere.' },
    { section: 'emergency', title: 'Emergency numbers', place: 'Testville', body: 'Call 911.' },
    { section: 'safety', title: 'Safety tips', place: 'Testville', body: 'Watch your belongings.' },
  ],
  contacts: [
    { name: 'Test Contact', relationship: 'Friend', phone: '+1 555 0100' },
  ],
});

function parsePlan(): ImportPlan {
  const result = parseItineraryJson(FICTIONAL_ITINERARY);
  if (!result.ok) throw new Error('Parse failed: ' + result.error);
  return result.plan;
}

// ---------- Snapshot helper ----------

async function snapshot(repo: ReturnType<typeof makeRepo>, tripId: string) {
  const allItems = repo.items.filter((i) => i.tripId === tripId);
  const anchors = allItems.filter((i) => i.kind === 'anchor');
  const bookings = allItems.filter((i) => i.kind === 'booking');
  const bench = allItems.filter((i) => i.kind === 'bench');
  const checks = repo.checks.filter((c) => c.tripId === tripId);
  const guide = repo.guideNotes.filter((g) => g.tripId === tripId);
  const packing = repo.packingItems.filter((p) => p.tripId === tripId);
  const contacts = repo.contacts.filter((c) => c.tripId === tripId);
  const days = repo.days.filter((d) => d.tripId === tripId);
  let totalGaps = 0;
  for (const d of days) totalGaps += (d.protectedGaps ?? []).length;
  return {
    totalItems: allItems.length,
    anchors: anchors.length,
    bookings: bookings.length,
    bench: bench.length,
    checks: checks.length,
    guide: guide.length,
    packing: packing.length,
    contacts: contacts.length,
    gaps: totalGaps,
    days: days.length,
  };
}

// The stored end state of the defect on a trip it doubled: every item,
// check, guide note and contact present twice under separate ids, each
// day's rest blocks doubled, and each day note holding its text twice.
// (Re-running the old apply path cannot produce this state once the fix
// is in, because the fixed apply step now skips what is already stored.)
function doubleStoredTrip(repo: ReturnType<typeof makeRepo>, tripId: string): void {
  for (const it of [...repo.items]) if (it.tripId === tripId) repo.items.push({ ...it, id: it.id + '-dup' });
  for (const c of [...repo.checks]) if (c.tripId === tripId) repo.checks.push({ ...c, id: c.id + '-dup' });
  for (const g of [...repo.guideNotes]) if (g.tripId === tripId) repo.guideNotes.push({ ...g, id: g.id + '-dup' });
  for (const c of [...repo.contacts]) if (c.tripId === tripId) repo.contacts.push({ ...c, id: c.id + '-dup' });
  for (const d of repo.days) {
    if (d.tripId !== tripId) continue;
    if (d.protectedGaps && d.protectedGaps.length > 0) d.protectedGaps = [...d.protectedGaps, ...d.protectedGaps];
    if (d.note) d.note = d.note + '\n' + d.note;
  }
}

// ---------- Tests ----------

describe('Defect 27: idempotent re-import', () => {
  it('importing the same itinerary twice with the diff path leaves all counts unchanged', async () => {
    const repo = makeRepo();
    const plan = parsePlan();

    // First import: new trip.
    const res1 = await applyImportPlan(repo as any, plan, 'test-user');
    const trip = res1.trip;
    const snap1 = await snapshot(repo, trip.id);

    // Verify we got something meaningful.
    expect(snap1.totalItems).toBeGreaterThan(0);
    expect(snap1.checks).toBeGreaterThan(0);
    expect(snap1.guide).toBeGreaterThan(0);
    expect(snap1.packing).toBeGreaterThan(0);
    expect(snap1.contacts).toBeGreaterThan(0);
    expect(snap1.gaps).toBeGreaterThan(0);

    // Second import: same plan into the existing trip, with diff computed first.
    const days = await repo.listDays(trip.id);
    const items = await repo.listTripItems(trip.id);
    const diff = diffPlanAgainstTrip(plan, days, items);
    const filtered = planAddsOnly(plan, diff);
    await applyImportPlan(repo as any, filtered, 'test-user', trip);
    const snap2 = await snapshot(repo, trip.id);

    // Every count must be unchanged.
    expect(snap2.totalItems).toBe(snap1.totalItems);
    expect(snap2.anchors).toBe(snap1.anchors);
    expect(snap2.bookings).toBe(snap1.bookings);
    expect(snap2.bench).toBe(snap1.bench);
    expect(snap2.checks).toBe(snap1.checks);
    expect(snap2.guide).toBe(snap1.guide);
    expect(snap2.packing).toBe(snap1.packing);
    expect(snap2.contacts).toBe(snap1.contacts);
    expect(snap2.gaps).toBe(snap1.gaps);
  });

  it('a genuinely new stop added to the plan is still imported on re-import', async () => {
    const repo = makeRepo();
    const plan = parsePlan();

    // First import.
    const res1 = await applyImportPlan(repo as any, plan, 'test-user');
    const trip = res1.trip;
    const snap1 = await snapshot(repo, trip.id);

    // Modify the plan to add a genuinely new entry.
    const extendedPlan: ImportPlan = {
      ...plan,
      days: plan.days.map((d, i) =>
        i === 0
          ? { ...d, entries: [...d.entries, { item: { type: 'anchor', title: 'Brand new stop', startMin: 600, endMin: 660, durationMin: 60, daypart: null, place: '', notes: '', costAmount: null, costMaxAmount: null, costCurrency: null, dropped: false, booking: null, weather: null, energy: null, bestOn: '', suggest: [], coords: null, timeFlex: null, importance: null } }] }
          : d,
      ),
    };

    const days = await repo.listDays(trip.id);
    const items = await repo.listTripItems(trip.id);
    const diff = diffPlanAgainstTrip(extendedPlan, days, items);
    const filtered = planAddsOnly(extendedPlan, diff);
    await applyImportPlan(repo as any, filtered, 'test-user', trip);
    const snap2 = await snapshot(repo, trip.id);

    // Exactly one more item.
    expect(snap2.totalItems).toBe(snap1.totalItems + 1);
    // Everything else unchanged.
    expect(snap2.checks).toBe(snap1.checks);
    expect(snap2.guide).toBe(snap1.guide);
    expect(snap2.packing).toBe(snap1.packing);
    expect(snap2.contacts).toBe(snap1.contacts);
    expect(snap2.gaps).toBe(snap1.gaps);
  });
});

describe('Defect 27: dedupe already-doubled trips (requirement 3)', () => {
  it('dedupeImportedItems collapses doubled items to single copies', async () => {
    const repo = makeRepo();
    const plan = parsePlan();

    // First import.
    const res1 = await applyImportPlan(repo as any, plan, 'test-user');
    const trip = res1.trip;
    const snap1 = await snapshot(repo, trip.id);

    // Simulate the defect's stored outcome (see doubleStoredTrip).
    doubleStoredTrip(repo, trip.id);
    const snapDoubled = await snapshot(repo, trip.id);

    // Verify doubling happened.
    expect(snapDoubled.totalItems).toBeGreaterThan(snap1.totalItems);
    expect(snapDoubled.checks).toBeGreaterThan(snap1.checks);
    expect(snapDoubled.guide).toBeGreaterThan(snap1.guide);

    // Run the dedupe.
    const removed = await dedupeImportedItems(repo as any, trip.id);
    expect(removed).toBeGreaterThan(0);

    const snapDeduped = await snapshot(repo, trip.id);

    // After dedupe, counts should match the first import.
    expect(snapDeduped.totalItems).toBe(snap1.totalItems);
    expect(snapDeduped.checks).toBe(snap1.checks);
    expect(snapDeduped.guide).toBe(snap1.guide);
    expect(snapDeduped.contacts).toBe(snap1.contacts);
    expect(snapDeduped.gaps).toBe(snap1.gaps);
  });

  it('dedupeImportedItems preserves a traveler-touched item', async () => {
    const repo = makeRepo();
    const plan = parsePlan();

    // First import.
    const res1 = await applyImportPlan(repo as any, plan, 'test-user');
    const trip = res1.trip;

    // Simulate the defect's stored outcome (see doubleStoredTrip).
    doubleStoredTrip(repo, trip.id);

    // Find a duplicated item and mark one copy as done (traveler touch).
    const allItems = repo.items.filter((i) => i.tripId === trip.id);
    const groups = new Map<string, Item[]>();
    const dayMap = new Map(repo.days.filter((d) => d.tripId === trip.id).map((d) => [d.id, d]));
    for (const it of allItems) {
      const day = dayMap.get(it.dayId);
      if (!day) continue;
      const key = day.date + '|' + it.kind + '|' + it.title.toLowerCase();
      const arr = groups.get(key) ?? [];
      arr.push(it);
      groups.set(key, arr);
    }
    // Find a group with duplicates and touch the second copy.
    let touchedId: string | null = null;
    for (const [, group] of groups) {
      if (group.length >= 2) {
        group[1].status = 'done';
        touchedId = group[1].id;
        break;
      }
    }
    expect(touchedId).not.toBeNull();

    // Run the dedupe.
    await dedupeImportedItems(repo as any, trip.id);

    // The touched item must still be in the repo.
    const remaining = repo.items.find((i) => i.id === touchedId);
    expect(remaining).toBeDefined();
    expect(remaining!.status).toBe('done');
  });
});
