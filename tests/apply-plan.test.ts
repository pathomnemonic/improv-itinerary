// Writing an import plan into the repo. Fictional data.
import { beforeEach, describe, expect, it } from 'vitest';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { ITINERARY_JSON_EXAMPLE, parseItineraryJson } from '../src/parse/itinerary-json';
import { applyImportPlan } from '../src/parse/apply-plan';

let repo: Repo;
beforeEach(() => {
  repo = new Repo(new MemoryStore());
});

function plan() {
  const r = parseItineraryJson(ITINERARY_JSON_EXAMPLE);
  if (!r.ok) throw new Error('example failed');
  return r.plan;
}

describe('applyImportPlan', () => {
  it('creates the trip, its days, entries, bookings, a branch and the bench', async () => {
    const res = await applyImportPlan(repo, plan(), 'tester');
    expect(res.trip.title).toBe('Lisbon long weekend');
    expect(res.days).toBe(1);
    expect(res.bookings).toBe(2);
    expect(res.choices).toBe(1);
    const days = await repo.listDays(res.trip.id);
    expect(days).toHaveLength(4);
    const day = days.find((d) => d.date === '2027-05-14')!;
    expect(day.title).toBe('Arrival and Alfama');
    const items = await repo.listItems(day.id);
    const flight = items.find((i) => i.kind === 'booking' && i.booking?.subtype === 'flight')!;
    expect(flight.startMin).toBe(520);
    expect(flight.booking?.flightNumber).toBe('ZZ 204');
    const stay = items.find((i) => i.title.startsWith('Check in'))!;
    expect(stay.kind).toBe('booking');
    expect(stay.booking?.cutoffs).toEqual([{ label: 'Free cancellation ends', atISO: '2027-05-07' }]);
    expect(flight.booking?.cutoffs).toEqual([{ label: 'Online check in closes', atISO: '2027-05-14T06:40' }]);
    expect(day.protectedGaps).toEqual([{ startMin: 990, endMin: 1110, label: 'Nap or a slow walk' }]);
    const azulejo = items.find((i) => i.title.startsWith('Museu'))!;
    expect(azulejo.conditions).toEqual({ weather: 'rain', energy: 'low', dayOfWeek: 'Tue to Sun, closed Mondays' });
    expect(stay.costAmount).toBe(340);
    expect(stay.costCurrency).toBe('EUR');
    const branchItems = items.filter((i) => i.branchId);
    expect(branchItems).toHaveLength(2);
    expect(new Set(branchItems.map((i) => i.branchOptionId)).size).toBe(2);
    const bench = items.filter((i) => i.kind === 'bench');
    expect(bench).toHaveLength(3);
    expect(bench.every((i) => i.startMin === null)).toBe(true);
    // The bench idea with a suggest list (the cooking class) homes on the
    // first day it is suggested for, not on the first day of the trip.
    const day15 = days.find((d) => d.date === '2027-05-15')!;
    const bench15 = (await repo.listItems(day15.id)).filter((i) => i.kind === 'bench');
    expect(bench15.map((i) => i.title)).toEqual(['Cooking class in Mouraria']);
  });

  it('imports into an existing trip and widens its range', async () => {
    const first = await applyImportPlan(repo, plan(), 'tester');
    const again = await applyImportPlan(
      repo,
      { ...plan(), startDate: '2027-05-13', days: [{ date: '2027-05-13', title: 'Early', note: '', entries: [], rest: [] }], ideas: [] },
      'tester',
      first.trip,
    );
    expect(again.trip.id).toBe(first.trip.id);
    expect(again.trip.startDate).toBe('2027-05-13');
    expect((await repo.listDays(first.trip.id)).some((d) => d.date === '2027-05-13')).toBe(true);
  });
});

