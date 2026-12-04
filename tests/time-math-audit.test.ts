// Regression probes for the time math audit of Nov 30, 2026
// (files/fleet-audit-time-math-2026-11-30.md). One describe per
// finding, each built on the auditor's own triggering case, in the
// probe style of the audit: a concrete input whose correct reading
// is known by hand. Every probe fails on the unfixed code.

import { describe, expect, it } from 'vitest';
import type { BookingDetails, Check, Day, Item, Trip } from '../src/core/types';
import { planAlerts } from '../src/core/alerts';
import { assessBehindSchedule } from '../src/core/behind-schedule';
import { cancellationDecisions, splitChecks } from '../src/core/checks';
import { dayTimesLabel } from '../src/core/derive';
import { inferBufferKind } from '../src/core/leaveby';
import { buildNowView } from '../src/core/now-mode';
import { labelToMinutes, minutesToLabelRelative, parseDateText } from '../src/core/time';
import { filterTonight, type TonightSourcedCandidate } from '../src/core/tonight';
import { flightCutoffLabel } from '../src/ui/expansion';
import { mount as mountJourney } from '../src/ui/journey';
import { buildTripCalendar } from '../src/services/calendar-export';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

function bookingDetails(over: Partial<BookingDetails>): BookingDetails {
  return {
    subtype: 'other',
    provider: '',
    reference: '',
    address: '',
    cutoffs: [],
    ...over,
  };
}

let seq = 0;
function item(over: Partial<Item> & { id: string }): Item {
  seq += 1;
  return {
    tripId: 'trip_1',
    dayId: 'day_1',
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
    sortOrder: seq,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2025-05-01T00:00:00.000Z',
    ...over,
  };
}

describe('finding 1: flight cutoff labels print the stored wall time', () => {
  it('DEL cutoff 07:40 prints 7:40 AM in the origin zone, not a device zone conversion', () => {
    // A generic India domestic case: DEL to MAA carries
    // "At the terminal by" atISO '2027-04-10T07:40:00', 7:40 AM in
    // Delhi. The old code Date.parsed it in the device
    // zone and converted, printing 9:40 PM from Phoenix and 2:40 PM
    // from UTC. The stored wall time is the truth in every zone.
    const booking = bookingDetails({
      subtype: 'flight',
      fromCode: 'DEL',
      fromCity: 'Delhi',
      toCode: 'MAA',
      toCity: 'Chennai',
    });
    expect(
      flightCutoffLabel({ label: 'At the terminal by', atISO: '2027-04-10T07:40:00' }, booking),
    ).toBe('Sat, Apr 10 · 7:40 AM Asia/Kolkata');
  });

  it('a cutoff stored as a true instant (Z) still converts', () => {
    const booking = bookingDetails({
      subtype: 'flight',
      fromCode: 'LHR',
      fromCity: 'London',
      toCode: 'LIS',
      toCity: 'Lisbon',
    });
    expect(
      flightCutoffLabel({ label: 'Check in closes', atISO: '2027-06-11T05:40:00Z' }, booking),
    ).toBe('Fri, Jun 11 · 6:40 AM Europe/London');
  });
});

describe('finding 2: now runs in the day place zone', () => {
  const trip: Trip = {
    id: 'trip_1',
    title: 'Fictional Phoenix trip',
    startDate: '2027-01-09',
    endDate: '2027-01-09',
    destinations: ['Phoenix'],
    createdBy: 'user_1',
    createdAtISO: '2027-01-01T00:00:00Z',
  };
  const phxDay: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-01-09', title: 'Phoenix', note: '' };

  it('buildNowView reads the instant in the supplied zone', () => {
    // 2027-01-10T02:00:00Z is Jan 10 in UTC but Jan 9, 7:00 PM in
    // Phoenix. With the Phoenix zone the view opens on the Jan 9 day
    // at minute 1140; in the device frame it found no Jan 10 day and
    // fell back to rest.
    const dinner = item({ id: 'dinner', title: 'Dinner', startMin: 1200, endMin: 1260 });
    const view = buildNowView({
      trip,
      days: [phxDay],
      items: [dinner],
      now: '2027-01-10T02:00:00Z',
      zone: 'America/Phoenix',
    });
    expect(view.date).toBe('2027-01-09');
    expect(view.nowMin).toBe(1140);
    expect(view.nextAnchor?.item.id).toBe('dinner');
  });

  it('the behind schedule date honesty check runs in the day zone', () => {
    // Same instant: in Phoenix it is still Jan 9, so the instant
    // speaks about the Jan 9 day. The museum ended at 6:00 PM and is
    // not done at 7:00 PM Phoenix time: behind by 60. In the device
    // (UTC) frame the old check read the date as Jan 10, rejected
    // the assessment, and reported not behind.
    const museum = item({ id: 'museum', title: 'Museum', startMin: 1020, endMin: 1080 });
    const assessment = assessBehindSchedule({
      day: phxDay,
      items: [museum],
      now: '2027-01-10T02:00:00Z',
      nowMin: 1140,
      zone: 'America/Phoenix',
    });
    expect(assessment.behind).toBe(true);
    expect(assessment.behindMin).toBe(60);
  });
});

