// Audit spot fixes 10: the fix on the spot items from the whole tree
// audit settlement for slice 65. The pins here cover S65-1 (the
// fixture part 3 flight instants) and S65-3 (the Memory Museum
// price). The other items' gates live elsewhere, as their
// settlement names: S65-2 (the transit feeds entry in the privacy
// page's services list) is pinned in tests/privacy-page.test.ts,
// and S65-4 (Argentina's pay entry answering the card question) is
// pinned in tests/money-customs.test.ts. S65-1 is the fixture
// correction: SA540's and SA541's departureUtc and arrivalUtc in
// fixture-part3.ts now agree with the items' own startMin, endMin,
// notes and cutoffs under the real zones (Sucre UTC-4, Quito and
// Guayaquil UTC-5), where SA540's stored pair ran eleven and ten
// and a half hours early and SA541's ten and a half hours early,
// and SA541's 48 hour cutoff, written for an 18:00 Sucre departure
// against startMin's 16:30 Quito one, now opens at 17:30 Sucre
// with the prose items that repeat its check in time moved to
// 5:30 PM to match. The pins convert the stored UTC fields back
// to local wall clock minutes in the real zones and compare them
// with the minutes the fixture itself declares, and read the
// cutoff back as exactly its window before the departure; each
// fails on the pre fix tree (negative controls run at settlement).
// S65-3 is the fixture correction in fixture-part2.ts: both Memory
// Museum items now price the ticket at 60 BOB, a plausible figure
// in the declared major unit convention, and the morning item's
// note states the same figure its verification flag is taken to
// have checked, where both items read 60,000 BOB and the note
// presented that figure as verified. All data fictional.

import { describe, expect, it } from 'vitest';

import { buildPart2Fixture } from '../src/data/fixture-part2';
import { buildPart3Fixture } from '../src/data/fixture-part3';
import type { Item } from '../src/core/types';

/** Local wall clock for a UTC instant in a zone: the ISO date and the minutes into that day. */
function localWall(utcIso: string, zone: string): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(utcIso));
  const get = (t: string): string => parts.find((p) => p.type === t)?.value ?? '';
  return {
    date: get('year') + '-' + get('month') + '-' + get('day'),
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

/** Milliseconds of a naive local ISO time (no offset) read as wall time in a zone. */
function localMs(zone: string, isoLocal: string): number {
  const naive = Date.parse(isoLocal + 'Z');
  let ms = naive;
  for (let k = 0; k < 3; k++) {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(ms));
    const get = (t: string): number => Number(parts.find((p) => p.type === t)?.value ?? '0');
    const wallAsUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
    ms = naive - (wallAsUtc - ms);
  }
  return ms;
}

function flight(flightNumber: string): Item {
  const item = buildPart3Fixture().items.find((i) => i.booking?.flightNumber === flightNumber);
  if (!item?.booking) throw new Error('fixture flight missing: ' + flightNumber);
  return item;
}

describe('S65-1: the part 3 fixture flights agree with their own minutes', () => {
  it('SA540 departs Sucre at its startMin and arrives Quito at its endMin', () => {
    const sa540 = flight('SA540');
    const dep = localWall(sa540.booking!.departureUtc!, 'America/La_Paz');
    expect(dep).toEqual({ date: '2027-03-27', minutes: sa540.startMin });
    const arr = localWall(sa540.booking!.arrivalUtc!, 'America/Guayaquil');
    expect(arr).toEqual({ date: '2027-03-27', minutes: sa540.endMin });
  });

  it('SA541 departs Quito at its startMin and arrives Guayaquil at its endMin', () => {
    const sa541 = flight('SA541');
    const dep = localWall(sa541.booking!.departureUtc!, 'America/Guayaquil');
    expect(dep).toEqual({ date: '2027-03-27', minutes: sa541.startMin });
    const arr = localWall(sa541.booking!.arrivalUtc!, 'America/Guayaquil');
    expect(arr).toEqual({ date: '2027-03-27', minutes: sa541.endMin });
  });

  it('the check in cutoffs open exactly their windows before the departures, read in Sucre time', () => {
    const sa540 = flight('SA540');
    const opens540 = localMs('America/La_Paz', sa540.booking!.cutoffs[0].atISO);
    expect(Date.parse(sa540.booking!.departureUtc!) - opens540).toBe(24 * 3600 * 1000);
    const sa541 = flight('SA541');
    const opens541 = localMs('America/La_Paz', sa541.booking!.cutoffs[0].atISO);
    expect(Date.parse(sa541.booking!.departureUtc!) - opens541).toBe(48 * 3600 * 1000);
  });

  it('the SA541 check in prose runs at 5:30 PM, the moved opening', () => {
    const { items, checks } = buildPart3Fixture();
    const opens = items.find((i) => i.title === 'SA541 web check in, 48 hour domestic window opens');
    expect(opens).toBeDefined();
    expect(opens!.startMin).toBe(1050);
    expect(opens!.notes).toContain('At 5:30 PM, just before the 6:00 PM dinner');
    const passes = items.find((i) => i.title === 'Boarding passes: SA540 check in, SA541 re verified');
    expect(passes).toBeDefined();
    expect(passes!.notes).toContain('SA541 was checked in at 5:30 PM on Mar 25');
    expect(passes!.notes).toContain('The 5:30 PM SA541 items on each branch');
    const flag = checks.find((c) => c.id === 'check-flag9-6e109-checkin');
    expect(flag).toBeDefined();
    expect(flag!.title).toContain('SA541 web check in at 5:30 PM Sucre time');
  });
});

describe('S65-3: the Memory Museum ticket is a plausible figure, stated the same in the note', () => {
  it('both museum items price the ticket at 60 BOB and the morning note states 60 BOB', () => {
    const museum = buildPart2Fixture().items.filter(
      (i) => i.title.startsWith('Memory Museum') && i.costCurrency === 'BOB',
    );
    expect(museum.length).toBe(2);
    for (const item of museum) expect(item.costAmount).toBe(60);
    const morning = museum.find((i) => i.title === 'Memory Museum');
    expect(morning).toBeDefined();
    expect(morning!.notes).toContain('adult ticket 60 BOB since Oct 1, 2026');
    expect(morning!.notes).not.toContain('60,000');
  });
});
