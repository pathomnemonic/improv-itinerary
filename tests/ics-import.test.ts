import { beforeEach, describe, expect, it } from 'vitest';
import { parseIcs, distinctUids } from '../src/parse/ics';
import { applyCalendarEvents } from '../src/parse/apply-ics';
import { parseShareTargetParams, sharedText } from '../src/parse/share-target';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import type { Trip } from '../src/core/types';

// Import routes: the .ics parser, the review queue discipline (parsing
// offers, only an accept writes), and the share target receive parsing.

const trip: Trip = {
  id: 'trip_1',
  title: 'Southeast Asia',
  startDate: '2027-01-05',
  endDate: '2027-01-20',
  destinations: ['Bangkok', 'Hanoi'],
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

describe('ics parsing: timed events', () => {
  it('reads a zoned event as written and computes its UTC instant', () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:zoned-1\r\nSUMMARY:Sunset cruise\r\n' +
          'DTSTART;TZID=Asia/Bangkok:20270108T173000\r\n' +
          'DTEND;TZID=Asia/Bangkok:20270108T190000\r\n' +
          'LOCATION:Chao Phraya pier\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events).toHaveLength(1);
    const e = events[0];
    expect(e.timeKind).toBe('zoned');
    expect(e.tzid).toBe('Asia/Bangkok');
    expect(e.dateIso).toBe('2027-01-08');
    expect(e.startMin).toBe(17 * 60 + 30);
    expect(e.endMin).toBe(19 * 60);
    // 17:30 in Bangkok (UTC+7) is 10:30 UTC.
    expect(e.startUtcIso).toBe('2027-01-08T10:30:00.000Z');
    expect(e.location).toBe('Chao Phraya pier');
    expect(e.timeNote).toBe('');
  });

  it('reads a floating event exactly as written and says so', () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:float-1\r\nSUMMARY:Cooking class\r\n' +
          'DTSTART:20270111T100000\r\nDTEND:20270111T130000\r\nEND:VEVENT\r\n',
      ),
    );
    const e = events[0];
    expect(e.timeKind).toBe('floating');
    expect(e.dateIso).toBe('2027-01-11');
    expect(e.startMin).toBe(600);
    expect(e.endMin).toBe(780);
    expect(e.startUtcIso).toBeNull();
    expect(e.timeNote).toContain('taken exactly as written');
  });

  it('converts a UTC event into the calendar zone, across midnight', () => {
    const { events, calendarZone } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:utc-1\r\nSUMMARY:Interview call\r\n' +
          'DTSTART:20270115T200000Z\r\nDTEND:20270115T213000Z\r\nEND:VEVENT\r\n',
        'X-WR-TIMEZONE:Asia/Bangkok\r\n',
      ),
    );
    expect(calendarZone).toBe('Asia/Bangkok');
    const e = events[0];
    expect(e.timeKind).toBe('utc');
    // 20:00 UTC is 03:00 the next day in Bangkok (UTC+7).
    expect(e.dateIso).toBe('2027-01-16');
    expect(e.startMin).toBe(180);
    expect(e.endMin).toBe(270);
    expect(e.startUtcIso).toBe('2027-01-15T20:00:00.000Z');
    expect(e.timeNote).toContain('converted to Asia/Bangkok');
  });

  it('keeps a UTC event in the UTC frame when no zone is named anywhere', () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:utc-2\r\nSUMMARY:Call home\r\n' +
          'DTSTART:20270110T140000Z\r\nDTEND:20270110T143000Z\r\nEND:VEVENT\r\n',
      ),
    );
    const e = events[0];
    expect(e.timeKind).toBe('utc');
    expect(e.tzid).toBeNull();
    expect(e.dateIso).toBe('2027-01-10');
    expect(e.startMin).toBe(840);
    expect(e.endMin).toBe(870);
    expect(e.timeNote).toContain('shown in UTC');
  });

  it('notes an unrecognized TZID instead of failing silently', () => {
    const { events, notes } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:badzone-1\r\nSUMMARY:Museum visit\r\n' +
          'DTSTART;TZID=Custom/Zone:20270108T090000\r\n' +
          'DTEND;TZID=Custom/Zone:20270108T100000\r\nEND:VEVENT\r\n' +
          'BEGIN:VEVENT\r\nUID:badzone-2\r\nSUMMARY:Market\r\n' +
          'DTSTART;TZID=Custom/Zone:20270108T120000\r\n' +
          'DTEND;TZID=Custom/Zone:20270108T130000\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events).toHaveLength(2);
    const e = events[0];
    expect(e.timeKind).toBe('zoned');
    expect(e.tzid).toBe('Custom/Zone');
    // Placement is the printed wall time either way; only the
    // reference instant is lost.
    expect(e.dateIso).toBe('2027-01-08');
    expect(e.startMin).toBe(540);
    expect(e.endMin).toBe(600);
    expect(e.startUtcIso).toBeNull();
    // One note names the zone, however many events use it.
    const zoneNotes = notes.filter((n) => n.includes('Custom/Zone'));
    expect(zoneNotes).toHaveLength(1);
    expect(zoneNotes[0]).toContain('not one this app recognizes');
    expect(zoneNotes[0]).toContain('shown at the times written in the file');
  });

  it('names an unrecognized calendar zone instead of claiming none was named', () => {
    const { events, notes } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:utc-3\r\nSUMMARY:Call home\r\n' +
          'DTSTART:20270110T140000Z\r\nDTEND:20270110T143000Z\r\nEND:VEVENT\r\n',
        'X-WR-TIMEZONE:Custom/Zone\r\n',
      ),
    );
    const e = events[0];
    expect(e.timeKind).toBe('utc');
    expect(e.tzid).toBeNull();
    expect(e.dateIso).toBe('2027-01-10');
    expect(e.startMin).toBe(840);
    expect(e.endMin).toBe(870);
    expect(e.timeNote).toContain('shown in UTC');
    expect(e.timeNote).toContain('Custom/Zone');
    expect(e.timeNote).not.toContain('did not name a time zone');
    const zoneNotes = notes.filter((n) => n.includes('Custom/Zone'));
    expect(zoneNotes).toHaveLength(1);
    expect(zoneNotes[0]).toContain('times given in UTC are shown in UTC');
  });

  it('names an unrecognized caller supplied zone the same way', () => {
    const { events, notes } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:utc-4\r\nSUMMARY:Call home\r\n' +
          'DTSTART:20270110T140000Z\r\nDTEND:20270110T143000Z\r\nEND:VEVENT\r\n',
      ),
      { zone: 'Custom/Zone' },
    );
    const e = events[0];
    expect(e.timeKind).toBe('utc');
    expect(e.tzid).toBeNull();
    expect(e.startMin).toBe(840);
    expect(e.timeNote).toContain('Custom/Zone');
    expect(e.timeNote).not.toContain('did not name a time zone');
    expect(notes.some((n) => n.includes('Custom/Zone'))).toBe(true);
  });

  it('keeps the recognized zone paths free of zone notes', () => {
    const zoned = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:zoned-2\r\nSUMMARY:Sunset cruise\r\n' +
          'DTSTART;TZID=Asia/Bangkok:20270108T173000\r\n' +
          'DTEND;TZID=Asia/Bangkok:20270108T190000\r\nEND:VEVENT\r\n',
      ),
    );
    expect(zoned.notes).toHaveLength(0);
    expect(zoned.events[0].timeNote).toBe('');

    const framed = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:utc-5\r\nSUMMARY:Interview call\r\n' +
          'DTSTART:20270115T200000Z\r\nDTEND:20270115T213000Z\r\nEND:VEVENT\r\n',
        'X-WR-TIMEZONE:Asia/Bangkok\r\n',
      ),
    );
    expect(framed.notes).toHaveLength(0);
    expect(framed.events[0].timeNote).toContain('converted to Asia/Bangkok');

    const unnamed = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:utc-6\r\nSUMMARY:Call home\r\n' +
          'DTSTART:20270110T140000Z\r\nDTEND:20270110T143000Z\r\nEND:VEVENT\r\n',
      ),
    );
    expect(unnamed.notes).toHaveLength(0);
    expect(unnamed.events[0].timeNote).toBe(
      'Times are shown in UTC: the calendar did not name a time zone.',
    );
  });

  it('lets an event run past midnight with endMin beyond 1440', () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:late-1\r\nSUMMARY:Night train\r\n' +
          'DTSTART;TZID=Asia/Bangkok:20270112T220000\r\n' +
          'DTEND;TZID=Asia/Bangkok:20270113T013000\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events[0].startMin).toBe(1320);
    expect(events[0].endMin).toBe(1440 + 90);
    expect(events[0].endDateIso).toBe('2027-01-13');
  });

  it('uses DURATION when DTEND is absent', () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:dur-1\r\nSUMMARY:Massage\r\n' +
          'DTSTART:20270109T150000\r\nDURATION:PT90M\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events[0].endMin).toBe(900 + 90);
  });

  it('converts a UTC end on a zoned start through the instants, not printed arithmetic', () => {
    const { events, notes } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:mix-1\r\nSUMMARY:Video call\r\n' +
          'DTSTART;TZID=America/New_York:20270108T100000\r\n' +
          'DTEND:20270108T160000Z\r\nEND:VEVENT\r\n',
      ),
    );
    const e = events[0];
    expect(e.timeKind).toBe('zoned');
    expect(e.startMin).toBe(600);
    // 10:00 in New York (UTC-5) is 15:00 UTC; a 16:00 UTC end is
    // 11:00 in New York, one hour later, not the six hours the
    // printed numbers alone would suggest.
    expect(e.endMin).toBe(660);
    expect(e.endDateIso).toBe('2027-01-08');
    expect(notes).toEqual([]);
  });

  it('converts an end zoned in a different zone than the start', () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:mix-2\r\nSUMMARY:Sunset cruise\r\n' +
          'DTSTART;TZID=Asia/Bangkok:20270108T173000\r\n' +
          'DTEND;TZID=Asia/Singapore:20270108T190000\r\nEND:VEVENT\r\n',
      ),
    );
    const e = events[0];
    expect(e.startMin).toBe(17 * 60 + 30);
    // 19:00 in Singapore (UTC+8) is 18:00 in Bangkok (UTC+7).
    expect(e.endMin).toBe(18 * 60);
    expect(e.endDateIso).toBe('2027-01-08');
  });

  it('leaves a zoned end on a floating start unread and notes it', () => {
    const { events, notes } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:mix-3\r\nSUMMARY:Cooking class\r\n' +
          'DTSTART:20270111T100000\r\n' +
          'DTEND;TZID=Asia/Bangkok:20270111T130000\r\nEND:VEVENT\r\n',
      ),
    );
    const e = events[0];
    expect(e.timeKind).toBe('floating');
    expect(e.startMin).toBe(600);
    // A floating start names no instant, so the zoned end cannot be
    // converted into its frame; the end is left unread, not guessed.
    expect(e.endMin).toBeNull();
    expect(e.endDateIso).toBe('2027-01-11');
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain('different time frame');
    expect(notes[0]).toContain('Cooking class');
  });

  it('leaves a floating end on a zoned start unread and notes it', () => {
    const { events, notes } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:mix-4\r\nSUMMARY:Harbor tour\r\n' +
          'DTSTART;TZID=Asia/Bangkok:20270108T090000\r\n' +
          'DTEND:20270108T110000\r\nEND:VEVENT\r\n',
      ),
    );
    const e = events[0];
    expect(e.startMin).toBe(540);
    expect(e.endMin).toBeNull();
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain('different time frame');
  });

  it('falls back to DURATION when a mixed frame end is left unread', () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:mix-5\r\nSUMMARY:Cooking class\r\n' +
          'DTSTART:20270111T100000\r\n' +
          'DTEND;TZID=Asia/Bangkok:20270111T130000\r\n' +
          'DURATION:PT2H\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events[0].endMin).toBe(600 + 120);
  });

  it('reads a same zone end exactly as before', () => {
    const { events, notes } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:mix-6\r\nSUMMARY:Night train\r\n' +
          'DTSTART;TZID=Asia/Bangkok:20270112T220000\r\n' +
          'DTEND;TZID=Asia/Bangkok:20270113T013000\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events[0].endMin).toBe(1440 + 90);
    expect(events[0].endDateIso).toBe('2027-01-13');
    expect(notes).toEqual([]);
  });

  it('unfolds folded lines and unescapes text', () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:fold-1\r\nSUMMARY:Dinner at the riverside\\, with \r\n' +
          ' friends\r\nDTSTART:20270109T190000\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events[0].summary).toBe('Dinner at the riverside, with friends');
  });

  it('keeps an escaped backslash followed by n as backslash plus n', () => {
    // The file holds backslash, backslash, n: an escaped backslash and
    // then the letter n. It must never become a newline.
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:esc-1\r\nSUMMARY:Meet at C:\\\\new folder\r\n' +
          'DTSTART:20270109T190000\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events[0].summary).toBe('Meet at C:\\new folder');
  });

  it('decodes the real escapes in one pass', () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:esc-2\r\nSUMMARY:Tour\r\n' +
          'DESCRIPTION:Line one\\nLine two\\, with comma\\; and semi\\\\ end\r\n' +
          'DTSTART:20270109T190000\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events[0].description).toBe('Line one\nLine two, with comma; and semi\\ end');
  });

  it('decodes an uppercase \\N as a newline and leaves unknown escapes as written', () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:esc-3\r\nSUMMARY:First\\NSecond\\tTabbed\r\n' +
          'DTSTART:20270109T190000\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events[0].summary).toBe('First\nSecond\\tTabbed');
  });
});

