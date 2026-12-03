import { beforeAll, describe, expect, it } from 'vitest';
import { buildWrapped, wrappedLines } from '../src/core/wrapped';
import { mount } from '../src/ui/wrapped';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';
import type { Check, Day, Item, Trip } from '../src/core/types';

// View tests for the Wrapped poster: the hero's planned stops wording,
// the Tasks done tile label, and the preview pill on a trip that has
// not ended.

beforeAll(() => {
  installFakeDocument();
});

const trip: Trip = {
  id: 'trip_1',
  title: 'Spring trip',
  startDate: '2025-04-01',
  endDate: '2025-04-03',
  destinations: ['Japan'],
  createdBy: 'user_1',
  createdAtISO: '2025-03-01T00:00:00Z',
};

const day: Day = { id: 'd1', tripId: 'trip_1', date: '2025-04-01', title: 'd1', note: '' };

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'i1',
    tripId: 'trip_1',
    dayId: 'd1',
    kind: 'anchor',
    title: 'Stop',
    notes: '',
    startMin: 540,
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
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: '2025-03-01T00:00:00Z',
    ...overrides,
  };
}

function renderPoster(nowISO?: string, checks: Check[] = []): FakeElement {
  const stats = buildWrapped({
    trip,
    days: [day],
    items: [makeItem(), makeItem({ id: 'i2', status: 'planned', startMin: 720, endMin: 800 })],
    events: [],
    checks,
    nowISO,
  });
  const container = new FakeElement('div');
  mount(container as unknown as HTMLElement, {
    stats,
    lines: wrappedLines(stats),
    tripTitle: trip.title,
    dateSpan: 'Tue, Apr 1, 2025 to Thu, Apr 3, 2025',
  });
  return container;
}

function textsByClass(root: FakeElement, className: string): string[] {
  return findAll(root, 'span')
    .concat(findAll(root, 'p'))
    .filter((el) => (el.className ?? '').split(' ').includes(className))
    .map((el) => el.textContent);
}

describe('wrapped poster view', () => {
  it('words the hero as planned stops and the tile as Tasks done', () => {
    const container = renderPoster('2025-04-03', [
      {
        id: 'chk_1',
        tripId: 'trip_1',
        dayId: null,
        itemId: null,
        title: 'Book the train',
        deadline: '2025-03-30',
        done: true,
        createdBy: 'user_1',
        createdAtISO: '2025-03-01T00:00:00Z',
      },
      {
        id: 'chk_2',
        tripId: 'trip_1',
        dayId: null,
        itemId: null,
        title: 'Print the tickets',
        deadline: '2025-03-30',
        done: false,
        createdBy: 'user_1',
        createdAtISO: '2025-03-01T00:00:00Z',
      },
    ]);
    expect(textsByClass(container, 'wrapped__hero-sub')).toEqual(['1 of 2 planned stops']);
    expect(textsByClass(container, 'wrapped__stat-label')).toContain('Tasks done');
    expect(textsByClass(container, 'wrapped__kicker')).toEqual(['Trip recap']);
    const text = container.textContent;
    expect(text).not.toContain('on the plan');
    expect(text).not.toContain('Checks complete');
    expect(text).toContain('Tue, Apr 1, 2025 to Thu, Apr 3, 2025');
  });

  it('omits the dishes and checks tiles when nothing was picked or planned', () => {
    const container = renderPoster('2025-04-03');
    const labels = textsByClass(container, 'wrapped__stat-label');
    expect(labels).toContain('Photos taken');
    expect(labels).toContain('Countries');
    // No dish picks and no checks in this poster: both tiles are
    // omitted rather than reading "0 of 0" on the finished poster.
    expect(labels).not.toContain('Dishes tried of the ones picked');
    expect(labels).not.toContain('Tasks done');
    expect(container.textContent).not.toContain('0 of 0');
  });

  it('shows the preview pill while the trip is still ahead', () => {
    const container = renderPoster('2025-03-20');
    expect(textsByClass(container, 'wrapped__preview-pill')).toEqual([
      'Preview · this poster finishes when your trip does',
    ]);
  });

  it('shows no preview pill once the trip has ended', () => {
    const container = renderPoster('2025-04-04');
    expect(textsByClass(container, 'wrapped__preview-pill')).toEqual([]);
  });
});
