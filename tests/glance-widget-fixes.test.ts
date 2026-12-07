// Glance widget fixes (Dec 3, 2026, from the product layer bug
// pass): the nine findings against the glance surfaces, pinned at
// the web layer. Date gating so a stale payload can never pose as
// today, the running block kept in the glance, honest wording for
// upcoming trips and missing Day rows, one shared trip selection,
// the trip zone clock, title redaction behind the traveler's
// setting, and clearing the payload on sign out.

import { describe, expect, it } from 'vitest';
import {
  buildGlance,
  formatISODateLabel,
  glanceClockFor,
  glanceFaceFor,
  glancePayload,
  selectGlanceTrip,
  type GlancePayload,
} from '../src/core/glance';
import type { Day, Item, Trip } from '../src/core/types';
import {
  clearGlance,
  publishGlance,
  readPublishedGlance,
  type GlanceWriter,
} from '../src/services/widget-bridge';
import {
  readGlanceHideTitles,
  setGlanceHideTitles,
} from '../src/ui/glance-settings';

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(k: string): string | null {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.map.set(k, v);
  }
  removeItem(k: string): void {
    this.map.delete(k);
  }
}

function withStorage<T>(fn: () => T): T {
  const storage = new MemoryStorage();
  (globalThis as { localStorage?: unknown }).localStorage = storage;
  try {
    return fn();
  } finally {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  }
}

function trip(id: string, start: string, end: string, title = 'Lisbon'): Trip {
  return {
    id,
    title,
    startDate: start,
    endDate: end,
    destinations: [],
    createdBy: 'test',
    createdAtISO: '2026-01-01T00:00:00.000Z',
  };
}
function day(id: string, tripId: string, date: string): Day {
  return { id, tripId, date, title: '', note: '' };
}
function item(
  id: string,
  dayId: string,
  startMin: number | null,
  title: string,
  kind: Item['kind'] = 'anchor',
  endMin: number | null = startMin === null ? null : startMin + 60,
): Item {
  return {
    id,
    tripId: 't1',
    dayId,
    kind,
    title,
    notes: '',
    startMin,
    endMin,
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
    createdBy: 'test',
    visibility: 'private',
    createdAtISO: '2026-01-01T00:00:00.000Z',
  };
}

const trips = [trip('t1', '2027-05-13', '2027-05-21')];
const days = [day('d1', 't1', '2027-05-15')];
const items = [
  item('i1', 'd1', 540, 'Monastery'),
  item('i2', 'd1', 840, 'Tower'),
];

describe('date gating: a glance is only ever its own day’s face', () => {
  const payload = glancePayload(
    buildGlance(trips, days, items, '2027-05-15', 600),
    '2027-05-15T10:00:00.000Z',
  );

  it('shows on the day it describes', () => {
    expect(glanceFaceFor(payload, '2027-05-15')?.tripTitle).toBe('Lisbon');
  });

  it('falls back to the placeholder the day after, and the day before', () => {
    expect(glanceFaceFor(payload, '2027-05-16')).toBeNull();
    expect(glanceFaceFor(payload, '2027-05-14')).toBeNull();
  });

  it('rejects a null glance, a null payload, and an unknown version', () => {
    expect(glanceFaceFor(glancePayload(null, '2027-05-15T10:00:00.000Z'), '2027-05-15')).toBeNull();
    expect(glanceFaceFor(null, '2027-05-15')).toBeNull();
    const v2 = { ...payload, version: 2 } as unknown as GlancePayload;
    expect(glanceFaceFor(v2, '2027-05-15')).toBeNull();
  });
});

