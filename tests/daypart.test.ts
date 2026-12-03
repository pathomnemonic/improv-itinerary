import { describe, expect, it } from 'vitest';
import type { Branch, Day, Item, Trip } from '../src/core/types';
import { DAYPART_WINDOWS } from '../src/core/builder';
import {
  buildForkFromPicks,
  daypartOfPick,
  daypartWindow,
  forkOfferGroups,
  undoForkPatches,
} from '../src/core/daypart';
import { layoutTrack, looseTimeLabelFor, mount as mountJourney } from '../src/ui/journey';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { App } from '../src/ui/app';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';
import { FakeElement, installFakeDocument } from './fake-dom';

function findByClass(root: FakeElement, cls: string): FakeElement[] {
  const found: FakeElement[] = [];
  const walk = (el: FakeElement): void => {
    if (el.className.split(/\s+/).includes(cls)) found.push(el);
    for (const child of el.children) walk(child);
  };
  walk(root);
  return found;
}

let seq = 0;
function item(patch: Partial<Item>): Item {
  seq += 1;
  return {
    id: 'i' + seq,
    tripId: 't',
    dayId: 'd',
    kind: 'bench',
    title: 'Pick ' + seq,
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: {},
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: seq * 10,
    costAmount: null,
    costCurrency: null,
    createdBy: 'tester',
    visibility: 'private',
    createdAtISO: '2026-11-29T00:00:00Z',
    ...patch,
  };
}

const DAY: Day = { id: 'd', tripId: 't', date: '2027-06-11', title: 'Lisbon', note: '' };

describe('daypart windows', () => {
  it('are the builder windows: morning to noon, afternoon to 17:00, evening to 22:00', () => {
    expect(DAYPART_WINDOWS.map((w) => [w.key, w.startMin, w.endMin])).toEqual([
      ['morning', 480, 720],
      ['afternoon', 720, 1020],
      ['evening', 1020, 1320],
    ]);
    expect(daypartWindow('morning')).toEqual({ startMin: 480, endMin: 720 });
    expect(daypartWindow('afternoon')).toEqual({ startMin: 720, endMin: 1020 });
    expect(daypartWindow('evening')).toEqual({ startMin: 1020, endMin: 1320 });
  });

  it('reads only off bench items; anything else is Anytime', () => {
    expect(daypartOfPick(item({ daypart: 'morning' }))).toBe('morning');
    expect(daypartOfPick(item({}))).toBeNull();
    expect(daypartOfPick(item({ daypart: null }))).toBeNull();
    expect(daypartOfPick(item({ kind: 'anchor', daypart: 'morning' }))).toBeNull();
  });

  it('labels a loose pick with its daypart and duration, never a clock time', () => {
    expect(looseTimeLabelFor(item({ daypart: 'afternoon', durationMin: 120 }))).toBe(
      'Afternoon · 2 hours',
    );
    expect(looseTimeLabelFor(item({ daypart: 'morning' }))).toBe('Morning · No set time');
    expect(looseTimeLabelFor(item({}))).toBeNull();
    expect(looseTimeLabelFor(item({ daypart: 'morning', startMin: 600 }))).toBeNull();
  });
});

describe('forkOfferGroups', () => {
  it('groups two or more loose picks sharing a daypart, in daypart order', () => {
    const a = item({ title: 'A', daypart: 'evening' });
    const b = item({ title: 'B', daypart: 'morning' });
    const c = item({ title: 'C', daypart: 'evening' });
    const d = item({ title: 'D', daypart: 'morning' });
    const groups = forkOfferGroups([a, b, c, d]);
    expect(groups.map((g) => g.daypart)).toEqual(['morning', 'evening']);
    expect(groups[0].picks.map((p) => p.title)).toEqual(['B', 'D']);
    expect(groups[1].picks.map((p) => p.title)).toEqual(['A', 'C']);
  });

  it('offers nothing for a single pick, a dropped pick, or a pick already on a branch', () => {
    expect(forkOfferGroups([item({ daypart: 'morning' })])).toEqual([]);
    expect(
      forkOfferGroups([
        item({ daypart: 'morning' }),
        item({ daypart: 'morning', status: 'dropped' }),
      ]),
    ).toEqual([]);
    expect(
      forkOfferGroups([
        item({ daypart: 'morning' }),
        item({ daypart: 'morning', branchId: 'br', branchOptionId: 'o1' }),
      ]),
    ).toEqual([]);
    expect(
      forkOfferGroups([item({ daypart: 'morning' }), item({ daypart: 'afternoon' })]),
    ).toEqual([]);
  });
});

