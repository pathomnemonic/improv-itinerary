import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DAY_VIEW_KEY,
  DEFAULT_DAY_VIEW_MODE,
  DAY_LIST_STRINGS,
  buildDayList,
  durationWords,
  getDayViewMode,
  mount as mountDayList,
  mountDayView,
  setDayViewMode,
} from '../src/ui/day-list';
import { layoutTrack, mount as mountJourney } from '../src/ui/journey';
import type { Branch, Day, Item } from '../src/core/types';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';
import { DEMO_COPY } from '../src/ui/empty-demos';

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

const day: Day = { id: 'd', tripId: 't', date: '2027-06-11', title: 'Lisbon', note: '' };

function branchFixture(selectedOptionId: string | null): {
  branch: Branch;
  members: Item[];
} {
  const branch: Branch = {
    id: 'b1',
    tripId: 't',
    dayId: 'd',
    label: 'Afternoon, by weather',
    scope: 'block',
    options: [
      { id: 'walk', label: 'Riverside walk (if dry)' },
      { id: 'museum', label: 'MAAT museum (if wet)' },
    ],
    selectedOptionId,
    createdBy: 'tester',
  };
  const members = [
    item({
      title: 'Riverside walk to the tower',
      startMin: 840,
      endMin: 900,
      branchId: 'b1',
      branchOptionId: 'walk',
    }),
    item({
      title: 'MAAT museum visit',
      startMin: 840,
      endMin: 900,
      branchId: 'b1',
      branchOptionId: 'museum',
    }),
  ];
  return { branch, members };
}

function mixedDay(selectedOptionId: string | null = 'museum') {
  const { branch, members } = branchFixture(selectedOptionId);
  const items = [
    item({ title: 'Harbor museum', startMin: 540, endMin: 600, notes: 'Tickets at the desk.' }),
    item({ title: 'Old town walk', startMin: 660, endMin: 720, kind: 'anchor' }),
    ...members,
    item({ title: 'Night market', startMin: 1020, endMin: 1080, kind: 'booking' }),
    item({ title: 'Flea market browse', kind: 'bench', startMin: null, durationMin: 45 }),
  ];
  return { branch, items };
}

describe('buildDayList ordering', () => {
  it('matches the journey track order for a mixed day, segment for segment', () => {
    const { branch, items } = mixedDay();
    const data = buildDayList({ day, items, branches: [branch], nowMin: 480 });
    const layout = layoutTrack({ stops: items, branches: [branch] });
    // One list row per track segment, in the track's order. The
    // untimed idea the track could not seat is not a row: it is in
    // the Ideas section (iteration 6).
    expect(data.rows.length).toBe(layout.segments.length);
    data.rows.forEach((row, i) => {
      const seg = layout.segments[i];
      const expected =
        seg.type === 'fork' ? 'branch' : seg.type === 'gap' ? 'gap' : 'stop';
      expect(row.type).toBe(expected);
    });
    const titles = data.rows.map((r) => (r.type === 'stop' ? r.title : r.type));
    expect(titles).toEqual([
      'Harbor museum',
      'gap',
      'Old town walk',
      'gap',
      'branch',
      'gap',
      'Night market',
    ]);
    expect(data.ideas.map((r) => (r.type === 'stop' ? r.title : r.type))).toEqual([
      'Flea market browse',
    ]);
  });

  it('states each stop with its time, title, kind word, state, and one line context', () => {
    const { branch, items } = mixedDay();
    const data = buildDayList({ day, items, branches: [branch], nowMin: 480 });
    const first = data.rows[0];
    expect(first.type).toBe('stop');
    if (first.type !== 'stop') return;
    // No "Upcoming" (iteration 6): a future stop's time and title
    // already say where it sits.
    expect(first.text).toBe(
      '9:00 AM to 10:00 AM. Harbor museum. Fixed. Tickets at the desk.',
    );
    expect(first.stateText).toBe('');
    const booking = data.rows.find(
      (r) => r.type === 'stop' && r.title === 'Night market',
    );
    // A booking carries the Fixed marker, like an anchor
    // (iteration 7): the marker states the standing in the plan,
    // and a booking is a booked plan, never a class of its own
    // beside Fixed.
    expect(booking?.type === 'stop' && booking.kindLabel).toBe('Fixed');
    expect(booking?.type === 'stop' && booking.text).toContain('Fixed');
    expect(booking?.type === 'stop' && booking.text).not.toContain('Booking');
  });
});

describe('buildDayList open time and protected rows', () => {
  it('states open spans in words with their exact times', () => {
    const items = [
      item({ title: 'Morning stop', startMin: 540, endMin: 600 }),
      item({ title: 'Evening stop', startMin: 990, endMin: 1050 }),
    ];
    const data = buildDayList({ day, items, nowMin: 480 });
    const gaps = data.rows.filter((r) => r.type === 'gap');
    expect(gaps.map((g) => g.text)).toEqual([
      'Unscheduled time, 10:00 AM to 4:30 PM. 6 hours 30 minutes unscheduled.',
    ]);
    expect(gaps[0].type === 'gap' && gaps[0].lengthText).toBe('6 hours 30 minutes unscheduled');
  });

  it('keeps a protected span as its own row, never as open time', () => {
    const protectedDay: Day = {
      ...day,
      protectedGaps: [{ startMin: 660, endMin: 720, label: 'Nap block' }],
    };
    const items = [
      item({ title: 'Morning stop', startMin: 540, endMin: 600 }),
      item({ title: 'Afternoon stop', startMin: 840, endMin: 900 }),
    ];
    const data = buildDayList({ day: protectedDay, items, nowMin: 480 });
    const texts = data.rows.map((r) => r.text);
    expect(texts).toContain('Nap block, 11:00 AM to 12:00 PM');
    expect(texts).toContain('Unscheduled time, 10:00 AM to 11:00 AM. 1 hour unscheduled.');
    expect(texts).toContain('Unscheduled time, 12:00 PM to 2:00 PM. 2 hours unscheduled.');
    expect(texts.some((t) => t.includes('10:00 AM to 2:00 PM'))).toBe(false);
  });
});