describe('the handbook round trip', () => {
  it('lands tasks, packing, guide notes, contacts, backups, ranges and booking extras', async () => {
    const r = parseItineraryJson(ITINERARY_JSON_EXAMPLE);
    if (!r.ok) throw new Error('example failed');
    expect(r.plan.warnings).toEqual([]);
    const res = await applyImportPlan(repo, r.plan, 'tester');
    expect(res.checks).toBe(5);
    expect(res.packing).toBe(3);
    expect(res.guide).toBe(13);
    expect(res.contacts).toBe(1);
    expect(res.backups).toBe(1);
    const tripId = res.trip.id;
    const notes = await repo.listGuideNotes(tripId);
    expect(notes.map((n) => n.section).sort()).toEqual(['arrival', 'connectivity', 'customs', 'emergency', 'getting-around', 'health', 'health', 'money', 'other', 'other', 'people', 'practical', 'safety']);
    // The traveler's own notes (a person, a leftover) are not labelled AI written.
    expect(notes.filter((n) => n.source === 'ai')).toHaveLength(11);
    expect(notes.find((n) => n.section === 'people')?.title).toContain('Ines');
    expect(notes.filter((n) => n.section === 'other').map((n) => n.body).join(' ')).toContain('18:00');
    expect((await repo.listPackingItems(tripId)).map((p) => p.label)).toEqual(['Passport', 'Plug adapter', 'Light rain jacket']);
    expect(await repo.listEmergencyContacts(tripId)).toHaveLength(1);
    const day = (await repo.listDays(tripId)).find((d) => d.date === '2027-05-14')!;
    const items = await repo.listItems(day.id);
    const transfer = items.find((i) => i.title.startsWith('Airport'))!;
    expect(transfer.costAmount).toBe(2);
    expect(transfer.costMaxAmount).toBe(4);
    expect(items.find((i) => i.title.includes('Sintra'))!.status).toBe('dropped');
    const flight = items.find((i) => i.kind === 'booking')!;
    expect(flight.booking?.paidWith).toBe('Travel debit card');
    const checks = await repo.listChecks(tripId);
    expect(checks.some((c) => c.title.startsWith('Online check in') && c.dayId === day.id)).toBe(true);
  });
});

describe('prep lines in an import go to Checks (S-372)', () => {
  it('moves an untimed chore entry to the checklist and keeps real stops', async () => {
    const json = JSON.stringify({
      trip: { title: 'Chore test', startDate: '2027-05-14', endDate: '2027-05-15', destinations: ['Lisbon'] },
      days: [
        { date: '2027-05-14', title: 'Prep', items: [{ title: 'Final pack to the cabin limit', notes: 'Weigh the bag' }, { title: 'Walk the Alfama streets', time: '10:00' }] },
        { date: '2027-05-15', title: 'Out', items: [] },
      ],
    });
    const r = parseItineraryJson(json);
    if (!r.ok) throw new Error('parse failed');
    const res = await applyImportPlan(repo, r.plan, 'tester');
    const checks = await repo.listChecks(res.trip.id);
    expect(checks.map((c) => c.title)).toContain('Final pack to the cabin limit');
    const moved = checks.find((c) => c.title.startsWith('Final pack'))!;
    expect(moved.notes).toBe('Weigh the bag');
    expect(moved.deadline).toBe('2027-05-14');
    const items = (await Promise.all((await repo.listDays(res.trip.id)).map((d) => repo.listItems(d.id)))).flat();
    expect(items.some((i) => i.title.startsWith('Final pack'))).toBe(false);
    expect(items.some((i) => i.title.startsWith('Walk the Alfama'))).toBe(true);
  });
});

describe('applyImportPlan atomicity (debug pass M4)', () => {
  function failingOnThird(r: Repo): void {
    const orig = r.saveItem.bind(r);
    let n = 0;
    r.saveItem = async (i) => {
      if (++n === 3) throw new Error('disk full');
      return orig(i);
    };
  }
  it('a failure on a new trip leaves no half built trip', async () => {
    failingOnThird(repo);
    await expect(applyImportPlan(repo, plan(), 'tester')).rejects.toThrow('disk full');
    expect(await repo.listTrips()).toHaveLength(0);
  });
  it('a failure into an existing trip puts it back as it was', async () => {
    const ok = await applyImportPlan(repo, plan(), 'tester');
    const before = (await repo.rawStore().allByTrip('items', ok.trip.id)).length;
    const p = plan();
    failingOnThird(repo);
    const wider = { ...p, endDate: '2027-06-30', title: p.title };
    await expect(applyImportPlan(repo, wider, 'tester', ok.trip)).rejects.toThrow();
    expect((await repo.rawStore().allByTrip('items', ok.trip.id)).length).toBe(before);
    expect((await repo.getTrip(ok.trip.id))?.endDate).toBe(ok.trip.endDate);
  });
});
