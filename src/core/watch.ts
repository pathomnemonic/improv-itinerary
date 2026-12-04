// The watch companion's data: one pure computation behind the wrist
// faces and complications.
//
// A watch face cannot run this app's TypeScript, and a complication
// is only ever a pre-rendered timeline the OS plays back (WidgetKit
// on watchOS, Wear OS tiles). So the phone does the thinking ahead of
// time: buildWatchPlan walks one day and emits a gapless run of
// frames, each valid for a window of real time, and the watch only
// picks the frame whose window contains its own clock. Nothing here
// reads storage, the network, or the system clock.
//
// Design rules (docs/watch-companion.md has the reasoning):
//   * Absolute time. Every instant is a UTC ISO string, converted
//     here from the trip's own zone, so the watch needs no zone logic
//     and cannot show a time an hour wrong after a zone change.
//   * Honest freshness. A plan covers exactly one local day, stated
//     as validFromUtc and validUntilUtc. Outside that window the only
//     honest face is the placeholder (watchFaceAt returns null).
//     The native code reimplements this rule, because it cannot run
//     this file; the tests here pin it.
//   * An allowlist, built field by field. The payload crosses to a
//     second device that is worn, glanced at, and lent to a hand to
//     look at the time. It never carries booking references, prices,
//     addresses, notes, documents, or other people. Titles can be
//     hidden entirely (the same traveler choice the glance honors).
//   * Read only. The watch never edits the plan. Nothing in this file
//     produces a write.

import { formatISODateLabel, formatMinutes, selectGlanceTrip } from './glance';
import { localToUtcInZone } from './tz';
import type { Day, Item, Trip } from './types';

export const WATCH_PLAN_VERSION = 1 as const;

/** A watch title is read at arm's length on a 40mm screen. */
export const WATCH_TITLE_MAX = 40;

/** Frames per day are bounded by the blocks of the day (three
 *  boundaries each at most); this caps a runaway fixture. */
export const WATCH_MAX_FRAMES = 96;

export type WatchBlockKind = 'booking' | 'fixed' | 'idea';

export interface WatchBlock {
  title: string;
  kind: WatchBlockKind;
  /** "9:20 AM" form, in the trip's own local terms. */
  timeLabel: string;
  startUtc: string;
  /** Null when the record stores no end. */
  endUtc: string | null;
}

/**
 * Which situation the traveler is in at that moment:
 *   before   nothing has started yet; the next block is the face
 *   now      inside a block; the block is the face
 *   between  a gap after a block, before the next one
 *   leave    the leave by moment of the next block has arrived
 *   done     nothing timed is left today
 */
export type WatchPhase = 'before' | 'now' | 'between' | 'leave' | 'done';

export interface WatchFrame {
  /** The window this frame is the face for: [fromUtc, untilUtc). */
  fromUtc: string;
  untilUtc: string;
  phase: WatchPhase;
  current: WatchBlock | null;
  next: WatchBlock | null;
  /** The instant a countdown on this frame counts down to, or null
   *  when the frame has nothing to count to (done). In phase now it
   *  is the running block's end when one is stored; in before,
   *  between and leave it is the next block's start, or its leave by
   *  moment when that is still ahead. */
  targetUtc: string | null;
  /** What targetUtc means, so the face words it honestly:
   *  'leave' (time to leave), 'start' (a block begins), 'end' (a
   *  block ends). Null with no target. */
  targetKind: 'leave' | 'start' | 'end' | null;
  /** Planned timed blocks still ahead, the running block included. */
  blocksLeft: number;
}

export type WatchPlanState = 'today' | 'upcoming' | 'missing-day';

/** The local help card: only what a stranger on a street needs. */
export interface WatchHelp {
  /** The local emergency number, as the traveler would dial it. */
  emergencyNumber: string;
  /** "Thailand": the place the number belongs to. */
  placeLabel: string;
}

export interface WatchPlan {
  version: typeof WATCH_PLAN_VERSION;
  generatedAtUtc: string;
  state: WatchPlanState;
  tripTitle: string;
  /** "Day 3 of 9", or the not started line. */
  dayLabel: string;
  /** The local date this plan describes, for display only; the
   *  freshness rule runs on the two UTC bounds below. */
  dateISO: string;
  /** The real time window this plan may be presented as current. */
  validFromUtc: string;
  validUntilUtc: string;
  frames: WatchFrame[];
  help: WatchHelp | null;
}