describe('buildDayList open time after an open ended stop', () => {
  it('starts the gap at the fill target (the next stop leave by), not the drawn fallback', () => {
    // The review probe: A at 9:00 with no end and no duration, B at
    // 11:00 whose leave by is 10:30, now 9:30. A is still in progress
    // until 10:30 by the progress rule, so no open time may be claimed
    // from 9:30 (the layout's start plus 30 drawn fallback).
    const a = item({ title: 'Stop A', startMin: 540, endMin: null, durationMin: null });
    const b = item({ title: 'Stop B', startMin: 660, endMin: 720 });
    const data = buildDayList({
      day,
      items: [a, b],
      nowMin: 570,
      leaveByByItemId: { [b.id]: 630 },
    });
    const stopA = data.rows.find((r) => r.type === 'stop' && r.title === 'Stop A');
    expect(stopA?.type === 'stop' && stopA.text).toContain(
      'Planned until 10:30 AM · about 1 hour left',
    );
    const gaps = data.rows.filter((r) => r.type === 'gap');
    expect(gaps.map((g) => g.text)).toEqual([
      'Unscheduled time, 10:30 AM to 11:00 AM. 30 minutes unscheduled.',
    ]);
    expect(gaps[0].startMin).toBe(630);
    expect(gaps[0].endMin).toBe(660);
    expect(data.rows.some((r) => r.text.includes('9:30 AM'))).toBe(false);
  });

  it('emits no gap row when the fill target leaves no positive span', () => {
    const a = item({ title: 'Stop A', startMin: 540, endMin: null, durationMin: null });
    const b = item({ title: 'Stop B', startMin: 660, endMin: 720 });
    const data = buildDayList({
      day,
      items: [a, b],
      nowMin: 570,
      leaveByByItemId: { [b.id]: 660 },
    });
    expect(data.rows.filter((r) => r.type === 'gap')).toEqual([]);
  });

  it('never starts a gap at start plus 30 while an open ended stop is still now', () => {
    // The milder form: no end, no duration, and no later leave by, so
    // the stop's effective end is unknown. The gap row must not state
    // a start time at all; it may only name its end.
    const a = item({ title: 'Stop A', startMin: 540, endMin: null, durationMin: null });
    const b = item({ title: 'Stop B', startMin: 720, endMin: 780 });
    const data = buildDayList({ day, items: [a, b], nowMin: 600 });
    const stopA = data.rows.find((r) => r.type === 'stop' && r.title === 'Stop A');
    expect(stopA?.type === 'stop' && stopA.stateText).toContain('In progress');
    const gaps = data.rows.filter((r) => r.type === 'gap');
    expect(gaps.length).toBe(1);
    expect(gaps[0].text).toBe('Unscheduled time until 12:00 PM');
    expect(gaps[0].text).not.toContain('9:30 AM');
  });
});

describe('buildDayList branch rows', () => {
  it('names the chosen option and the unchosen one as the alternative', () => {
    const { branch, items } = mixedDay('museum');
    const data = buildDayList({ day, items, branches: [branch], nowMin: 480 });
    const row = data.rows.find((r) => r.type === 'branch');
    expect(row).toBeDefined();
    if (!row || row.type !== 'branch') return;
    expect(row.chosenLabel).toBe('MAAT museum (if wet)');
    expect(row.alternativeLabels).toEqual(['Riverside walk (if dry)']);
    // Iteration 6: one line per option (label, then its stops after
    // a colon), and the resolution as its own line. No nested
    // parenthetical pile up, no "Alternative:" sentence.
    // Iteration 7, leg C: the label splits into name and condition
    // (so the rendering can bold the condition), and each option
    // carries its own length in words: both sides here hold one
    // stop running 2:00 PM to 3:00 PM, so each says 1 hour.
    expect(row.options).toEqual([
      {
        label: 'Riverside walk (if dry)',
        name: 'Riverside walk',
        condition: '(if dry)',
        titles: 'Riverside walk to the tower',
        durationText: '1 hour',
        members: [
          {
            id: items.find((i) => i.title === 'Riverside walk to the tower')?.id,
            title: 'Riverside walk to the tower',
          },
        ],
      },
      {
        label: 'MAAT museum (if wet)',
        name: 'MAAT museum',
        condition: '(if wet)',
        titles: 'MAAT museum visit',
        durationText: '1 hour',
        members: [
          {
            id: items.find((i) => i.title === 'MAAT museum visit')?.id,
            title: 'MAAT museum visit',
          },
        ],
      },
    ]);
    expect(row.resolution).toBe('Going with: MAAT museum (if wet)');
    expect(row.text).toContain('Going with: MAAT museum (if wet)');
    expect(row.text).toContain('MAAT museum (if wet): MAAT museum visit · 1 hour');
    expect(row.text).toContain('Riverside walk (if dry): Riverside walk to the tower · 1 hour');
    expect(row.text).not.toContain('Alternative:');
    expect(row.text).not.toContain(') (');
    expect(row.timeText).toBe('2:00 PM to 3:00 PM');
    // The branch members never also appear as ordinary stop rows.
    const stopTitles = data.rows
      .filter((r) => r.type === 'stop')
      .map((r) => (r.type === 'stop' ? r.title : ''));
    expect(stopTitles).not.toContain('MAAT museum visit');
    expect(stopTitles).not.toContain('Riverside walk to the tower');
  });

  it('drops a lone stop title that only restates the option name', () => {
    // Iteration 10, set K judging: where the option's one stop
    // carries the option's own name, the line read the name twice
    // ("MAAT museum (if wet): MAAT museum"). The restatement
    // drops; the line reads label, condition, and length. An
    // option holding several stops keeps every name.
    const branch: Branch = {
      id: 'b2',
      tripId: 't',
      dayId: 'd',
      label: 'Afternoon, by weather',
      scope: 'block',
      options: [
        { id: 'walk', label: 'Riverside walk (if dry)' },
        { id: 'museum', label: 'MAAT museum (if wet)' },
      ],
      selectedOptionId: null,
      createdBy: 'tester',
    };
    const members = [
      item({
        title: 'MAAT museum',
        startMin: 840,
        endMin: 900,
        branchId: 'b2',
        branchOptionId: 'museum',
      }),
      item({
        title: 'Riverside walk',
        startMin: 840,
        endMin: 870,
        branchId: 'b2',
        branchOptionId: 'walk',
      }),
      item({
        title: 'Tower climb',
        startMin: 870,
        endMin: 900,
        branchId: 'b2',
        branchOptionId: 'walk',
      }),
    ];
    const data = buildDayList({ day, items: members, branches: [branch], nowMin: 480 });
    const row = data.rows.find((r) => r.type === 'branch');
    if (!row || row.type !== 'branch') throw new Error('no branch row');
    const museum = row.options.find((o) => o.label === 'MAAT museum (if wet)');
    expect(museum?.titles).toBe('');
    expect(row.text).toContain('MAAT museum (if wet) · 1 hour');
    expect(row.text).not.toContain('MAAT museum (if wet): MAAT museum');
    const walk = row.options.find((o) => o.label === 'Riverside walk (if dry)');
    expect(walk?.titles).toBe('Riverside walk, Tower climb');
    expect(row.text).toContain('Riverside walk (if dry): Riverside walk, Tower climb · 1 hour');
  });

  it('names both options as a pick one when nothing is chosen yet', () => {
    const { branch, items } = mixedDay(null);
    const data = buildDayList({ day, items, branches: [branch], nowMin: 480 });
    const row = data.rows.find((r) => r.type === 'branch');
    if (!row || row.type !== 'branch') throw new Error('no branch row');
    expect(row.chosenLabel).toBeNull();
    expect(row.resolution).toBe('Pick one on the day');
    expect(row.text).toContain('Pick one on the day');
    expect(row.text).toContain('Riverside walk (if dry)');
    expect(row.text).toContain('MAAT museum (if wet)');
  });
});

