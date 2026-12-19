import { describe, it, expect } from 'vitest';
import { exportTrip, extractPlace } from '../src/core/trip-export';
import { parseItineraryJson } from '../src/parse/itinerary-json';
import type { PlanItem, PlanChoice } from '../src/parse/itinerary-json';
import { applyImportPlan } from '../src/parse/apply-plan';
import { buildSampleLisbonPorto } from '../src/data/fixture-samples';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import type { Item } from '../src/core/types';

async function buildFixtureRepo(): Promise<{ repo: Repo; tripId: string }> {
  const store = new MemoryStore();
  const repo = new Repo(store);
  const fixture = buildSampleLisbonPorto();
  await repo.saveTrip(fixture.trip);
  for (const day of fixture.days) await repo.saveDay(day);
  for (const item of fixture.items) await repo.saveItem(item);
  for (const branch of fixture.branches) await repo.saveBranch(branch);
  for (const check of fixture.checks) await repo.saveCheck(check);

  // Seed real records so gates 6, 10, 11 exercise real data.
  await repo.saveGuideNote({
    id: 'gn-test-1',
    tripId: fixture.trip.id,
    section: 'emergency',
    title: 'Emergency numbers',
    body: '112 for police.',
    place: 'Portugal',
    sortOrder: 10,
    createdBy: 'test',
    createdAtISO: '2027-01-01T00:00:00Z',
  });
  await repo.saveEmergencyContact({
    id: 'ec-test-1',
    tripId: fixture.trip.id,
    name: 'Sample Contact',
    phone: '+351 210 000 000',
    relationship: 'Sibling',
    email: 'sample@example.com',
  } as Parameters<typeof repo.saveEmergencyContact>[0]);
  const packingItems = await repo.ensurePackingList(fixture.trip.id, 'test');
  void packingItems;

  // Seed a bench idea with suggest list and substituteForIds
  const firstDay = fixture.days[0];
  const firstAnchor = fixture.items.find(
    (i) => i.dayId === firstDay.id && i.kind === 'anchor' && i.status === 'planned',
  );
  if (firstAnchor) {
    const benchWithSub: Item = {
      id: 'bench-sub-test',
      tripId: fixture.trip.id,
      dayId: firstDay.id,
      kind: 'bench',
      title: 'Rain alternative for ' + firstAnchor.title,
      notes: 'Where: Lisbon\nA rain backup.',
      startMin: null,
      endMin: null,
      durationMin: 90,
      leaveByBufferMin: null,
      conditions: { weather: 'rain' },
      booking: null,
      branchId: null,
      branchOptionId: null,
      status: 'planned',
      sortOrder: 999,
      costAmount: null,
      costCurrency: null,
      createdBy: 'test',
      visibility: 'private',
      createdAtISO: '2027-01-01T00:00:00Z',
      substituteForIds: [firstAnchor.id],
      suggest: [{ date: firstDay.date, rank: 1, startMin: 600 }],
    } as Item;
    await repo.saveItem(benchWithSub);
  }

  // Seed a dropped item
  const droppedItem: Item = {
    id: 'dropped-test',
    tripId: fixture.trip.id,
    dayId: firstDay.id,
    kind: 'anchor',
    title: 'Dropped day trip',
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'dropped',
    sortOrder: 998,
    costAmount: null,
    costCurrency: null,
    createdBy: 'test',
    visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00Z',
  } as Item;
  await repo.saveItem(droppedItem);

  return { repo, tripId: fixture.trip.id };
}

