import { beforeAll, describe, expect, it } from 'vitest';
import type { Branch, Day, Item } from '../src/core/types';
import { assessBehindSchedule } from '../src/core/behind-schedule';
import { mount } from '../src/ui/behind-schedule-card';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Behind schedule honesty (ideal form round 2, item 2). Fictional
// Lisbon day throughout. The delay is read off the plan alone: an
// item that was due to end, is not marked done, and has no later
// item started yet.

beforeAll(() => {
  installFakeDocument();
});

const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2025-05-10', title: 'Lisbon', note: '' };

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
    createdAtISO: '2025-05-01T00:00:00.000Z',
    ...over,
  };
}

function booking(over: Partial<Item> & Pick<Item, 'id' | 'title'>, cutoffs: { label: string; atISO: string }[] = []): Item {
  return item({
    kind: 'booking',
    booking: { subtype: 'transport', provider: 'CP', reference: 'TEST9', address: '', cutoffs },
    ...over,
  });
}

// Museum 10:00 to 11:00, gallery 12:00 to 1:10 PM, train 2:00 PM.
// At 11:35 AM the museum is 35 minutes overrun, per the plan.
function mainFixture(): Item[] {
  return [
    item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
    item({ id: 'gallery', kind: 'anchor', title: 'Gallery', startMin: 720, endMin: 790, sortOrder: 2 }),
    booking(
      { id: 'train', title: 'Train to Porto', startMin: 840, endMin: 930, sortOrder: 3 },
      [{ label: 'Boarding closes', atISO: '2025-05-10T13:20' }],
    ),
  ];
}

describe('assessBehindSchedule: the delay itself', () => {
  it('states the behind minutes in plain words, read from the overrun item', () => {
    const a = assessBehindSchedule({ day, items: mainFixture(), nowMin: 695 });
    expect(a.behind).toBe(true);
    expect(a.behindMin).toBe(35);
    expect(a.expectedItem).toEqual({
      itemId: 'museum',
      title: 'Museum',
      plannedStartMin: 600,
      plannedEndMin: 660,
    });
    expect(a.summary).toBe(
      'The plan shows a possible overrun of 35 minutes: Museum was due to end at 11:00 AM and is not marked done.',
    );
  });

  it('accepts a now instant and lets nowMin win over it', () => {
    const byInstant = assessBehindSchedule({ day, items: mainFixture(), now: '2025-05-10T11:35:00' });
    expect(byInstant.behindMin).toBe(35);
    const byMin = assessBehindSchedule({
      day,
      items: mainFixture(),
      now: '2025-05-10T09:00:00',
      nowMin: 695,
    });
    expect(byMin.behindMin).toBe(35);
  });

  it('is not behind while an item is still running, per the plan', () => {
    const a = assessBehindSchedule({ day, items: mainFixture(), nowMin: 630 });
    expect(a.behind).toBe(false);
    expect(a.behindMin).toBe(0);
    expect(a.plainLines).toEqual([]);
    expect(a.summary).toBeNull();
  });

  it('is not behind when the overrun item is marked done', () => {
    const items = mainFixture().map((i) => (i.id === 'museum' ? { ...i, status: 'done' as const } : i));
    const a = assessBehindSchedule({ day, items, nowMin: 695 });
    expect(a.behind).toBe(false);
  });

  it('is not behind once the next item has started, even if the last one was never marked done', () => {
    const a = assessBehindSchedule({ day, items: mainFixture(), nowMin: 730 });
    expect(a.behind).toBe(false);
  });

  it('never reads an overrun off a point item with no stated end', () => {
    const items = [
      item({ id: 'meet', kind: 'anchor', title: 'Meet Ana', startMin: 600, endMin: null, sortOrder: 1 }),
      item({ id: 'lunch', kind: 'anchor', title: 'Lunch', startMin: 720, endMin: 780, sortOrder: 2 }),
    ];
    const a = assessBehindSchedule({ day, items, nowMin: 695 });
    expect(a.behind).toBe(false);
  });

  it('gives a point item the one minute it starts, and reads the delay the minute before', () => {
    // Pins the header's stated decision (code pass round 2, slice 2,
    // Claude 20): a point item covers the single minute it starts.
    // The museum overruns from 11:00 AM and a point item begins at
    // 11:35 AM: at 11:34 the delay reads; at 11:35 the plan
    // position is at the point item and no delay reads.
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({ id: 'sunset', kind: 'anchor', title: 'Sunset point', startMin: 695, endMin: null, sortOrder: 2 }),
    ];
    const before = assessBehindSchedule({ day, items, nowMin: 694 });
    expect(before.behind).toBe(true);
    expect(before.behindMin).toBe(34);
    const at = assessBehindSchedule({ day, items, nowMin: 695 });
    expect(at.behind).toBe(false);
  });

  it('is not behind when the now instant falls on the day before the day being assessed', () => {
    // Reviewer case: day 2025-05-10, now 2025-05-09T11:35. The wall
    // clock minutes alone (695) read as a 35 minute overrun of the
    // museum; the date says this day has not started yet.
    const a = assessBehindSchedule({ day, items: mainFixture(), now: '2025-05-09T11:35:00' });
    expect(a.behind).toBe(false);
    expect(a.behindMin).toBe(0);
    expect(a.plainLines).toEqual([]);
    expect(a.summary).toBeNull();
  });

  it('is not behind when the now instant falls after the day (the after trip last day case)', () => {
    // renderToday falls back to the last day after the trip ends;
    // a now instant the day after that last day must not announce
    // a delay on it.
    const a = assessBehindSchedule({ day, items: mainFixture(), now: '2025-05-11T11:35:00' });
    expect(a.behind).toBe(false);
    expect(a.behindMin).toBe(0);
  });

  it('still reads the delay from a Date instant on the day itself', () => {
    const a = assessBehindSchedule({ day, items: mainFixture(), now: new Date(2025, 4, 10, 11, 35) });
    expect(a.behind).toBe(true);
    expect(a.behindMin).toBe(35);
  });

  it('does not mutate its input', () => {
    const items = mainFixture();
    const before = JSON.parse(JSON.stringify(items));
    assessBehindSchedule({ day, items, nowMin: 695 });
    expect(items).toEqual(before);
  });
});