export interface WatchOptions {
  /** The IANA zone of the trip's day. Required: a watch plan in
   *  device-local guesses is the failure this design exists to
   *  prevent, so a caller without a zone gets no plan. */
  zone: string;
  /** Hide item titles behind plain kind words (the glance's own
   *  privacy choice, honored here too). */
  hideTitles?: boolean;
  /** Minutes after local midnight to leave for an item, or null.
   *  Supplied by the caller (the leave by calculator and the travel
   *  time seam live outside this pure module). Must be before the
   *  item's start to count. */
  leaveByMin?: (item: Item) => number | null;
  help?: { emergencyNumber: string | null; placeLabel: string | null } | null;
}

function clean(text: string, max: number): string {
  const one = text.replace(/\s+/g, ' ').trim();
  return one.length <= max ? one : one.slice(0, max - 1).trimEnd() + '…';
}

function blockKind(item: Item): WatchBlockKind {
  if (item.kind === 'booking') return 'booking';
  if (item.kind === 'bench') return 'idea';
  return 'fixed';
}

function plainTitle(item: Item): string {
  if (item.kind === 'booking') return 'Booking';
  if (item.kind === 'bench') return 'Idea';
  return 'Stop';
}

function utcOf(zone: string, dateISO: string, min: number): string | null {
  // A block can run past midnight (endMin over 1440). Date math is
  // left to localToUtcInZone, which takes a minutes offset directly.
  return localToUtcInZone(zone, dateISO, min);
}

