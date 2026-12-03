// Regression tests for the reflow and undo fleet audit
// (files/fleet-audit-reflow-undo-2026-11-30.md, findings 1 to 6).
// Each test reproduces the auditor's probe first, then pins the
// fixed behavior. All data fictional.
import { beforeEach, describe, expect, it } from 'vitest';
import type { Branch, Day, Item } from '../src/core/types';
import { reflowDay, stayLongerUndoEntries, undoReflow, type ReflowUndo } from '../src/core/reflow';
import { buildStayChangeReview } from '../src/core/change-review';
import {
  fieldConfirmationValue,
  makeFieldConfirmation,
} from '../src/core/field-confirmations';
import { needsCheckForItem } from '../src/core/needs-check';
import { resolveBranch } from '../src/core/branches';
import { makeUnifiedUndoEntry, unifiedEntryForReflowUndo } from '../src/core/undo';
import { planWeatherSwaps } from '../src/core/weather-swap';
import type { DailyForecast } from '../src/core/forecast';
import { applyWeatherSwap, undoWeatherSwap } from '../src/services/apply-weather-swap';
import { UndoHistory, undoLastFromHistory } from '../src/services/undo-history';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';

const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-05-10', title: 'Lisbon', note: '' };
const opts = { atISO: '2027-05-10T08:00:00.000Z', makeId: (p: string) => p + '_x' };
const rain: DailyForecast = {
  date: '2027-05-10',
  place: 'Lisbon',
  highC: 18,
  lowC: 12,
  weatherCode: 61,
  label: 'Rain',
};

function item(over: Partial<Item> & Pick<Item, 'id' | 'kind' | 'title'>): Item {
  return {
    tripId: 'trip_1',
    dayId: 'day_1',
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
    createdAtISO: '2027-05-01T00:00:00.000Z',
    ...over,
  };
}

const byId = (items: Item[], id: string) => items.find((i) => i.id === id) as Item;

// --- Finding 1: the stay longer review surfaces its own collision ---

describe('finding 1: stay longer into a fixed booking', () => {
  it('the review warns that the stay runs into the booking', () => {
    // The auditor's probe: museum 10:00 to 11:00, train 11:30 to
    // 12:30, stay longer by 60. reflowDay reports the squeeze.
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({
        id: 'train',
        kind: 'booking',
        title: 'Train to Porto',
        startMin: 690,
        endMin: 750,
        sortOrder: 2,
        booking: { subtype: 'transport', provider: 'Sample Rail', reference: 'SAMPLE-1', address: '', cutoffs: [] },
      }),
    ];
    const result = reflowDay(day, items, 60, 600, opts);
    expect(result.squeezes.map((s) => s.itemId)).toContain('museum');

    const review = buildStayChangeReview({
      item: items[0],
      extMin: 60,
      newEndMin: 720,
      result,
      items,
    });
    // The collision is named in the summary and carried in the
    // stays put group, against the fixed point that stays.
    expect(review.summaryLine).toContain('Warning');
    expect(review.summaryLine).toContain('Train to Porto');
    const entry = review.staysPut.find((s) => s.title === 'Train to Porto');
    expect(entry).toBeDefined();
    expect(entry?.line).toContain('staying longer runs Museum into it');
    expect(entry?.line).toContain('12:00 PM');
  });

  it('a stay with no collision carries no warning', () => {
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
    ];
    const result = reflowDay(day, items, 30, 600, opts);
    const review = buildStayChangeReview({
      item: items[0],
      extMin: 30,
      newEndMin: 690,
      result,
      items,
    });
    expect(review.summaryLine).not.toContain('Warning');
    expect(review.staysPut).toEqual([]);
  });
});

// --- Findings 2 and 5: weather swap apply recheck and guarded undo ---

function swapFixture(): Item[] {
  return [
    item({
      id: 'harbor',
      kind: 'anchor',
      title: 'Harbor Walk',
      startMin: 600,
      endMin: 720,
      sortOrder: 1,
      conditions: { weather: 'dry' },
    }),
    item({
      id: 'workshop',
      kind: 'bench',
      title: 'Tile Workshop',
      durationMin: 45,
      sortOrder: 2,
      conditions: { weather: 'rain' },
    }),
  ];
}