describe('finding 3: scheduled leave by notifications anchor to the day zone', () => {
  const lisbonDay: Day = { id: 'day_1', tripId: 'trip_1', date: '2025-05-10', title: 'Lisbon', note: '' };

  it('the atISO is the UTC instant of the leave by in the day zone', () => {
    // Train at 10:00, default 30 minute buffer: leave by 9:30 AM
    // Lisbon (WEST, UTC+1 in May) is 08:30 UTC. The old code emitted
    // the offsetless '2025-05-10T09:30:00', which the notify service
    // parsed in the device zone.
    const train = item({
      id: 'train',
      kind: 'booking',
      title: 'Train to Porto',
      startMin: 600,
      endMin: 690,
      booking: bookingDetails({ subtype: 'transport' }),
    });
    const alerts = planAlerts({ day: lisbonDay, items: [train], nowMin: 400, zone: 'Europe/Lisbon' });
    const leaveBy = alerts.find((a) => a.kind === 'leaveby');
    expect(leaveBy?.atISO).toBe('2025-05-10T08:30:00.000Z');
  });

  it('a leave by past midnight produces a parseable atISO on the next date', () => {
    // A booking stored at minute 1500 (1:00 AM) with a 30 minute
    // buffer leaves by minute 1470. The old hhMm printed '24:30',
    // an atISO no parser accepts; the alert degraded to firing
    // immediately.
    const late = item({
      id: 'late',
      kind: 'booking',
      title: 'Night arrival',
      startMin: 1500,
      endMin: 1560,
      booking: bookingDetails({ subtype: 'transport' }),
    });
    const alerts = planAlerts({ day: lisbonDay, items: [late], nowMin: 1300 });
    const leaveBy = alerts.find((a) => a.kind === 'leaveby');
    expect(leaveBy?.atISO).toBe('2025-05-11T00:30:00');
    expect(Number.isNaN(Date.parse(leaveBy?.atISO ?? ''))).toBe(false);
  });
});

describe('finding 4: leave by minutes outside the day carry their day', () => {
  it('minutesToLabelRelative names the day relationship', () => {
    expect(minutesToLabelRelative(-90)).toBe('10:30 PM the day before');
    expect(minutesToLabelRelative(-120)).toBe('10:00 PM the day before');
    expect(minutesToLabelRelative(1500)).toBe('1:00 AM the next day');
    expect(minutesToLabelRelative(570)).toBe('9:30 AM');
  });

  it('the red eye leave now alert says the day before', () => {
    // Departure 12:30 AM (minute 30) with the parser usual 120
    // minute all in lead: leave by is 10:30 PM the previous evening.
    // On the flight own day the old label read "Leave by 10:30 PM",
    // that night, 22 hours after the flight.
    const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2025-05-10', title: 'Lisbon', note: '' };
    const flight = item({
      id: 'redeye',
      kind: 'booking',
      title: 'Red eye',
      startMin: 30,
      endMin: 300,
      leaveByBufferMin: 120,
      booking: bookingDetails({ subtype: 'flight' }),
    });
    const alerts = planAlerts({ day, items: [flight], nowMin: 0 });
    const leaveNow = alerts.find((a) => a.kind === 'leaveby');
    expect(leaveNow?.body).toContain('10:30 PM the day before');
  });

  it('the day span label names a next day end', () => {
    const late = item({ id: 'late', title: 'Late show', startMin: 1320, endMin: 1500 });
    expect(dayTimesLabel([late])).toBe('10:00 PM to 1:00 AM the next day');
  });
});

