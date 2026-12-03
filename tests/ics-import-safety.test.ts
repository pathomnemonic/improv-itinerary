import { beforeEach, describe, expect, it } from 'vitest';
import { parseIcs } from '../src/parse/ics';
import { applyCalendarEvents } from '../src/parse/apply-ics';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import type { Trip } from '../src/core/types';

// Slice 19a ICS safety pins: cancelled events are never offered, week
// durations keep their span, quoted TZID values resolve, subcomponent
// (VALARM) properties cannot leak into an event, an unclosed
// subcomponent cannot swallow its event or the rest of the file, and
// a malformed end never stores a negative duration. Round 2 slice 3
// adds: recurring events are read as their first occurrence only,
// and a note says so.

const trip: Trip = {
  id: 'trip_1',
  title: 'Andes and Altiplano',
  startDate: '2027-01-05',
  endDate: '2027-01-20',
  destinations: ['Lima', 'Sucre'],
  createdBy: 'user_1',
  createdAtISO: '2026-11-28T00:00:00Z',
};

function icsFile(body: string, calendarProps = ''): string {
  return (
    'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Test//Test//EN\r\n' +
    calendarProps +
    body +
    'END:VCALENDAR\r\n'
  );
}

describe('cancelled events', () => {
  it('excludes a STATUS:CANCELLED event and notes the omission', () => {
    const { events, notes } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:live-1\r\nSUMMARY:Sunset cruise\r\n' +
          'DTSTART:20270108T173000\r\nDTEND:20270108T190000\r\nEND:VEVENT\r\n' +
          'BEGIN:VEVENT\r\nUID:dead-1\r\nSUMMARY:Cancelled tour\r\nSTATUS:CANCELLED\r\n' +
          'DTSTART:20270109T090000\r\nDTEND:20270109T110000\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events.map((e) => e.uid)).toEqual(['live-1']);
    expect(notes).toContain('Left out 1 cancelled calendar event.');
  });

  it('counts several cancelled events in one note, whatever the value case', () => {
    const { events, notes } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:dead-1\r\nSUMMARY:One\r\nSTATUS:Cancelled\r\n' +
          'DTSTART:20270109T090000\r\nEND:VEVENT\r\n' +
          'BEGIN:VEVENT\r\nUID:dead-2\r\nSUMMARY:Two\r\nSTATUS:CANCELED\r\n' +
          'DTSTART:20270110T090000\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events).toEqual([]);
    expect(notes).toContain('Left out 2 cancelled calendar events.');
  });

  it('still offers events whose status is not a cancellation', () => {
    const { events, notes } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:ok-1\r\nSUMMARY:Confirmed tour\r\nSTATUS:CONFIRMED\r\n' +
          'DTSTART:20270109T090000\r\nDTEND:20270109T110000\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events).toHaveLength(1);
    expect(notes).toEqual([]);
  });
});

describe('recurring events', () => {
  it('notes an RRULE event and offers only its first occurrence', () => {
    const { events, notes } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:weekly-1\r\nSUMMARY:Weekly market tour\r\n' +
          'DTSTART:20270108T090000\r\nDTEND:20270108T110000\r\n' +
          'RRULE:FREQ=WEEKLY;COUNT=4\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events).toHaveLength(1);
    expect(events[0].uid).toBe('weekly-1');
    expect(events[0].dateIso).toBe('2027-01-08');
    expect(notes).toContain(
      '1 recurring calendar event was read as its first occurrence only.',
    );
  });

  it('notes an event carrying extra dates in RDATE', () => {
    const { events, notes } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:extra-1\r\nSUMMARY:Ferry sailing\r\n' +
          'DTSTART:20270108T070000\r\nDTEND:20270108T093000\r\n' +
          'RDATE:20270115T070000\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events).toHaveLength(1);
    expect(notes).toContain(
      '1 recurring calendar event was read as its first occurrence only.',
    );
  });

  it('counts several recurring events in one note', () => {
    const { events, notes } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:weekly-1\r\nSUMMARY:One\r\n' +
          'DTSTART:20270108T090000\r\nRRULE:FREQ=WEEKLY\r\nEND:VEVENT\r\n' +
          'BEGIN:VEVENT\r\nUID:daily-1\r\nSUMMARY:Two\r\n' +
          'DTSTART:20270109T180000\r\nRRULE:FREQ=DAILY;COUNT=3\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events).toHaveLength(2);
    expect(notes).toContain(
      '2 recurring calendar events were read as their first occurrence only.',
    );
  });

  it('adds no recurrence note to a file without recurrence', () => {
    const { events, notes } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:plain-1\r\nSUMMARY:Sunset cruise\r\n' +
          'DTSTART:20270108T173000\r\nDTEND:20270108T190000\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events).toHaveLength(1);
    expect(notes).toEqual([]);
  });

  it('counts a cancelled recurring event as cancelled, not as recurring', () => {
    const { events, notes } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:dead-weekly\r\nSUMMARY:Cancelled series\r\nSTATUS:CANCELLED\r\n' +
          'DTSTART:20270109T090000\r\nRRULE:FREQ=WEEKLY\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events).toEqual([]);
    expect(notes).toContain('Left out 1 cancelled calendar event.');
    expect(notes.join(' ')).not.toContain('recurring');
  });
});

describe('week durations', () => {
  it('keeps a week long all day event at a seven day span', () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:week-1\r\nSUMMARY:Festival week\r\n' +
          'DTSTART;VALUE=DATE:20270106\r\nDURATION:P1W\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events[0].dateIso).toBe('2027-01-06');
    expect(events[0].endDateIso).toBe('2027-01-12');
  });

  it('reads P2W on a timed event as fourteen days of minutes', () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:week-2\r\nSUMMARY:Long rental\r\n' +
          'DTSTART:20270106T090000\r\nDURATION:P2W\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events[0].endMin).toBe(540 + 14 * 1440);
    expect(events[0].endDateIso).toBe('2027-01-20');
  });

  it('reads a combined week and day duration', () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:week-3\r\nSUMMARY:Nine days away\r\n' +
          'DTSTART;VALUE=DATE:20270106\r\nDURATION:P1W2D\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events[0].endDateIso).toBe('2027-01-14');
  });
});

