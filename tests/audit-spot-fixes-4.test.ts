// Audit spot fixes, fourth landing (whole tree audit settlements,
// slices 55, 56 and 57, Dec 22, 2026): the trivially easy confirmed
// fixes, pinned. S55-1, S55-2, S55-4, S56-1, S56-2, S56-3, S56-4,
// S56-5, S56-6, S57-1 and S57-2 are pinned by behavior; S55-3 by a
// preservation pin (the value written is unchanged by construction)
// plus a textual control on the removed ternary. Each behavior pin
// fails on the pre fix tree, one file at a time (negative controls
// run at settlement). All data fictional.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { weatherMood } from '../src/core/weather-mood';
import type { DailyForecast } from '../src/core/forecast';
import { DEFAULT_PREFS, setPrefsForTest } from '../src/core/prefs';
import { localToUtcInZone, utcToLocalInZone } from '../src/core/tz';
import { duplicateTrip } from '../src/core/trip-duplicate';
import { tripProof, type ProofInput } from '../src/core/trip-proof';
import type { CityReadiness } from '../src/core/city-readiness';
import type { Branch, Day, Trip } from '../src/core/types';
import type { Item } from '../src/core/types';
import { ErrorLog } from '../src/services/error-log';
import { Repo } from '../src/services/repo';
import { MemoryStore, type CollectionName } from '../src/services/store';
import { applyImportPlan } from '../src/parse/apply-plan';
import {
  ITINERARY_JSON_EXAMPLE,
  mergeImportPlans,
  parseItineraryJson,
  type ImportPlan,
  type PlanItem,
} from '../src/parse/itinerary-json';
import { readPkpass } from '../src/parse/pkpass';
import { geocodeImportItems } from '../src/parse/geocode';
import { parseTier1, type ParsedFlight, type ParsedTransport } from '../src/parse/tier1';

let recordSpy: ReturnType<typeof vi.spyOn>;
let contexts: string[];

beforeEach(() => {
  contexts = [];
  recordSpy = vi
    .spyOn(ErrorLog.prototype, 'record')
    .mockImplementation((_kind: unknown, _err: unknown, context: unknown) => {
      contexts.push(String(context));
      return undefined as never;
    });
});

afterEach(() => {
  recordSpy.mockRestore();
  setPrefsForTest(DEFAULT_PREFS);
});

describe('S55-1: the weather mood words follow the temperature preference', () => {
  const f: DailyForecast = { date: '2027-05-15', place: 'Lisbon', highC: 9, lowC: 3, weatherCode: 63, label: 'x' };
  it('prints the Celsius sentence under the default preference, unchanged', () => {
    expect(weatherMood(f)!.words).toBe('Rain, about 9°. Take an umbrella and a jacket.');
  });
  it('converts the number when the preference is Fahrenheit', () => {
    setPrefsForTest({ tempUnit: 'f' });
    expect(weatherMood(f)!.words).toBe('Rain, about 48°. Take an umbrella and a jacket.');
  });
});

describe('S55-2: the tz catches record their reason in the error log', () => {
  it('localToUtcInZone returns null for an unreadable zone and logs it', () => {
    expect(localToUtcInZone('Not/AZone', '2027-05-14', 600)).toBeNull();
    expect(contexts).toContain('tz localToUtcInZone');
  });
  it('utcToLocalInZone returns null for an unreadable zone and logs it', () => {
    expect(utcToLocalInZone('Not/AZone', '2027-05-14T10:00:00Z')).toBeNull();
    expect(contexts).toContain('tz utcToLocalInZone');
  });
});