describe('assessBehindSchedule: later bookings', () => {
  it('flags a booking at risk when its cutoff passes during the projected overrun', () => {
    const a = assessBehindSchedule({ day, items: mainFixture(), nowMin: 695 });
    // Gallery shifts to 12:35 to 1:45 PM; boarding closes 1:20 PM.
    expect(a.bookingsFine).toEqual([]);
    expect(a.bookingsAtRisk).toHaveLength(1);
    expect(a.bookingsAtRisk[0]).toMatchObject({ itemId: 'train', reason: 'cutoff' });
    expect(a.bookingsAtRisk[0].line).toContain('Boarding closes');
    expect(a.bookingsAtRisk[0].line).toContain('1:20 PM');
    expect(a.bookingsAtRisk[0].line).toContain('1:45 PM');
    // The booking itself is never moved by the assessment.
    expect(a.bookingsAtRisk[0].startMin).toBe(840);
  });

  it('flags a booking at risk on its fixed start when the leave by minute is already gone', () => {
    const items = mainFixture().map((i) =>
      i.id === 'train' ? { ...i, booking: { ...i.booking!, cutoffs: [] } } : i,
    );
    const a = assessBehindSchedule({ day, items, nowMin: 695 });
    expect(a.bookingsAtRisk).toHaveLength(1);
    expect(a.bookingsAtRisk[0].reason).toBe('fixed-start');
    // The train carries no leave by buffer of its own, so the 30
    // minutes is this module's default: the line must say so rather
    // than state the leave by minute as a fact about the booking.
    expect(a.bookingsAtRisk[0].line).toContain('leave for it by 1:30 PM (allowing a 30 minute buffer)');
    expect(a.bookingsAtRisk[0].line).toContain('1:45 PM');
  });

  it('states the leave by minute unqualified when the buffer is the booking’s own', () => {
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({ id: 'gallery', kind: 'anchor', title: 'Gallery', startMin: 720, endMin: 800, sortOrder: 2 }),
      booking({ id: 'train', title: 'Train to Porto', startMin: 840, endMin: 930, sortOrder: 3, leaveByBufferMin: 10 }),
    ];
    const a = assessBehindSchedule({ day, items, nowMin: 695 });
    // Gallery is projected to run until 1:55 PM; the train's own 10
    // minute buffer puts its leave by at 1:50 PM, before its start.
    expect(a.bookingsAtRisk).toHaveLength(1);
    expect(a.bookingsAtRisk[0].reason).toBe('fixed-start');
    expect(a.bookingsAtRisk[0].line).toContain('leave for it by 1:50 PM');
    expect(a.bookingsAtRisk[0].line).not.toContain('allowing a');
  });

  it('never honors a negative buffer of the booking’s own: the default judges instead', () => {
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({ id: 'gallery', kind: 'anchor', title: 'Gallery', startMin: 720, endMin: 800, sortOrder: 2 }),
      booking({ id: 'train', title: 'Train to Porto', startMin: 840, endMin: 930, sortOrder: 3, leaveByBufferMin: -60 }),
    ];
    const a = assessBehindSchedule({ day, items, nowMin: 695 });
    // Gallery is projected to run until 1:55 PM. A negative buffer
    // would put the leave by at 3:00 PM, after the 2:00 PM start,
    // and read the train as fine with manufactured slack. Instead
    // the invalid buffer is dropped, the default 30 minutes judges
    // (leave by 1:30 PM), and the line names the default.
    expect(a.bookingsFine).toHaveLength(0);
    expect(a.bookingsAtRisk).toHaveLength(1);
    expect(a.bookingsAtRisk[0].reason).toBe('fixed-start');
    expect(a.bookingsAtRisk[0].line).toContain('leave for it by 1:30 PM (allowing a 30 minute buffer)');
  });

  it('never honors a NaN buffer of the booking’s own: the default judges instead', () => {
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({ id: 'gallery', kind: 'anchor', title: 'Gallery', startMin: 720, endMin: 800, sortOrder: 2 }),
      booking({ id: 'train', title: 'Train to Porto', startMin: 840, endMin: 930, sortOrder: 3, leaveByBufferMin: NaN }),
    ];
    const a = assessBehindSchedule({ day, items, nowMin: 695 });
    expect(a.bookingsFine).toHaveLength(0);
    expect(a.bookingsAtRisk).toHaveLength(1);
    expect(a.bookingsAtRisk[0].line).toContain('leave for it by 1:30 PM (allowing a 30 minute buffer)');
  });

  it('never honors a negative caller default: the module default judges instead', () => {
    const items = mainFixture().map((i) =>
      i.id === 'train' ? { ...i, booking: { ...i.booking!, cutoffs: [] } } : i,
    );
    const a = assessBehindSchedule({ day, items, nowMin: 695, defaultLeaveBufferMin: -45 });
    // Gallery is projected to run until 1:45 PM. A negative default
    // would put the leave by at 2:45 PM and read the train as fine;
    // the module's own 30 minute default judges instead.
    expect(a.bookingsFine).toHaveLength(0);
    expect(a.bookingsAtRisk).toHaveLength(1);
    expect(a.bookingsAtRisk[0].reason).toBe('fixed-start');
    expect(a.bookingsAtRisk[0].line).toContain('leave for it by 1:30 PM (allowing a 30 minute buffer)');
  });

  it('still honors a zero buffer of the booking’s own as its own', () => {
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({ id: 'gallery', kind: 'anchor', title: 'Gallery', startMin: 720, endMin: 800, sortOrder: 2 }),
      booking({ id: 'train', title: 'Train to Porto', startMin: 840, endMin: 930, sortOrder: 3, leaveByBufferMin: 0 }),
    ];
    const a = assessBehindSchedule({ day, items, nowMin: 695 });
    // Zero is a valid minute count: the leave by is the start itself
    // (2:00 PM), stated unqualified, and the usable slack is the 5
    // minutes between the gallery's projected end (1:55 PM) and it.
    expect(a.bookingsAtRisk).toHaveLength(0);
    expect(a.bookingsFine).toHaveLength(1);
    expect(a.bookingsFine[0].slackMin).toBe(5);
    expect(a.bookingsFine[0].line).toContain('leave for it by 2:00 PM');
    expect(a.bookingsFine[0].line).not.toContain('allowing a');
  });

  it('labels a date only cutoff at the end of its day, not as 12:00 AM', () => {
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({ id: 'gallery', kind: 'anchor', title: 'Gallery', startMin: 1380, endMin: 1430, sortOrder: 2 }),
      booking({ id: 'train', title: 'Night train', startMin: 1435, endMin: 1495, sortOrder: 3 }, [
        { label: 'Check in closes', atISO: '2025-05-10' },
      ]),
    ];
    const a = assessBehindSchedule({ day, items, nowMin: 695 });
    // The date only cutoff counts as minute 1440, the end of the
    // day; the gallery is projected to run past it.
    expect(a.bookingsAtRisk).toHaveLength(1);
    expect(a.bookingsAtRisk[0].reason).toBe('cutoff');
    expect(a.bookingsAtRisk[0].line).toContain('midnight (end of day)');
    expect(a.bookingsAtRisk[0].line).not.toContain('12:00 AM');
  });

  it('flags a booking at risk when the projected item runs past its fixed start', () => {
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({ id: 'gallery', kind: 'anchor', title: 'Gallery', startMin: 720, endMin: 820, sortOrder: 2 }),
      booking({ id: 'train', title: 'Train to Porto', startMin: 840, endMin: 930, sortOrder: 3 }),
    ];
    const a = assessBehindSchedule({ day, items, nowMin: 695 });
    expect(a.bookingsAtRisk).toHaveLength(1);
    expect(a.bookingsAtRisk[0].reason).toBe('fixed-start');
    expect(a.bookingsAtRisk[0].line).toContain('past its fixed start');
  });

  it('calls a booking fine with its clear minutes when the delay is absorbed', () => {
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({ id: 'gallery', kind: 'anchor', title: 'Gallery', startMin: 720, endMin: 760, sortOrder: 2 }),
      booking({ id: 'train', title: 'Train to Porto', startMin: 850, endMin: 940, sortOrder: 3 }, [
        { label: 'Boarding closes', atISO: '2025-05-10T13:50' },
      ]),
    ];
    const a = assessBehindSchedule({ day, items, nowMin: 695 });
    expect(a.bookingsAtRisk).toEqual([]);
    expect(a.bookingsFine).toHaveLength(1);
    // Slack is the usable clear time: measured to the leave by
    // minute (2:10 PM start minus the default 30 minute buffer is
    // 1:40 PM), not to the start. The gallery is projected to end
    // at 1:15 PM, so 25 usable minutes, 55 before the start itself;
    // the line states both.
    expect(a.bookingsFine[0]).toMatchObject({ itemId: 'train', slackMin: 25 });
    expect(a.bookingsFine[0].line).toContain('still looks fine');
    expect(a.bookingsFine[0].line).toContain('55 minutes clear before it starts');
    expect(a.bookingsFine[0].line).toContain(
      '25 of them before you would have to leave for it by 1:40 PM (allowing a 30 minute buffer)',
    );
  });

  it('never lets the projected end move backwards across a fixed booking', () => {
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 540, endMin: 600, sortOrder: 1 }),
      item({ id: 'gallery', kind: 'anchor', title: 'Gallery', startMin: 630, endMin: 640, sortOrder: 2 }),
      booking({ id: 'shuttle', title: 'Shuttle', startMin: 630, endMin: 645, sortOrder: 3 }),
      booking({ id: 'train', title: 'Train to Porto', startMin: 690, endMin: 720, sortOrder: 4 }),
    ];
    const a = assessBehindSchedule({ day, items, nowMin: 620 });
    expect(a.behind).toBe(true);
    expect(a.behindMin).toBe(20);
    // The gallery (10:30 to 10:40 AM) is projected to run until
    // 11:00 AM, past the shuttle's fixed 10:30 AM start.
    expect(a.bookingsAtRisk.map((b) => b.itemId)).toEqual(['shuttle']);
    expect(a.bookingsAtRisk[0].line).toContain('projected to run until 11:00 AM');
    expect(a.bookingsAtRisk[0].line).toContain('past its fixed start');
    // The train is then judged against 11:00 AM, not against the
    // shuttle's 10:45 AM end: its leave by minute (11:30 AM start
    // minus the default 30 minute buffer) is exactly 11:00 AM, so
    // zero usable minutes remain before it.
    expect(a.bookingsFine.map((b) => b.itemId)).toEqual(['train']);
    expect(a.bookingsFine[0].slackMin).toBe(0);
    expect(a.bookingsFine[0].line).toContain('30 minutes clear before it starts');
    expect(a.bookingsFine[0].line).toContain(
      '0 of them before you would have to leave for it by 11:00 AM (allowing a 30 minute buffer)',
    );
  });

  it('ignores a cutoff dated on another day', () => {
    const items = mainFixture().map((i) =>
      i.id === 'train'
        ? { ...i, booking: { ...i.booking!, cutoffs: [{ label: 'Boarding closes', atISO: '2025-05-11T13:20' }] } }
        : i,
    );
    const a = assessBehindSchedule({ day, items, nowMin: 695 });
    expect(a.bookingsAtRisk.map((b) => b.reason)).toEqual(['fixed-start']);
  });

  it('hides anchors on an unchosen branch option (bookings are never branch hidden, per derive)', () => {
    const branches: Branch[] = [
      {
        id: 'branch_1',
        tripId: 'trip_1',
        dayId: 'day_1',
        label: 'Evening plan',
        scope: 'block',
        options: [
          { id: 'opt_a', label: 'Train home' },
          { id: 'opt_b', label: 'Stay out' },
        ],
        selectedOptionId: 'opt_a',
        createdBy: 'user_1',
      },
    ];
    const items = [
      ...mainFixture(),
      // On the unchosen option: if it leaked into the projection it
      // would sit projected at 1:55 to 2:25 PM, past the train's
      // fixed start, and change the train's verdict below.
      item({
        id: 'rooftop',
        kind: 'anchor',
        title: 'Rooftop',
        startMin: 800,
        endMin: 830,
        sortOrder: 4,
        branchId: 'branch_1',
        branchOptionId: 'opt_b',
      }),
    ];
    const a = assessBehindSchedule({ day, items, branches, nowMin: 695 });
    expect(a.bookingsAtRisk.map((b) => b.itemId)).toEqual(['train']);
    expect(a.bookingsAtRisk[0].reason).toBe('cutoff');
    expect(a.bookingsFine).toEqual([]);
  });
});