describe('buildForkFromPicks and undoForkPatches', () => {
  it('builds a real branch in the existing model, one option per pick', () => {
    const a = item({ title: 'Riverside walk', daypart: 'afternoon' });
    const b = item({ title: 'MAAT museum', daypart: 'afternoon' });
    let n = 0;
    const built = buildForkFromPicks({
      tripId: 't',
      dayId: 'd',
      daypart: 'afternoon',
      picks: [a, b],
      createdBy: 'tester',
      makeId: (p) => p + '_' + (n += 1),
    });
    expect(built.branch).toMatchObject({
      tripId: 't',
      dayId: 'd',
      label: 'Afternoon choice',
      scope: 'block',
      selectedOptionId: null,
      origin: 'picks',
    });
    expect(built.branch.options.map((o) => o.label)).toEqual(['Riverside walk', 'MAAT museum']);
    expect(built.patches).toEqual([
      { itemId: a.id, changes: { branchId: built.branch.id, branchOptionId: built.branch.options[0].id } },
      { itemId: b.id, changes: { branchId: built.branch.id, branchOptionId: built.branch.options[1].id } },
    ]);
    // The picks stay untimed and keep their daypart through the fork.
    const forked = [a, b].map((p, i) => ({ ...p, ...built.patches[i].changes }));
    expect(forked.every((p) => p.startMin === null && p.daypart === 'afternoon')).toBe(true);
  });

  it('scopes an evening fork as an evening branch', () => {
    const built = buildForkFromPicks({
      tripId: 't',
      dayId: 'd',
      daypart: 'evening',
      picks: [item({ daypart: 'evening' }), item({ daypart: 'evening' })],
      createdBy: 'tester',
      makeId: (p) => p + '_x',
    });
    expect(built.branch.scope).toBe('evening');
    expect(built.branch.label).toBe('Evening choice');
  });

  it('undo takes every member back to an ordinary pick, daypart kept', () => {
    const a = item({ title: 'A', daypart: 'morning' });
    const b = item({ title: 'B', daypart: 'morning' });
    const other = item({ title: 'Other', daypart: 'morning' });
    let n = 0;
    const built = buildForkFromPicks({
      tripId: 't',
      dayId: 'd',
      daypart: 'morning',
      picks: [a, b],
      createdBy: 'tester',
      makeId: (p) => p + '_' + (n += 1),
    });
    const forked = [a, b].map((p, i) => ({ ...p, ...built.patches[i].changes }));
    const patches = undoForkPatches(built.branch, [...forked, other]);
    expect(patches.map((p) => p.itemId).sort()).toEqual([a.id, b.id].sort());
    const restored = forked.map((p) => ({
      ...p,
      ...patches.find((x) => x.itemId === p.id)?.changes,
    }));
    expect(restored.every((p) => p.branchId === null && p.branchOptionId === null)).toBe(true);
    expect(restored.every((p) => p.daypart === 'morning')).toBe(true);
    // And the restored picks can be offered a fork again.
    expect(forkOfferGroups(restored)).toHaveLength(1);
  });
});