describe('branch membership with dropped members (round 2 slice 1, GPT 26)', () => {
  // The builder's stop ordering excludes dropped items; the raw
  // items array the mount holds does not. Membership must be the
  // builder's: a dropped member never reappears in the List, in
  // the row's data or in the rendering, and it never inflates an
  // option's member count (which would break the lone member
  // path, where the option line itself carries the member's id).
  function droppedDay() {
    const branch: Branch = {
      id: 'b3',
      tripId: 't',
      dayId: 'd',
      label: 'Afternoon, by weather',
      scope: 'block',
      options: [
        { id: 'walk', label: 'Riverside walk (if dry)' },
        { id: 'museum', label: 'MAAT museum (if wet)' },
      ],
      selectedOptionId: null,
      createdBy: 'tester',
    };
    const keptWalk = item({
      title: 'Riverside walk',
      startMin: 840,
      endMin: 900,
      branchId: 'b3',
      branchOptionId: 'walk',
    });
    const droppedWalk = item({
      title: 'Abandoned pier detour',
      startMin: 840,
      endMin: 900,
      branchId: 'b3',
      branchOptionId: 'walk',
      status: 'dropped',
    });
    const keptMuseum = item({
      title: 'MAAT museum visit',
      startMin: 840,
      endMin: 900,
      branchId: 'b3',
      branchOptionId: 'museum',
    });
    const keptGallery = item({
      title: 'Tower gallery',
      startMin: 840,
      endMin: 900,
      branchId: 'b3',
      branchOptionId: 'museum',
    });
    const droppedMuseum = item({
      title: 'Closed wing tour',
      startMin: 840,
      endMin: 900,
      branchId: 'b3',
      branchOptionId: 'museum',
      status: 'dropped',
    });
    const items = [keptWalk, droppedWalk, keptMuseum, keptGallery, droppedMuseum];
    return { branch, items, keptWalk, droppedWalk, keptMuseum, keptGallery, droppedMuseum };
  }

  it('carries only the kept members on the row, dropped ones absent', () => {
    const { branch, items, keptWalk, keptMuseum, keptGallery } = droppedDay();
    const data = buildDayList({ day, items, branches: [branch], nowMin: 480 });
    const row = data.rows.find((r) => r.type === 'branch');
    if (!row || row.type !== 'branch') throw new Error('no branch row');
    const walk = row.options.find((o) => o.label === 'Riverside walk (if dry)');
    expect(walk?.members).toEqual([{ id: keptWalk.id, title: 'Riverside walk' }]);
    const museum = row.options.find((o) => o.label === 'MAAT museum (if wet)');
    expect(museum?.members).toEqual([
      { id: keptMuseum.id, title: 'MAAT museum visit' },
      { id: keptGallery.id, title: 'Tower gallery' },
    ]);
    expect(museum?.titles).toBe('MAAT museum visit, Tower gallery');
    expect(row.text).not.toContain('Abandoned pier detour');
    expect(row.text).not.toContain('Closed wing tour');
  });

  it('renders no element for a dropped member, though it is present in the items', () => {
    installFakeDocument();
    const { branch, items, keptMuseum, droppedWalk, droppedMuseum } = droppedDay();
    const container = new FakeElement('div');
    mountDayList(container as unknown as HTMLElement, {
      day,
      items,
      branches: [branch],
      nowMin: 480,
    });
    const marked = findByClass(container, 'day-list__option-member');
    const markedIds = marked.map((el) => el.dataset.itemId);
    expect(markedIds).toContain(keptMuseum.id);
    expect(markedIds).not.toContain(droppedWalk.id);
    expect(markedIds).not.toContain(droppedMuseum.id);
    expect(container.textContent).not.toContain('Abandoned pier detour');
    expect(container.textContent).not.toContain('Closed wing tour');
    expect(container.textContent).toContain('MAAT museum visit');
  });

  it('keeps the lone member path when the option’s other member is dropped', () => {
    installFakeDocument();
    const { branch, items, keptWalk } = droppedDay();
    const data = buildDayList({ day, items, branches: [branch], nowMin: 480 });
    const row = data.rows.find((r) => r.type === 'branch');
    if (!row || row.type !== 'branch') throw new Error('no branch row');
    const walk = row.options.find((o) => o.label === 'Riverside walk (if dry)');
    // The kept member's title only restates the option's name, so
    // no titles follow the label, exactly as when no member was
    // ever dropped.
    expect(walk?.titles).toBe('');
    const container = new FakeElement('div');
    mountDayList(container as unknown as HTMLElement, {
      day,
      items,
      branches: [branch],
      nowMin: 480,
    });
    const lines = findByClass(container, 'day-list__option');
    const walkLine = lines.find((el) => el.textContent.includes('Riverside walk'));
    // The line itself is the member's markable element.
    expect(walkLine?.className).toContain('day-list__option-member');
    expect(walkLine?.dataset.itemId).toBe(keptWalk.id);
  });
});

describe('buildDayList weather fork contract (iteration 7, leg C)', () => {
  function weatherDay(selectedOptionId: string | null) {
    const branch: Branch = {
      id: 'wb',
      tripId: 't',
      dayId: 'd',
      label: 'Belém afternoon, by weather',
      scope: 'day',
      options: [
        { id: 'river', label: 'Riverside walk (if dry)' },
        { id: 'museum', label: 'MAAT museum (if wet)' },
      ],
      selectedOptionId,
      createdBy: 'tester',
    };
    const items = [
      item({
        title: 'Riverside walk to the tower',
        startMin: 840,
        endMin: 960,
        branchId: 'wb',
        branchOptionId: 'river',
        conditions: { weather: 'dry' },
      }),
      item({
        title: 'MAAT museum visit',
        kind: 'bench',
        startMin: 840,
        endMin: 960,
        branchId: 'wb',
        branchOptionId: 'museum',
        conditions: { weather: 'rain' },
      }),
    ];
    return { branch, items };
  }

  it('states the pivot contract on an unchosen weather fork, both halves', () => {
    const { branch, items } = weatherDay(null);
    const data = buildDayList({ day, items, branches: [branch], nowMin: 480 });
    const row = data.rows.find((r) => r.type === 'branch');
    if (!row || row.type !== 'branch') throw new Error('no branch row');
    // The automatic pick and the manual lock, in substance the
    // pivot card's contract line; a bare Pick one on the day would
    // contradict it.
    expect(row.resolution).toBe(
      'The app picks the side that fits when the forecast settles. Pick a side any time to lock it.',
    );
    expect(row.text).toContain('when the forecast settles');
    expect(row.text).toContain('to lock it');
    expect(row.text).not.toContain('Pick one on the day');
  });

  it('names the pick, not the contract, once a side is chosen', () => {
    const { branch, items } = weatherDay('museum');
    const data = buildDayList({ day, items, branches: [branch], nowMin: 480 });
    const row = data.rows.find((r) => r.type === 'branch');
    if (!row || row.type !== 'branch') throw new Error('no branch row');
    expect(row.resolution).toBe('Going with: MAAT museum (if wet)');
  });

  it('keeps Pick one on the day for a fork the pivot engine does not claim', () => {
    // The mixedDay fork's members carry no weather conditions, so
    // it is a plain choice, not the day's pivot.
    const { branch, items } = mixedDay(null);
    const data = buildDayList({ day, items, branches: [branch], nowMin: 480 });
    const row = data.rows.find((r) => r.type === 'branch');
    if (!row || row.type !== 'branch') throw new Error('no branch row');
    expect(row.resolution).toBe('Pick one on the day');
  });
});