describe('S55-3: a duplicated branch keeps its source branch createdBy', () => {
  const sourceTrip: Trip = {
    id: 'src-trip', title: 'Lisbon Adventure', startDate: '2025-05-10', endDate: '2025-05-12',
    destinations: ['Lisbon'], createdBy: 'u1', createdAtISO: '2025-01-01T00:00:00Z',
  };
  const sourceDays: Day[] = [
    { id: 'sd1', tripId: 'src-trip', date: '2025-05-10', title: 'Day 1', note: '' },
    { id: 'sd2', tripId: 'src-trip', date: '2025-05-11', title: 'Day 2', note: '' },
    { id: 'sd3', tripId: 'src-trip', date: '2025-05-12', title: 'Day 3', note: '' },
  ];
  const sourceBranches: Branch[] = [
    {
      id: 'sb1', tripId: 'src-trip', dayId: 'sd1', label: 'Morning choice', scope: 'block',
      options: [{ id: 'so1', label: 'Option A' }, { id: 'so2', label: 'Option B' }],
      selectedOptionId: null, createdBy: 'branch-author',
    },
  ];
  const repo = {
    getTrip: async () => sourceTrip,
    listDays: async () => sourceDays,
    listTripItems: async () => [],
    listTripBranches: async () => sourceBranches,
    listChecks: async () => [],
    listPackingItems: async () => [],
    listGuideNotes: async () => [],
    listEmergencyContacts: async () => [],
  } as never;
  it('preservation: the copy branch carries the source branch createdBy, not the duplicator', async () => {
    const result = await duplicateTrip(repo, 'src-trip', '2026-08-01', {
      createdBy: 'someone-else', nowISO: '2026-07-01T00:00:00Z',
    });
    expect(result.branches).toHaveLength(1);
    expect(result.branches[0].createdBy).toBe('branch-author');
  });
  it('textual control: the dead ternary is gone from trip-duplicate.ts', () => {
    const src = readFileSync(join(process.cwd(), 'src/core/trip-duplicate.ts'), 'utf8');
    expect(src).not.toContain('options.length ? b.createdBy : b.createdBy');
    expect(src).toContain('createdBy: b.createdBy,');
  });
});

describe('S55-4: the trip proof guides ok detail names both halves of the check', () => {
  const city = (name: string, o: Partial<CityReadiness> = {}): CityReadiness => ({
    city: name, firstDate: '2027-05-14', lastDate: '2027-05-16', nights: 2,
    essentials: true, phrases: true, phrasesNeeded: true, map: true, readyCount: 3, ...o,
  });
  const NOW = Date.parse('2027-05-14T12:00:00Z');
  const input: ProofInput = {
    offlineShell: true, cities: [city('Lisbon')], bookingsWithoutReference: [], bookingsTotal: 2,
    safetyCopyISO: '2027-05-14T11:00:00Z', forecastFetchedAtMs: NOW - 3_600_000 * 5, nowMs: NOW,
  };
  it('reads safety guide and phrases when every city has both', () => {
    const guides = tripProof(input).checks.find((c) => c.id === 'guides')!;
    expect(guides.status).toBe('ok');
    expect(guides.detail).toBe('Every city has its safety guide and phrases on this device.');
  });
});

describe('S56-1: a failed rollback leaves its reason in the error log', () => {
  // A store whose item write fails on the POISON entry, and whose
  // remove fails from that moment on, so the import fails part way
  // and the rollback it triggers fails too.
  class SabotageStore extends MemoryStore {
    rollbackArmed = false;
    async put<T extends { id: string }>(collection: CollectionName, record: T): Promise<void> {
      const title = (record as { title?: unknown }).title;
      if (collection === 'items' && typeof title === 'string' && title.includes('POISON')) {
        this.rollbackArmed = true;
        throw new Error('store write failed (fictional)');
      }
      return super.put(collection, record);
    }
    async remove(collection: CollectionName, id: string): Promise<void> {
      if (this.rollbackArmed) throw new Error('store remove failed (fictional)');
      return super.remove(collection, id);
    }
  }

  function examplePlan(): ImportPlan {
    const r = parseItineraryJson(ITINERARY_JSON_EXAMPLE);
    if (!r.ok) throw new Error('example failed');
    return r.plan;
  }

  function poisonPlan(base: ImportPlan): ImportPlan {
    const entry = base.days.flatMap((d) => d.entries).find((e): e is { item: PlanItem } => 'item' in e);
    if (!entry) throw new Error('example has no item entry');
    return {
      ...base,
      days: [
        {
          date: base.days[0].date,
          title: 'Second pass',
          note: '',
          entries: [
            { item: { ...entry.item, title: 'Harmless first entry' } },
            { item: { ...entry.item, title: 'POISON entry' } },
          ],
          rest: [],
        },
      ],
      ideas: [],
      checks: [],
      packing: [],
      guide: [],
      contacts: [],
    };
  }

  it('the original error still propagates and the rollback failure is logged', async () => {
    const repo = new Repo(new SabotageStore());
    const first = await applyImportPlan(repo, examplePlan(), 'tester');
    await expect(applyImportPlan(repo, poisonPlan(examplePlan()), 'tester', first.trip)).rejects.toThrow(
      'store write failed (fictional)',
    );
    expect(contexts).toContain('applyImportPlan rollback');
  });
});