function sanitizeHelp(help: WatchOptions['help']): WatchHelp | null {
  if (!help) return null;
  const number = (help.emergencyNumber ?? '').trim();
  const place = (help.placeLabel ?? '').trim();
  // A number is digits and the few separators people dial with.
  // Anything else is refused, not repaired: a wrong number on a
  // wrist at a bad moment is worse than no card.
  if (!/^[0-9+*#][0-9 +*#()-]{1,18}$/.test(number)) return null;
  if (!place) return null;
  return { emergencyNumber: number, placeLabel: clean(place, 32) };
}

/**
 * Build the watch plan for `todayISO`. The trip is chosen the way
 * every glance surface chooses it (selectGlanceTrip). Returns null
 * when there is no trip today or later, or when the day's window
 * cannot be resolved in the zone.
 */
export function buildWatchPlan(
  trips: Trip[],
  days: Day[],
  items: Item[],
  todayISO: string,
  generatedAtUtc: string,
  options: WatchOptions,
): WatchPlan | null {
  const selection = selectGlanceTrip(trips, todayISO);
  if (!selection || !options.zone) return null;
  const { trip, covering } = selection;
  const zone = options.zone;
  const validFromUtc = utcOf(zone, todayISO, 0);
  const validUntilUtc = utcOf(zone, todayISO, 1440);
  if (!validFromUtc || !validUntilUtc) return null;
  const help = sanitizeHelp(options.help);

  const tripStart = Date.parse(trip.startDate + 'T00:00:00Z');
  const tripEnd = Date.parse(trip.endDate + 'T00:00:00Z');
  const dayCount = Math.max(1, Math.round((tripEnd - tripStart) / 86_400_000) + 1);
  const base = {
    version: WATCH_PLAN_VERSION,
    generatedAtUtc,
    tripTitle: clean(trip.title, WATCH_TITLE_MAX),
    dateISO: todayISO,
    validFromUtc,
    validUntilUtc,
    help,
  } as const;

  if (!covering) {
    return {
      ...base,
      state: 'upcoming',
      dayLabel: 'Starts ' + formatISODateLabel(trip.startDate),
      frames: [],
    };
  }
  const dayNumber = Math.min(
    dayCount,
    Math.round((Date.parse(todayISO + 'T00:00:00Z') - tripStart) / 86_400_000) + 1,
  );
  const dayLabel = 'Day ' + dayNumber + ' of ' + dayCount;
  const day = days.find((d) => d.tripId === trip.id && d.date === todayISO);
  if (!day) return { ...base, state: 'missing-day', dayLabel, frames: [] };

  const timed = items
    .filter(
      (i) =>
        i.dayId === day.id &&
        i.status === 'planned' &&
        i.startMin !== null &&
        i.branchId === null,
    )
    .sort((a, b) => (a.startMin ?? 0) - (b.startMin ?? 0) || a.sortOrder - b.sortOrder);

  // A stored end is used as stored. A block with no stored end runs
  // until the next block starts (or the day ends): the watch must not
  // claim a block is still going at midnight, and must not invent a
  // duration the record does not hold.
  const spans = timed.map((item, idx) => {
    const start = item.startMin ?? 0;
    const nextStart = timed[idx + 1]?.startMin ?? 1440;
    const end = item.endMin !== null && item.endMin > start ? item.endMin : Math.max(start, nextStart);
    const rawLeave = options.leaveByMin ? options.leaveByMin(item) : null;
    const leave = rawLeave !== null && Number.isFinite(rawLeave) && rawLeave < start ? Math.max(0, rawLeave) : null;
    return { item, start, end, leave };
  });

  const cuts = new Set<number>([0, 1440]);
  for (const s of spans) {
    cuts.add(Math.min(1440, s.start));
    cuts.add(Math.min(1440, s.end));
    if (s.leave !== null) cuts.add(s.leave);
  }
  const bounds = [...cuts].sort((a, b) => a - b);

  const hide = options.hideTitles === true;
  const blockOf = (s: (typeof spans)[number]): WatchBlock | null => {
    const startUtc = utcOf(zone, todayISO, s.start);
    const endUtc = s.item.endMin !== null ? utcOf(zone, todayISO, s.end) : null;
    if (!startUtc) return null;
    return {
      title: hide ? plainTitle(s.item) : clean(s.item.title, WATCH_TITLE_MAX) || plainTitle(s.item),
      kind: blockKind(s.item),
      timeLabel: formatMinutes(s.start),
      startUtc,
      endUtc,
    };
  };

  const frames: WatchFrame[] = [];
  for (let i = 0; i + 1 < bounds.length; i++) {
    const a = bounds[i];
    const b = bounds[i + 1];
    const fromUtc = utcOf(zone, todayISO, a);
    const untilUtc = utcOf(zone, todayISO, b);
    if (!fromUtc || !untilUtc) continue;
    const running = [...spans].reverse().find((s) => s.start <= a && s.end > a) ?? null;
    const ahead = spans.find((s) => s.start > a) ?? null;
    const doneEarlier = spans.some((s) => s.end <= a);
    const blocksLeft = spans.filter((s) => s.start > a).length + (running ? 1 : 0);

    let phase: WatchPhase;
    let targetUtc: string | null = null;
    let targetKind: WatchFrame['targetKind'] = null;
    if (ahead && ahead.leave !== null && a >= ahead.leave) {
      phase = 'leave';
      targetUtc = utcOf(zone, todayISO, ahead.start);
      targetKind = 'start';
    } else if (running) {
      phase = 'now';
      if (running.item.endMin !== null) {
        targetUtc = utcOf(zone, todayISO, running.end);
        targetKind = 'end';
      }
    } else if (ahead) {
      phase = doneEarlier ? 'between' : 'before';
      const to = ahead.leave ?? ahead.start;
      targetUtc = utcOf(zone, todayISO, to);
      targetKind = ahead.leave !== null ? 'leave' : 'start';
    } else {
      phase = 'done';
    }
    frames.push({
      fromUtc,
      untilUtc,
      phase,
      current: running ? blockOf(running) : null,
      next: ahead ? blockOf(ahead) : null,
      targetUtc,
      targetKind,
      blocksLeft,
    });
  }
  if (frames.length > WATCH_MAX_FRAMES) return { ...base, state: 'today', dayLabel, frames: [] };
  return { ...base, state: 'today', dayLabel, frames };
}

/**
 * The freshness gate and the frame lookup every watch reader applies,
 * from the watch's own clock alone. The frame whose window holds
 * `nowMs`, or null for the placeholder face: no plan, an unknown
 * version, a plan whose day is not now, or a day with no frames
 * (upcoming, missing day, or an empty day the watch cannot tell from
 * a stale one). The native watch code reimplements exactly this.
 */
export function watchFaceAt(plan: WatchPlan | null, nowMs: number): WatchFrame | null {
  if (!plan || plan.version !== WATCH_PLAN_VERSION) return null;
  const from = Date.parse(plan.validFromUtc);
  const until = Date.parse(plan.validUntilUtc);
  if (!Number.isFinite(from) || !Number.isFinite(until)) return null;
  if (nowMs < from || nowMs >= until) return null;
  for (const f of plan.frames) {
    if (nowMs >= Date.parse(f.fromUtc) && nowMs < Date.parse(f.untilUtc)) return f;
  }
  return null;
}

/** The instants a watch complication should refresh at: every frame
 *  boundary still ahead of `nowMs`, in order. Handing these to the
 *  OS as timeline entries is what lets a complication change on time
 *  with the phone out of reach. */
export function watchTimelineInstants(plan: WatchPlan, nowMs: number): string[] {
  return plan.frames
    .map((f) => f.fromUtc)
    .filter((iso) => Date.parse(iso) > nowMs);
}

/** The most the watch shows in words, from a frame: the one line
 *  under the time. Kept here so the web mockup, the tests and the
 *  native faces share one wording. */
export function watchHeadline(frame: WatchFrame): string {
  switch (frame.phase) {
    case 'leave':
      return 'Time to leave';
    case 'now':
      return frame.current ? frame.current.title : 'Now';
    case 'between':
    case 'before':
      return frame.next ? frame.next.title : 'Free';
    case 'done':
      return 'Nothing left today';
  }
}