describe('buildDayList timed entry with no end (iteration 7, leg C)', () => {
  it('states the duration in words beside the start when the record carries one', () => {
    const items = [
      item({ title: 'Tram or train to Belém', startMin: 630, endMin: null, durationMin: 30 }),
      item({ title: 'Jerónimos Monastery', startMin: 660, endMin: 750 }),
    ];
    const data = buildDayList({ day, items, nowMin: 480 });
    const tram = data.rows.find(
      (r) => r.type === 'stop' && r.title === 'Tram or train to Belém',
    );
    if (!tram || tram.type !== 'stop') throw new Error('no tram row');
    expect(tram.timeText).toBe('10:30 AM · 30 minutes');
    expect(tram.text).toBe('10:30 AM · 30 minutes. Tram or train to Belém. Fixed.');
  });

  it('states Fixed start beside the start when a Fixed record carries neither end nor duration', () => {
    const items = [
      item({ title: 'Tram or train to Belém', startMin: 630 }),
      item({ title: 'Jerónimos Monastery', startMin: 660, endMin: 750 }),
    ];
    const data = buildDayList({ day, items, nowMin: 480 });
    const tram = data.rows.find(
      (r) => r.type === 'stop' && r.title === 'Tram or train to Belém',
    );
    if (!tram || tram.type !== 'stop') throw new Error('no tram row');
    // Iteration 10: the bare "No set length" beside the Fixed
    // badge read as a contradiction; the line states what is
    // fixed, the start, and a length only where one is carried.
    expect(tram.timeText).toBe('10:30 AM · Fixed start');
    expect(tram.text).toContain('10:30 AM · Fixed start. Tram or train to Belém.');
    expect(tram.text).not.toContain('No set length');
  });

  it('keeps No set length for a timed Idea with neither end nor duration', () => {
    const items = [
      item({ title: 'Rooftop coffee', kind: 'bench', startMin: 630 }),
      item({ title: 'Jerónimos Monastery', startMin: 660, endMin: 750 }),
    ];
    const data = buildDayList({ day, items, nowMin: 480 });
    const coffee = data.rows.find((r) => r.type === 'stop' && r.title === 'Rooftop coffee');
    if (!coffee || coffee.type !== 'stop') throw new Error('no coffee row');
    // No Fixed badge rides an Idea, so nothing contradicts the
    // missing length; the honest words stay.
    expect(coffee.timeText).toBe('10:30 AM · No set length');
  });
});

describe('buildDayList loose daypart fork', () => {
  it('speaks the daypart for a fork of untimed picks, never the window clock span', () => {
    const branch: Branch = {
      id: 'lb',
      tripId: 't',
      dayId: 'd',
      label: 'Afternoon choice',
      scope: 'block',
      options: [
        { id: 'o1', label: 'Garden' },
        { id: 'o2', label: 'Gallery' },
      ],
      selectedOptionId: 'o1',
      createdBy: 'tester',
    };
    const items = [
      item({ title: 'Morning stop', startMin: 540, endMin: 600 }),
      item({
        title: 'Garden stroll',
        kind: 'bench',
        startMin: null,
        durationMin: 60,
        daypart: 'afternoon',
        branchId: 'lb',
        branchOptionId: 'o1',
      }),
      item({
        title: 'Gallery visit',
        kind: 'bench',
        startMin: null,
        durationMin: 60,
        daypart: 'afternoon',
        branchId: 'lb',
        branchOptionId: 'o2',
      }),
    ];
    const data = buildDayList({ day, items, branches: [branch], nowMin: 480 });
    const row = data.rows.find((r) => r.type === 'branch');
    if (!row || row.type !== 'branch') throw new Error('no branch row');
    expect(row.text).toContain('Afternoon');
    expect(row.text).toContain('Going with: Garden');
    // Each option's length comes from its own untimed stop's
    // stated duration (iteration 7, leg C); labels without a
    // condition suffix split to a null condition.
    expect(row.options.map((o) => o.durationText)).toEqual(['1 hour', '1 hour']);
    expect(row.options.map((o) => o.condition)).toEqual([null, null]);
    expect(row.options.map((o) => o.name)).toEqual(['Garden', 'Gallery']);
    expect(row.text).not.toMatch(/\d:\d\d [AP]M to \d:\d\d [AP]M\. Choice/);
    expect(row.timeText).not.toMatch(/\d:\d\d [AP]M/);
  });
});

describe('buildDayList untimed day', () => {
  it('renders a day with no timed items as ideas without clock times', () => {
    const items = [
      item({ title: 'Botanical garden', kind: 'bench', startMin: null, durationMin: 90 }),
      item({ title: 'Bookshop browse', kind: 'bench', startMin: null, durationMin: null }),
    ];
    const data = buildDayList({ day, items, nowMin: 480 });
    expect(data.spanText).toBe('Open day');
    // A day of only unscheduled ideas has no chronological rows at
    // all: everything sits in the Ideas section. An idea with a
    // duration states it in words; an idea with none says No set
    // length (iteration 8; it was "Duration not set" through
    // iteration 7), not a missing clock time.
    expect(data.rows).toEqual([]);
    expect(data.ideas.map((r) => r.text)).toEqual([
      '1 hour 30 minutes. Botanical garden. Idea.',
      'No set length. Bookshop browse. Idea.',
    ]);
    const noDuration = data.ideas[1];
    expect(noDuration.type === 'stop' && noDuration.timeText).toBe('No set length');
    for (const row of data.ideas) {
      expect(row.text).not.toMatch(/\d:\d\d [AP]M/);
    }
  });
});