describe('quoted parameter values', () => {
  it('unquotes a quoted TZID so the zone resolves', () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:quote-1\r\nSUMMARY:Call with the office\r\n' +
          'DTSTART;TZID="America/New_York":20270108T090000\r\n' +
          'DTEND;TZID="America/New_York":20270108T100000\r\nEND:VEVENT\r\n',
      ),
    );
    const e = events[0];
    expect(e.timeKind).toBe('zoned');
    expect(e.tzid).toBe('America/New_York');
    // 09:00 in New York in January (EST, UTC-5) is 14:00 UTC. With the
    // quotes left on, the zone lookup failed and this came out null.
    expect(e.startUtcIso).toBe('2027-01-08T14:00:00.000Z');
  });
});

describe('subcomponent containment', () => {
  it("an alarm's description never becomes the event's", () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:alarm-1\r\nSUMMARY:Sunrise hike\r\n' +
          'DTSTART:20270109T053000\r\nDTEND:20270109T080000\r\n' +
          'BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:Wake up!\r\n' +
          'TRIGGER:-PT30M\r\nEND:VALARM\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events).toHaveLength(1);
    expect(events[0].description).toBe('');
  });

  it("keeps the event's own description when an alarm also has one", () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:alarm-2\r\nSUMMARY:Sunrise hike\r\n' +
          'DESCRIPTION:Meet at the trailhead gate\r\n' +
          'DTSTART:20270109T053000\r\nDTEND:20270109T080000\r\n' +
          'BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:Wake up!\r\n' +
          'TRIGGER:-PT30M\r\nEND:VALARM\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events[0].description).toBe('Meet at the trailhead gate');
  });

  it('still reads properties that follow a closed alarm', () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:alarm-3\r\nSUMMARY:Ferry crossing\r\n' +
          'DTSTART:20270109T070000\r\n' +
          'BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:Leave for the pier\r\n' +
          'TRIGGER:-PT1H\r\nEND:VALARM\r\n' +
          'DTEND:20270109T093000\r\nLOCATION:North pier\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events[0].endMin).toBe(570);
    expect(events[0].location).toBe('North pier');
  });

  it('still offers an event whose alarm was never closed', () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:alarm-open-1\r\nSUMMARY:Sunrise hike\r\n' +
          'DESCRIPTION:Meet at the trailhead gate\r\n' +
          'DTSTART:20270109T053000\r\nDTEND:20270109T080000\r\n' +
          'BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:Wake up!\r\n' +
          'TRIGGER:-PT30M\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events).toHaveLength(1);
    expect(events[0].uid).toBe('alarm-open-1');
    expect(events[0].summary).toBe('Sunrise hike');
    // The event's own properties survive; the unclosed alarm's
    // description still cannot leak into the event.
    expect(events[0].description).toBe('Meet at the trailhead gate');
    expect(events[0].startMin).toBe(330);
    expect(events[0].endMin).toBe(480);
  });

  it('parses the event after one with an unclosed alarm intact', () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:alarm-open-2\r\nSUMMARY:Sunrise hike\r\n' +
          'DTSTART:20270109T053000\r\nDTEND:20270109T080000\r\n' +
          'BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:Wake up!\r\n' +
          'TRIGGER:-PT30M\r\nEND:VEVENT\r\n' +
          'BEGIN:VEVENT\r\nUID:after-1\r\nSUMMARY:Ferry crossing\r\n' +
          'DTSTART:20270109T100000\r\nDTEND:20270109T113000\r\n' +
          'LOCATION:North pier\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events.map((e) => e.uid)).toEqual(['alarm-open-2', 'after-1']);
    expect(events[1].summary).toBe('Ferry crossing');
    expect(events[1].startMin).toBe(600);
    expect(events[1].endMin).toBe(690);
    expect(events[1].location).toBe('North pier');
  });
});

describe('malformed ends at apply', () => {
  let repo: Repo;

  beforeEach(async () => {
    const store = new MemoryStore();
    await store.init();
    repo = new Repo(store);
    await repo.saveTrip(trip);
  });

  it('keeps an event whose end is before its start, with no duration', async () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:bad-end-1\r\nSUMMARY:Backwards tour\r\n' +
          'DTSTART:20270109T100000\r\nDTEND:20270109T090000\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events[0].endMin).toBe(540);
    const result = await applyCalendarEvents(repo, trip, events, 'user_1');
    expect(result.items).toHaveLength(1);
    expect(result.items[0].durationMin).toBeNull();
  });

  it('keeps an event whose end equals its start, with no duration', async () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:bad-end-2\r\nSUMMARY:Zero length stop\r\n' +
          'DTSTART:20270109T100000\r\nDTEND:20270109T100000\r\nEND:VEVENT\r\n',
      ),
    );
    const result = await applyCalendarEvents(repo, trip, events, 'user_1');
    expect(result.items).toHaveLength(1);
    expect(result.items[0].durationMin).toBeNull();
  });

  it('still stores a real duration for a well formed event', async () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:good-end-1\r\nSUMMARY:River walk\r\n' +
          'DTSTART:20270109T100000\r\nDTEND:20270109T113000\r\nEND:VEVENT\r\n',
      ),
    );
    const result = await applyCalendarEvents(repo, trip, events, 'user_1');
    expect(result.items[0].durationMin).toBe(90);
  });
});