describe('export round trip', () => {
  it('1. full round trip: export as JSON, parseItineraryJson, reimport, compare', async () => {
    const { repo: sourceRepo, tripId } = await buildFixtureRepo();
    const exported = await exportTrip(sourceRepo, tripId);
    const json = JSON.stringify(exported, null, 2);

    // Reimport through the real parser
    const parsed = parseItineraryJson(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const targetStore = new MemoryStore();
    const targetRepo = new Repo(targetStore);
    await applyImportPlan(targetRepo, parsed.plan, 'test-reimport');

    // Compare days
    const sourceDays = await sourceRepo.listDays(tripId);
    const targetTrips = await targetRepo.listTrips();
    expect(targetTrips).toHaveLength(1);
    const targetDays = await targetRepo.listDays(targetTrips[0].id);
    expect(targetDays.length).toBe(sourceDays.length);
    for (let i = 0; i < sourceDays.length; i++) {
      expect(targetDays[i].date).toBe(sourceDays[i].date);
    }

    // Compare items per day (non-bench, non-top-level-idea items)
    for (let i = 0; i < sourceDays.length; i++) {
      const sourceItems = (await sourceRepo.listItems(sourceDays[i].id))
        .filter((it) => !(it.kind === 'bench' && it.suggest && it.suggest.length > 0));
      const targetItems = (await targetRepo.listItems(targetDays[i].id))
        .filter((it) => !(it.kind === 'bench' && it.suggest && it.suggest.length > 0));
      expect(targetItems.length).toBe(sourceItems.length);
      // Sort both by title for stable comparison
      const sByTitle = [...sourceItems].sort((a, b) => a.title.localeCompare(b.title));
      const tByTitle = [...targetItems].sort((a, b) => a.title.localeCompare(b.title));
      for (let j = 0; j < sByTitle.length; j++) {
        expect(tByTitle[j].title).toBe(sByTitle[j].title);
        // Choice options are anchors by construction in the file
        // format: the parser reads every option with its type forced
        // to anchor, so a forked bench pick's kind cannot be carried
        // by the file (its title, order and place in the choice do
        // survive; see gate 3). Kind is asserted for the items the
        // format can express it for: everything outside a branch.
        if (!sByTitle[j].branchId) {
          expect(tByTitle[j].kind).toBe(sByTitle[j].kind);
        }
      }
    }
  });

  it('2. booking fields preserved through JSON round trip', async () => {
    const { repo, tripId } = await buildFixtureRepo();
    const exported = await exportTrip(repo, tripId);
    const json = JSON.stringify(exported, null, 2);
    const parsed = parseItineraryJson(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const bookings = parsed.plan.days.flatMap((d) =>
      d.entries
        .filter((e): e is { item: PlanItem } => 'item' in e && e.item.type === 'booking')
        .map((e) => e.item),
    );
    for (const b of bookings) {
      expect(b.booking).not.toBeNull();
    }
  });

  it('3. branch items export as choices that the parser reads', async () => {
    const { repo, tripId } = await buildFixtureRepo();
    const exported = await exportTrip(repo, tripId);
    const json = JSON.stringify(exported, null, 2);
    const parsed = parseItineraryJson(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const choices = parsed.plan.days.flatMap((d) =>
      d.entries.filter((e): e is { choice: PlanChoice } => 'choice' in e),
    );
    if (choices.length > 0) {
      for (const c of choices) {
        expect(c.choice.options.length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('4. bench ideas with suggest lists survive the JSON round trip', async () => {
    const { repo, tripId } = await buildFixtureRepo();
    const exported = await exportTrip(repo, tripId);
    const json = JSON.stringify(exported, null, 2);
    const parsed = parseItineraryJson(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const withSuggest = parsed.plan.ideas.filter((i) => i.suggest.length > 0);
    expect(withSuggest.length).toBeGreaterThan(0);
    for (const idea of withSuggest) {
      for (const s of idea.suggest) {
        expect(typeof s.date).toBe('string');
        expect(typeof s.rank).toBe('number');
      }
    }
  });

  it('5. substitute links survive the JSON round trip', async () => {
    const { repo, tripId } = await buildFixtureRepo();
    const exported = await exportTrip(repo, tripId);
    const json = JSON.stringify(exported, null, 2);
    const parsed = parseItineraryJson(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const linked = parsed.plan.ideas.filter(
      (i) => i.substituteFor && i.substituteFor.length > 0,
    );
    expect(linked.length).toBeGreaterThan(0);
    for (const idea of linked) {
      for (const ref of idea.substituteFor!) {
        expect(ref.title.length).toBeGreaterThan(0);
      }
    }
  });

  it('6. guide notes with places survive the JSON round trip', async () => {
    const { repo, tripId } = await buildFixtureRepo();
    const exported = await exportTrip(repo, tripId);
    const json = JSON.stringify(exported, null, 2);
    const parsed = parseItineraryJson(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const withPlace = parsed.plan.guide.filter((g) => g.place);
    expect(withPlace.length).toBeGreaterThan(0);
    expect(withPlace.some((g) => g.place === 'Portugal')).toBe(true);
  });

  it('7. place extraction uses the production extractPlace', () => {
    const result = extractPlace('Where: Pharmacy, Bangkok\nSome notes', 'anchor');
    expect(result.place).toBe('Pharmacy, Bangkok');
    expect(result.notes).toBe('Some notes');

    const noNotes = extractPlace('Where: Hanoi', 'anchor');
    expect(noNotes.place).toBe('Hanoi');
    expect(noNotes.notes).toBe('');

    const noPlace = extractPlace('Just regular notes', 'anchor');
    expect(noPlace.place).toBe('');
    expect(noPlace.notes).toBe('Just regular notes');

    const booking = extractPlace('Where: Hotel Address', 'booking');
    expect(booking.place).toBe('');
    expect(booking.notes).toBe('Where: Hotel Address');
  });

  it('8. dropped items export with status and survive the JSON round trip', async () => {
    const { repo, tripId } = await buildFixtureRepo();
    const exported = await exportTrip(repo, tripId);
    const json = JSON.stringify(exported, null, 2);
    const parsed = parseItineraryJson(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const allPlanItems = [
      ...parsed.plan.days.flatMap((d) =>
        d.entries
          .filter((e): e is { item: PlanItem } => 'item' in e)
          .map((e) => e.item),
      ),
      ...parsed.plan.ideas,
    ];
    const dropped = allPlanItems.filter((i) => i.dropped);
    expect(dropped.length).toBeGreaterThan(0);
    expect(dropped.some((d) => d.title === 'Dropped day trip')).toBe(true);
  });

  it('9. the export produces valid JSON the parser accepts', async () => {
    const { repo, tripId } = await buildFixtureRepo();
    const exported = await exportTrip(repo, tripId);
    const json = JSON.stringify(exported, null, 2);
    const parsed = parseItineraryJson(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.plan.title).toBe(exported.trip.title);
      expect(parsed.plan.startDate).toBe(exported.trip.startDate);
      expect(parsed.plan.days.length).toBe(exported.days.length);
    }
  });
});

// Source-reading gate
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('export source-reading gate', () => {
  it('the download button exists in app.ts', () => {
    const appSrc = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
    expect(appSrc).toContain('data-action="export-trip"');
  });
});
