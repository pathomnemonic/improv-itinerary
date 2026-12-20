import { describe, expect, it } from 'vitest';
import { MemoryStore } from '../../src/services/store';
import { Repo } from '../../src/services/repo';
import { parseItineraryJson } from '../../src/parse/itinerary-json';
import { applyImportPlan } from '../../src/parse/apply-plan';
import { createBackup, restoreBackup } from '../../src/services/backup';
import { exportTrip } from '../../src/core/trip-export';
import { buildAsiaTrip } from './asia-shape';

describe('audit: backup and export keep a 23 day trip whole', () => {
  it('restores every record into a fresh store', async () => {
    const built = buildAsiaTrip();
    const parsed = parseItineraryJson(built.json);
    if (!parsed.ok) throw new Error(parsed.error);
    const a = new MemoryStore(); await a.init();
    const repoA = new Repo(a);
    await applyImportPlan(repoA, parsed.plan, 'owner');
    const tripId = (await repoA.listTrips())[0].id;

    const made = await createBackup(a);
    const text = typeof made.json === 'string' ? made.json : JSON.stringify(made.json ?? made);
    const b = new MemoryStore(); await b.init();
    const res = await restoreBackup(b, text);
    console.log('restore result', JSON.stringify(res).slice(0, 200));

    const repoB = new Repo(b);
    const itemsA = await repoA.listTripItems(tripId);
    const itemsB = await repoB.listTripItems(tripId);
    expect(itemsB.length).toBe(itemsA.length);
    expect(new Set(itemsB.map((i) => i.id))).toEqual(new Set(itemsA.map((i) => i.id)));
    expect((await repoB.listDays(tripId)).length).toBe(23);
    // times survive, including the past-midnight one
    const night = itemsB.find((i) => i.title.includes('late night show'));
    if (night) expect(night.endMin).toBe(1530);

    const exp = await exportTrip(repoA, tripId);
    expect(JSON.stringify(exp).length).toBeGreaterThan(1000);
  });
});