describe('finding 5: check deadlines run on the trip local day', () => {
  it('splitChecks counts a deadline as today in the place zone', () => {
    // 2027-05-11T16:00:00Z is May 12, 1:00 AM in Tokyo. A check
    // deadlined May 12 is due today there; on the UTC calendar the
    // old split still called it tomorrow and hid it.
    const check: Check = {
      id: 'chk_1',
      tripId: 'trip_1',
      dayId: 'day_1',
      itemId: null,
      title: 'Cancel the room, or keep it',
      deadline: '2027-05-12',
      done: false,
      createdBy: 'user_1',
      createdAtISO: '2027-05-01T00:00:00Z',
    };
    const zoned = splitChecks([check], '2027-05-11T16:00:00Z', null, 'Asia/Tokyo');
    expect(zoned.today.map((c) => c.id)).toEqual(['chk_1']);
    const utc = splitChecks([check], '2027-05-11T16:00:00Z', null);
    expect(utc.today).toEqual([]);
  });

  it('cancellationDecisions surface on the place deadline day', () => {
    // Same instant and deadline: the cancel or keep card must be up
    // on the morning of the deadline day in Tokyo, not from 9:00 AM
    // Tokyo time when UTC midnight passes.
    const room = item({
      id: 'room',
      kind: 'booking',
      title: 'Hotel',
      booking: bookingDetails({ subtype: 'hotel' }),
    });
    const check: Check = {
      id: 'chk_2',
      tripId: 'trip_1',
      dayId: 'day_1',
      itemId: 'room',
      title: 'Cancellation deadline: Hotel',
      deadline: '2027-05-12',
      done: false,
      generated: true,
      sourceRef: 'room',
      createdBy: 'user_1',
      createdAtISO: '2027-05-01T00:00:00Z',
    };
    const zoned = cancellationDecisions([check], [room], '2027-05-11T16:00:00Z', 'Asia/Tokyo');
    expect(zoned.map((d) => d.check.id)).toEqual(['chk_2']);
    const utc = cancellationDecisions([check], [room], '2027-05-11T16:00:00Z');
    expect(utc).toEqual([]);
  });
});

describe('finding 6: the journey draws no live state on a fallback day', () => {
  it('isToday false leaves every stop future and the marker at the head', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const day: Day = { id: 'd', tripId: 't', date: '2027-06-01', title: 'Lisbon', note: '' };
    const morning = item({ id: 'm', dayId: 'd', title: 'Morning stop', startMin: 540, endMin: 600 });
    const midday = item({ id: 'n', dayId: 'd', title: 'Midday stop', startMin: 660, endMin: 720 });
    // 10:30 AM on some other day: the old mount drew the morning
    // stop as already spent on this day.
    mountJourney(container as unknown as HTMLElement, {
      day,
      items: [morning, midday],
      nowMin: 630,
      isToday: false,
    });
    const past = findAll(container, 'article').filter((el) =>
      el.className.split(/\s+/).includes('journey__stop--past'),
    );
    expect(past).toEqual([]);
    expect(container.textContent).toContain('Day starts at 9:00 AM');
    expect(container.textContent).not.toContain('You are here');
  });
});

describe('finding 7: domestic flights infer the domestic buffer', () => {
  it('PHX to DEN infers airportDomestic', () => {
    const flight = item({
      id: 'f1',
      kind: 'booking',
      title: 'PHX to DEN',
      booking: bookingDetails({
        subtype: 'flight',
        fromCode: 'PHX',
        fromCity: 'Phoenix',
        toCode: 'DEN',
        toCity: 'Denver',
      }),
    });
    expect(inferBufferKind(flight)).toBe('airportDomestic');
  });

  it('DEL to MAA infers domestic, CDG to JFK stays international', () => {
    const domestic = item({
      id: 'f2',
      kind: 'booking',
      title: 'DEL to MAA',
      booking: bookingDetails({
        subtype: 'flight',
        fromCode: 'DEL',
        fromCity: 'Delhi',
        toCode: 'MAA',
        toCity: 'Chennai',
      }),
    });
    expect(inferBufferKind(domestic)).toBe('airportDomestic');
    const international = item({
      id: 'f3',
      kind: 'booking',
      title: 'CDG to JFK',
      booking: bookingDetails({
        subtype: 'flight',
        fromCode: 'CDG',
        fromCity: 'Paris',
        toCode: 'JFK',
        toCity: 'New York City',
      }),
    });
    expect(inferBufferKind(international)).toBe('airportInternational');
  });
});