describe('day list mount and the List / Journey toggle', () => {
  function installStorage(): Map<string, string> {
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
    return backing;
  }

  it('renders a real list whose span line matches the journey header exactly', () => {
    installFakeDocument();
    installStorage();
    const { branch, items } = mixedDay();
    const listContainer = new FakeElement('div');
    mountDayList(listContainer as unknown as HTMLElement, {
      day,
      items,
      branches: [branch],
      nowMin: 480,
    });
    const lists = findAll(listContainer, 'ul');
    expect(lists.length).toBe(2);
    expect(lists[0].className).toContain('day-list__list');
    expect(lists[0].className).not.toContain('--ideas');
    expect(lists[1].className).toContain('day-list__list--ideas');
    const rows = findAll(lists[0], 'li');
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0].textContent).toContain('Harbor museum');

    const journeyContainer = new FakeElement('div');
    mountJourney(journeyContainer as unknown as HTMLElement, {
      day,
      items,
      branches: [branch],
      nowMin: 480,
    });
    const journeySpan = findByClass(journeyContainer, 'journey__dayhead-span')[0];
    const listSpan = findByClass(listContainer, 'day-list__dayhead-span')[0];
    // The journey header folds the zone city label into its span
    // line; the list keeps the span and the zone as two lines whose
    // words are the same.
    expect(journeySpan.textContent).toBe('9:00 AM to 6:00 PM · Lisbon time');
    expect(listSpan.textContent).toBe('9:00 AM to 6:00 PM');
    const listZone = findByClass(listContainer, 'day-list__dayhead-zone')[0];
    expect(listZone.textContent).toBe('Lisbon time');
    expect(listSpan.textContent + ' · ' + listZone.textContent).toBe(
      journeySpan.textContent,
    );
  });

  it('defaults to the Journey view on a fresh device (owner ruling, Nov 30, 2026)', () => {
    installFakeDocument();
    installStorage();
    // No stored choice at all: the settled default is Journey.
    expect(DEFAULT_DAY_VIEW_MODE).toBe('journey');
    expect(getDayViewMode()).toBe('journey');
    const { branch, items } = mixedDay();
    const container = new FakeElement('div');
    const handle = mountDayView(container as unknown as HTMLElement, {
      day,
      items,
      branches: [branch],
      nowMin: 480,
    });
    expect(handle.mode()).toBe('journey');
    expect(findByClass(container, 'journey').length).toBe(1);
    expect(findByClass(container, 'day-list').length).toBe(0);
    const buttons = findAll(container, 'button').filter((b) => b.dataset.mode);
    expect(buttons.find((b) => b.dataset.mode === 'journey')!.getAttribute('aria-pressed')).toBe('true');
    expect(buttons.find((b) => b.dataset.mode === 'list')!.getAttribute('aria-pressed')).toBe('false');
    handle.destroy();
  });

  it('treats an unrecognized stored value as the Journey default, and no storage as the Journey default', () => {
    const backing = installStorage();
    backing.set(DAY_VIEW_KEY, 'grid');
    expect(getDayViewMode()).toBe('journey');
    backing.set(DAY_VIEW_KEY, 'list');
    expect(getDayViewMode()).toBe('list');
    delete (globalThis as { localStorage?: unknown }).localStorage;
    expect(getDayViewMode()).toBe('journey');
  });

  it('switches renderings on the toggle and keeps the choice on the device', () => {
    installFakeDocument();
    installStorage();
    setDayViewMode('journey');
    const { branch, items } = mixedDay();
    const container = new FakeElement('div');
    const handle = mountDayView(container as unknown as HTMLElement, {
      day,
      items,
      branches: [branch],
      nowMin: 480,
    });
    expect(handle.mode()).toBe('journey');
    expect(findByClass(container, 'journey').length).toBe(1);
    expect(findByClass(container, 'day-list').length).toBe(0);

    const buttons = findAll(container, 'button').filter((b) => b.dataset.mode);
    const listBtn = buttons.find((b) => b.dataset.mode === 'list')!;
    const journeyBtn = buttons.find((b) => b.dataset.mode === 'journey')!;
    expect(listBtn.getAttribute('aria-pressed')).toBe('false');
    listBtn.dispatch('click', {});
    expect(handle.mode()).toBe('list');
    expect(getDayViewMode()).toBe('list');
    expect(findByClass(container, 'day-list').length).toBe(1);
    expect(findByClass(container, 'journey').length).toBe(0);
    expect(listBtn.getAttribute('aria-pressed')).toBe('true');

    journeyBtn.dispatch('click', {});
    expect(handle.mode()).toBe('journey');
    expect(getDayViewMode()).toBe('journey');
    expect(findByClass(container, 'journey').length).toBe(1);
    handle.destroy();
  });

  it('makes stop rows buttons firing onSelect, and branch members too', () => {
    installFakeDocument();
    installStorage();
    const { branch, items } = mixedDay();
    const selected: Item[] = [];
    const container = new FakeElement('div');
    mountDayList(container as unknown as HTMLElement, {
      day,
      items,
      branches: [branch],
      nowMin: 480,
      onSelect: (it) => selected.push(it),
    });
    const list = findByClass(container, 'day-list__list').find(
      (el) => !el.className.includes('--ideas'),
    )!;
    const rows = findAll(list, 'li');
    const buttons = findAll(list, 'button').filter((b) => !String(b.className).includes('row-more'));
    const stopRows = rows.filter((r) => r.className.includes('day-list__row--stop'));
    const branchRows = rows.filter((r) => r.className.includes('day-list__row--branch'));
    const gapRows = rows.filter((r) => r.className.includes('day-list__row--gap'));
    // Every stop row carries exactly one button; gap rows none.
    expect(stopRows.length).toBeGreaterThan(0);
    for (const row of gapRows) {
      expect(findAll(row, 'button')).toEqual([]);
    }
    for (const row of stopRows) {
      const btns = findAll(row, 'button').filter((b) => !String(b.className).includes('row-more'));
      expect(btns.length).toBe(1);
      expect(btns[0].textContent).toBe(String(row.textContent).replace('\u22EF', ''));
    }
    // Each branch member is openable from the list: one member
    // button per member, carrying the member's item id.
    expect(branchRows.length).toBe(1);
    const memberBtns = findAll(branchRows[0], 'button').filter((b) => !String(b.className).includes('row-more'));
    const memberItems = items.filter((i) => i.branchId === branch.id);
    expect(memberBtns.length).toBe(memberItems.length);
    expect(buttons.length).toBe(stopRows.length + memberBtns.length);
    for (const btn of memberBtns) {
      expect(btn.className).toContain('day-list__option-member');
      expect(memberItems.map((i) => i.id)).toContain(btn.dataset.itemId);
    }
    const harbor = stopRows.find((r) => r.textContent.includes('Harbor museum'))!;
    findAll(harbor, 'button')[0].dispatch('click', {});
    expect(selected.length).toBe(1);
    expect(selected[0].title).toBe('Harbor museum');
    expect(selected[0]).toBe(items.find((i) => i.title === 'Harbor museum'));
    // Clicking a member button selects that member item itself.
    const museumBtn = memberBtns.find((b) =>
      b.textContent.includes('MAAT museum visit'),
    )!;
    museumBtn.dispatch('click', {});
    expect(selected.length).toBe(2);
    expect(selected[1]).toBe(items.find((i) => i.title === 'MAAT museum visit'));
  });

  it('renders plain text rows when no onSelect is given', () => {
    installFakeDocument();
    installStorage();
    const { branch, items } = mixedDay();
    const container = new FakeElement('div');
    mountDayList(container as unknown as HTMLElement, {
      day,
      items,
      branches: [branch],
      nowMin: 480,
    });
    expect(findAll(container, 'button')).toEqual([]);
  });

  it('carries the day note and the staying lines in the built data', () => {
    const { branch, items } = mixedDay();
    const notedDay: Day = {
      ...day,
      note: 'Tram strikes possible; leave slack before dinner.',
    };
    const data = buildDayList({
      day: notedDay,
      items,
      branches: [branch],
      nowMin: 480,
      stayPresence: [
        { propertyName: 'Casa Alfama Suites', isCheckInDay: false },
        { propertyName: 'Hotel Baixa', isCheckInDay: true },
      ],
    });
    expect(data.note).toBe('Tram strikes possible; leave slack before dinner.');
    // Only the stay past its check in day gets the slim line; the
    // check in day's stay renders as its full booking stop.
    expect(data.stayingLines).toEqual(['Staying at Casa Alfama Suites']);
    // No presences, no lines; no note, an empty note.
    const bare = buildDayList({ day, items, branches: [branch], nowMin: 480 });
    expect(bare.note).toBe('');
    expect(bare.stayingLines).toEqual([]);
  });

  it('renders the day note and the staying line in the list, as the journey does', () => {
    installFakeDocument();
    installStorage();
    const { branch, items } = mixedDay();
    const notedDay: Day = {
      ...day,
      note: 'Tram strikes possible; leave slack before dinner.',
    };
    const container = new FakeElement('div');
    mountDayList(container as unknown as HTMLElement, {
      day: notedDay,
      items,
      branches: [branch],
      nowMin: 480,
      stayPresence: [{ propertyName: 'Casa Alfama Suites', isCheckInDay: false }],
    });
    const notes = findByClass(container, 'day-list__day-note');
    expect(notes.length).toBe(1);
    expect(notes[0].textContent).toBe(
      'Tram strikes possible; leave slack before dinner.',
    );
    const staying = findByClass(container, 'day-list__staying');
    expect(staying.length).toBe(1);
    expect(staying[0].textContent).toContain('Staying at Casa Alfama Suites');
  });

  it('makes a lone branch member openable through its option line', () => {
    installFakeDocument();
    installStorage();
    // The museum member's title only restates its option's name, so
    // its line carries no member text of its own: the line itself
    // is the member's element, and its button.
    const branch: Branch = {
      id: 'b9',
      tripId: 't',
      dayId: 'd',
      label: 'Afternoon, by weather',
      scope: 'block',
      options: [
        { id: 'walk', label: 'Riverside walk (if dry)' },
        { id: 'museum', label: 'MAAT museum (if wet)' },
      ],
      selectedOptionId: null,
      createdBy: 'tester',
    };
    const lone = item({
      title: 'MAAT museum',
      startMin: 840,
      endMin: 900,
      branchId: 'b9',
      branchOptionId: 'museum',
    });
    const items = [
      item({ title: 'Harbor museum', startMin: 540, endMin: 600 }),
      item({
        title: 'Riverside walk to the tower',
        startMin: 840,
        endMin: 900,
        branchId: 'b9',
        branchOptionId: 'walk',
      }),
      lone,
    ];
    const selected: Item[] = [];
    const container = new FakeElement('div');
    mountDayList(container as unknown as HTMLElement, {
      day,
      items,
      branches: [branch],
      nowMin: 480,
      onSelect: (it) => selected.push(it),
    });
    const memberEls = findByClass(container, 'day-list__option-member');
    const loneEl = memberEls.find((el) => el.dataset.itemId === lone.id)!;
    expect(loneEl.tagName).toBe('BUTTON');
    loneEl.dispatch('click', {});
    expect(selected).toEqual([lone]);
  });

  it('opens in the list when the stored choice is list', () => {
    installFakeDocument();
    installStorage();
    setDayViewMode('list');
    const { branch, items } = mixedDay();
    const container = new FakeElement('div');
    const handle = mountDayView(container as unknown as HTMLElement, {
      day,
      items,
      branches: [branch],
      nowMin: 480,
    });
    expect(handle.mode()).toBe('list');
    expect(findByClass(container, 'day-list').length).toBe(1);
    handle.destroy();
  });
});