describe('S56-2: a pkpass read failure leaves its reason in the error log', () => {
  function zipOf(name: string, content: string, deflate: boolean): Uint8Array {
    const data = Buffer.from(content);
    const comp = deflate ? deflateRawSync(data) : data;
    const nameB = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(deflate ? 8 : 0, 8);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameB.length, 26);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(deflate ? 8 : 0, 10);
    cd.writeUInt32LE(comp.length, 20);
    cd.writeUInt32LE(data.length, 24);
    cd.writeUInt16LE(nameB.length, 28);
    cd.writeUInt32LE(0, 42);
    const localPart = Buffer.concat([local, nameB, comp]);
    const cdPart = Buffer.concat([cd, nameB]);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(1, 8);
    eocd.writeUInt16LE(1, 10);
    eocd.writeUInt32LE(cdPart.length, 12);
    eocd.writeUInt32LE(localPart.length, 16);
    return new Uint8Array(Buffer.concat([localPart, cdPart, eocd]));
  }

  it('a malformed pass.json returns nothing and is logged', async () => {
    expect(await readPkpass(zipOf('pass.json', '{not json', false))).toEqual([]);
    expect(contexts).toContain('pkpass readPkpass');
  });
  it('a zip with no pass.json returns nothing and logs nothing', async () => {
    expect(await readPkpass(zipOf('other.json', '{}', false))).toEqual([]);
    expect(contexts).not.toContain('pkpass readPkpass');
  });
});

describe('S56-3: a geocoding failure leaves its reason in the error log', () => {
  function makeItem(id: string, notes: string): Item {
    return {
      id, tripId: 'trip1', dayId: 'day1', kind: 'anchor', title: id, notes,
      startMin: 600, endMin: 660, durationMin: 60, leaveByBufferMin: null,
      conditions: null, booking: null, branchId: null, branchOptionId: null,
      status: 'planned', sortOrder: 10, costAmount: null, costCurrency: null,
      createdBy: 'x', visibility: 'private', createdAtISO: '', coords: null,
    } as unknown as Item;
  }
  it('a throwing geocoder leaves the item without coords, counts zero, and is logged', async () => {
    const items = [makeItem('a', 'Where: Pharmacy, Bangkok\nSome notes')];
    const store = new Map(items.map((i) => [i.id, { ...i }]));
    const repo = {
      listTripItems: async (_tripId: string) => [...store.values()],
      saveItem: async (item: Item) => {
        store.set(item.id, { ...item });
      },
    } as unknown as Parameters<typeof geocodeImportItems>[0];
    const geocoder = vi.fn(async (_place: string) => {
      throw new Error('network down (fictional)');
    });
    const count = await geocodeImportItems(repo, 'trip1', { geocoder, delayMs: 0 });
    expect(count).toBe(0);
    expect(store.get('a')?.coords).toBeNull();
    expect(contexts).toContain('geocode lookup');
  });
});

describe('S56-4: an item moved to the checklist is named in a warning', () => {
  it('the plan warnings name the moved to-do', () => {
    const doc = JSON.stringify({
      format: 'improv-itinerary',
      version: 1,
      trip: { title: 'Bazaar run', startDate: '2027-05-14', endDate: '2027-05-14', destinations: ['Istanbul'] },
      days: [
        {
          date: '2027-05-14',
          title: 'Old town',
          items: [
            { type: 'anchor', title: 'Buy spices at the Grand Bazaar' },
            { type: 'anchor', title: 'Grand Bazaar halls', start: '10:00', durationMin: 90 },
          ],
        },
      ],
    });
    const r = parseItineraryJson(doc);
    if (!r.ok) throw new Error('parse failed');
    expect(r.plan.checks.map((c) => c.title)).toContain('Buy spices at the Grand Bazaar');
    expect(r.plan.warnings).toContain(
      'Day 1: "Buy spices at the Grand Bazaar" reads as a to-do, so it was put on the checklist instead of the day.',
    );
  });
});

