// A small dependency free iCalendar (RFC 5545) reader for the calendar
// file import route. It reads VEVENTs and reports each event's placement
// on a trip day honestly: a calendar file carries four different kinds of
// time, and they are not interchangeable.
//
//   date     VALUE=DATE, an all day event. No clock time exists.
//   zoned    DTSTART;TZID=Zone/Name:... The printed wall time IS local
//            time in that zone, so the date and minutes are read as
//            written; the UTC instant is also computed for reference.
//            A zone name this app does not recognize is named in a
//            parse note: the times still stand as written, only the
//            instant cannot be computed, and that is said out loud.
//   floating DTSTART:... with no zone and no Z. The wall time is taken as
//            written, and the event says so: no conversion is invented.
//   utc      DTSTART:...Z. The instant is exact, but the local date and
//            minutes depend on a zone the event does not name. When the
//            calendar names one (X-WR-TIMEZONE, or the caller passes a
//            zone) the instant is converted into that zone and the note
//            says which zone was used. When no zone is known anywhere,
//            the event is placed in the UTC frame and the note says the
//            times are UTC, rather than pretending a conversion happened.
//            A named zone that is not recognized is a different fact
//            from no zone named, and the notes keep the two apart: the
//            event's note names the unrecognized zone, and a parse
//            note states the fallback taken.
//
// Placement is a date plus minutes after local midnight in that frame,
// matching the Item model (endMin may pass 1440 for events running past
// midnight). An end written in a different frame than its start is
// converted through the two instants when both are known; when either
// instant is unknown the end is left unread and noted, never combined
// by raw printed arithmetic across frames. Parsing never writes anything: events are offers for the
// review queue, and only an explicit accept creates an item (apply-ics).
// A cancelled event (STATUS:CANCELLED) is never offered: the parse notes
// say how many were left out, so the omission is visible, not silent.
// A recurring event (RRULE or RDATE) is read as its first occurrence
// only: the parser does not expand recurrences, and the parse notes say
// how many events were reduced this way, so that is visible too.

import { addDays, daysBetween, isoDate, validCalendarDate } from '../core/time';

export type IcsTimeKind = 'date' | 'zoned' | 'floating' | 'utc';

export interface IcsEvent {
  uid: string;
  summary: string;
  description: string;
  location: string;
  timeKind: IcsTimeKind;
  // IANA zone name for zoned events; the frame zone for utc events when
  // one was used; otherwise null.
  tzid: string | null;
  // Local date the event starts on, in its frame (see header).
  dateIso: string;
  // Local date the event ends on, inclusive. For all day events the
  // file's DTEND is exclusive, so this is the day before it.
  endDateIso: string;
  // Minutes after local midnight in the frame; null for all day events.
  // endMin may exceed 1440 when the event runs past midnight.
  startMin: number | null;
  endMin: number | null;
  // The absolute instant, when the file pins one down (utc and zoned).
  startUtcIso: string | null;
  // Plain words about how the times were read, shown in the review queue
  // and carried into the created item's notes. Empty when the times need
  // no explanation (zoned and all day events).
  timeNote: string;
}

export interface IcsParseResult {
  events: IcsEvent[];
  // X-WR-TIMEZONE from the calendar, when present.
  calendarZone: string | null;
  notes: string[];
}

// ---------- text plumbing ----------

// RFC 5545 unfolding: a line starting with a space or tab continues the
// previous line, with that first character removed.
function unfold(text: string): string[] {
  const raw = text.split(/\r\n|\r|\n/);
  const lines: string[] = [];
  for (const line of raw) {
    if ((line.startsWith(' ') || line.startsWith('\t')) && lines.length > 0) {
      lines[lines.length - 1] += line.slice(1);
    } else {
      lines.push(line);
    }
  }
  return lines;
}

// RFC 5545 text escapes, decoded in one left to right pass so an
// escaped backslash is consumed before the character after it can be
// read as part of another escape: a file holding backslash, backslash,
// n says a literal backslash followed by the letter n, never a newline.
// Chained replaces decoded \n first and corrupted exactly that case.
function unescapeText(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch !== '\\' || i + 1 >= value.length) {
      out += ch;
      continue;
    }
    const next = value[i + 1];
    if (next === 'n' || next === 'N') out += '\n';
    else if (next === ',') out += ',';
    else if (next === ';') out += ';';
    else if (next === '\\') out += '\\';
    else {
      // Not a recognized escape: both characters stay as written.
      out += ch;
      continue;
    }
    i++;
  }
  return out.trim();
}