describe('loose picks in the track layout', () => {
  it('seats each daypart inside its own window on an open day', () => {
    const anchor = item({ kind: 'anchor', title: 'Late dinner', startMin: 1230, endMin: 1320 });
    const morning = item({ title: 'M', daypart: 'morning', durationMin: 60 });
    const afternoon = item({ title: 'A', daypart: 'afternoon', durationMin: 90 });
    const evening = item({ title: 'E', daypart: 'evening', durationMin: 45 });
    const layout = layoutTrack({ stops: [anchor, morning, afternoon, evening] });
    const loose = layout.segments.filter((s) => s.type === 'loose');
    expect(loose).toHaveLength(3);
    const spanOf = (idx: number) => {
      const seg = loose.find((s) => s.type === 'loose' && s.stopIndex === idx);
      return seg && seg.type === 'loose' ? [seg.startMin, seg.endMin] : null;
    };
    // stops order: anchor 0, morning 1, afternoon 2, evening 3.
    expect(spanOf(1)).toEqual([480, 540]);
    expect(spanOf(2)).toEqual([720, 810]);
    expect(spanOf(3)).toEqual([1020, 1065]);
  });

  it('stacks two picks in one window without overlap, in bench order', () => {
    const first = item({ title: 'First', daypart: 'morning', durationMin: 60 });
    const second = item({ title: 'Second', daypart: 'morning', durationMin: 90 });
    const layout = layoutTrack({ stops: [first, second] });
    const loose = layout.segments.filter((s) => s.type === 'loose');
    expect(loose.map((s) => (s.type === 'loose' ? [s.startMin, s.endMin] : null))).toEqual([
      [480, 540],
      [540, 630],
    ]);
  });

  it('does not seat a pick whose window is fully taken by timed items', () => {
    const busy = item({ kind: 'anchor', title: 'Busy', startMin: 480, endMin: 720 });
    const pick = item({ title: 'No room', daypart: 'morning' });
    const layout = layoutTrack({ stops: [busy, pick] });
    expect(layout.segments.some((s) => s.type === 'loose')).toBe(false);
  });

  it('seats a loose fork in its window as one fork segment', () => {
    const a = item({ title: 'Riverside walk', daypart: 'afternoon', durationMin: 120 });
    const b = item({ title: 'MAAT museum', daypart: 'afternoon', durationMin: 120 });
    let n = 0;
    const built = buildForkFromPicks({
      tripId: 't',
      dayId: 'd',
      daypart: 'afternoon',
      picks: [a, b],
      createdBy: 'tester',
      makeId: (p) => p + '_' + (n += 1),
    });
    const forked = [a, b].map((p, i) => ({ ...p, ...built.patches[i].changes }));
    const layout = layoutTrack({ stops: forked, branches: [built.branch] });
    const forks = layout.segments.filter((s) => s.type === 'fork');
    expect(forks).toHaveLength(1);
    const fork = forks[0];
    expect(fork.type === 'fork' && fork.memberIndexes.slice().sort()).toEqual([0, 1]);
    expect(fork.startMin).toBe(720);
    expect(fork.endMin).toBe(840);
  });
});

// The thin day from the data requirements audit: one parsed flight,
// one untimed hotel, three bare names. Two of the names carry
// dayparts; the third stays an Anytime idea and rides the gaps.
function thinDayItems(): Item[] {
  return [
    item({
      kind: 'booking',
      title: 'BA502 London Heathrow to Lisbon',
      startMin: 460,
      endMin: 635,
      sortOrder: 10,
      booking: {
        subtype: 'flight',
        provider: 'British Airways',
        reference: 'XKCD7Q',
        address: '',
        cutoffs: [],
      },
    }),
    item({
      kind: 'booking',
      title: 'Casa Alfama Suites',
      startMin: null,
      sortOrder: 90,
      booking: {
        subtype: 'hotel',
        provider: 'Booking.com',
        reference: '2841552901',
        address: '',
        cutoffs: [],
      },
    }),
    item({ title: 'Belém Tower', daypart: 'morning', sortOrder: 30 }),
    item({ title: 'São Jorge Castle', sortOrder: 40 }),
    item({ title: 'Time Out Market', daypart: 'evening', sortOrder: 50 }),
  ];
}

