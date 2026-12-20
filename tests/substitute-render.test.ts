// Defect 30 render gate: the chip beside the event on Plan at rest,
// the attached idea's absence from the bench section, two standbys in
// order, the dangling id fallback, the cross-day chip, and Today's
// standbys through buildDayList and through both mounted modes.
// Fictional data.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { buildDayList, mount as mountDayList, mountDayView } from '../src/ui/day-list';
import { mount as mountJourney } from '../src/ui/journey';
import type { Day, Item, Trip } from '../src/core/types';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

function findByClass(root: FakeElement, cls: string): FakeElement[] {
  const found: FakeElement[] = [];
  const walk = (el: FakeElement): void => {
    if (el.className.split(/\s+/).includes(cls)) found.push(el);
    for (const child of el.children) walk(child);
  };
  walk(root);
  return found;
}

// ====================== Plan half ======================

class RecordingRoot {
  innerHTML = '';
  querySelector(): null {
    return null;
  }
  querySelectorAll(): unknown[] {
    return [];
  }
}

const TRIP: Trip = {
  id: 'trip_r',
  title: 'Render Gate Trip',
  startDate: '2027-07-01',
  endDate: '2027-07-02',
  destinations: ['Fictionville'],
  createdBy: 'user_1',
  createdAtISO: '2027-01-01T00:00:00Z',
};

const DAY_1: Day = { id: 'day_r1', tripId: TRIP.id, date: '2027-07-01', title: 'Day one', note: '' };
const DAY_2: Day = { id: 'day_r2', tripId: TRIP.id, date: '2027-07-02', title: 'Day two', note: '' };

function mkItem(over: Partial<Item> & { id: string }): Item {
  return {
    tripId: TRIP.id,
    dayId: DAY_1.id,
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
    createdAtISO: '2027-01-01T00:00:00Z',
    ...over,
  };
}

type AppActions = {
  handleAction(data: Record<string, string>, el: unknown): Promise<void>;
};

let repo: Repo;
let root: RecordingRoot;
let app: App;

beforeEach(async () => {
  (globalThis as { location?: unknown }).location = { hash: '#/trip/trip_r' };
  (globalThis as { window?: unknown }).window = {
    scrollTo: () => undefined,
    addEventListener: () => undefined,
  };
  const backing = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => backing.get(k) ?? null,
    setItem: (k: string, v: string) => { backing.set(k, v); },
    removeItem: (k: string) => { backing.delete(k); },
  };
  const store = new MemoryStore();
  await store.init();
  repo = new Repo(store);
  await repo.saveTrip(TRIP);
  await repo.saveDay(DAY_1);
  await repo.saveDay(DAY_2);
  root = new RecordingRoot();
  app = new App(
    root as unknown as HTMLElement,
    repo,
    {} as unknown as ParseService,
    {} as unknown as LocateService,
    { notify: async () => undefined } as unknown as NotifyService,
    { list: async () => [] } as unknown as VaultService,
  );
});