interface IcsProperty {
  name: string;
  params: Record<string, string>;
  value: string;
}

function parseProperty(line: string): IcsProperty | null {
  const colon = line.indexOf(':');
  if (colon < 0) return null;
  const head = line.slice(0, colon).split(';');
  const params: Record<string, string> = {};
  for (const part of head.slice(1)) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    let value = part.slice(eq + 1);
    // RFC 5545 allows a parameter value to be double quoted
    // (TZID="America/New_York"); the quotes are syntax, not part of
    // the value, so strip them or the zone lookup fails on them.
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
      value = value.slice(1, -1);
    }
    params[part.slice(0, eq).toUpperCase()] = value;
  }
  return { name: head[0].toUpperCase(), params, value: line.slice(colon + 1) };
}

// ---------- zone math (Intl only, no tz database of our own) ----------

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(zone: string): Intl.DateTimeFormat | null {
  let f = formatters.get(zone);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat('en-US', {
        timeZone: zone,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    } catch {
      return null;
    }
    formatters.set(zone, f);
  }
  return f;
}

// Whether the zone name is one this app can do math in at all. An
// unrecognized name must surface in the parse notes (see parseIcs),
// never fail silently behind a null instant or a fallback frame.
function zoneRecognized(zone: string): boolean {
  return formatterFor(zone) !== null;
}

interface WallParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function wallParts(zone: string, epochMs: number): WallParts | null {
  const f = formatterFor(zone);
  if (!f) return null;
  const p = Object.fromEntries(
    f.formatToParts(new Date(epochMs)).map((x) => [x.type, Number(x.value)]),
  ) as Record<string, number>;
  return {
    year: p.year,
    month: p.month,
    day: p.day,
    hour: p.hour === 24 ? 0 : p.hour,
    minute: p.minute,
    second: p.second,
  };
}

function offsetMs(zone: string, epochMs: number): number | null {
  const whole = Math.floor(epochMs / 1000) * 1000;
  const p = wallParts(zone, whole);
  if (!p) return null;
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - whole;
}

// The UTC instant for a wall time in a zone, or null for an unknown zone.
// Two passes settle the offset on the correct side of a DST transition.
function wallToUtcIso(zone: string, dateIso: string, minutes: number): string | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  if (!dm) return null;
  const naive = Date.UTC(+dm[1], +dm[2] - 1, +dm[3]) + minutes * 60000;
  const first = offsetMs(zone, naive);
  if (first === null) return null;
  let instant = naive - first;
  const second = offsetMs(zone, instant);
  if (second !== null && second !== first) instant = naive - second;
  return new Date(instant).toISOString();
}

// An instant expressed as a date plus minutes after midnight in a zone.
function utcToWall(
  zone: string,
  epochMs: number,
): { dateIso: string; minutes: number } | null {
  const p = wallParts(zone, epochMs);
  if (!p) return null;
  return {
    dateIso: isoDate(p.year, p.month, p.day),
    minutes: p.hour * 60 + p.minute,
  };
}

// ---------- date and time values ----------

interface RawDateTime {
  kind: IcsTimeKind;
  tzid: string | null;
  dateIso: string; // as written
  minutes: number | null; // wall minutes as written; null for date values
  utcMs: number | null; // the instant, for utc values
}

function parseDateTime(prop: IcsProperty): RawDateTime | null {
  const value = prop.value.trim();
  const dateOnly = /^(\d{4})(\d{2})(\d{2})$/.exec(value);
  if (prop.params.VALUE === 'DATE' || dateOnly) {
    if (!dateOnly) return null;
    // Range validation, not just digit shape: the pattern alone
    // accepts month 13 and day 32, and isoDate would format them
    // verbatim into a false date that downstream arithmetic then
    // silently normalizes onto a different real day. An out of
    // range value is unreadable, so it takes the same null path
    // as a malformed one and the event is skipped with a note.
    if (!validCalendarDate(+dateOnly[1], +dateOnly[2], +dateOnly[3])) return null;
    return {
      kind: 'date',
      tzid: null,
      dateIso: isoDate(+dateOnly[1], +dateOnly[2], +dateOnly[3]),
      minutes: null,
      utcMs: null,
    };
  }
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/.exec(value);
  if (!m) return null;
  // Same range validation as the date form: an hour of 25 or a
  // minute of 61 would otherwise become a startMin past the end
  // of an ordinary day, and Date.UTC would normalize the instant
  // onto a different date than the one printed.
  if (!validCalendarDate(+m[1], +m[2], +m[3])) return null;
  if (+m[4] > 23 || +m[5] > 59 || +(m[6] ?? 0) > 59) return null;
  const dateIso = isoDate(+m[1], +m[2], +m[3]);
  const minutes = +m[4] * 60 + +m[5];
  if (m[7] === 'Z') {
    return {
      kind: 'utc',
      tzid: null,
      dateIso,
      minutes,
      utcMs: Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)),
    };
  }
  const tzid = prop.params.TZID ?? null;
  if (tzid) return { kind: 'zoned', tzid, dateIso, minutes, utcMs: null };
  return { kind: 'floating', tzid: null, dateIso, minutes, utcMs: null };
}