describe('ics parsing: all day events', () => {
  it('reads a single all day event', () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:day-1\r\nSUMMARY:Angkor pass day\r\n' +
          'DTSTART;VALUE=DATE:20270106\r\nDTEND;VALUE=DATE:20270107\r\nEND:VEVENT\r\n',
      ),
    );
    const e = events[0];
    expect(e.timeKind).toBe('date');
    expect(e.dateIso).toBe('2027-01-06');
    expect(e.endDateIso).toBe('2027-01-06');
    expect(e.startMin).toBeNull();
    expect(e.endMin).toBeNull();
  });

  it('treats DTEND as exclusive for a multi day event', () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:day-2\r\nSUMMARY:Ha Long Bay cruise\r\n' +
          'DTSTART;VALUE=DATE:20270113\r\nDTEND;VALUE=DATE:20270115\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events[0].dateIso).toBe('2027-01-13');
    expect(events[0].endDateIso).toBe('2027-01-14');
  });

  it('skips an event with no start and notes it', () => {
    const { events, notes } = parseIcs(
      icsFile('BEGIN:VEVENT\r\nUID:bad-1\r\nSUMMARY:Broken\r\nEND:VEVENT\r\n'),
    );
    expect(events).toHaveLength(0);
    expect(notes).toHaveLength(1);
  });
});