describe('the running block stays in the glance', () => {
  it('names the block in progress as current, the following one as next, and counts both', () => {
    // 10:00 AM: Monastery (9:00 to 10:30 in this fixture's span
    // below) is running, Tower is next.
    const span = [
      item('i1', 'd1', 540, 'Monastery', 'anchor', 630),
      item('i2', 'd1', 840, 'Tower'),
    ];
    const g = buildGlance(trips, days, span, '2027-05-15', 600);
    expect(g?.currentBlock?.title).toBe('Monastery');
    expect(g?.nextBlock?.title).toBe('Tower');
    expect(g?.blocksLeft).toBe(2);
  });

  it('drops the running block once its end has passed', () => {
    const span = [item('i1', 'd1', 540, 'Monastery', 'anchor', 630)];
    const g = buildGlance(trips, days, span, '2027-05-15', 700);
    expect(g?.currentBlock).toBeNull();
    expect(g?.nextBlock).toBeNull();
    expect(g?.blocksLeft).toBe(0);
    expect(g?.statusLine).toBe('Nothing timed left today');
  });

  it('with only a running block, the status line stays empty: the block is the story', () => {
    const span = [item('i1', 'd1', 540, 'Monastery', 'anchor', 630)];
    const g = buildGlance(trips, days, span, '2027-05-15', 600);
    expect(g?.currentBlock?.title).toBe('Monastery');
    expect(g?.statusLine).toBe('');
  });

  it('before the first block, the day is not described as having nothing left', () => {
    // 8:00 AM: Monastery (9:00) has not started, nothing is
    // running, but the day plainly has timed blocks left. The old
    // ternary keyed only on a running block and announced
    // "Nothing timed left today" here.
    const g = buildGlance(trips, days, items, '2027-05-15', 480);
    expect(g?.currentBlock).toBeNull();
    expect(g?.nextBlock?.title).toBe('Monastery');
    expect(g?.blocksLeft).toBe(2);
    expect(g?.statusLine).toBe('');
  });

  it('with a block running and another ahead, the status line stays empty too', () => {
    const span = [
      item('i1', 'd1', 540, 'Monastery', 'anchor', 630),
      item('i2', 'd1', 840, 'Tower'),
    ];
    const g = buildGlance(trips, days, span, '2027-05-15', 600);
    expect(g?.currentBlock?.title).toBe('Monastery');
    expect(g?.nextBlock?.title).toBe('Tower');
    expect(g?.statusLine).toBe('');
  });
});

describe('overlapping trips: the glance names that another trip covers today', () => {
  it('counts the other covering trips on the shown trip glance', () => {
    // Back to back trips sharing the boundary day: the earlier
    // starting trip is the one shown, and the glance says one
    // more trip covers today instead of posing as the only plan.
    const overlapping = [
      trip('t1', '2027-05-13', '2027-05-21'),
      trip('t2', '2027-05-15', '2027-05-25', 'Porto'),
    ];
    const g = buildGlance(overlapping, days, items, '2027-05-15', 600);
    expect(g?.tripId).toBe('t1');
    expect(g?.otherCoveringTrips).toBe(1);
  });

  it('is zero when only the shown trip covers today', () => {
    const g = buildGlance(trips, days, items, '2027-05-15', 600);
    expect(g?.otherCoveringTrips).toBe(0);
    const upcoming = buildGlance(trips, days, items, '2027-05-01', 600);
    expect(upcoming?.otherCoveringTrips).toBe(0);
  });
});

describe('honest wording: upcoming trips and missing Day rows', () => {
  it('an upcoming trip says it has not started, with a display ready start label', () => {
    const g = buildGlance(trips, days, items, '2027-05-01', 600);
    expect(g?.state).toBe('upcoming');
    expect(g?.dayLabel).toBe('Starts May 13, 2027');
    expect(g?.statusLine).toBe('The trip has not started yet');
  });

  it('a covering trip with no Day row for today reports missing data, not an empty day', () => {
    const g = buildGlance(trips, [], [], '2027-05-15', 600);
    expect(g?.state).toBe('missing-day');
    expect(g?.dayLabel).toBe('Day 3 of 9');
    expect(g?.nextBlock).toBeNull();
    expect(g?.statusLine).toBe('Open the app to see today');
  });

  it('a Day row with no timed blocks is a real empty today', () => {
    const g = buildGlance(trips, days, [], '2027-05-15', 600);
    expect(g?.state).toBe('today');
    expect(g?.statusLine).toBe('Nothing timed left today');
  });

  it('formats ISO dates for display from their own fields', () => {
    expect(formatISODateLabel('2027-01-18')).toBe('Jan 18, 2027');
    expect(formatISODateLabel('2026-12-03')).toBe('Dec 3, 2026');
    expect(formatISODateLabel('not-a-date')).toBe('not-a-date');
  });
});