afterEach(() => {
  delete (globalThis as { location?: unknown }).location;
  delete (globalThis as { window?: unknown }).window;
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

describe('Plan: substitute chip rendering', () => {
  it('renders a substitute-chip button after the target anchor row details and before the li close', async () => {
    const anchor = mkItem({ id: 'anch_1', title: 'Morning walk', startMin: 540, endMin: 600, sortOrder: 10 });
    const idea = mkItem({ id: 'idea_1', title: 'Rain museum', kind: 'bench', startMin: null, sortOrder: 20, substituteForIds: ['anch_1'] });
    await repo.saveItem(anchor);
    await repo.saveItem(idea);
    await app.render();
    const html = root.innerHTML;
    // The chip must exist with the idea's title
    expect(html).toContain('substitute-chip');
    expect(html).toContain('Rain museum');
    expect(html).toContain('data-target="anch_1"');
    // Chip is after </details> and before </li> inside the anchor's row
    const liStart = html.indexOf('id="item-anch_1"');
    expect(liStart).toBeGreaterThan(-1);
    const liSlice = html.slice(liStart, html.indexOf('</li>', liStart) + 5);
    const detailsClose = liSlice.indexOf('</details>');
    const chipPos = liSlice.indexOf('substitute-chip');
    const liClose = liSlice.indexOf('</li>');
    expect(detailsClose).toBeGreaterThan(-1);
    expect(chipPos).toBeGreaterThan(detailsClose);
    expect(chipPos).toBeLessThan(liClose);
  });

  it('the attached idea does not appear in the bench section', async () => {
    const anchor = mkItem({ id: 'anch_2', title: 'Castle visit', startMin: 600, endMin: 660, sortOrder: 10 });
    const idea = mkItem({ id: 'idea_2', title: 'Gallery swap', kind: 'bench', startMin: null, sortOrder: 20, substituteForIds: ['anch_2'] });
    await repo.saveItem(anchor);
    await repo.saveItem(idea);
    await app.render();
    const html = root.innerHTML;
    // Find the bench section heading and slice to the end of that section
    const benchIdx = html.indexOf('>Ideas<');
    if (benchIdx > -1) {
      const benchSlice = html.slice(benchIdx, html.indexOf('</ul>', benchIdx) + 5);
      expect(benchSlice).not.toContain('Gallery swap');
    }
    // But the chip carries it
    expect(html).toContain('Gallery swap');
    expect(html).toContain('substitute-chip');
  });

  it('two standbys on one event render two chips in sortOrder', async () => {
    const anchor = mkItem({ id: 'anch_3', title: 'Beach day', startMin: 540, endMin: 600, sortOrder: 10 });
    const idea1 = mkItem({ id: 'idea_3a', title: 'Museum plan A', kind: 'bench', startMin: null, sortOrder: 20, substituteForIds: ['anch_3'] });
    const idea2 = mkItem({ id: 'idea_3b', title: 'Museum plan B', kind: 'bench', startMin: null, sortOrder: 30, substituteForIds: ['anch_3'] });
    await repo.saveItem(anchor);
    await repo.saveItem(idea1);
    await repo.saveItem(idea2);
    await app.render();
    const html = root.innerHTML;
    const chipA = html.indexOf('Museum plan A');
    const chipB = html.indexOf('Museum plan B');
    expect(chipA).toBeGreaterThan(-1);
    expect(chipB).toBeGreaterThan(-1);
    // A comes before B in HTML (sortOrder 20 < 30)
    expect(chipA).toBeLessThan(chipB);
  });

  it('a bench idea with a dangling substituteForIds renders no chip and appears in the bench section', async () => {
    const idea = mkItem({ id: 'idea_4', title: 'Dangling idea', kind: 'bench', startMin: null, sortOrder: 20, substituteForIds: ['deleted_999'] });
    await repo.saveItem(idea);
    await app.render();
    const html = root.innerHTML;
    // No chip for it (the target does not exist)
    const chips = html.split('substitute-chip').length - 1;
    expect(chips).toBe(0);
    // It appears in the bench section
    expect(html).toContain('Dangling idea');
  });

  it('a cross-day standby chips on the target day card and appears in no bench section on either card', async () => {
    const anchor = mkItem({ id: 'anch_5', title: 'River cruise', dayId: DAY_1.id, startMin: 600, endMin: 720, sortOrder: 10 });
    const idea = mkItem({ id: 'idea_5', title: 'Lake boat instead', kind: 'bench', dayId: DAY_2.id, startMin: null, sortOrder: 20, substituteForIds: ['anch_5'] });
    await repo.saveItem(anchor);
    await repo.saveItem(idea);
    await app.render();
    const html = root.innerHTML;
    // The chip appears on day 1's card (the anchor's day)
    expect(html).toContain('substitute-chip');
    expect(html).toContain('Lake boat instead');
    // The idea does not appear in any bench section on either day
    const benchSections = html.split(/>\s*Ideas\s*</g);
    for (const section of benchSections.slice(1)) {
      const sectionSlice = section.slice(0, section.indexOf('</ul>'));
      expect(sectionSlice).not.toContain('Lake boat instead');
    }
  });
});

// ====================== Today half ======================

const day: Day = { id: 'td', tripId: 't', date: '2027-07-01', title: 'Today', note: '' };

let seq = 0;
function item(patch: Partial<Item>): Item {
  seq += 1;
  return {
    id: 'ti' + seq,
    tripId: 't',
    dayId: 'td',
    kind: 'anchor',
    title: 'Item ' + seq,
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
    sortOrder: seq,
    costAmount: null,
    costCurrency: null,
    createdBy: 'tester',
    visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00Z',
    ...patch,
  };
}

describe('Today: buildDayList with standbysByTargetId', () => {
  it('returns standbys on the target stop row', () => {
    const target = item({ id: 'tgt', title: 'Walk', startMin: 540, endMin: 600 });
    const standby = item({ id: 'stb', title: 'Museum', kind: 'bench', startMin: null, substituteForIds: ['tgt'] });
    const map = new Map<string, Item[]>();
    map.set('tgt', [standby]);
    const data = buildDayList({ day, items: [target], nowMin: 480, standbysByTargetId: map } as never);
    const row = data.rows.find((r) => r.type === 'stop' && r.title === 'Walk');
    expect(row).toBeDefined();
    if (row && row.type === 'stop') {
      expect(row.standbys).toHaveLength(1);
      expect(row.standbys[0].item.title).toBe('Museum');
      expect(row.standbys[0].past).toBe(false);
    }
  });

  it('sets the past flag when nowMin is past the target end', () => {
    const target = item({ id: 'tgt2', title: 'Walk', startMin: 540, endMin: 600 });
    const standby = item({ id: 'stb2', title: 'Museum', kind: 'bench', startMin: null, substituteForIds: ['tgt2'] });
    const map = new Map<string, Item[]>();
    map.set('tgt2', [standby]);
    const data = buildDayList({ day, items: [target], nowMin: 700, standbysByTargetId: map } as never);
    const row = data.rows.find((r) => r.type === 'stop' && r.title === 'Walk');
    if (row && row.type === 'stop') {
      expect(row.standbys[0].past).toBe(true);
    }
  });

  it('gives no standbys on a done target', () => {
    const target = item({ id: 'tgt3', title: 'Walk', startMin: 540, endMin: 600, status: 'done' });
    const standby = item({ id: 'stb3', title: 'Museum', kind: 'bench', startMin: null, substituteForIds: ['tgt3'] });
    const map = new Map<string, Item[]>();
    map.set('tgt3', [standby]);
    const data = buildDayList({ day, items: [target], nowMin: 480, standbysByTargetId: map } as never);
    const row = data.rows.find((r) => r.type === 'stop' && r.title === 'Walk');
    if (row && row.type === 'stop') {
      expect(row.standbys).toHaveLength(0);
    }
  });
});

describe('Today: mounted chips in list mode', () => {
  it('renders a .substitute-chip element in the list mount and fires onSelectStandby on click', () => {
    installFakeDocument();
    (globalThis as { window?: unknown }).window = {
      scrollTo: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    };
    const target = item({ id: 'mt1', title: 'Walk', startMin: 540, endMin: 600 });
    const standby = item({ id: 'ms1', title: 'Museum', kind: 'bench', startMin: null, substituteForIds: ['mt1'] });
    const map = new Map<string, Item[]>();
    map.set('mt1', [standby]);
    const selected: Array<{ idea: Item; target: Item }> = [];
    const container = new FakeElement('div');
    mountDayList(container as unknown as HTMLElement, {
      day,
      items: [target],
      nowMin: 480,
      standbysByTargetId: map,
      onSelect: () => {},
      onSelectStandby: (idea: Item, tgt: Item) => selected.push({ idea, target: tgt }),
    } as never);
    const chips = findByClass(container, 'substitute-chip');
    expect(chips.length).toBeGreaterThan(0);
    expect(chips[0].textContent).toContain('Museum');
    chips[0].dispatch('click', {});
    expect(selected).toHaveLength(1);
    expect(selected[0].idea.title).toBe('Museum');
    expect(selected[0].target.title).toBe('Walk');
  });
});

describe('Today: mounted chips in journey mode', () => {
  it('renders a .substitute-chip element in the journey mount and fires onSelectStandby on click', () => {
    installFakeDocument();
    (globalThis as { window?: unknown }).window = {
      scrollTo: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    };
    const target = item({ id: 'jt1', title: 'Walk', startMin: 540, endMin: 600 });
    const standby = item({ id: 'js1', title: 'Museum', kind: 'bench', startMin: null, substituteForIds: ['jt1'] });
    const map = new Map<string, Item[]>();
    map.set('jt1', [standby]);
    const selected: Array<{ idea: Item; target: Item }> = [];
    const container = new FakeElement('div');
    mountJourney(container as unknown as HTMLElement, {
      day,
      items: [target],
      nowMin: 480,
      standbysByTargetId: map,
      onSelect: () => {},
      onSelectStandby: (idea: Item, tgt: Item) => selected.push({ idea, target: tgt }),
    } as never);
    const chips = findByClass(container, 'substitute-chip');
    expect(chips.length).toBeGreaterThan(0);
    expect(chips[0].textContent).toContain('Museum');
    chips[0].dispatch('click', {});
    expect(selected).toHaveLength(1);
    expect(selected[0].idea.title).toBe('Museum');
    expect(selected[0].target.title).toBe('Walk');
  });
});