describe('day list rebuild (iteration 6, leg C)', () => {
  // The fixture day from the set G comparison frame: a timed idea,
  // a tram, a monastery, a weather fork, a long open gap, a fixed
  // dinner, and four unscheduled ideas that used to sit inside the
  // chronological sequence.
  function lisbonDay(): { branch: Branch; items: Item[] } {
    const branch: Branch = {
      id: 'lb1',
      tripId: 't',
      dayId: 'd',
      label: 'Belém afternoon, by weather',
      scope: 'block',
      options: [
        { id: 'dry', label: 'Riverside walk (if dry)' },
        { id: 'wet', label: 'MAAT museum (if wet)' },
      ],
      selectedOptionId: null,
      createdBy: 'tester',
    };
    const items = [
      item({
        title: 'Feira da Ladra flea market',
        kind: 'bench',
        startMin: 540,
        endMin: 600,
        notes: 'Confirm the current market days before going.',
      }),
      item({ title: 'Tram or train to Belém', startMin: 630, endMin: 660 }),
      item({
        title: 'Jerónimos Monastery',
        startMin: 660,
        endMin: 750,
        notes: 'Timed ticket. Confirm current hours and closure days before the trip.',
      }),
      item({
        title: 'Riverside walk to Belém Tower and the Padrão dos Descobrimentos',
        startMin: 810,
        endMin: 930,
        branchId: 'lb1',
        branchOptionId: 'dry',
      }),
      item({
        title: 'MAAT museum',
        startMin: 810,
        endMin: 930,
        branchId: 'lb1',
        branchOptionId: 'wet',
      }),
      item({ title: 'Fado dinner in Alfama', kind: 'booking', startMin: 1230, endMin: 1350 }),
      item({ title: 'Pastel de nata stop in Belém', kind: 'bench', durationMin: 30 }),
      item({
        title: 'LX Factory',
        kind: 'bench',
        durationMin: 90,
        notes:
          'An old factory village under the 25 de Abril bridge: bookshops, cafés, and street art.',
      }),
      item({ title: 'Miradouro da Senhora do Monte', kind: 'bench', durationMin: 45 }),
      item({ title: 'São Jorge Castle', kind: 'bench', durationMin: 120 }),
    ];
    return { branch, items };
  }

  it('spells every duration it formats in words, one way', () => {
    expect(durationWords(1)).toBe('1 minute');
    expect(durationWords(30)).toBe('30 minutes');
    expect(durationWords(45)).toBe('45 minutes');
    expect(durationWords(60)).toBe('1 hour');
    expect(durationWords(90)).toBe('1 hour 30 minutes');
    expect(durationWords(120)).toBe('2 hours');
    expect(durationWords(300)).toBe('5 hours');
  });

  it('keeps the chronological rows in order and moves the unscheduled ideas out', () => {
    const { branch, items } = lisbonDay();
    const data = buildDayList({ day, items, branches: [branch], nowMin: 480 });
    const shape = data.rows.map((r) => (r.type === 'stop' ? r.title : r.type));
    expect(shape).toEqual([
      'Feira da Ladra flea market',
      'gap',
      'Tram or train to Belém',
      'Jerónimos Monastery',
      'gap',
      'branch',
      'gap',
      'Fado dinner in Alfama',
    ]);
    expect(data.ideas.map((r) => (r.type === 'stop' ? r.title : r.type))).toEqual([
      'Pastel de nata stop in Belém',
      'LX Factory',
      'Miradouro da Senhora do Monte',
      'São Jorge Castle',
    ]);
    // The ideas carry their durations in words, in the time slot.
    expect(data.ideas.map((r) => (r.type === 'stop' ? r.timeText : ''))).toEqual([
      '30 minutes',
      '1 hour 30 minutes',
      '45 minutes',
      '2 hours',
    ]);
  });

  it('never lets a fragment become a row, and drops the repeated Upcoming', () => {
    const { branch, items } = lisbonDay();
    const data = buildDayList({ day, items, branches: [branch], nowMin: 480 });
    const all = [...data.rows, ...data.ideas];
    for (const row of all) {
      expect(row.text).not.toContain('Upcoming');
      expect(row.text.trim()).not.toBe('Upcoming.');
      expect(row.text.trim()).not.toBe('Booking. Upcoming.');
      // Every row's text opens with its time words, never mid entry.
      expect(row.text).toMatch(
        /^(\d|Unscheduled time|No set time|No set length|[A-Z][a-z]+ ·|Nap|1 |2 |30 |45 )/,
      );
    }
    const flea = data.rows[0];
    expect(flea.type === 'stop' && flea.text).toBe(
      '9:00 AM to 10:00 AM. Feira da Ladra flea market. Idea. Confirm the current market days before going.',
    );
  });

  it('states a long open gap in words as well as times', () => {
    const { branch, items } = lisbonDay();
    const data = buildDayList({ day, items, branches: [branch], nowMin: 480 });
    const gaps = data.rows.filter((r) => r.type === 'gap');
    expect(gaps.map((g) => (g.type === 'gap' ? g.lengthText : null))).toEqual([
      '30 minutes unscheduled',
      '1 hour unscheduled',
      '5 hours unscheduled',
    ]);
    const long = gaps[2];
    expect(long.type === 'gap' && long.text).toBe(
      'Unscheduled time, 3:30 PM to 8:30 PM. 5 hours unscheduled.',
    );
    expect(long.type === 'gap' && long.timeText).toBe('3:30 PM to 8:30 PM');
  });

  it('makes the fork its own block: time, both options, one resolution line', () => {
    const { branch, items } = lisbonDay();
    const data = buildDayList({ day, items, branches: [branch], nowMin: 480 });
    const row = data.rows.find((r) => r.type === 'branch');
    if (!row || row.type !== 'branch') throw new Error('no branch row');
    expect(row.timeText).toBe('1:30 PM to 3:30 PM');
    expect(row.options).toEqual([
      {
        label: 'Riverside walk (if dry)',
        name: 'Riverside walk',
        condition: '(if dry)',
        titles: 'Riverside walk to Belém Tower and the Padrão dos Descobrimentos',
        durationText: '2 hours',
        members: [
          {
            id: items.find(
              (i) => i.title === 'Riverside walk to Belém Tower and the Padrão dos Descobrimentos',
            )?.id,
            title: 'Riverside walk to Belém Tower and the Padrão dos Descobrimentos',
          },
        ],
      },
      {
        label: 'MAAT museum (if wet)',
        name: 'MAAT museum',
        condition: '(if wet)',
        // Iteration 10: the option's one stop is titled exactly
        // "MAAT museum", a restatement of the option's name, so
        // the titles field drops it and the line reads the name
        // once. The member itself still rides on the row: the
        // rendering marks the line itself with its item id.
        titles: '',
        durationText: '2 hours',
        members: [
          {
            id: items.find((i) => i.title === 'MAAT museum')?.id,
            title: 'MAAT museum',
          },
        ],
      },
    ]);
    expect(row.resolution).toBe('Pick one on the day');
    expect(row.text).not.toContain(') (');
    expect(row.text).toBe(
      '1:30 PM to 3:30 PM. Choice: Belém afternoon, by weather. ' +
        'Riverside walk (if dry): Riverside walk to Belém Tower and the Padrão dos Descobrimentos · 2 hours. ' +
        'MAAT museum (if wet) · 2 hours. Pick one on the day.',
    );
  });

  it('keeps Fixed and Idea markers, in the same slot on every stop row', () => {
    const { branch, items } = lisbonDay();
    const data = buildDayList({ day, items, branches: [branch], nowMin: 480 });
    const stops = [...data.rows, ...data.ideas].filter((r) => r.type === 'stop');
    const markers = stops.map((r) => (r.type === 'stop' ? r.kindLabel : ''));
    expect(markers).toEqual([
      'Idea',
      'Fixed',
      'Fixed',
      'Fixed',
      'Idea',
      'Idea',
      'Idea',
      'Idea',
    ]);
    // A stop in progress keeps its state, in words. Iteration 6
    // landing: the polish leg replaced the shared remaining time
    // string with the Planned until form (the Journey card, its aria
    // announcement, and this list share it), so the expectation
    // follows the polish wording, matching the received stateText.
    const during = buildDayList({ day, items, branches: [branch], nowMin: 560 });
    const flea = during.rows[0];
    expect(flea.type === 'stop' && flea.stateText).toBe(
      'Planned until 10:00 AM · about 40 minutes left',
    );
  });

  it('renders one li per entry, the ideas under their own heading', () => {
    installFakeDocument();
    const { branch, items } = lisbonDay();
    const data = buildDayList({ day, items, branches: [branch], nowMin: 480 });
    const container = new FakeElement('div');
    mountDayList(container as unknown as HTMLElement, {
      day,
      items,
      branches: [branch],
      nowMin: 480,
      onSelect: () => {},
    });
    const lists = findAll(container, 'ul');
    expect(lists).toHaveLength(2);
    const mainItems = findAll(lists[0], 'li');
    const ideaItems = findAll(lists[1], 'li');
    expect(mainItems).toHaveLength(data.rows.length);
    expect(ideaItems).toHaveLength(data.ideas.length);
    // The heading names the section, and only the section.
    const headings = findByClass(container, 'day-list__ideas-title');
    expect(headings).toHaveLength(1);
    expect(headings[0].textContent).toBe('Ideas');
    expect(lists[1].className).toContain('day-list__list--ideas');
    // No li is a fragment: each carries a primary line with a title.
    for (const li of [...mainItems, ...ideaItems]) {
      const mains = findByClass(li, 'day-list__row-main');
      expect(mains).toHaveLength(1);
      expect(mains[0].textContent.trim().length).toBeGreaterThan(0);
      expect(li.textContent).not.toBe('Upcoming.');
      expect(li.textContent).not.toBe('Booking. Upcoming.');
    }
    // Each entry's name appears in exactly one li across both lists.
    const allItems = [...mainItems, ...ideaItems];
    for (const name of [
      'Feira da Ladra flea market',
      'Jerónimos Monastery',
      'Fado dinner in Alfama',
      'Pastel de nata stop in Belém',
      'São Jorge Castle',
    ]) {
      expect(allItems.filter((li) => li.textContent.includes(name))).toHaveLength(1);
    }
    // The fork li carries one line per option.
    const branchLi = mainItems.find((li) => li.className.includes('--branch'))!;
    expect(findByClass(branchLi, 'day-list__option')).toHaveLength(2);
    // Each option line bolds its condition and closes with its own
    // length (iteration 7, leg C); the parts read as one line.
    const optionLines = findByClass(branchLi, 'day-list__option');
    const conditions = findByClass(branchLi, 'day-list__option-condition');
    expect(conditions.map((c) => c.textContent)).toEqual(['(if dry)', '(if wet)']);
    expect(conditions.every((c) => c.tagName === 'STRONG')).toBe(true);
    expect(optionLines[0].textContent).toBe(
      'Riverside walk (if dry): Riverside walk to Belém Tower and the Padrão dos Descobrimentos · 2 hours',
    );
    expect(optionLines[1].textContent).toBe('MAAT museum (if wet) · 2 hours');
    // Stop rows are buttons; branch members are buttons on their
    // own elements (the named member inside its option line, and
    // the lone member's line itself); gap rows are not.
    for (const li of allItems) {
      const buttons = findAll(li, 'button').filter((b) => !String(b.className).includes('row-more'));
      if (li.className.includes('--stop')) expect(buttons).toHaveLength(1);
      else if (li.className.includes('--branch')) expect(buttons).toHaveLength(2);
      else expect(buttons).toHaveLength(0);
    }
    // The marker leads the lighter line, in the same slot every time.
    const fleaLi = mainItems[0];
    const sub = findByClass(fleaLi, 'day-list__row-sub')[0];
    expect(sub.textContent.startsWith('Idea · ')).toBe(true);
    expect(sub.textContent).toContain('Confirm the current market days');
  });
});