describe('finding 2: weather swap apply rechecks current state', () => {
  let store: MemoryStore;
  let repo: Repo;

  beforeEach(async () => {
    store = new MemoryStore();
    await store.init();
    repo = new Repo(store);
    await repo.saveDay(day);
    for (const it of swapFixture()) await repo.saveItem(it);
  });

  async function proposal() {
    const before = await repo.listItems(day.id);
    const proposals = planWeatherSwaps({ day, items: before, forecast: rain });
    expect(proposals).toHaveLength(1);
    return proposals[0];
  }

  it('refuses when the outdoor item has moved since the proposal', async () => {
    const p = await proposal();
    const harbor = byId(await repo.listItems(day.id), 'harbor');
    await repo.saveItem({ ...harbor, startMin: 900, endMin: 1020 });
    await expect(applyWeatherSwap(repo, p)).rejects.toThrow('no longer applies');
    const after = await repo.listItems(day.id);
    expect(byId(after, 'harbor').startMin).toBe(900);
    expect(byId(after, 'harbor').kind).toBe('anchor');
    expect(byId(after, 'workshop').kind).toBe('bench');
    expect(byId(after, 'workshop').status).toBe('planned');
    expect(await repo.listEvents('trip_1')).toHaveLength(0);
  });

  it('refuses when the alternative is no longer a planned bench item', async () => {
    const p = await proposal();
    const workshop = byId(await repo.listItems(day.id), 'workshop');
    await repo.saveItem({ ...workshop, status: 'done' });
    await expect(applyWeatherSwap(repo, p)).rejects.toThrow('no longer applies');
    const after = await repo.listItems(day.id);
    expect(byId(after, 'harbor').kind).toBe('anchor');
    expect(byId(after, 'harbor').startMin).toBe(600);
    expect(byId(after, 'workshop').status).toBe('done');
    expect(await repo.listEvents('trip_1')).toHaveLength(0);
  });

  it('refuses when the alternative no longer fits the slot', async () => {
    const p = await proposal();
    const workshop = byId(await repo.listItems(day.id), 'workshop');
    await repo.saveItem({ ...workshop, durationMin: 150 });
    await expect(applyWeatherSwap(repo, p)).rejects.toThrow('no longer applies');
    const after = await repo.listItems(day.id);
    expect(byId(after, 'harbor').kind).toBe('anchor');
    expect(byId(after, 'workshop').kind).toBe('bench');
  });

  it('refuses when another item now sits in the promoted window', async () => {
    const p = await proposal();
    await repo.saveItem(
      item({ id: 'kiosk', kind: 'anchor', title: 'Kiosk Tour', startMin: 615, endMin: 645, sortOrder: 3 }),
    );
    await expect(applyWeatherSwap(repo, p)).rejects.toThrow('no longer applies');
    const after = await repo.listItems(day.id);
    expect(byId(after, 'harbor').kind).toBe('anchor');
    expect(byId(after, 'workshop').kind).toBe('bench');
  });

  it('still applies cleanly when nothing has changed', async () => {
    const p = await proposal();
    await applyWeatherSwap(repo, p);
    const after = await repo.listItems(day.id);
    expect(byId(after, 'harbor').kind).toBe('bench');
    expect(byId(after, 'workshop').kind).toBe('anchor');
    expect(byId(after, 'workshop').startMin).toBe(600);
    expect(byId(after, 'workshop').endMin).toBe(645);
  });
});

describe('finding 5: weather swap undo respects later edits and deletions', () => {
  let store: MemoryStore;
  let repo: Repo;

  beforeEach(async () => {
    store = new MemoryStore();
    await store.init();
    repo = new Repo(store);
    await repo.saveDay(day);
    for (const it of swapFixture()) await repo.saveItem(it);
  });

  it('skips an item edited after the swap instead of reverting the edit', async () => {
    const before = await repo.listItems(day.id);
    const p = planWeatherSwaps({ day, items: before, forecast: rain })[0];
    const undo = await applyWeatherSwap(repo, p);
    const promoted = byId(await repo.listItems(day.id), 'workshop');
    await repo.saveItem({ ...promoted, title: 'Tile Workshop Deluxe', startMin: 780, endMin: 825 });

    const result = await undoWeatherSwap(repo, undo);
    expect(result.skipped).toContain('workshop');
    expect(result.restored).toContain('harbor');
    const after = await repo.listItems(day.id);
    const workshop = byId(after, 'workshop');
    expect(workshop.title).toBe('Tile Workshop Deluxe');
    expect(workshop.startMin).toBe(780);
    // The untouched item still restores exactly.
    expect(byId(after, 'harbor')).toEqual(byId(swapFixture(), 'harbor'));
  });

  it('never resurrects an item deleted after the swap', async () => {
    const before = await repo.listItems(day.id);
    const p = planWeatherSwaps({ day, items: before, forecast: rain })[0];
    const undo = await applyWeatherSwap(repo, p);
    await store.remove('items', 'workshop');

    const result = await undoWeatherSwap(repo, undo);
    expect(result.skipped).toContain('workshop');
    const after = await repo.listItems(day.id);
    expect(after.map((i) => i.id)).not.toContain('workshop');
    expect(byId(after, 'harbor').kind).toBe('anchor');
  });
});

