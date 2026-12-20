import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildDayRecap } from '../src/core/recap';
import { mount, type EveningRecapOptions } from '../src/ui/evening-recap';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';
import type { Day, DayRecapRecord, Item } from '../src/core/types';

// View tests for the evening recap card: the journal line renders and
// saves through the callback, today's photos can be picked, the picked
// photo renders, and a day with neither behaves exactly as the card
// always has.

beforeAll(() => {
  installFakeDocument();
});

const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-05-10', title: 'Lisbon', note: '' };

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'i1',
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Castle visit',
    notes: '',
    startMin: 600,
    endMin: 660,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'done',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'traveler',
    visibility: 'shared',
    createdAtISO: '2027-05-01T00:00:00Z',
    ...overrides,
  };
}

function record(o: Partial<DayRecapRecord> = {}): DayRecapRecord {
  return {
    id: 'recap_1',
    tripId: 'trip_1',
    dayId: 'day_1',
    journalLine: '',
    photoId: null,
    createdBy: 'traveler',
    createdAtISO: '2027-05-10T21:00:00Z',
    updatedAtISO: '2027-05-10T21:00:00Z',
    ...o,
  };
}

const PHOTOS = [
  { id: 'photo_a', dayId: 'day_1' },
  { id: 'photo_b', dayId: 'day_1' },
];

function options(o: Partial<EveningRecapOptions> & { rec?: DayRecapRecord | null } = {}): EveningRecapOptions {
  const recap = buildDayRecap({
    day,
    items: [makeItem()],
    events: [],
    checks: [],
    record: o.rec ?? null,
    photos: PHOTOS,
  });
  return {
    recap,
    line: '1 thing done.',
    photos: [
      { id: 'photo_a', name: 'castle.jpg', url: 'blob:castle' },
      { id: 'photo_b', name: 'tram.jpg', url: 'blob:tram' },
    ],
    ...o,
  };
}

function byClass(root: FakeElement, className: string): FakeElement[] {
  const found: FakeElement[] = [];
  const walk = (el: FakeElement): void => {
    if ((el.className ?? '').split(' ').includes(className)) found.push(el);
    for (const child of el.children) walk(child);
  };
  walk(root);
  return found;
}

describe('evening recap view: journal line', () => {
  it('renders the saved journal line', () => {
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, options({ rec: record({ journalLine: 'Sardines and a sunset.' }) }));
    expect(byClass(container, 'evening-recap__journal-line').map((e) => e.textContent)).toEqual([
      'Sardines and a sunset.',
    ]);
  });

  it('saves a typed journal line through the callback, trimmed', () => {
    const saved: string[] = [];
    const container = new FakeElement('div');
    mount(
      container as unknown as HTMLElement,
      options({ onSaveJournal: (line) => saved.push(line) }),
    );
    const input = byClass(container, 'evening-recap__journal-input')[0];
    expect(input).toBeDefined();
    input.value = '  Best custard tart of the trip. ';
    input.dispatch('input', {});
    byClass(container, 'evening-recap__journal-save')[0].dispatch('click', {});
    expect(saved).toEqual(['Best custard tart of the trip.']);
  });

  it('offers editing for an existing line and saves the edit', () => {
    const saved: string[] = [];
    const container = new FakeElement('div');
    mount(
      container as unknown as HTMLElement,
      options({
        rec: record({ journalLine: 'Old line.' }),
        onSaveJournal: (line) => saved.push(line),
      }),
    );
    byClass(container, 'evening-recap__journal-edit')[0].dispatch('click', {});
    const input = byClass(container, 'evening-recap__journal-input')[0];
    expect(input.value).toBe('Old line.');
    input.value = 'New line.';
    input.dispatch('input', {});
    byClass(container, 'evening-recap__journal-save')[0].dispatch('click', {});
    expect(saved).toEqual(['New line.']);
  });
});

describe('evening recap view: photo pick', () => {
  it('picks one of today\u2019s photos through the callback', () => {
    const picked: string[] = [];
    const container = new FakeElement('div');
    mount(
      container as unknown as HTMLElement,
      options({ onPickPhoto: (id) => picked.push(id) }),
    );
    const buttons = byClass(container, 'evening-recap__photo-option');
    expect(buttons).toHaveLength(2);
    buttons[1].dispatch('click', {});
    expect(picked).toEqual(['photo_b']);
  });

  it('renders the picked photo with its image and caption, and no prompt', () => {
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, options({ rec: record({ photoId: 'photo_a' }) }));
    const imgs = findAll(container, 'img').filter(
      (e) => (e.className ?? '').split(' ').includes('evening-recap__photo-img'),
    );
    expect(imgs).toHaveLength(1);
    expect(imgs[0].src).toBe('blob:castle');
    expect(byClass(container, 'evening-recap__photo-caption')[0].textContent).toContain('castle.jpg');
    expect(byClass(container, 'evening-recap__photo-prompt')).toEqual([]);
  });

  it('still shows the photo prompt when nothing is picked', () => {
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, options({}));
    expect(byClass(container, 'evening-recap__photo-prompt')[0].textContent).toBe(
      "Pick today's photo for the album.",
    );
  });
});

describe('evening recap view: a day with neither journal nor pick', () => {
  it('renders exactly the original card: line, counts, prompt, nothing else', () => {
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, {
      recap: buildDayRecap({ day, items: [makeItem()], events: [], checks: [] }),
      line: '1 thing done.',
    });
    expect(byClass(container, 'evening-recap__journal')).toEqual([]);
    expect(byClass(container, 'evening-recap__photo')).toEqual([]);
    expect(byClass(container, 'evening-recap__photo-picker')).toEqual([]);
    expect(byClass(container, 'evening-recap__photo-prompt')).toHaveLength(1);
    expect(byClass(container, 'evening-recap__count')).toHaveLength(4);
    expect(container.textContent).toContain('1 thing done.');
  });
});

describe('evening recap view: nothing to say means nothing shown (item 13)', () => {
  it('source: no tomorrow, no offline block; no 0 of 0 checks row', () => {
    const src = readFileSync(join(__dirname, '..', 'src', 'ui', 'evening-recap.ts'), 'utf8');
    expect(src).toContain('if (contract?.tripEnds) return;');
    expect(src).toContain('if (recap.checksTotal > 0)');
  });
});