describe('assessBehindSchedule: cutoff forms', () => {
  function withCutoff(atISO: string): Item[] {
    return mainFixture().map((i) =>
      i.id === 'train'
        ? { ...i, booking: { ...i.booking!, cutoffs: [{ label: 'Boarding closes', atISO }] } }
        : i,
    );
  }
  // In the main fixture the gallery is projected to run until
  // 1:45 PM and the train's leave by minute is 1:30 PM, so when a
  // cutoff is not read at all the train is still flagged, but on
  // its fixed start rather than on the cutoff.

  it('does not read an impossible clock time as a cutoff', () => {
    // 12:99 as raw arithmetic is minute 819, inside the projected
    // overrun; as a clock time it does not exist.
    const a = assessBehindSchedule({ day, items: withCutoff('2025-05-10T12:99'), nowMin: 695 });
    expect(a.bookingsAtRisk).toHaveLength(1);
    expect(a.bookingsAtRisk[0].reason).toBe('fixed-start');
  });

  it('does not read a cutoff with trailing garbage after the time', () => {
    const a = assessBehindSchedule({ day, items: withCutoff('2025-05-10T13:20 sharp'), nowMin: 695 });
    expect(a.bookingsAtRisk).toHaveLength(1);
    expect(a.bookingsAtRisk[0].reason).toBe('fixed-start');
  });

  it('still reads a local datetime carrying seconds', () => {
    const a = assessBehindSchedule({ day, items: withCutoff('2025-05-10T13:20:30'), nowMin: 695 });
    expect(a.bookingsAtRisk).toHaveLength(1);
    expect(a.bookingsAtRisk[0].reason).toBe('cutoff');
    expect(a.bookingsAtRisk[0].line).toContain('1:20 PM');
  });

  it('converts a Z cutoff into the day zone instead of reading its printed wall time', () => {
    // 12:20 PM UTC is 1:20 PM in Lisbon in May (WEST, UTC+1). The
    // printed wall reading would state the wrong minute in the
    // line even where the verdict happened to agree.
    const a = assessBehindSchedule({
      day,
      items: withCutoff('2025-05-10T12:20:00Z'),
      nowMin: 695,
      zone: 'Europe/Lisbon',
    });
    expect(a.bookingsAtRisk).toHaveLength(1);
    expect(a.bookingsAtRisk[0].reason).toBe('cutoff');
    expect(a.bookingsAtRisk[0].line).toContain('1:20 PM');
    expect(a.bookingsAtRisk[0].line).not.toContain('12:20 PM');
  });

  it('converts an offset cutoff into the day zone', () => {
    // 2:20 PM at +02:00 is 12:20 PM UTC, 1:20 PM in Lisbon. Read
    // as printed wall text it would fall after the projected
    // overrun and the cutoff would be missed entirely.
    const a = assessBehindSchedule({
      day,
      items: withCutoff('2025-05-10T14:20:00+02:00'),
      nowMin: 695,
      zone: 'Europe/Lisbon',
    });
    expect(a.bookingsAtRisk).toHaveLength(1);
    expect(a.bookingsAtRisk[0].reason).toBe('cutoff');
    expect(a.bookingsAtRisk[0].line).toContain('1:20 PM');
  });

  it('reads an instant whose printed date is the day before, when it lands on the day in the day zone', () => {
    // May 9, 11:30 PM UTC is May 10, 12:30 AM in Lisbon.
    const a = assessBehindSchedule({
      day,
      items: withCutoff('2025-05-09T23:30:00Z'),
      nowMin: 695,
      zone: 'Europe/Lisbon',
    });
    expect(a.bookingsAtRisk).toHaveLength(1);
    expect(a.bookingsAtRisk[0].reason).toBe('cutoff');
    expect(a.bookingsAtRisk[0].line).toContain('12:30 AM');
  });

  it('ignores an instant that lands on another day in the day zone', () => {
    // May 10, 11:30 PM UTC is May 11, 12:30 AM in Lisbon: not a
    // cutoff of this day at all.
    const a = assessBehindSchedule({
      day,
      items: withCutoff('2025-05-10T23:30:00Z'),
      nowMin: 695,
      zone: 'Europe/Lisbon',
    });
    expect(a.bookingsAtRisk).toHaveLength(1);
    expect(a.bookingsAtRisk[0].reason).toBe('fixed-start');
  });
});