// --- Finding 3: stay longer undo entries carry an after snapshot ---

describe('finding 3: stay longer undo cannot clobber later edits', () => {
  it('entries carry after, and a hand moved item is skipped by undo', () => {
    const before = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({ id: 'market', kind: 'anchor', title: 'Harbor Market', startMin: 690, endMin: 750, sortOrder: 2 }),
    ];
    // The stay as buildStayPreview applies it: the museum keeps its
    // start and extends its end; the market keeps its reflowed place.
    const applied = [
      { ...before[0], endMin: 720 },
      { ...before[1], startMin: 750, endMin: 810 },
    ];
    const entries = stayLongerUndoEntries(before, applied);
    expect(entries.find((e) => e.itemId === 'museum')?.after).toEqual({
      startMin: 600,
      endMin: 720,
      status: 'planned',
    });
    const undo: ReflowUndo = { dayId: day.id, delayMinutes: 60, entries };

    // The traveler hand moves the museum after the stay, then undoes.
    const current = [{ ...applied[0], startMin: 900, endMin: 960 }, applied[1]];
    const { items: out, skipped } = undoReflow(current, undo, opts);
    expect(skipped).toContain('museum');
    expect(byId(out, 'museum').startMin).toBe(900);
    expect(byId(out, 'museum').endMin).toBe(960);
    // The untouched shifted item still restores.
    expect(byId(out, 'market').startMin).toBe(690);
    expect(byId(out, 'market').endMin).toBe(750);
  });
});

// --- Finding 4: a field confirmation expires when the value changes ---

describe('finding 4: field confirmations are for a value', () => {
  const bareFlight = item({
    id: 'flight_1',
    kind: 'booking',
    title: 'Fictional flight',
    startMin: 570,
    endMin: 660,
    booking: { subtype: 'flight', provider: 'ZZ Airways', reference: 'FLAG01', address: '', cutoffs: [] },
  });

  it('confirming the time makes it certain only while the time stands', () => {
    const confirmation = makeFieldConfirmation({
      tripId: 'trip_1',
      itemId: bareFlight.id,
      field: 'time',
      confirmedBy: 'tester',
      confirmedAtISO: '2027-01-01T00:00:00.000Z',
      value: fieldConfirmationValue(bareFlight, 'time'),
    });
    const confirmed = needsCheckForItem(bareFlight, {
      dayDate: '2027-05-10',
      confirmations: [confirmation],
    });
    expect(confirmed.assessments.find((a) => a.field === 'time')?.certainty).toBe('certain');

    // The auditor's probe: edit the flight's times afterwards and
    // derive again with the same confirmation. It must ask again.
    const edited = { ...bareFlight, startMin: 615, endMin: 705 };
    const after = needsCheckForItem(edited, {
      dayDate: '2027-05-10',
      confirmations: [confirmation],
    });
    expect(after.assessments.find((a) => a.field === 'time')?.certainty).toBe('unverified');
    expect(after.fields.map((f) => f.field)).toContain('time');
  });

  it('an unbound legacy confirmation never confers certainty', () => {
    const legacy = makeFieldConfirmation({
      tripId: 'trip_1',
      itemId: bareFlight.id,
      field: 'time',
      confirmedBy: 'tester',
      confirmedAtISO: '2027-01-01T00:00:00.000Z',
    });
    const needs = needsCheckForItem(bareFlight, {
      dayDate: '2027-05-10',
      confirmations: [legacy],
    });
    expect(needs.assessments.find((a) => a.field === 'time')?.certainty).toBe('unverified');
  });

  it('end to end through the repo: record binds the value, an edit expires it', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    await repo.saveDay(day);
    await repo.saveItem(bareFlight);
    await repo.recordFieldConfirmation({
      tripId: 'trip_1',
      itemId: bareFlight.id,
      field: 'time',
      confirmedBy: 'tester',
    });
    let confs = await repo.listFieldConfirmations('trip_1', bareFlight.id);
    expect(confs).toHaveLength(1);
    expect(confs[0].value).toBe(fieldConfirmationValue(bareFlight, 'time'));
    let needs = needsCheckForItem(bareFlight, { dayDate: '2027-05-10', confirmations: confs });
    expect(needs.assessments.find((a) => a.field === 'time')?.certainty).toBe('certain');

    await repo.saveItem({ ...bareFlight, startMin: 615, endMin: 705 });
    confs = await repo.listFieldConfirmations('trip_1', bareFlight.id);
    needs = needsCheckForItem(
      { ...bareFlight, startMin: 615, endMin: 705 },
      { dayDate: '2027-05-10', confirmations: confs },
    );
    expect(needs.assessments.find((a) => a.field === 'time')?.certainty).toBe('unverified');
  });
});