describe('S56-5: two applies for the same trip running at once land as one', () => {
  // The plan below carries only the sections the apply dedupes
  // against the snapshot it reads when it starts (checks, guide
  // notes, contacts, packing): two applies that overlap each read
  // the pre import snapshot and both write those sections, while
  // two serialized applies read the first apply's writes and skip
  // them. The final stored set of the overlapped pair must equal
  // one apply's set.
  function sectionPlan(): ImportPlan {
    const r = parseItineraryJson(ITINERARY_JSON_EXAMPLE);
    if (!r.ok) throw new Error('example failed');
    return { ...r.plan, days: [], ideas: [] };
  }
  const existingTrip: Trip = {
    id: 'trip-x', title: 'Lisbon long weekend', startDate: '2027-05-14', endDate: '2027-05-17',
    destinations: ['Lisbon'], createdBy: 'tester', createdAtISO: '2027-01-01T00:00:00Z',
  };
  async function storedSet(concurrent: boolean): Promise<string[]> {
    const repo = new Repo(new MemoryStore());
    await repo.saveTrip(existingTrip);
    if (concurrent) {
      await Promise.all([
        applyImportPlan(repo, sectionPlan(), 'tester', existingTrip),
        applyImportPlan(repo, sectionPlan(), 'tester', existingTrip),
      ]);
    } else {
      await applyImportPlan(repo, sectionPlan(), 'tester', existingTrip);
    }
    const checks = (await repo.listChecks(existingTrip.id)).map((c) => 'check:' + c.title);
    const guide = (await repo.listGuideNotes(existingTrip.id)).map((g) => 'guide:' + g.section + '|' + g.title);
    const contacts = (await repo.listEmergencyContacts(existingTrip.id)).map((c) => 'contact:' + c.name);
    const packing = (await repo.listPackingItems(existingTrip.id)).map((p) => 'packing:' + p.label);
    const items = (await repo.listTripItems(existingTrip.id)).map((i) => 'item:' + i.title);
    return [...checks, ...guide, ...contacts, ...packing, ...items].sort();
  }
  it('the overlapped pair leaves the same stored set as one apply', async () => {
    const once = await storedSet(false);
    const twice = await storedSet(true);
    expect(once.length).toBeGreaterThan(0);
    expect(twice).toEqual(once);
  });
});

describe('S56-6: mergeImportPlans dedupes records built in a different key order', () => {
  const blank = (o: Partial<ImportPlan>): ImportPlan => ({
    title: 'Merge check', startDate: '2027-05-14', endDate: '2027-05-14', destinations: [],
    days: [], ideas: [], checks: [], packing: [], guide: [], contacts: [], warnings: [],
    partial: null, ...o,
  });
  it('an idea equal in fields but ordered differently survives only once', () => {
    const a = JSON.parse(
      '{"type":"idea","title":"Tile museum","startMin":null,"endMin":null,"durationMin":null,"daypart":null,"place":"Lisbon","notes":"","costAmount":null,"costMaxAmount":null,"costCurrency":null,"dropped":false,"booking":null,"weather":null,"energy":null,"bestOn":"","suggest":[],"coords":null,"timeFlex":null}',
    ) as PlanItem;
    const b = JSON.parse(
      '{"coords":null,"timeFlex":null,"suggest":[],"bestOn":"","energy":null,"weather":null,"booking":null,"dropped":false,"costCurrency":null,"costMaxAmount":null,"costAmount":null,"notes":"","place":"Lisbon","daypart":null,"durationMin":null,"endMin":null,"startMin":null,"title":"Tile museum","type":"idea"}',
    ) as PlanItem;
    const merged = mergeImportPlans(blank({ ideas: [a] }), blank({ ideas: [b] }));
    expect(merged.ideas).toHaveLength(1);
    expect(merged.ideas[0].title).toBe('Tile museum');
  });
});

describe('S57-1: a fare table split from its totals line by a blank line stays money', () => {
  function flights(text: string): ParsedFlight[] {
    return parseTier1(text).bookings.filter((b): b is ParsedFlight => b.kind === 'flight');
  }
  it('the flight times come from the printed schedule, not from the tax row', () => {
    const text = [
      'BA502 London Heathrow (LHR) to Lisbon (LIS)',
      'Friday 11 June 2027',
      'Base fare 112.50',
      'Taxes 12.50',
      '',
      'Total (EUR) 125.00',
      '07:40 - 13:35',
    ].join('\n');
    const found = flights(text);
    expect(found).toHaveLength(1);
    expect(found[0].departMin).toBe(7 * 60 + 40);
    expect(found[0].arriveMin).toBe(13 * 60 + 35);
  });
});

describe('S57-2: a coach leg reads its ambiguous date in the document order', () => {
  function transports(text: string): ParsedTransport[] {
    return parseTier1(text).bookings.filter((b): b is ParsedTransport => b.kind === 'transport');
  }
  it('imports the leg on the day first reading the document proves', () => {
    const text = [
      'Sample Coaches',
      'Booking reference: COACH-09',
      'Issued: 20/03/2027',
      'BOARDING CITY: Madrid',
      'DESTINATION CITY: Lisbon',
      'Departure: 03/04/2027 08:00',
      'Arrival: 03/04/2027 14:00',
    ].join('\n');
    const found = transports(text);
    expect(found).toHaveLength(1);
    expect(found[0].mode).toBe('coach');
    expect(found[0].dateIso).toBe('2027-04-03');
    expect(found[0].arriveDateIso).toBe('2027-04-03');
  });
});