describe('the thin day, composed', () => {
  it('produces gaps and seats both daypart picks around the flight', () => {
    const layout = layoutTrack({ stops: thinDayItems() });
    const kinds = layout.segments.map((s) => s.type);
    expect(kinds).toEqual(['stop', 'loose', 'gap', 'loose']);
    const loose = layout.segments.filter((s) => s.type === 'loose');
    // Belém Tower takes the morning window's free tail after landing.
    expect(loose[0]).toMatchObject({ startMin: 635, endMin: 695 });
    // Time Out Market opens the evening window.
    expect(loose[1]).toMatchObject({ startMin: 1020, endMin: 1080 });
    const gap = layout.segments.find((s) => s.type === 'gap');
    expect(gap && gap.endMin - gap.startMin).toBe(325);
  });

  it('renders loose cards with dayparts, a real gap, and the third pick as a cloud', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    mountJourney(container as unknown as HTMLElement, {
      day: DAY,
      items: thinDayItems(),
      nowMin: 560,
      gapIdeas: [{ title: 'São Jorge Castle', durationMin: null }],
    });
    const looseCards = findByClass(container, 'journey__stop--loose');
    expect(looseCards).toHaveLength(2);
    const pills = findByClass(container, 'journey__pill').map((p) => p.textContent);
    expect(pills).toContain('Morning · No set time');
    expect(pills).toContain('Evening · No set time');
    // No loose card states a clock time anywhere on it.
    for (const card of looseCards) {
      expect(card.textContent).not.toMatch(/\d{1,2}:\d{2}\s?(AM|PM)/);
    }
    // The afternoon is one long open gap, and the unpicked name is
    // dealt into it as a thought cloud.
    expect(findByClass(container, 'journey__gap').length).toBeGreaterThanOrEqual(1);
    const clouds = findByClass(container, 'journey__cloud-text');
    expect(clouds.map((c) => c.textContent)).toContain('São Jorge Castle');
    // Anytime holds the hotel and the unpicked castle, not the two
    // seated picks.
    const anytime = findByClass(container, 'journey__anytime');
    expect(anytime).toHaveLength(1);
    expect(anytime[0].textContent).toContain('São Jorge Castle');
    expect(anytime[0].textContent).toContain('Casa Alfama Suites');
    expect(anytime[0].textContent).not.toContain('Belém Tower');
    expect(anytime[0].textContent).not.toContain('Time Out Market');
  });

  it('a pick whose window is full stays in Anytime, still speaking its daypart', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const busy = item({ kind: 'anchor', title: 'Busy morning', startMin: 480, endMin: 720 });
    const pick = item({ title: 'Belém Tower', daypart: 'morning' });
    mountJourney(container as unknown as HTMLElement, {
      day: DAY,
      items: [busy, pick],
      nowMin: 400,
    });
    expect(findByClass(container, 'journey__stop--loose')).toHaveLength(0);
    const anytime = findByClass(container, 'journey__anytime');
    expect(anytime).toHaveLength(1);
    expect(anytime[0].textContent).toContain('Belém Tower');
    const pills = findByClass(container, 'journey__pill').map((p) => p.textContent);
    expect(pills).toContain('Morning · No set time');
  });

  it('a skipped pick (no daypart) stays Anytime and off the track', () => {
    const layout = layoutTrack({ stops: [item({ title: 'Someday' })] });
    expect(layout.segments).toHaveLength(0);
  });
});

describe('a fork made from two catalog picks, end to end', () => {
  it('renders as one fork on Today with both picks as its options', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const a = item({ title: 'Riverside walk to Belém Tower', daypart: 'afternoon', durationMin: 120 });
    const b = item({ title: 'MAAT museum', daypart: 'afternoon', durationMin: 120 });
    let n = 0;
    const built = buildForkFromPicks({
      tripId: 't',
      dayId: 'd',
      daypart: 'afternoon',
      picks: [a, b],
      createdBy: 'tester',
      makeId: (p) => p + '_' + (n += 1),
    });
    const forked = [a, b].map((p, i) => ({ ...p, ...built.patches[i].changes }));
    mountJourney(container as unknown as HTMLElement, {
      day: DAY,
      items: forked,
      branches: [built.branch],
      nowMin: 500,
    });
    const forks = findByClass(container, 'journey__fork');
    expect(forks).toHaveLength(1);
    expect(forks[0].textContent).toContain('Afternoon choice');
    expect(forks[0].textContent).toContain('Riverside walk to Belém Tower');
    expect(forks[0].textContent).toContain('MAAT museum');
    expect(forks[0].textContent).toContain('Pick one on the day');
    // The members speak their daypart, not the fork's window span.
    const pills = findByClass(forks[0], 'journey__pill').map((p) => p.textContent);
    expect(pills.every((t) => t.startsWith('Afternoon'))).toBe(true);
  });
});

