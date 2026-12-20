// Defect 27 follow up wiring gates: the automatic dedupe the panel
// ruled for already doubled trips is wired into the app, at trip open
// and after an import into a trip, and the cleanup line shows on the
// session notice surface when it removes something.
//
// The trip open half drives the real path: the App render for a trip
// route, through the render harness pattern of
// tests/navigation-homes.test.ts (a recording root and a real Repo
// over a MemoryStore), against a trip stored in the defect's doubled
// end state, built with the doubleStoredTrip fixture pattern from
// tests/import-idempotent.test.ts. On the unwired code nothing calls
// dedupeImportedItems, the stored counts stay doubled and no notice
// renders, so those gates fail there. The import half is pinned by
// source pins in the house style of tests/import-hub-intent.test.ts:
// the hub's confirm flow needs a live DOM the node harness does not
// provide, which is why the Defect 27 gating pins are source pins too.
// Gate 3 (a clean trip is unchanged and silent) cannot fail on the
// unwired code, where a clean trip is likewise unchanged; it is the
// no regression gate for the wired path, as the bundle states.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { parseItineraryJson, type ImportPlan } from '../src/parse/itinerary-json';
import { applyImportPlan } from '../src/parse/apply-plan';
import type { ParseService } from '../src/services/parse';
import { MapsLinkLocateService, type NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';

class RecordingRoot {
  innerHTML = '';
  querySelector(): null {
    return null;
  }
  querySelectorAll(): unknown[] {
    return [];
  }
}

class FakeElement {
  className = '';
  textContent = '';
  value = '';
  type = '';
  inputMode = '';
  placeholder = '';
  children: unknown[] = [];
  appendChild(child: unknown): unknown {
    this.children.push(child);
    return child;
  }
  append(...nodes: unknown[]): void {
    this.children.push(...nodes);
  }
  addEventListener(): void {}
  setAttribute(): void {}
  remove(): void {}
}

function installFakeDocument(): void {
  (globalThis as { document?: unknown }).document = {
    createElement: () => new FakeElement(),
    createElementNS: () => new FakeElement(),
    body: new FakeElement(),
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    activeElement: null,
    addEventListener: () => undefined,
  };
}

// ---------- Fictional itinerary (the import-idempotent fixture) ----------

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

// ---------- Stored state helpers over the real Repo ----------

async function snapshot(repo: Repo, tripId: string) {
  const items = await repo.listTripItems(tripId);
  const checks = await repo.listChecks(tripId);
  const guide = await repo.listGuideNotes(tripId);
  const packing = await repo.listPackingItems(tripId);
  const contacts = await repo.listEmergencyContacts(tripId);
  const days = await repo.listDays(tripId);
  let gaps = 0;
  for (const d of days) gaps += (d.protectedGaps ?? []).length;
  return {
    items: items.length,
    checks: checks.length,
    guide: guide.length,
    packing: packing.length,
    contacts: contacts.length,
    gaps,
    days: days.length,
    notes: days.map((d) => d.note),
  };
}

// The stored end state of the defect, per the settlement's fixture
// pattern: every stored record present twice under a fresh id, each
// day's rest blocks doubled, each day note holding its text twice.
async function doubleStoredTrip(repo: Repo, tripId: string): Promise<void> {
  for (const it of await repo.listTripItems(tripId)) await repo.saveItem({ ...it, id: it.id + '-dup' });
  for (const c of await repo.listChecks(tripId)) await repo.saveCheck({ ...c, id: c.id + '-dup' });
  for (const g of await repo.listGuideNotes(tripId)) await repo.saveGuideNote({ ...g, id: g.id + '-dup' });
  for (const c of await repo.listEmergencyContacts(tripId)) await repo.saveEmergencyContact({ ...c, id: c.id + '-dup' });
  for (const d of await repo.listDays(tripId)) {
    await repo.saveDay({
      ...d,
      protectedGaps: d.protectedGaps && d.protectedGaps.length > 0 ? [...d.protectedGaps, ...d.protectedGaps] : d.protectedGaps,
      note: d.note ? d.note + '\n' + d.note : d.note,
    });
  }
}

// ---------- Harness ----------

let repo: Repo;
let root: RecordingRoot;
let app: App;
let tripId: string;

async function flush(times = 40): Promise<void> {
  for (let i = 0; i < times; i++) await new Promise((r) => setTimeout(r, 0));
}

async function renderAt(hash: string): Promise<string> {
  (globalThis as { location?: { hash: string } }).location = { hash };
  await app.render();
  await flush();
  await app.render();
  await flush(5);
  return root.innerHTML;
}

beforeEach(async () => {
  installFakeDocument();
  (globalThis as { location?: unknown }).location = { hash: '#/' };
  (globalThis as { window?: unknown }).window = {
    scrollTo: () => undefined,
    addEventListener: () => undefined,
  };
  const backing = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => backing.get(k) ?? null,
    setItem: (k: string, v: string) => {
      backing.set(k, v);
    },
    removeItem: (k: string) => {
      backing.delete(k);
    },
  };
  const store = new MemoryStore();
  await store.init();
  repo = new Repo(store);
  const res = await applyImportPlan(repo, parsePlan(), 'user_1');
  tripId = res.trip.id;
  root = new RecordingRoot();
  app = new App(
    root as unknown as HTMLElement,
    repo,
    {} as unknown as ParseService,
    new MapsLinkLocateService(),
    { notify: async () => undefined } as unknown as NotifyService,
    { list: async () => [] } as unknown as VaultService,
  );
});