describe('finding 8: calendar export names the day zone', () => {
  it('a timed item on a Lisbon day exports with TZID Europe/Lisbon', () => {
    const trip: Trip = {
      id: 'trp_1',
      title: 'Lisbon trip',
      startDate: '2025-06-02',
      endDate: '2025-06-02',
      destinations: ['Lisbon'],
      createdBy: 'usr_a',
      createdAtISO: '2025-05-01T00:00:00Z',
    };
    const day: Day = { id: 'day_2', tripId: 'trp_1', date: '2025-06-02', title: 'Lisbon', note: '' };
    const museum = item({
      id: 'itm_museum',
      tripId: 'trp_1',
      dayId: 'day_2',
      title: 'Museum',
      startMin: 570,
      endMin: 660,
      createdBy: 'usr_a',
      visibility: 'shared',
    });
    const ics = buildTripCalendar(
      { trip, days: [day], items: [museum], branches: [], checks: [] },
      { now: new Date('2025-05-20T12:00:00Z'), viewerId: 'usr_a' },
    );
    expect(ics).toContain('DTSTART;TZID=Europe/Lisbon:20250602T093000');
    expect(ics).toContain('DTEND;TZID=Europe/Lisbon:20250602T110000');
  });
});

describe('finding 9: hand entered times are range checked', () => {
  it('labelToMinutes rejects impossible clock readings', () => {
    expect(labelToMinutes('9:70')).toBeNull();
    expect(labelToMinutes('25:30')).toBeNull();
    expect(labelToMinutes('13:30 PM')).toBeNull();
    expect(labelToMinutes('9:07')).toBe(547);
    expect(labelToMinutes('12:30 AM')).toBe(30);
    expect(labelToMinutes('23:59')).toBe(1439);
  });
});

describe('finding 10: tonight overlap sees across midnight', () => {
  it('a candidate running past midnight clashes with a next date small hours item', () => {
    const days: Day[] = [
      { id: 'day_1', tripId: 'trip_1', date: '2027-03-05', title: 'Lisbon', note: '' },
      { id: 'day_2', tripId: 'trip_1', date: '2027-03-06', title: 'Lisbon', note: '' },
    ];
    const planned = item({
      id: 'after',
      dayId: 'day_2',
      title: 'After hours set',
      startMin: 30,
      endMin: 90,
      booking: bookingDetails({ subtype: 'tour', address: 'Riverside' }),
    });
    const candidate: TonightSourcedCandidate = {
      title: 'Riverside Late Session',
      kind: 'event',
      place: 'Riverside',
      startsAtISO: '2027-03-05T23:00:00',
      endsAtISO: '2027-03-06T01:00:00',
      sourceUrl: 'https://example.test/late',
      sourceName: 'Test Source',
    };
    // The old check required equal date strings, so the candidate
    // survived and was offered at a time the traveler is busy.
    expect(filterTonight([candidate], { days, items: [planned] })).toEqual([]);
  });
});

describe('round 2 item 23: an invalid Roman date does not end the parseDateText search', () => {
  it('invalid Roman then named returns the named date', () => {
    expect(parseDateText('31-II-2027, printed again as April 30, 2027')).toBe('2027-04-30');
    expect(parseDateText('30-II-2025, moved to 5 March 2025')).toBe('2025-03-05');
  });

  it('pin: unreadable first numeric with explicit order returns the second token', () => {
    // Already passing in master before this fix (the numeric matchAll
    // loop); pinned here so the narrowed Roman fix is judged against
    // the bundle's full case list.
    expect(parseDateText('Out 04/31/2027, back 05/01/2027', 'MDY')).toBe('2027-05-01');
  });

  it('negative control: a valid Roman date still returns immediately', () => {
    expect(parseDateText('28-III-2025')).toBe('2025-03-28');
    expect(parseDateText('28-III-2025, also printed as April 30, 2025')).toBe('2025-03-28');
  });

  it('negative control: a string with no date still returns null', () => {
    expect(parseDateText('Boarding at the gate, no date printed')).toBeNull();
  });

  it('negative control: an invalid Roman date with nothing else readable still returns null', () => {
    expect(parseDateText('31-II-2027')).toBeNull();
    expect(parseDateText('31-IV-2027')).toBeNull();
  });
});