// DURATION fallback for events with no DTEND: PnW, PnD, PnDTnHnM, PTnHnM.
// The RFC grammar allows weeks only on their own (P1W), never combined;
// the pattern also accepts a combined week plus day form, which some
// producers emit anyway, rather than dropping the duration entirely.
function durationMinutes(value: string): number | null {
  const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(
    value.trim(),
  );
  if (!m) return null;
  const total =
    (+(m[1] ?? 0)) * 7 * 1440 +
    (+(m[2] ?? 0)) * 1440 +
    (+(m[3] ?? 0)) * 60 +
    (+(m[4] ?? 0)) +
    (+(m[5] ?? 0)) / 60;
  return total > 0 ? Math.round(total) : null;
}

// ---------- the parser ----------

export function parseIcs(text: string, opts: { zone?: string } = {}): IcsParseResult {
  const notes: string[] = [];
  let calendarZone: string | null = null;
  const blocks: IcsProperty[][] = [];
  let current: IcsProperty[] | null = null;
  // Depth of nested subcomponents (VALARM above all) inside the VEVENT
  // being collected. Their properties belong to them, not to the event:
  // an alarm's DESCRIPTION must never become the event's description.
  let subDepth = 0;

  for (const line of unfold(text)) {
    const upper = line.toUpperCase();
    if (upper.startsWith('X-WR-TIMEZONE:')) {
      calendarZone = line.slice(line.indexOf(':') + 1).trim() || null;
      continue;
    }
    if (current === null) {
      if (upper === 'BEGIN:VEVENT') {
        current = [];
        subDepth = 0;
      }
      continue;
    }
    if (upper.startsWith('BEGIN:')) {
      subDepth += 1;
      continue;
    }
    if (upper.startsWith('END:')) {
      // END:VEVENT always closes the event, even when a subcomponent
      // was left open (a malformed file that never closes its VALARM):
      // the open subcomponent is discarded with the event boundary.
      // Letting the depth counter swallow the END:VEVENT instead would
      // lose this event entirely and merge everything after it into
      // one corrupt block.
      if (upper === 'END:VEVENT') {
        blocks.push(current);
        current = null;
        subDepth = 0;
      } else if (subDepth > 0) {
        subDepth -= 1;
      }
      continue;
    }
    if (subDepth > 0) continue;
    const prop = parseProperty(line);
    if (prop) current.push(prop);
  }

  const frameZone = opts.zone ?? calendarZone;
  const events: IcsEvent[] = [];
  let anonymous = 0;
  let cancelledCount = 0;
  let recurringCount = 0;
  // Zones named by an event's TZID, or as the frame zone, that this
  // app does not recognize. Collected during the pass and noted once
  // each after it: an unrecognized zone changes what the reading can
  // promise, and the parse notes are where such facts are stated.
  const unknownTzids = new Set<string>();
  let unknownFrameZone: string | null = null;

  for (const block of blocks) {
    const get = (name: string) => block.find((p) => p.name === name);
    // A cancelled event is not an offer: offering it as a planned item
    // would put a dead booking on the trip. Counted, and noted below.
    const status = (get('STATUS')?.value ?? '').trim().toUpperCase();
    if (status === 'CANCELLED' || status === 'CANCELED') {
      cancelledCount += 1;
      continue;
    }
    const startProp = get('DTSTART');
    if (!startProp) {
      notes.push('Skipped a calendar event with no start time.');
      continue;
    }
    const start = parseDateTime(startProp);
    if (!start) {
      notes.push('Skipped a calendar event whose start time could not be read.');
      continue;
    }
    const summary = unescapeText(get('SUMMARY')?.value ?? '') || 'Calendar event';
    const description = unescapeText(get('DESCRIPTION')?.value ?? '');
    const location = unescapeText(get('LOCATION')?.value ?? '');
    const uid = (get('UID')?.value ?? '').trim() || 'ics-event-' + ++anonymous;

    const endProp = get('DTEND');
    const end = endProp ? parseDateTime(endProp) : null;
    // A DTEND that is present but unreadable must not look the same
    // as no DTEND at all: the event is still offered, but the note
    // says its written end could not be read, so the uncertainty is
    // visible rather than silent (its length then rests on DURATION
    // alone, or is unknown).
    if (endProp && !end) {
      notes.push(
        'The end time written for "' + summary + '" could not be read.',
      );
    }
    const duration = get('DURATION')
      ? durationMinutes(get('DURATION')!.value)
      : null;

    let event: IcsEvent;

    if (start.kind === 'date') {
      // All day. DTEND is exclusive in the file, so the last day the
      // event covers is the day before it. No DTEND means a single day.
      let lastDay = start.dateIso;
      if (end && end.kind === 'date' && end.dateIso > start.dateIso) {
        lastDay = addDays(end.dateIso, -1);
      } else if (duration !== null && duration >= 1440) {
        lastDay = addDays(start.dateIso, Math.round(duration / 1440) - 1);
      }
      event = {
        uid,
        summary,
        description,
        location,
        timeKind: 'date',
        tzid: null,
        dateIso: start.dateIso,
        endDateIso: lastDay,
        startMin: null,
        endMin: null,
        startUtcIso: null,
        timeNote: '',
      };
    } else if (start.kind === 'utc') {
      const startMs = start.utcMs!;
      let endMs: number | null = null;
      if (end && end.kind === 'utc') endMs = end.utcMs;
      else if (duration !== null) endMs = startMs + duration * 60000;

      let dateIso: string;
      let startMin: number;
      let endMin: number | null;
      let timeNote: string;
      let frame: string | null = null;
      const startWall = frameZone ? utcToWall(frameZone, startMs) : null;
      if (frameZone && startWall) {
        frame = frameZone;
        dateIso = startWall.dateIso;
        startMin = startWall.minutes;
        if (endMs !== null) {
          const endWall = utcToWall(frameZone, endMs);
          endMin = endWall
            ? endWall.minutes + 1440 * daysBetween(dateIso, endWall.dateIso)
            : null;
        } else {
          endMin = null;
        }
        timeNote =
          'Times were given in UTC and converted to ' + frameZone + '.';
      } else {
        // No usable frame zone: place the event in the UTC frame and
        // say so, instead of silently treating UTC as local time. Two
        // different facts land here and the wording keeps them apart:
        // no zone was named anywhere, or a zone was named and is not
        // recognized (named in the note, and in a parse note below).
        dateIso = start.dateIso;
        startMin = start.minutes!;
        endMin =
          endMs !== null
            ? Math.round((endMs - startMs) / 60000) + startMin
            : null;
        if (frameZone) {
          unknownFrameZone = frameZone;
          timeNote =
            'Times are shown in UTC: the named time zone, ' +
            frameZone +
            ', is not one this app recognizes.';
        } else {
          timeNote =
            'Times are shown in UTC: the calendar did not name a time zone.';
        }
      }
      event = {
        uid,
        summary,
        description,
        location,
        timeKind: 'utc',
        tzid: frame,
        dateIso,
        endDateIso:
          endMin !== null ? addDays(dateIso, Math.floor(endMin / 1440)) : dateIso,
        startMin,
        endMin,
        startUtcIso: new Date(startMs).toISOString(),
        timeNote,
      };
    } else {
      // zoned or floating: the wall time as written is the placement.
      const startMin = start.minutes!;
      const startUtcIso =
        start.kind === 'zoned' && start.tzid
          ? wallToUtcIso(start.tzid, start.dateIso, startMin)
          : null;
      let endMin: number | null = null;
      let endDateIso = start.dateIso;
      let endRead = false;
      if (end && end.kind !== 'date' && end.minutes !== null) {
        // Printed wall arithmetic is honest only when the end was
        // written in the start's own frame: both floating, or both
        // zoned in the same zone. An end written in another frame (a
        // UTC end on a zoned start is common in produced files) is
        // converted through the two instants when both are known.
        // When either instant is unknown (a floating side names no
        // instant at all), the printed numbers cannot be combined
        // honestly, so the end is left unread and noted, rather than
        // subtracted across frames.
        const sameFrame =
          (start.kind === 'floating' && end.kind === 'floating') ||
          (start.kind === 'zoned' &&
            end.kind === 'zoned' &&
            end.tzid === start.tzid);
        if (sameFrame) {
          endMin = end.minutes + 1440 * daysBetween(start.dateIso, end.dateIso);
          endDateIso = end.dateIso;
          endRead = true;
        } else {
          const endUtcIso =
            end.kind === 'utc'
              ? new Date(end.utcMs!).toISOString()
              : end.kind === 'zoned' && end.tzid
                ? wallToUtcIso(end.tzid, end.dateIso, end.minutes)
                : null;
          if (startUtcIso !== null && endUtcIso !== null) {
            endMin =
              startMin +
              Math.round((Date.parse(endUtcIso) - Date.parse(startUtcIso)) / 60000);
            endDateIso = addDays(start.dateIso, Math.floor(endMin / 1440));
            endRead = true;
          } else {
            notes.push(
              'An event ("' +
                summary +
                '") had an end time in a different time frame than its start, so its end time was left unread.',
            );
          }
        }
      }
      if (!endRead && duration !== null) {
        endMin = startMin + duration;
        endDateIso = addDays(start.dateIso, Math.floor(endMin / 1440));
      }
      // The reference instant for a zoned event was computed above
      // (startUtcIso). An unrecognized zone costs the instant only
      // (placement is the printed wall time either way), and the
      // zone is collected for a parse note so the loss is stated,
      // not silent.
      if (
        start.kind === 'zoned' &&
        start.tzid &&
        !zoneRecognized(start.tzid)
      ) {
        unknownTzids.add(start.tzid);
      }
      event = {
        uid,
        summary,
        description,
        location,
        timeKind: start.kind,
        tzid: start.tzid,
        dateIso: start.dateIso,
        endDateIso,
        startMin,
        endMin,
        startUtcIso,
        timeNote:
          start.kind === 'floating'
            ? 'No time zone was given, so the times are taken exactly as written.'
            : '',
      };
    }
    // An end before the start is likewise kept (apply reads the
    // length as unknown rather than negative), but not silently:
    // the note names the event, so the traveler sees the file
    // disagreed with itself. For all day events the comparison is
    // on the written dates; for timed events on the placed minutes.
    const endBeforeStart =
      event.timeKind === 'date'
        ? end !== null && end.kind === 'date' && end.dateIso < start.dateIso
        : event.startMin !== null &&
          event.endMin !== null &&
          event.endMin < event.startMin;
    if (endBeforeStart) {
      notes.push(
        'The end time of "' +
          summary +
          '" is before its start, so its length is unknown.',
      );
    }
    // Recurrence is never expanded: an event carrying RRULE or RDATE
    // stands for a series (or extra dates), but only the occurrence at
    // DTSTART is offered. Counted here, at the push, so the note below
    // covers exactly the events the traveler is about to see reduced;
    // a cancelled or skipped recurring event is counted by its own
    // note instead.
    if (get('RRULE') || get('RDATE')) recurringCount += 1;
    events.push(event);
  }

  for (const zone of unknownTzids) {
    notes.push(
      'A time zone named in the calendar, ' +
        zone +
        ', is not one this app recognizes; its events are shown at the times written in the file.',
    );
  }
  if (unknownFrameZone !== null) {
    notes.push(
      'The time zone named for this calendar, ' +
        unknownFrameZone +
        ', is not one this app recognizes; times given in UTC are shown in UTC.',
    );
  }

  if (cancelledCount > 0) {
    notes.push(
      cancelledCount === 1
        ? 'Left out 1 cancelled calendar event.'
        : 'Left out ' + cancelledCount + ' cancelled calendar events.',
    );
  }

  if (recurringCount > 0) {
    notes.push(
      recurringCount === 1
        ? '1 recurring calendar event was read as its first occurrence only.'
        : recurringCount +
            ' recurring calendar events were read as their first occurrence only.',
    );
  }

  events.sort((a, b) =>
    a.dateIso === b.dateIso
      ? (a.startMin ?? -1) - (b.startMin ?? -1)
      : a.dateIso < b.dateIso
        ? -1
        : 1,
  );
  return { events, calendarZone, notes };
}

/** For a one off file import: events that share a UID (a moved occurrence, a
 *  reused id) each get their own queue key, so adding one never hides the other.
 *  Calendar feeds keep their own "last printing wins" rule and do not use this. */
export function distinctUids(events: IcsEvent[]): IcsEvent[] {
  const seen = new Map<string, number>();
  return events.map((e) => {
    const n = (seen.get(e.uid) ?? 0) + 1;
    seen.set(e.uid, n);
    return n === 1 ? e : { ...e, uid: e.uid + '#' + n };
  });
}