afterEach(() => {
  delete (globalThis as { document?: unknown }).document;
  delete (globalThis as { location?: unknown }).location;
  delete (globalThis as { window?: unknown }).window;
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

// Seed, warm the trip with one opening (so render side effects such
// as readiness checks are already in the stored state), and return
// the settled single import counts.
async function settledSingle(): Promise<Awaited<ReturnType<typeof snapshot>>> {
  await renderAt('#/trip/' + tripId);
  return snapshot(repo, tripId);
}

// A fresh App instance is a fresh session: its once per opening set
// is empty, so the trip it opens is cleaned. The doubled state is
// stored before that first opening, as it was on the traveler's
// phone: the defect doubled the trip in an earlier session.
function freshApp(): void {
  root = new RecordingRoot();
  app = new App(
    root as unknown as HTMLElement,
    repo,
    {} as unknown as ParseService,
    new MapsLinkLocateService(),
    { notify: async () => undefined } as unknown as NotifyService,
    { list: async () => [] } as unknown as VaultService,
  );
}

describe('Defect 27 wiring: trip open path', () => {
  it('Gate 1: opening a stored doubled trip cleans it', async () => {
    const single = await settledSingle();
    await doubleStoredTrip(repo, tripId);
    const doubled = await snapshot(repo, tripId);
    expect(doubled.items).toBeGreaterThan(single.items);
    expect(doubled.checks).toBeGreaterThan(single.checks);
    expect(doubled.guide).toBeGreaterThan(single.guide);
    expect(doubled.contacts).toBeGreaterThan(single.contacts);
    expect(doubled.gaps).toBeGreaterThan(single.gaps);

    freshApp();
    await renderAt('#/trip/' + tripId);

    const after = await snapshot(repo, tripId);
    expect(after.items).toBe(single.items);
    expect(after.checks).toBe(single.checks);
    expect(after.guide).toBe(single.guide);
    expect(after.contacts).toBe(single.contacts);
    expect(after.gaps).toBe(single.gaps);
    expect(after.notes).toEqual(single.notes);
  });

  it('Gate 2: a copy the traveler marked done survives the trip open cleanup', async () => {
    const single = await settledSingle();
    await doubleStoredTrip(repo, tripId);
    const items = await repo.listTripItems(tripId);
    const byTitle = new Map<string, typeof items>();
    for (const it of items) {
      const arr = byTitle.get(it.title) ?? [];
      arr.push(it);
      byTitle.set(it.title, arr);
    }
    const pair = [...byTitle.values()].find((arr) => arr.length >= 2 && arr[0].kind !== 'bench');
    expect(pair).toBeDefined();
    const touched = { ...pair![1], status: 'done' as const };
    await repo.saveItem(touched);

    freshApp();
    await renderAt('#/trip/' + tripId);

    const after = await snapshot(repo, tripId);
    expect(after.items).toBe(single.items + 1);
    const kept = (await repo.listTripItems(tripId)).find((i) => i.id === touched.id);
    expect(kept).toBeDefined();
    expect(kept!.status).toBe('done');
  });

  it('Gate 3: a clean trip is unchanged and produces no cleanup line', async () => {
    const single = await settledSingle();
    const html = await renderAt('#/trip/' + tripId);
    const after = await snapshot(repo, tripId);
    expect(after).toEqual(single);
    expect(html).not.toContain('dedupe-notice');
    expect(html).not.toContain('duplicate copies left over');
  });

  it('Gate 4: the cleanup line shows on the Plan view with the removed count', async () => {
    const single = await settledSingle();
    await doubleStoredTrip(repo, tripId);
    const doubled = await snapshot(repo, tripId);
    // The count the dedupe returns: item, check, guide note and
    // contact removals (rest blocks and day notes are not counted).
    const expectedRemoved =
      doubled.items - single.items + (doubled.checks - single.checks) + (doubled.guide - single.guide) + (doubled.contacts - single.contacts);
    expect(expectedRemoved).toBeGreaterThan(1);

    freshApp();
    const html = await renderAt('#/trip/' + tripId);

    expect(html).toContain('card dedupe-notice import-notice');
    expect(html).toContain(
      'Removed ' + expectedRemoved + ' duplicate copies left over from importing the same itinerary more than once.',
    );
    expect(html).toContain('data-action="dedupe-notice-dismiss"');

    // The line belongs to the cleaned trip: another trip's Plan view
    // does not carry it.
    const other = await applyImportPlan(repo, parsePlan(), 'user_1');
    const otherHtml = await renderAt('#/trip/' + other.trip.id);
    expect(otherHtml).not.toContain('dedupe-notice');
  });

  it('the cleanup runs once per opening: later renders and tab switches remove nothing more', async () => {
    const single = await settledSingle();
    await doubleStoredTrip(repo, tripId);
    freshApp();
    await renderAt('#/trip/' + tripId);
    const cleaned = await snapshot(repo, tripId);
    expect(cleaned.items).toBe(single.items);

    let removals = 0;
    const origRemoveItem = repo.removeItem.bind(repo);
    const origRemoveCheck = repo.removeCheck.bind(repo);
    const origRemoveGuide = repo.removeGuideNote.bind(repo);
    const origRemoveContact = repo.removeEmergencyContact.bind(repo);
    repo.removeItem = async (id: string) => { removals += 1; return origRemoveItem(id); };
    repo.removeCheck = async (id: string) => { removals += 1; return origRemoveCheck(id); };
    repo.removeGuideNote = async (id: string) => { removals += 1; return origRemoveGuide(id); };
    repo.removeEmergencyContact = async (id: string) => { removals += 1; return origRemoveContact(id); };

    await renderAt('#/trip/' + tripId + '/today');
    await renderAt('#/trip/' + tripId + '/kit');
    await renderAt('#/trip/' + tripId);

    expect(removals).toBe(0);
    const after = await snapshot(repo, tripId);
    expect(after).toEqual(cleaned);
  });

  it('a cleanup failure does not take the trip screen down', async () => {
    await settledSingle();
    await doubleStoredTrip(repo, tripId);
    const doubled = await snapshot(repo, tripId);
    repo.removeItem = async () => {
      throw new Error('store unavailable');
    };

    freshApp();
    const html = await renderAt('#/trip/' + tripId);

    // The Plan view still rendered, and nothing was removed.
    expect(html).toContain('Fictional Test Trip');
    const after = await snapshot(repo, tripId);
    expect(after.items).toBe(doubled.items);
  });
});

describe('Defect 27 wiring: import path and notice wiring (source pins)', () => {
  const hub = readFileSync(join(process.cwd(), 'src/ui/import-hub.ts'), 'utf8');
  const appSrc = readFileSync(join(process.cwd(), 'src/ui/app.ts'), 'utf8');

  it('the hub runs the dedupe inside the confirm success path, after the ticked moves and before onImported', () => {
    const start = hub.indexOf('applyImportPlan(deps.repo, toApply');
    expect(start).toBeGreaterThan(-1);
    const segment = hub.slice(start, hub.indexOf('deps.onImported(res.trip.id);', start));
    const iApply = segment.indexOf('applyImportPlan(');
    const iMoves = segment.indexOf('applyTickedMoves(');
    const iDedupe = segment.indexOf('dedupeImportedItems(deps.repo, res.trip.id)');
    expect(iApply).toBeGreaterThan(-1);
    expect(iMoves).toBeGreaterThan(iApply);
    expect(iDedupe).toBeGreaterThan(iMoves);
    // The dedupe is guarded: a cleanup failure cannot break the
    // import completion, and the App is told only when something
    // was removed.
    expect(segment).toMatch(/try \{\s*const dedupeRemoved = await dedupeImportedItems/);
    expect(segment).toContain('dedupeRemoved > 0 && deps.onDeduped');
    expect(segment).toContain('deps.onDeduped(res.trip.id, dedupeRemoved)');
    expect(hub).toContain("import { applyImportPlan, dedupeImportedItems } from '../parse/apply-plan';");
    expect(hub).toContain('onDeduped?: (tripId: string, removed: number) => void;');
  });

  it('the App wires onDeduped at both import call sites and guards the trip open cleanup to once per opening', () => {
    expect(appSrc.match(/onDeduped: \(tripId, removed\) =>/g) ?? []).toHaveLength(2);
    // The exact cleanup line is built at the trip open wiring and at
    // both onDeduped callbacks, and nowhere else.
    expect(appSrc.split('left over from importing the same itinerary more than once.').length - 1).toBe(3);
    // Once per opening: the session set guards the render wiring,
    // and both onImported callbacks mark the trip so the import's
    // own cleanup is not run a second time at the navigation.
    expect(appSrc).toContain('!this.dedupedTripIds.has(parts[1])');
    expect(appSrc.split('this.dedupedTripIds.add(').length - 1).toBe(3);
    // The trip open wiring stands after the spine dispatch pair, not
    // between its if and its else: the else still binds to the
    // getTrip dispatch, exactly as at the base.
    const dispatch = "void this.repo.getTrip(parts[1]).then((t) => updateSpine(t ?? null), () => undefined);\n    else updateSpine(null);\n    if (parts[0] === 'trip' && parts[1] && !this.dedupedTripIds.has(parts[1])) {";
    expect(appSrc).toContain(dispatch);
    // The notice surface: rendered in the Plan composition with its
    // dismiss action handled.
    expect(appSrc).toContain('dedupeNotice +');
    expect(appSrc).toContain('data-action="dedupe-notice-dismiss"');
    expect(appSrc).toContain("if (action === 'dedupe-notice-dismiss')");
  });
});