describe('ics parsing: malformed ends', () => {
  it('notes an unreadable DTEND and still offers the event', () => {
    const { events, notes } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:badend-1\r\nSUMMARY:Museum visit\r\n' +
          'DTSTART:20270111T100000\r\nDTEND:not-a-time\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events).toHaveLength(1);
    expect(events[0].startMin).toBe(600);
    expect(events[0].endMin).toBeNull();
    expect(notes).toEqual([
      'The end time written for "Museum visit" could not be read.',
    ]);
  });

  it('notes an unreadable DTEND even when DURATION supplies the end', () => {
    const { events, notes } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:badend-2\r\nSUMMARY:Guided walk\r\n' +
          'DTSTART:20270111T100000\r\nDTEND:garbage\r\nDURATION:PT45M\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events).toHaveLength(1);
    expect(events[0].endMin).toBe(600 + 45);
    expect(notes).toEqual([
      'The end time written for "Guided walk" could not be read.',
    ]);
  });

  it('notes a timed end before its start and still offers the event', () => {
    const { events, notes } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:badend-3\r\nSUMMARY:Cooking class\r\n' +
          'DTSTART:20270111T130000\r\nDTEND:20270111T100000\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events).toHaveLength(1);
    expect(events[0].startMin).toBe(780);
    expect(events[0].endMin).toBe(600);
    expect(notes).toEqual([
      'The end time of "Cooking class" is before its start, so its length is unknown.',
    ]);
  });

  it('notes an all day end date before its start date', () => {
    const { events, notes } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:badend-4\r\nSUMMARY:Festival\r\n' +
          'DTSTART;VALUE=DATE:20270110\r\nDTEND;VALUE=DATE:20270108\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events).toHaveLength(1);
    expect(events[0].dateIso).toBe('2027-01-10');
    expect(events[0].endDateIso).toBe('2027-01-10');
    expect(notes).toEqual([
      'The end time of "Festival" is before its start, so its length is unknown.',
    ]);
  });

  it('gives well formed ends no note', () => {
    const { events, notes } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:ok-1\r\nSUMMARY:Sunset cruise\r\n' +
          'DTSTART;TZID=Asia/Bangkok:20270108T173000\r\n' +
          'DTEND;TZID=Asia/Bangkok:20270108T190000\r\nEND:VEVENT\r\n' +
          'BEGIN:VEVENT\r\nUID:ok-2\r\nSUMMARY:Night train\r\n' +
          'DTSTART;TZID=Asia/Bangkok:20270112T220000\r\n' +
          'DTEND;TZID=Asia/Bangkok:20270113T013000\r\nEND:VEVENT\r\n' +
          'BEGIN:VEVENT\r\nUID:ok-3\r\nSUMMARY:Ha Long Bay cruise\r\n' +
          'DTSTART;VALUE=DATE:20270113\r\nDTEND;VALUE=DATE:20270115\r\nEND:VEVENT\r\n' +
          'BEGIN:VEVENT\r\nUID:ok-4\r\nSUMMARY:Point in time\r\n' +
          'DTSTART:20270111T100000\r\nDTEND:20270111T100000\r\nEND:VEVENT\r\n' +
          'BEGIN:VEVENT\r\nUID:ok-5\r\nSUMMARY:No end written\r\n' +
          'DTSTART:20270111T120000\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events).toHaveLength(5);
    expect(notes).toEqual([]);
  });
});