describe('assessBehindSchedule: bench ideas', () => {
  function benchFixture(): Item[] {
    return [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({ id: 'gallery', kind: 'anchor', title: 'Gallery', startMin: 720, endMin: 760, sortOrder: 2 }),
      booking({ id: 'train', title: 'Train to Porto', startMin: 850, endMin: 940, sortOrder: 3 }),
      item({ id: 'garden', kind: 'bench', title: 'Botanical garden', durationMin: 70, sortOrder: 4 }),
      item({ id: 'cafe', kind: 'bench', title: 'Cafe', durationMin: 30, sortOrder: 5 }),
      item({ id: 'castle', kind: 'bench', title: 'Castle', durationMin: 300, sortOrder: 6 }),
    ];
  }

  it('lists only ideas that fit before the delay and fit no gap after it', () => {
    const a = assessBehindSchedule({ day, items: benchFixture(), nowMin: 695 });
    // Garden (70 min) fit the 90 minute gap before the train; on the
    // projected day the gaps left are 60 and 55 minutes. Cafe still
    // fits. Castle never fit today, so it is not news.
    expect(a.benchNoLongerFit).toEqual([
      {
        itemId: 'garden',
        title: 'Botanical garden',
        effectiveDurationMin: 70,
        durationSource: 'own',
        line: 'Botanical garden (1 hour 10 minutes) no longer fits in the available time today.',
      },
    ]);
    expect(a.plainLines).toContain('Botanical garden (1 hour 10 minutes) no longer fits in the available time today.');
  });

  it('lists nothing when not behind, however tight the day', () => {
    const a = assessBehindSchedule({ day, items: benchFixture(), nowMin: 630 });
    expect(a.benchNoLongerFit).toEqual([]);
  });

  it('words a duration the idea never stated as an assumption, and names its source', () => {
    // The lookout states no duration, so the fit check judges it
    // at one hour. The result carries that the hour was assumed
    // (durationSource 'default', effectiveDurationMin 60) and the
    // line says "assuming", never the hour as the idea's own fact.
    // It fit the 90 minute gap before the train on the plan; on
    // the projected day the gaps left are 40 and 55 minutes.
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({ id: 'gallery', kind: 'anchor', title: 'Gallery', startMin: 700, endMin: 740, sortOrder: 2 }),
      booking({ id: 'train', title: 'Train to Porto', startMin: 830, endMin: 920, sortOrder: 3 }),
      item({ id: 'lookout', kind: 'bench', title: 'Lookout', durationMin: null, sortOrder: 4 }),
    ];
    const a = assessBehindSchedule({ day, items, nowMin: 695 });
    expect(a.behind).toBe(true);
    expect(a.benchNoLongerFit).toEqual([
      {
        itemId: 'lookout',
        title: 'Lookout',
        effectiveDurationMin: 60,
        durationSource: 'default',
        line: 'Lookout (assuming one hour) no longer fits in the available time today.',
      },
    ]);
    expect(a.plainLines).toContain('Lookout (assuming one hour) no longer fits in the available time today.');
  });
});