describe('day list readable styling (UI phase 2 contrast fix)', () => {
  // The defect: the list's words are pale cream, a color chosen for
  // the dark teal Today shell, but in Keep it simple mode the list
  // mounts on the app's light paper ground with no shell around it,
  // so cream text sat on a cream background and the day could not
  // be read. The fix is structural, and these tests pin its hooks:
  // the list paints its own dark surface wherever it mounts, and
  // the stop rows' select control is a button, not an underlined
  // ghost link.
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');

  function ruleFor(selector: string): string {
    const start = css.indexOf(selector + ' {');
    expect(start).toBeGreaterThan(-1);
    const end = css.indexOf('}', start);
    return css.slice(start, end);
  }

  it('paints its own dark surface with the cream ink on it, in any mount', () => {
    const rule = ruleFor('.day-list');
    expect(rule).toContain('background: var(--teal-deep)');
    expect(rule).toContain('color: var(--ink-shell)');
  });

  it('keeps the list words in the same cream ink the surface is painted for', () => {
    const rule = ruleFor('.day-list__list');
    expect(rule).toContain('color: var(--ink-shell)');
  });

  it('renders stop rows as buttons, never underlined ghost links', () => {
    const rule = ruleFor('.day-list__row-select');
    expect(rule).toContain('text-decoration: none');
    expect(rule).not.toContain('underline');
    expect(rule).toContain('cursor: pointer');
  });

  it('empty day says what goes here and names the action that fills it', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    mountDayList(container as unknown as HTMLElement, { day, items: [], nowMin: 480 });
    const empties = findByClass(container, 'day-list__empty');
    expect(empties).toHaveLength(1);
    expect(empties[0].textContent).toContain('Nothing is planned for this day yet');
    expect(empties[0].textContent).toContain('Add a stop from Plan');
    expect(findAll(container, 'ul')).toHaveLength(0);
  });

  it('mounts under the day-list class the surface rule keys on', () => {
    installFakeDocument();
    const { branch, items } = mixedDay();
    const container = new FakeElement('div');
    mountDayList(container as unknown as HTMLElement, {
      day,
      items,
      branches: [branch],
      nowMin: 480,
    });
    const sections = findAll(container, 'section');
    expect(sections).toHaveLength(1);
    expect(sections[0].className).toBe('day-list');
  });
});