// --- Finding 6: a non reflow entry on top cannot hide a reflow undo ---

describe('finding 6: undo history head of line', () => {
  it('latestReflow and undoLastFromHistory reach past a branch entry', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    const history = new UndoHistory(store);
    await repo.saveDay(day);
    // The day as the reflow left it: the museum shifted to 660.
    const museum = item({
      id: 'museum',
      kind: 'anchor',
      title: 'Museum',
      startMin: 660,
      endMin: 720,
      sortOrder: 1,
    });
    await repo.saveItem(museum);

    const reflowUndo: ReflowUndo = {
      dayId: day.id,
      delayMinutes: 60,
      kind: 'delay',
      entries: [
        {
          itemId: 'museum',
          startMin: 600,
          endMin: 660,
          status: 'planned',
          after: { startMin: 660, endMin: 720, status: 'planned' },
        },
      ],
    };
    await history.record(
      unifiedEntryForReflowUndo('trip_1', 'reflow', 'Stay longer', reflowUndo, '2027-01-01T00:00:00.000Z'),
    );

    // A branch entry recorded on top of it, the auditor's probe
    // shape, built from a real branch resolution.
    const branch: Branch = {
      id: 'branch_1',
      tripId: 'trip_1',
      dayId: day.id,
      label: 'Evening choice',
      scope: 'evening',
      options: [
        { id: 'opt_a', label: 'A' },
        { id: 'opt_b', label: 'B' },
      ],
      selectedOptionId: null,
      createdBy: 'tester',
    };
    const branchItems = [
      item({ id: 'a1', kind: 'anchor', title: 'A One', startMin: 900, endMin: 960, sortOrder: 2, branchId: 'branch_1', branchOptionId: 'opt_a' }),
      item({ id: 'b1', kind: 'anchor', title: 'B One', startMin: 1020, endMin: 1080, sortOrder: 3, branchId: 'branch_1', branchOptionId: 'opt_b' }),
    ];
    const resolution = resolveBranch(branch, 'opt_a', branchItems, [], {
      atISO: '2027-01-02T00:00:00.000Z',
    });
    const branchEntry = await history.record(
      makeUnifiedUndoEntry({
        tripId: 'trip_1',
        dayId: day.id,
        kind: 'branch',
        label: 'Branch resolution',
        payload: resolution.undo as unknown as Record<string, unknown>,
        createdAtISO: '2027-01-02T00:00:00.000Z',
      }),
    );

    // The single newest entry is the branch one, and it carries no
    // reflow undo; the reflow entry beneath must still be reachable.
    expect((await history.latest('trip_1', day.id))?.id).toBe(branchEntry.id);
    const found = await history.latestReflow('trip_1', day.id);
    expect(found?.entry.kind).toBe('reflow');
    expect(found?.undo.dayId).toBe(day.id);

    const consumed = await undoLastFromHistory(history, repo, 'trip_1');
    expect(consumed?.entry.kind).toBe('reflow');
    const after = await repo.listItems(day.id);
    expect(byId(after, 'museum').startMin).toBe(600);
    expect(byId(after, 'museum').endMin).toBe(660);
    // Exactly the applied entry was consumed; the branch entry stays.
    const remaining = await history.list('trip_1');
    expect(remaining.map((e) => e.id)).toEqual([branchEntry.id]);
  });
});