describe('behind schedule card mount', () => {
  function container(): FakeElement {
    return new FakeElement('div');
  }

  it('renders the summary, the risk, and the reflow tap when behind', () => {
    const host = container();
    let taps = 0;
    const handle = mount(host as unknown as HTMLElement, {
      day,
      items: mainFixture(),
      nowMin: 695,
      onReflow: () => {
        taps += 1;
      },
    });
    expect(host.textContent).toContain('The plan shows a possible overrun of 35 minutes');
    expect(host.textContent).toContain('Train to Porto');
    expect(host.textContent).toContain('At risk');
    const buttons = findAll(host, 'button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0].textContent).toBe('Reflow the rest of today');
    buttons[0].dispatch('click', {});
    expect(taps).toBe(1);
    handle.destroy();
    expect(host.children).toHaveLength(0);
  });

  it('action system: the reflow action carries the primary class', () => {
    const host = container();
    const handle = mount(host as unknown as HTMLElement, {
      day,
      items: mainFixture(),
      nowMin: 695,
      onReflow: () => undefined,
    });
    const buttons = findAll(host, 'button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0].className).toContain('btn-primary');
    expect(buttons[0].className).not.toContain('btn-secondary');
    handle.destroy();
  });

  it('renders nothing when the now instant is on a different date than the day', () => {
    const host = container();
    mount(host as unknown as HTMLElement, {
      day,
      items: mainFixture(),
      now: '2025-05-09T11:35:00',
      onReflow: () => undefined,
    });
    expect(host.children).toHaveLength(0);
    expect(host.textContent).toBe('');
  });

  it('renders nothing when the traveler is not behind', () => {
    const host = container();
    mount(host as unknown as HTMLElement, { day, items: mainFixture(), nowMin: 630, onReflow: () => undefined });
    expect(host.children).toHaveLength(0);
    expect(host.textContent).toBe('');
  });

  it('update re renders: a card appears when the traveler falls behind', () => {
    const host = container();
    const handle = mount(host as unknown as HTMLElement, { day, items: mainFixture(), nowMin: 630 });
    expect(host.children).toHaveLength(0);
    handle.update({ day, items: mainFixture(), nowMin: 695 });
    expect(host.textContent).toContain('The plan shows a possible overrun of 35 minutes');
    handle.destroy();
  });
});

describe('behind schedule: nothing left to reflow', () => {
  // Phase 1 capture defect: at 22:45, the day over and the Next card
  // reading nothing scheduled next, the card still offered "Reflow
  // the rest of today" for a dinner that ended at 22:30.
  const dinnerOnly: Item[] = [
    item({ id: 'dinner', kind: 'booking', title: 'Fado dinner', startMin: 1230, endMin: 1350, sortOrder: 1 }),
  ];

  it('reads behind but not reflowable when the overrun item was the last of the day', () => {
    const a = assessBehindSchedule({ day, items: dinnerOnly, nowMin: 1365 });
    expect(a.behind).toBe(true);
    expect(a.behindMin).toBe(15);
    expect(a.reflowable).toBe(false);
  });

  it('is reflowable while later planned items remain', () => {
    const a = assessBehindSchedule({ day, items: mainFixture(), nowMin: 695 });
    expect(a.behind).toBe(true);
    expect(a.reflowable).toBe(true);
  });

  it('card offers no reflow button and says the day is done', () => {
    const host = new FakeElement('div');
    let taps = 0;
    mount(host as unknown as HTMLElement, {
      day,
      items: dinnerOnly,
      nowMin: 1365,
      onReflow: () => {
        taps += 1;
      },
    });
    expect(findAll(host, 'button')).toHaveLength(0);
    expect(host.textContent).toContain('That was the last thing on today, so the day is done.');
    expect(host.textContent).not.toContain('Reflow the rest of today');
    expect(taps).toBe(0);
  });
});

describe('assessBehindSchedule: zone fallback diagnostic', () => {
  // A supplied place zone the runtime cannot resolve must not pass
  // silently as the place's frame: the minute and the date fall back
  // to the device frame (the values no zone gives), and the result
  // names the failure. The Lisbon day is read at 10:35 UTC, which is
  // 11:35 in Lisbon (WEST): the museum overrun, 35 minutes.
  const BAD_ZONE = 'Not/AZone';
  const instant = new Date(Date.UTC(2025, 4, 10, 10, 35));

  it('names the failed zone and reads the device frame, exactly as no zone does', () => {
    const bad = assessBehindSchedule({ day, items: mainFixture(), now: instant, zone: BAD_ZONE });
    const device = assessBehindSchedule({ day, items: mainFixture(), now: instant });
    expect(bad.zoneFallback).toEqual({ zone: BAD_ZONE, frame: 'device' });
    expect(device.zoneFallback).toBeNull();
    expect(bad.nowMin).toBe(device.nowMin);
    expect(bad.behind).toBe(device.behind);
    expect(bad.behindMin).toBe(device.behindMin);
  });

  it('reports nothing when the supplied zone resolves', () => {
    const a = assessBehindSchedule({ day, items: mainFixture(), now: instant, zone: 'Europe/Lisbon' });
    expect(a.zoneFallback).toBeNull();
    expect(a.nowMin).toBe(695);
    expect(a.behind).toBe(true);
    expect(a.behindMin).toBe(35);
  });

  it('reports nothing when no instant is supplied for the zone to act on', () => {
    const a = assessBehindSchedule({ day, items: mainFixture(), nowMin: 695, zone: BAD_ZONE });
    expect(a.behind).toBe(true);
    expect(a.zoneFallback).toBeNull();
  });

  it('carries the diagnostic on a not behind result the fallback date produced', () => {
    // The instant is days before the assessed day in every device
    // frame, so the date honesty veto settles it: not behind. The
    // veto itself rested on the fallback date reading, so the
    // diagnostic still rides.
    const a = assessBehindSchedule({
      day,
      items: mainFixture(),
      now: new Date(Date.UTC(2025, 4, 1, 10, 35)),
      zone: BAD_ZONE,
    });
    expect(a.behind).toBe(false);
    expect(a.zoneFallback).toEqual({ zone: BAD_ZONE, frame: 'device' });
  });
});