describe('the review queue discipline', () => {
  let repo: Repo;

  beforeEach(async () => {
    const store = new MemoryStore();
    await store.init();
    repo = new Repo(store);
    await repo.saveTrip(trip);
  });

  const file = icsFile(
    'BEGIN:VEVENT\r\nUID:q-1\r\nSUMMARY:Sunset cruise\r\n' +
      'DTSTART;TZID=Asia/Bangkok:20270108T173000\r\n' +
      'DTEND;TZID=Asia/Bangkok:20270108T190000\r\nEND:VEVENT\r\n' +
      'BEGIN:VEVENT\r\nUID:q-2\r\nSUMMARY:Angkor pass day\r\n' +
      'DTSTART;VALUE=DATE:20270106\r\nDTEND;VALUE=DATE:20270107\r\nEND:VEVENT\r\n',
  );

  it('parsing offers events and writes nothing', async () => {
    const { events } = parseIcs(file);
    expect(events).toHaveLength(2);
    expect(await repo.listTripItems(trip.id)).toEqual([]);
    expect(await repo.listDays(trip.id)).toEqual([]);
  });

  it('accepting a timed event creates an anchor on its day', async () => {
    const { events } = parseIcs(file);
    const timed = events.find((e) => e.uid === 'q-1')!;
    const result = await applyCalendarEvents(repo, trip, [timed], 'user_1');
    expect(result.items).toHaveLength(1);
    const item = result.items[0];
    expect(item.kind).toBe('anchor');
    expect(item.title).toBe('Sunset cruise');
    expect(item.startMin).toBe(1050);
    expect(item.endMin).toBe(1140);
    expect(item.durationMin).toBe(90);
    const days = await repo.listDays(trip.id);
    expect(days.map((d) => d.date)).toEqual(['2027-01-08']);
    expect(item.dayId).toBe(days[0].id);
    const logged = await repo.listEvents(trip.id);
    expect(logged.some((ev) => ev.itemId === item.id && ev.type === 'created')).toBe(true);
  });

  it('accepting an all day event creates a bench item on its day', async () => {
    const { events } = parseIcs(file);
    const allDay = events.find((e) => e.uid === 'q-2')!;
    const result = await applyCalendarEvents(repo, trip, [allDay], 'user_1');
    expect(result.items).toHaveLength(1);
    expect(result.items[0].kind).toBe('bench');
    expect(result.items[0].startMin).toBeNull();
    const days = await repo.listDays(trip.id);
    expect(days.map((d) => d.date)).toEqual(['2027-01-06']);
  });

  it('accepting the same event twice adds it once', async () => {
    const { events } = parseIcs(file);
    const timed = events.find((e) => e.uid === 'q-1')!;
    await applyCalendarEvents(repo, trip, [timed], 'user_1');
    const second = await applyCalendarEvents(repo, trip, [timed], 'user_1');
    expect(second.items).toEqual([]);
    expect(second.skippedDuplicates).toEqual([timed]);
    expect(await repo.listTripItems(trip.id)).toHaveLength(1);
  });

  it('a stay booking with the same title and day does not suppress an all day event', async () => {
    const { events } = parseIcs(file);
    const allDay = events.find((e) => e.uid === 'q-2')!;
    // A confirmation booking for a stay whose property name matches the
    // calendar event's summary, on the same day, with no clock start:
    // the booking's shape is exactly the all day event's shape, but the
    // two import paths keep separate duplicate books.
    await repo.saveDay({ id: 'day_stay', tripId: trip.id, date: '2027-01-06', title: '', note: '' });
    await repo.saveItem({
      id: 'item_stay',
      tripId: trip.id,
      dayId: 'day_stay',
      kind: 'booking',
      title: 'Angkor pass day',
      notes: '',
      startMin: null,
      endMin: null,
      durationMin: null,
      leaveByBufferMin: null,
      conditions: null,
      booking: {
        subtype: 'hotel',
        provider: 'Booking.com',
        reference: 'STAYREF1',
        address: '',
        cutoffs: [],
        checkInDate: '2027-01-06',
        checkOutDate: '2027-01-07',
        nights: 1,
      },
      branchId: null,
      branchOptionId: null,
      status: 'planned',
      sortOrder: 90,
      costAmount: null,
      costCurrency: null,
      createdBy: 'user_1',
      visibility: 'private',
      createdAtISO: '2026-11-28T00:00:00Z',
    });
    const result = await applyCalendarEvents(repo, trip, [allDay], 'user_1');
    expect(result.items).toHaveLength(1);
    expect(result.items[0].kind).toBe('bench');
    expect(result.skippedDuplicates).toEqual([]);
    // The calendar item now on the trip is a true duplicate: accepting
    // the event again still adds nothing.
    const second = await applyCalendarEvents(repo, trip, [allDay], 'user_1');
    expect(second.items).toEqual([]);
    expect(second.skippedDuplicates).toEqual([allDay]);
    expect(await repo.listTripItems(trip.id)).toHaveLength(2);
  });

  it('a timed booking with the same title, day, and start does not suppress a timed event', async () => {
    const { events } = parseIcs(file);
    const timed = events.find((e) => e.uid === 'q-1')!;
    await repo.saveDay({ id: 'day_boat', tripId: trip.id, date: '2027-01-08', title: '', note: '' });
    await repo.saveItem({
      id: 'item_boat',
      tripId: trip.id,
      dayId: 'day_boat',
      kind: 'booking',
      title: 'Sunset cruise',
      notes: '',
      startMin: 1050,
      endMin: 1140,
      durationMin: 90,
      leaveByBufferMin: null,
      conditions: null,
      booking: {
        subtype: 'tour',
        provider: 'River Tours',
        reference: 'BOATREF1',
        address: '',
        cutoffs: [],
      },
      branchId: null,
      branchOptionId: null,
      status: 'planned',
      sortOrder: 10,
      costAmount: null,
      costCurrency: null,
      createdBy: 'user_1',
      visibility: 'private',
      createdAtISO: '2026-11-28T00:00:00Z',
    });
    const result = await applyCalendarEvents(repo, trip, [timed], 'user_1');
    expect(result.items).toHaveLength(1);
    expect(result.items[0].kind).toBe('anchor');
    expect(result.skippedDuplicates).toEqual([]);
  });

  it('carries the parser honesty note into the item notes', async () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:q-3\r\nSUMMARY:Call home\r\n' +
          'DTSTART:20270110T140000Z\r\nDTEND:20270110T143000Z\r\nEND:VEVENT\r\n',
      ),
    );
    const result = await applyCalendarEvents(repo, trip, events, 'user_1');
    expect(result.items[0].notes).toContain('shown in UTC');
  });
});