describe('one trip selection, shared by the core and the shell', () => {
  it('selects the covering trip, else the next to start, else nothing', () => {
    expect(selectGlanceTrip(trips, '2027-05-15')).toEqual({ trip: trips[0], covering: true });
    expect(selectGlanceTrip(trips, '2027-05-01')).toEqual({ trip: trips[0], covering: false });
    expect(selectGlanceTrip(trips, '2027-06-01')).toBeNull();
    expect(selectGlanceTrip([], '2027-05-15')).toBeNull();
  });

  it('agrees with the trip buildGlance describes', () => {
    const g = buildGlance(trips, days, items, '2027-05-15', 600);
    expect(g?.tripId).toBe(selectGlanceTrip(trips, '2027-05-15')?.trip.id);
  });
});

describe('the glance clock reads in the trip’s zone', () => {
  it('derives today and the minute from the zone, not the device', () => {
    // 02:30 UTC is 22:30 the previous evening in New York (EDT).
    const clock = glanceClockFor(new Date('2027-05-15T02:30:00.000Z'), 'America/New_York');
    expect(clock.todayISO).toBe('2027-05-14');
    expect(clock.nowMin).toBe(22 * 60 + 30);
  });

  it('falls back to the device frame with no zone or an unknown one', () => {
    const now = new Date('2027-05-15T12:00:00.000Z');
    const device = glanceClockFor(now, null);
    expect(device.nowMin).toBe(now.getHours() * 60 + now.getMinutes());
    expect(glanceClockFor(now, 'Not/AZone')).toEqual(device);
  });
});

describe('title redaction behind the traveler’s setting', () => {
  it('replaces block titles with plain kind labels and keeps the trip title', () => {
    const span = [
      item('i1', 'd1', 540, 'Dentist, 42 Reference Street', 'anchor', 630),
      item('i2', 'd1', 840, 'Flight home, ref ABC123', 'booking'),
    ];
    const g = buildGlance(trips, days, span, '2027-05-15', 600, { hideTitles: true });
    expect(g?.tripTitle).toBe('Lisbon');
    expect(g?.currentBlock?.title).toBe('Stop');
    expect(g?.nextBlock?.title).toBe('Booking');
    expect(JSON.stringify(g)).not.toContain('ABC123');
    expect(JSON.stringify(g)).not.toContain('Reference Street');
  });

  it('shows titles by default', () => {
    const g = buildGlance(trips, days, items, '2027-05-15', 600);
    expect(g?.nextBlock?.title).toBe('Tower');
  });

  it('round trips the setting through device storage, defaulting to hide', () => {
    withStorage(() => {
      expect(readGlanceHideTitles()).toBe(true);
      setGlanceHideTitles(false);
      expect(readGlanceHideTitles()).toBe(false);
      setGlanceHideTitles(true);
      expect(readGlanceHideTitles()).toBe(true);
    });
  });

  it('reports a save the device refused instead of pretending it stuck', () => {
    const real = (globalThis as { localStorage?: Storage }).localStorage;
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
    };
    try {
      expect(setGlanceHideTitles(false)).toBe(false);
      // Nothing stored means the default, which hides titles.
      expect(readGlanceHideTitles()).toBe(true);
    } finally {
      (globalThis as { localStorage?: unknown }).localStorage = real;
    }
  });
});

describe('clearing the payload', () => {
  it('removes the stored payload so nothing is left to read back', async () => {
    const storage = new MemoryStorage();
    (globalThis as { localStorage?: unknown }).localStorage = storage;
    try {
      await publishGlance(
        buildGlance(trips, days, items, '2027-05-15', 600),
        undefined,
        '2027-05-15T10:00:00.000Z',
      );
      expect(readPublishedGlance()?.glance?.tripTitle).toBe('Lisbon');
      await clearGlance();
      expect(readPublishedGlance()).toBeNull();
    } finally {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });

  it('calls the writer’s own clear when it offers one', async () => {
    let cleared = 0;
    const writer: GlanceWriter = {
      write: async () => {},
      clear: async () => {
        cleared++;
      },
    };
    await clearGlance(writer);
    expect(cleared).toBe(1);
  });
});

describe('widget bridge: stored payload validation and writer fallback', () => {
  it('rejects a version 1 object missing its fields', () => {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    if (!store) return;
    store.setItem('improv-itinerary.glance', JSON.stringify({ version: 1 }));
    expect(readPublishedGlance()).toBeNull();
    store.setItem('improv-itinerary.glance', JSON.stringify({ version: 1, generatedAtISO: '2027-05-15T08:00:00Z', glance: null }));
    expect(readPublishedGlance()).not.toBeNull();
    store.removeItem('improv-itinerary.glance');
  });
});
