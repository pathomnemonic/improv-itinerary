// Audit spot fixes 9: the fix on the spot items from the whole tree
// audit settlement for slice 64. Only S64-4 carries pins here. The
// other items' gates live elsewhere, as their settlement names:
// S64-1 (the airport cards' writtenAt field and its render in the
// Essentials airport section footer) is pinned in
// tests/airports.test.ts, which now asserts every card carries
// writtenAt; S64-2 (each check-in link record carrying verifiedAt
// beside its URL, with checkinLinkFor's consumers reading the new
// shape) is pinned in tests/flight-checkin-gen.test.ts, which now
// asserts every record carries the date; S64-3 (the PriceBand
// meaning stated at the type in places.ts) is a comment only, gate
// by read. S64-4 is the fixture correction: SA104's arrivalUtc and
// SA205's departureUtc and arrivalUtc in fixture-part1.ts now agree
// with the items' own startMin, endMin and notes under the real
// zones (Denver UTC-7 on Mar 7, 2027; Panama City and Lima UTC-5),
// where the Panama day's conversions had been made at UTC+8. The
// pins below convert the stored UTC fields back to local wall
// clock minutes in the real zones and compare them with the
// minutes the fixture itself declares; each fails on the pre fix
// tree (negative controls run at settlement). All data fictional.

import { describe, expect, it } from 'vitest';

import { buildPart1Fixture } from '../src/data/fixture-part1';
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

function flight(flightNumber: string): Item {
  const item = buildPart1Fixture().items.find((i) => i.booking?.flightNumber === flightNumber);
  if (!item?.booking) throw new Error('fixture flight missing: ' + flightNumber);
  return item;
}

describe('S64-4: the Panama day fixture flights agree with their own minutes', () => {
  it('SA104 departs Denver at its startMin and arrives Panama City at 5:30 AM on Mar 9', () => {
    const sa104 = flight('SA104');
    const dep = localWall(sa104.booking!.departureUtc!, 'America/Denver');
    expect(dep).toEqual({ date: '2027-03-07', minutes: sa104.startMin });
    const arr = localWall(sa104.booking!.arrivalUtc!, 'America/Panama');
    expect(arr).toEqual({ date: '2027-03-09', minutes: 330 });
  });

  it('SA205 departs Panama City at its startMin and arrives Lima at its endMin', () => {
    const sa205 = flight('SA205');
    const dep = localWall(sa205.booking!.departureUtc!, 'America/Panama');
    expect(dep).toEqual({ date: '2027-03-09', minutes: sa205.startMin });
    const arr = localWall(sa205.booking!.arrivalUtc!, 'America/Lima');
    expect(arr).toEqual({ date: '2027-03-09', minutes: sa205.endMin });
  });
});