// ---------------------------------------------------------------------------
// Gates W1 and W6, day list (leg 40: teaching empty state demos,
// renderer wiring). The empty day demo is mounted by the day list's own
// production render path. Negative control: at head 8afda049 the empty
// branch rendered no .empty-state--empty-day element and no .empty-demo,
// so these gates fail there.
// ---------------------------------------------------------------------------

function stubMatchMediaGate(reduced: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduced && query === '(prefers-reduced-motion: reduce)',
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
}

function mountEmptyDayListGate(): FakeElement {
  installFakeDocument();
  const container = new FakeElement('div');
  mountDayList(container as unknown as HTMLElement, { day, items: [], nowMin: 600 });
  return container;
}

describe('W1: day list empty day demo mounts (leg 40)', () => {
  it('renders the wrapper, the body sentence, and the demo', () => {
    const container = mountEmptyDayListGate();
    expect(findByClass(container, 'day-list__empty')).toHaveLength(1);
    const wrapper = findByClass(container, 'empty-state--empty-day')[0];
    expect(wrapper).toBeDefined();
    expect(wrapper.className.split(/\s+/)).toContain('empty-state');
    const body = findByClass(wrapper, 'empty-state__body')[0];
    expect(body).toBeDefined();
    expect(body.textContent).toBe(DAY_LIST_STRINGS.emptyDay);
    expect(findByClass(wrapper, 'empty-demo').length).toBeGreaterThan(0);
  });

  it('playing the demo ends with the final sentence', () => {
    const container = mountEmptyDayListGate();
    const ghost = findByClass(container, 'empty-demo-day__ghost')[0];
    expect(ghost).toBeDefined();
    ghost.click();
    const body = findByClass(container, 'empty-state__body')[0];
    expect(body.textContent).toBe(DEMO_COPY.emptyDayDone);
    expect(body.textContent).toBe("That's all it takes.");
  });
});

describe('W6: day list reduced motion (leg 40)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the final frame at once and no Show me control', () => {
    stubMatchMediaGate(true);
    const container = mountEmptyDayListGate();
    expect(findByClass(container, 'empty-demo').length).toBeGreaterThan(0);
    expect(findByClass(container, 'empty-demo__show-me')).toHaveLength(0);
    const body = findByClass(container, 'empty-state__body')[0];
    expect(body.textContent).toBe(DEMO_COPY.emptyDayDone);
  });

  it('negative control: with reduced motion off, a Show me control renders', () => {
    stubMatchMediaGate(false);
    const container = mountEmptyDayListGate();
    expect(findByClass(container, 'empty-demo__show-me').length).toBeGreaterThan(0);
  });
});