describe('share target receive parsing', () => {
  it('reads title, text, and url from the query string', () => {
    const content = parseShareTargetParams({
      search: '?title=Flight%20confirmation&text=UA123%20departs&url=https%3A%2F%2Fexample.com%2Fb',
      hash: '#/share-target',
    });
    expect(content).toEqual({
      title: 'Flight confirmation',
      text: 'UA123 departs',
      url: 'https://example.com/b',
    });
  });

  it('reads params carried inside the hash when the search is empty', () => {
    const content = parseShareTargetParams({
      search: '',
      hash: '#/share-target?text=Hotel%20confirmation%20ref%20TESTH2',
    });
    expect(content?.text).toBe('Hotel confirmation ref TESTH2');
    expect(content?.title).toBe('');
  });

  it('returns null when nothing was shared', () => {
    expect(parseShareTargetParams({ search: '', hash: '#/share-target' })).toBeNull();
    expect(parseShareTargetParams({})).toBeNull();
  });

  it('combines title, text, and url into the text the parser sees', () => {
    const text = sharedText({
      title: 'Your flight',
      text: 'UA123 departs Friday',
      url: 'https://example.com/b',
    });
    expect(text).toBe('Your flight\nUA123 departs Friday\nhttps://example.com/b');
  });

  it('does not duplicate a url the text already carries', () => {
    const text = sharedText({
      title: '',
      text: 'See https://example.com/b for details',
      url: 'https://example.com/b',
    });
    expect(text).toBe('See https://example.com/b for details');
  });
});

