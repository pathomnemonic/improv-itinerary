import { describe, expect, it } from 'vitest';
import { MemoryStore } from '../../src/services/store';
import { Repo } from '../../src/services/repo';
import { parseItineraryJson } from '../../src/parse/itinerary-json';
import { applyImportPlan } from '../../src/parse/apply-plan';
import { buildAsiaTrip } from './asia-shape';

describe('audit: a 23 day, ~200 item trip imports without silent loss', () => {
  it('parses, applies, and every title is accounted for', async () => {
    const built = buildAsiaTrip();
    expect(built.days).toBe(23);
    const parsed = parseItineraryJson(built.json);
    if (!parsed.ok) throw new Error(parsed.error);
    console.log('warnings:', parsed.plan.warnings);
    const store = new MemoryStore(); await store.init();
    const repo = new Repo(store);
    const res = await applyImportPlan(repo, parsed.plan, 'owner');
    console.log('result keys', Object.keys(res), JSON.stringify(res).slice(0, 400));
    const trips = await repo.listTrips();
    const tripId = trips[0].id;
    const items = await repo.listTripItems(tripId);
    const titles = new Set(items.map((i) => i.title));
    const missing = [...built.itemTitles, ...built.ideaTitles].filter((t) => !titles.has(t));
    console.log('items stored', items.length, 'expected titles', built.itemTitles.length + built.ideaTitles.length, 'missing', missing.length, missing.slice(0, 10));
    expect(missing).toEqual([]);
    const days = await repo.listDays(tripId);
    expect(days.length).toBe(23);
  });
});
