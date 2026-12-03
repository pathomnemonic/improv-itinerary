import { describe, expect, it } from 'vitest';
import type { Day, Item, Trip } from '../src/core/types';
import { planAlerts } from '../src/core/alerts';
import { evaluateJit } from '../src/core/jit';
import { assessBehindSchedule } from '../src/core/behind-schedule';

// Cutoff regex parity (round 3 slice 2, fix/cutoff-regex-parity).
// behind-schedule.ts already reads booking cutoffs under a three
// form contract (landed by fix/behind-cutoff-parsing): date only,
// local datetime, and absolute instant converted through the day's
// zone, with clock and calendar ranges validated. alerts.ts and
// jit.ts each carried a private prefix regex copy with the two old
// defects: impossible clock times (25:99) read as wall text, and
// absolute instants (Z or numeric offset suffix) read as wall text
// instead of converted. These tests pin the same contract at the
// alerts and jit entry points, and parity with behind-schedule on
// the same inputs. Fictional Lisbon day throughout, in the fixture
// style of tests/behind-schedule.test.ts.

const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2025-05-10', title: 'Lisbon', note: '' };

const trip: Trip = {
  id: 'trip_1',
  title: 'Lisbon trip',
  startDate: '2025-05-10',
  endDate: '2025-05-10',
  destinations: ['Lisbon'],
  createdBy: 'user_1',
  createdAtISO: '2025-05-01T00:00:00.000Z',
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

function trainWithCutoff(atISO: string): Item[] {
  return [
    booking({ id: 'train', title: 'Train to Porto', startMin: 840, endMin: 930, sortOrder: 1 }, [
      { label: 'Boarding closes', atISO },
    ]),
  ];
}

function alertsCutoff(atISO: string, nowMin: number, zone?: string) {
  const alerts = planAlerts({ day, items: trainWithCutoff(atISO), nowMin, zone });
  return alerts.find((a) => a.kind === 'cutoff');
}

function jitTimeCard(atISO: string, nowMin: number) {
  const cards = evaluateJit({
    trip,
    days: [day],
    items: trainWithCutoff(atISO),
    checks: [],
    currentDayId: 'day_1',
    nowMin,
  });
  return cards.find((c) => c.kind === 'time');
}

// Museum 10:00 to 11:00, gallery 12:00 to 1:10 PM, train 2:00 PM.
// At 11:35 AM the museum is 35 minutes overrun, the gallery is
// projected to run until 1:45 PM, and the train is flagged on its
// cutoff when the cutoff reads inside that projection, on its fixed
// start when the cutoff does not read at all.
function behindFixture(atISO: string): Item[] {
  return [
    item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
    item({ id: 'gallery', kind: 'anchor', title: 'Gallery', startMin: 720, endMin: 790, sortOrder: 2 }),
    booking({ id: 'train', title: 'Train to Porto', startMin: 840, endMin: 930, sortOrder: 3 }, [
      { label: 'Boarding closes', atISO },
    ]),
  ];
}

function behindVerdict(atISO: string, zone?: string) {
  const a = assessBehindSchedule({ day, items: behindFixture(atISO), nowMin: 695, zone });
  return a.bookingsAtRisk[0];
}

describe('planAlerts: cutoff forms', () => {
  it('does not read an impossible clock time as a cutoff', () => {
    // 25:99 as raw arithmetic is minute 1599, 99 minutes after
    // 1500; as a clock time it does not exist.
    expect(alertsCutoff('2025-05-10T25:99', 1500)).toBeUndefined();
  });

  it('converts a Z cutoff into the day zone instead of reading its printed wall time', () => {
    // 12:20 PM UTC is 1:20 PM in Lisbon in May (WEST, UTC+1): the
    // cutoff is 80 minutes after noon, not 20.
    const cutoff = alertsCutoff('2025-05-10T12:20:00Z', 720, 'Europe/Lisbon');
    expect(cutoff).toBeDefined();
    expect(cutoff?.why).toContain('in 80 minutes');
    expect(cutoff?.body).toContain('at 1:20 PM');
    expect(cutoff?.body).not.toContain('12:20 PM');
  });

  it('converts an offset cutoff into the day zone', () => {
    // 2:20 PM at +02:00 is 12:20 PM UTC, 1:20 PM in Lisbon. Read
    // as printed wall text it would fall outside the window
    // entirely (140 minutes after noon).
    const cutoff = alertsCutoff('2025-05-10T14:20:00+02:00', 720, 'Europe/Lisbon');
    expect(cutoff).toBeDefined();
    expect(cutoff?.why).toContain('in 80 minutes');
    expect(cutoff?.body).toContain('at 1:20 PM');
  });

  it('ignores an instant that lands on another day in the day zone', () => {
    // May 10, 11:30 PM UTC is May 11, 12:30 AM in Lisbon: not a
    // cutoff of this day at all, however close its printed wall
    // time (minute 1410, 80 minutes after 1330) would sit.
    expect(alertsCutoff('2025-05-10T23:30:00Z', 1330, 'Europe/Lisbon')).toBeUndefined();
  });

  it('still reads a plain local datetime on the day', () => {
    const cutoff = alertsCutoff('2025-05-10T13:20', 720);
    expect(cutoff).toBeDefined();
    expect(cutoff?.why).toContain('in 80 minutes');
    expect(cutoff?.body).toContain('at 1:20 PM');
  });
});

describe('evaluateJit: cutoff forms', () => {
  it('does not read an impossible clock time as a cutoff', () => {
    expect(jitTimeCard('2025-05-10T25:99', 1500)).toBeUndefined();
  });

  it('reads a Z cutoff as the instant it names', () => {
    // The test device frame is UTC, so the instant lands at its
    // printed wall time: 1:20 PM, 80 minutes after noon.
    const card = jitTimeCard('2025-05-10T13:20:00Z', 720);
    expect(card).toBeDefined();
    expect(card?.why).toContain('in 80 minutes');
    expect(card?.body).toContain('at 1:20 PM');
  });

  it('converts an offset cutoff into the day frame instead of reading its printed wall time', () => {
    // 2:20 PM at +02:00 is 12:20 PM UTC, the test device frame:
    // 60 minutes after 11:20 AM. Read as printed wall text it
    // would fall outside the window entirely (180 minutes).
    const card = jitTimeCard('2025-05-10T14:20:00+02:00', 680);
    expect(card).toBeDefined();
    expect(card?.why).toContain('in 60 minutes');
    expect(card?.body).toContain('at 12:20 PM');
    expect(card?.body).not.toContain('at 2:20 PM');
  });

  it('still reads a plain local datetime on the day', () => {
    const card = jitTimeCard('2025-05-10T13:20', 720);
    expect(card).toBeDefined();
    expect(card?.why).toContain('in 80 minutes');
    expect(card?.body).toContain('at 1:20 PM');
  });
});

describe('cutoff parity with behind-schedule on the same inputs', () => {
  it('all three surfaces read a local datetime as the same minute', () => {
    const behind = behindVerdict('2025-05-10T13:20', 'Europe/Lisbon');
    expect(behind?.reason).toBe('cutoff');
    expect(behind?.line).toContain('1:20 PM');
    expect(alertsCutoff('2025-05-10T13:20', 720, 'Europe/Lisbon')?.body).toContain('at 1:20 PM');
    expect(jitTimeCard('2025-05-10T13:20', 720)?.body).toContain('at 1:20 PM');
  });

  it('alerts and behind-schedule convert a Z cutoff into the day zone alike', () => {
    const behind = behindVerdict('2025-05-10T12:20:00Z', 'Europe/Lisbon');
    expect(behind?.reason).toBe('cutoff');
    expect(behind?.line).toContain('1:20 PM');
    const cutoff = alertsCutoff('2025-05-10T12:20:00Z', 720, 'Europe/Lisbon');
    expect(cutoff?.why).toContain('in 80 minutes');
    expect(cutoff?.body).toContain('at 1:20 PM');
  });

  it('alerts and behind-schedule convert an offset cutoff into the day zone alike', () => {
    const behind = behindVerdict('2025-05-10T14:20:00+02:00', 'Europe/Lisbon');
    expect(behind?.reason).toBe('cutoff');
    expect(behind?.line).toContain('1:20 PM');
    const cutoff = alertsCutoff('2025-05-10T14:20:00+02:00', 720, 'Europe/Lisbon');
    expect(cutoff?.why).toContain('in 80 minutes');
    expect(cutoff?.body).toContain('at 1:20 PM');
  });

  it('all three surfaces convert an offset cutoff into the device frame alike when no zone is supplied', () => {
    // 2:20 PM at +02:00 is 12:20 PM UTC, the test device frame.
    const behind = behindVerdict('2025-05-10T14:20:00+02:00');
    expect(behind?.reason).toBe('cutoff');
    expect(behind?.line).toContain('12:20 PM');
    const cutoff = alertsCutoff('2025-05-10T14:20:00+02:00', 680);
    expect(cutoff?.why).toContain('in 60 minutes');
    expect(cutoff?.body).toContain('at 12:20 PM');
    const card = jitTimeCard('2025-05-10T14:20:00+02:00', 680);
    expect(card?.why).toContain('in 60 minutes');
    expect(card?.body).toContain('at 12:20 PM');
  });

  it('all three surfaces refuse an impossible clock time alike', () => {
    // behind-schedule falls back to the fixed start verdict; the
    // alert and the card do not fire on the cutoff at all.
    expect(behindVerdict('2025-05-10T12:99', 'Europe/Lisbon')?.reason).toBe('fixed-start');
    expect(alertsCutoff('2025-05-10T12:99', 720, 'Europe/Lisbon')).toBeUndefined();
    expect(behindVerdict('2025-05-10T25:99')?.reason).toBe('fixed-start');
    expect(alertsCutoff('2025-05-10T25:99', 1500)).toBeUndefined();
    expect(jitTimeCard('2025-05-10T25:99', 1500)).toBeUndefined();
  });

  it('alerts and behind-schedule both ignore an instant landing on another day in the day zone', () => {
    expect(behindVerdict('2025-05-10T23:30:00Z', 'Europe/Lisbon')?.reason).toBe('fixed-start');
    expect(alertsCutoff('2025-05-10T23:30:00Z', 1330, 'Europe/Lisbon')).toBeUndefined();
  });
});