// The Plan card surface, through the App's own day renderer.
type AppRenderers = {
  dayCard(trip: Trip, day: Day): Promise<string>;
};

async function dayCardHtml(items: Item[], branches: Branch[] = []): Promise<string> {
  const store = new MemoryStore();
  await store.init();
  const repo = new Repo(store);
  const trip: Trip = {
    id: 't',
    title: 'Lisbon long weekend',
    startDate: '2027-06-11',
    endDate: '2027-06-11',
    destinations: ['Lisbon'],
    createdBy: 'tester',
    createdAtISO: '2026-11-29T00:00:00Z',
  };
  await repo.saveDay(DAY);
  for (const i of items) await repo.saveItem(i);
  for (const b of branches) await repo.saveBranch(b);
  const app = new App(
    {} as HTMLElement,
    repo,
    {} as unknown as ParseService,
    {} as unknown as LocateService,
    {} as unknown as NotifyService,
    {} as unknown as VaultService,
  ) as unknown as AppRenderers;
  return app.dayCard(trip, DAY);
}

describe('the Plan card', () => {
  it('offers one tap dayparts and an explicit skip on a pick’s card', async () => {
    const html = await dayCardHtml([item({ title: 'Belém Tower' })]);
    expect(html).toContain('data-action="daypart-set"');
    expect(html).toContain('data-daypart="morning"');
    expect(html).toContain('data-daypart="afternoon"');
    expect(html).toContain('data-daypart="evening"');
    expect(html).toContain('data-action="daypart-skip"');
    expect(html).toContain('Not sure yet');
    expect(html).toContain('Time of day on Fri, Jun 11:');
  });

  it('shows a set daypart as chosen, with No set time to clear it', async () => {
    const html = await dayCardHtml([item({ title: 'Belém Tower', daypart: 'morning' })]);
    expect(html).toContain('Morning. ');
    expect(html).toContain('data-action="daypart-clear"');
    expect(html).toContain('>No set time</button>');
    expect(html).not.toContain('Not sure yet');
  });

  it('offers the fork when two picks share a daypart, and only then', async () => {
    const two = await dayCardHtml([
      item({ title: 'Riverside walk', daypart: 'afternoon' }),
      item({ title: 'MAAT museum', daypart: 'afternoon' }),
    ]);
    expect(two).toContain('Make these alternatives? You will pick one on the day.');
    expect(two).toContain('data-action="fork-make"');
    expect(two).toContain('Afternoon: Riverside walk · MAAT museum');

    const split = await dayCardHtml([
      item({ title: 'Riverside walk', daypart: 'afternoon' }),
      item({ title: 'Fado night', daypart: 'evening' }),
    ]);
    expect(split).not.toContain('Make these alternatives?');
  });

  it('offers undo on a fork made from picks, never on an authored branch', async () => {
    const a = item({ title: 'Riverside walk', daypart: 'afternoon' });
    const b = item({ title: 'MAAT museum', daypart: 'afternoon' });
    let n = 0;
    const built = buildForkFromPicks({
      tripId: 't',
      dayId: 'd',
      daypart: 'afternoon',
      picks: [a, b],
      createdBy: 'tester',
      makeId: (p) => p + '_' + (n += 1),
    });
    const forked = [a, b].map((p, i) => ({ ...p, ...built.patches[i].changes }));
    const html = await dayCardHtml(forked, [built.branch]);
    expect(html).toContain('data-action="fork-undo"');
    expect(html).toContain('Undo: back to ordinary ideas');

    const authored: Branch = { ...built.branch, id: 'branch_authored', origin: undefined };
    const html2 = await dayCardHtml(forked, [authored]);
    expect(html2).not.toContain('data-action="fork-undo"');
  });
});