describe('ics parsing: value range validation', () => {
  it('skips an all day event whose date is out of range, with a note', () => {
    const { events, notes } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:bad-date-1\r\nSUMMARY:Impossible day\r\n' +
          'DTSTART;VALUE=DATE:20231332\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events).toHaveLength(0);
    expect(notes).toContain('Skipped a calendar event whose start time could not be read.');
  });

  it('skips a timed event whose clock values are out of range', () => {
    const { events, notes } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:bad-clock-1\r\nSUMMARY:Impossible time\r\n' +
          'DTSTART:20270108T256100\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events).toHaveLength(0);
    expect(notes).toContain('Skipped a calendar event whose start time could not be read.');
  });

  it('skips Feb 29 on a non leap year', () => {
    const { events } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:bad-leap-1\r\nSUMMARY:Not a leap year\r\n' +
          'DTSTART:20270229T100000\r\nEND:VEVENT\r\n',
      ),
    );
    expect(events).toHaveLength(0);
  });

  it('still reads Feb 29 on a leap year', () => {
    const { events, notes } = parseIcs(
      icsFile(
        'BEGIN:VEVENT\r\nUID:leap-1\r\nSUMMARY:Leap day hike\r\n' +
          'DTSTART:20280229T100000\r\nDTEND:20280229T120000\r\nEND:VEVENT\r\n',
      ),
    );
    expect(notes).toEqual([]);
    expect(events).toHaveLength(1);
    expect(events[0].dateIso).toBe('2028-02-29');
    expect(events[0].startMin).toBe(10 * 60);
    expect(events[0].endMin).toBe(12 * 60);
  });

  it('two events sharing a UID stay two events with distinct queue keys (debug pass M5)', () => {
    const ev = (day: string) =>
      'BEGIN:VEVENT\r\nUID:same@example\r\nSUMMARY:Sample class\r\nDTSTART:202701' + day + 'T100000Z\r\nDTEND:202701' + day + 'T110000Z\r\nEND:VEVENT\r\n';
    const r = parseIcs(icsFile(ev('06') + ev('13')));
    const uids = distinctUids(r.events).map((e) => e.uid);
    expect(uids).toHaveLength(2);
    expect(new Set(uids).size).toBe(2);
  });
});
