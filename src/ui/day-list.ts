// Day list: the plain chronological list fallback for the journey
// day view (ideal form round 1, proposal 32). Better for screen
// readers and for anyone who wants the day as a list. Framework
// free. All user text is written with textContent, never innerHTML,
// because titles are user content on shared trips.
//
// One derivation rule: this module computes no ordering or timing
// of its own. The rows come from the same layout the journey view
// draws (journey.layoutTrack over the same stops, branches, and
// protected spans, with the same leave by map), the day span line
// is deriveDaySpan exactly as the journey header states it, and a
// stop's time words are the journey's own (timeTextFor, and
// looseTimeLabelFor for a loose daypart pick, whose card never
// states a clock time). Gaps and protected spans between stops
// are rows too, so the list accounts for the day exactly as the
// journey's layout draws it, segment for segment. Spans outside
// the first and last stops (leading and trailing protected spans
// and gaps included) are drawn by neither view, so they appear
// in neither rendering.
//
// No color only signals: every row states its kind and its state
// in words, and the markup is a real list (a ul with li rows) that
// a screen reader reads in order.
//
// Presentation (iteration 6, leg C, after the set G judging): one
// list item per entry, always. The rows used to be single sentence
// strings inside an ol, and a stop row's text sat inside a button;
// the list marker aligned to the button's last line, so numbers
// landed mid entry and sentence fragments read as their own items.
// The rebuild: no numbering at all (every timed row states its own
// clock times, so a number only duplicated them, and it was the
// defect's vehicle), structured rows instead of sentence strings
// (time and bold title on the primary line; kind marker, state, and
// notes on a lighter line under it), the repeated "Upcoming" state
// dropped (it sat on nearly every future row and said nothing),
// durations the list itself formats spelled in words (an idea's
// length, an unscheduled gap's length, the minutes left on a stop
// in progress), unscheduled Ideas in their own section after the
// timed rows, and the weather fork as its own block: fork time,
// one line per option, one line saying how it resolves. Loose
// daypart picks keep the journey's daypart word; only their
// duration is spelled in words here, so every duration in this
// view reads one way.

import { withoutPhotoLines } from '../core/photo-lines';
import { moreActionsButton } from './long-press-menu';
import { deriveDaySpan, protectedSpansOf } from '../core/derive';
import { attachSheetDrag, DAY_DETENTS, type SheetHandle } from './sheet-drag';
import {
  buildDayStops,
  corridorCandidates,
  type CorridorCandidate,
  type DayStop,
  type LatLng,
} from '../core/day-map';
import type { ChangeReview } from '../core/change-review';
import { DAYPART_LABEL, daypartOfPick } from '../core/daypart';
import { isPivotBranch } from '../core/pivot';
import type { DayRoute } from '../services/day-route';
import { dateLabel, durationWords, minutesToLabel } from '../core/time';
import type { Branch, Day, Item } from '../core/types';
import {
  JOURNEY_STRINGS,
  KIND_TEXT_COLORS,
  dayZoneFor,
  dayZoneTextFor,
  fillTargetFor,
  heroPlaceFor,
  kindTagForCards,
  layoutTrack,
  leaveByTargetFor,
  looseTimeLabelFor,
  mount as mountJourney,
  progressFor,
  timeTextFor,
  type JourneyHandle,
  type JourneyOptions,
} from './journey';
import { fixedBadgeElement } from './fixed-badge';
import { registerDayHead } from './day-head';
import { defaultDayMapAdapterFactory } from './day-map-maplibre';
import { buildRailModel, mountMapRail } from './map-rail';
import { buildDayMapModel, mountDayMap, type DayMapHandle, type DayMapLive } from './day-map';
import { renderChangeReview } from './change-review';
import { emptyArt } from './states';
import { buildDemo } from './empty-demos';
import { authoredDayOrder } from '../core/day-order';

/**
 * A duration spelled in words, the one way this view states a
 * length it formats itself: 45 is "45 minutes", 60 is "1 hour",
 * 90 is "1 hour 30 minutes", 300 is "5 hours". The formatter itself
 * lives in core/time (durationWords) since iteration 8, when every
 * surface adopted the words system; it is re exported here because
 * this view was its first home and its tests read it from here.
 */
export { durationWords };

export const DAY_LIST_STRINGS = {
  heading: 'Day list',
  toggleLabel: 'Day view',
  journey: 'Journey',
  list: 'List',
  // The map toggle's word (parity build step 2): one word, the
  // same shape as its neighbours on the toggle.
  map: 'Map',
  // The optimize action found no better order: the day already
  // travels the least, stated plainly where the proposal would
  // have appeared.
  optimizeNoBetter: 'This order already travels the least.',
  // The bench section's title is the destination's one name,
  // "Ideas": the same word the Plan day card heads its bench
  // section with (i18n strings.bench), the same word the demote
  // and add buttons name ("Move to Ideas"), so the button and
  // the place it sends an item share one name on every surface
  // (iteration 9, leg D). The heading used to read "Ideas to
  // fit in"; the fit in purpose survives in the rows themselves,
  // which state each idea's length, and in the gap surfaces
  // ("Ideas for this gap"), not in the destination's title.
  ideasHeading: 'Ideas',
  // An item whose record carries no length. "No set length" is
  // plain travel language (iteration 8, set I judging: "Duration
  // not set" read like an unfinished form), and it pairs with the
  // Journey's "No set time" for the same shape of gap.
  durationNotSet: 'No set length',
  // A Fixed item whose record carries no length states what is
  // fixed instead (iteration 10, set K judging): the bare
  // durationNotSet beside the Fixed badge read as a contradiction,
  // the phrase reporting a missing end against a badge reporting
  // an anchored start. The start is the fact the badge vouches
  // for, so the line names it, in the core's own words for the
  // same fact ("its fixed start", core/behind-schedule.ts).
  fixedStart: 'Fixed start',
  // The weather fork's contract, in substance the pivot card's
  // own (PIVOT_CONTRACT_LINE): the app picks when the forecast
  // settles, and a pick of your own locks it. Short form for the
  // list's one resolution line; both halves are present.
  forkContract:
    'The app picks the side that fits when the forecast settles. Pick a side any time to lock it.',
  // Unscheduled time labels (iteration 15, set P judging,
  // vocabulary pass): the gap is "unscheduled", matching the
  // departure-horizon vocabulary settled in iteration 14. The
  // old "Open time" / "open" survived from iteration 8; "open"
  // can read as costing nothing, and every other surface now
  // says "unscheduled" for the same fact. The word "buffer" is
  // used only where the label speaks of the plan's allowance
  // for getting somewhere; a bare gap row names the time itself.
  openTime: (start: string, end: string) => 'Unscheduled time, ' + start + ' to ' + end,
  openTimeUntil: (end: string) => 'Unscheduled time until ' + end,
  openLength: (min: number) => durationWords(min) + ' unscheduled',
  minutesLeft: (min: number) => 'About ' + durationWords(min) + ' left, per the plan',
  emptyDay:
    'Nothing is planned for this day yet. Stops you add to the plan, and Ideas you place, will show here. Add a stop from Plan to fill this day.',
  alternative: JOURNEY_STRINGS.alternative,
};

const S = DAY_LIST_STRINGS;
const S_TRAVEL_PREFIX = 'Day\u2019s travel: ';
const J = JOURNEY_STRINGS;

export type DayViewMode = 'journey' | 'list';

// --- Device local view choice ------------------------------------------------
// The List / Journey choice is a device local setting, following
// the localStorage pattern of ui/now-screen.ts and ui/variants.ts:
// try/catch throughout, and a device that refuses storage simply
// keeps the default.
//
// The default itself is the owner's ruling (Nov 30, 2026): shown
// the comparison pair, the plain list and the Journey view of the
// same day, he chose Journey. A fresh device, a device with no
// stored choice, and a device whose stored value is anything
// unrecognized all open on the Journey view. The plain list stays
// one tap away on the Journey and List toggle, and a traveler's own
// stored choice still wins on their device.

export const DAY_VIEW_KEY = 'improv-itinerary.day-view';

/** The settled default day view: Journey (owner ruling, Nov 30, 2026). */
export const DEFAULT_DAY_VIEW_MODE: DayViewMode = 'journey';

export function getDayViewMode(): DayViewMode {
  try {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    if (!store) return DEFAULT_DAY_VIEW_MODE;
    return store.getItem(DAY_VIEW_KEY) === 'list' ? 'list' : DEFAULT_DAY_VIEW_MODE;
  } catch {
    return DEFAULT_DAY_VIEW_MODE;
  }
}

export function setDayViewMode(mode: DayViewMode): void {
  try {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    if (!store) return;
    store.setItem(DAY_VIEW_KEY, mode);
  } catch {
    // A device that refuses storage simply keeps the default.
  }
}

// --- Device local map visibility ---------------------------------------------
// The map beside the day is a second device local choice, stored
// the same way: off unless the traveler turned it on, and a device
// that refuses storage simply keeps it off.

export const DAY_MAP_KEY = 'improv-itinerary.day-map';

export function getDayMapOn(): boolean {
  try {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    if (!store) return false;
    return store.getItem(DAY_MAP_KEY) === 'on';
  } catch {
    return false;
  }
}

export function setDayMapOn(on: boolean): void {
  try {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    if (!store) return;
    store.setItem(DAY_MAP_KEY, on ? 'on' : 'off');
  } catch {
    // A device that refuses storage simply keeps the default.
  }
}

// --- The rows ------------------------------------------------------------------

export interface DayListOptions {
  day: Day;
  /** Pre filtered to this day by the caller; dropped items are excluded here. */
  items: readonly Item[];
  branches?: readonly Branch[];
  /** The trip's destinations, used only to name the day's place, as in the journey header. */
  destinations?: readonly string[];
  /** Minutes after local midnight on the day. */
  nowMin: number;
  /**
   * Whether this day IS the traveler's today. Mirrors the Journey's
   * and the header's gating: with false, wall clock minutes say
   * nothing about the day, so no stop wears live clock state
   * (ended, in progress, minutes left). Absent means today.
   */
  isToday?: boolean;
  /** When the traveler must leave for (or by) an item, per item id. */
  leaveByByItemId?: Record<string, number>;
  /**
   * Stays covering this day (core/stay-days stayPresenceForDay over
   * the trip's items), the same input the Journey takes: a stay on a
   * covered day after its check in renders as one slim "Staying at"
   * line naming the property, exactly as the Journey renders it, so
   * switching views never drops the traveler's accommodation.
   */
  stayPresence?: readonly {
    propertyName: string;
    isCheckInDay: boolean;
    night?: number | null;
    nights?: number | null;
  }[];
  /** Stays whose check out is this day (core/stay-days stayCheckOutsForDay). */
  stayCheckOuts?: readonly { propertyName: string }[];
  /** When provided, each stop row's content becomes a button that selects it, as in the journey. */
  onSelect?: (item: Item) => void;
  /** Defect 30: standbys by target item id, built by the host. */
  standbysByTargetId?: ReadonlyMap<string, Item[]>;
  /** Defect 30: called when a substitute chip is tapped. */
  onSelectStandby?: (idea: Item, target: Item) => void;
}

export interface StayBand {
  propertyName: string;
  /** The small caps line: "Night 2 of 4", "Check out today". */
  label: string;
  /** The band's whole sentence, for screen readers and tests. */
  text: string;
}

export type DayListRow =
  | {
      type: 'stop';
      item: Item;
      timeText: string;
      title: string;
      kindLabel: string;
      /** Whether the rendered sub line carries the kind word
       *  (iteration 11, leg C): journey.kindTagForCards over the
       *  rendered sequence, so only the first Idea row of a run
       *  states it. The kindLabel field and the row's text keep
       *  the kind on every row, as the Fixed rows' text keeps
       *  Fixed while the rendering wears the badge. */
      kindTag: boolean;
      /** A hotel booking: the row is drawn as lodging, not as a timed stop. */
      stay: boolean;
      /** A Fixed item (anchor or booking): its row wears the shared
       *  Fixed badge, and the word leaves the sub line's text run. */
      fixed: boolean;
      stateText: string;
      context: string;
      text: string;
      /** Defect 30: standbys for this stop, with their past flag. */
      standbys: { item: Item; past: boolean }[];
    }
  | {
      type: 'branch';
      branch: Branch;
      timeText: string;
      chosenLabel: string | null;
      alternativeLabels: string[];
      /**
       * One line per option, in the branch's own order. The label
       * splits into its name and its condition suffix ("(if dry)"),
       * so the rendering can bold the condition; titles are the
       * stops the option holds; durationText is the option's own
       * length in words, or null when it cannot be stated.
       */
      options: {
        label: string;
        name: string;
        condition: string | null;
        titles: string;
        durationText: string | null;
        /**
         * The option's member stops exactly as the builder saw
         * them (dropped items already excluded by the stop
         * ordering), in builder order, each with its display
         * title resolved. The rendering marks members from this
         * list only; it never re-derives membership from the raw
         * items, which still hold dropped members.
         */
        members: { id: string; title: string }[];
      }[];
      /** The one line saying how the fork resolves: the pick, or that it is still to pick. */
      resolution: string;
      text: string;
    }
  | {
      type: 'gap';
      startMin: number;
      endMin: number;
      /** The clock span, or null when the honest start is unknown (the row then names only its end). */
      timeText: string | null;
      /** The gap's length in words ("5 hours unscheduled"), or null when the start is unknown. */
      lengthText: string | null;
      text: string;
    }
  | { type: 'protected'; startMin: number; endMin: number; label: string; text: string };

export interface DayListData {
  /** The day span line, word for word the journey header's span. */
  spanText: string;
  /**
   * The day's own note, carried so the rendering states it once,
   * as the Journey does (there it sits under the header, or in the
   * first fork's kick on a fork day; here, with no fork kick, it
   * sits under the header on every day). Empty when the day has
   * no note.
   */
  note: string;
  /**
   * The "Staying at" lines for the stays covering this day past
   * their check in day (the Journey's words, journey.stayingAt over
   * the non check in presences). The check in day itself gets no
   * line: its stay renders as its full booking stop.
   */
  stayingLines: string[];
  /** The lodging bands (see buildDayList): night counts and check out mornings. */
  stayBands: StayBand[];
  /**
   * The IANA zone the day's times are shown in (journey.dayZoneFor,
   * derived from the day's place), and its header line. Both null
   * when the day's place has no zone: nothing is stated then.
   */
  zone: string | null;
  zoneText: string | null;
  rows: DayListRow[];
  /**
   * The unscheduled Ideas: untimed bench stops the track could not
   * seat (no clock time, no daypart window). They are not part of
   * the day's chronological account, so they render in their own
   * section after the rows, under "Ideas". Stop rows only.
   */
  ideas: DayListRow[];
}

/**
 * The day's stops in authored day order (core/day-order
 * authoredDayOrder): dropped items out, untimed items in their
 * authored position, timed items placed by time among the timed
 * slots. All three surfaces (Plan day card, Today Journey, Today
 * List) share one rule and one implementation.
 */
function orderedStops(items: readonly Item[]): Item[] {
  return authoredDayOrder(items.filter((i) => i.status !== 'dropped'));
}

/** The one line of context the journey card carries for a stop: its notes, flattened to one line. */
function contextFor(item: Item): string {
  return withoutPhotoLines(item.notes).replace(/\s+/g, ' ').trim();
}

function rangeText(startMin: number, endMin: number): string {
  return minutesToLabel(startMin) + ' to ' + minutesToLabel(endMin);
}

export function buildDayList(input: DayListOptions): DayListData {
  const stops = orderedStops(input.items);
  // The day context the Journey renders and the List used to drop:
  // the day's note, and one "Staying at" line per stay covering
  // this day past its check in (the Journey's own words and filter).
  const note = input.day.note;
  const stayingLines = (input.stayPresence ?? [])
    .filter((presence) => !presence.isCheckInDay)
    .map((presence) => J.stayingAt(presence.propertyName));
  const zone = dayZoneFor(input.day, input.items, input.destinations);
  const zoneText = dayZoneTextFor(input.day, input.items, input.destinations);
  const times = deriveDaySpan(stops);
  const spanText =
    times.startMin === null || times.endMin === null
      ? J.openDay
      : minutesToLabel(times.startMin) + ' to ' + minutesToLabel(times.endMin);

  // The journey's own leave by rule for a stop's progress.
  const leaveByFor = (index: number): number | undefined =>
    leaveByTargetFor(stops, index, input.leaveByByItemId);

  // The stop's time words in this view. A loose daypart pick keeps
  // the journey's daypart word, with its duration spelled in words;
  // an untimed stop with a duration says that duration in words; a
  // timed stop keeps the journey's clock words exactly, except one
  // whose record carries no end: that states its length beside the
  // start instead of a bare start time. (The journey's own
  // looseTimeLabelFor and timeTextFor stay the source for what a
  // loose pick is and for every clock claim.)
  const listTimeTextFor = (item: Item): string => {
    const daypart = daypartOfPick(item);
    if (item.startMin === null && daypart !== null) {
      return (
        DAYPART_LABEL[daypart] +
        ' · ' +
        (item.durationMin !== null ? durationWords(item.durationMin) : J.noSetTime)
      );
    }
    if (item.startMin === null && item.durationMin !== null) {
      return durationWords(item.durationMin);
    }
    if (
      item.startMin !== null &&
      (item.endMin === null || item.endMin === item.startMin)
    ) {
      // A timed entry whose record carries no end must not read
      // as a bare start time (iteration 7, leg C): the sample tram
      // showed a lone "10:30 AM", which says when it leaves and
      // nothing about how long it takes. State its length in
      // words, or what stands in its place: for a Fixed item, the
      // fixed start itself, since the bare "No set length" beside
      // its Fixed badge read as a contradiction (iteration 10,
      // set K judging); for an Idea, that no length is set.
      return (
        minutesToLabel(item.startMin) +
        ' · ' +
        (item.durationMin !== null
          ? durationWords(item.durationMin)
          : item.kind !== 'bench'
            ? S.fixedStart
            : S.durationNotSet)
      );
    }
    return timeTextFor(item);
  };

  const stopRow = (item: Item, index: number, idea = false): DayListRow => {
    let timeText = listTimeTextFor(item);
    if (idea && item.durationMin === null) {
      // An Idea in the Ideas section states its length, or that
      // none is set (iteration 7, leg C): with a duration the time
      // words already spell it in words on every path above, but
      // with none the honest words are about the duration, not a
      // missing clock time. A daypart pick keeps its daypart word.
      const daypart = daypartOfPick(item);
      timeText =
        daypart !== null
          ? DAYPART_LABEL[daypart] + ' · ' + S.durationNotSet
          : S.durationNotSet;
    }
    // On a day that is not today the clock is silenced, the same
    // guard the Journey applies (nowMin -1): every stop reads as
    // not yet begun, so none wears ended or in progress state.
    const clockMin = input.isToday === false ? -1 : input.nowMin;
    const progress = progressFor(item, clockMin, leaveByFor(index));
    let remaining: { targetMin: number; min: number } | null = null;
    if (progress.state === 'now' && item.startMin !== null) {
      const target = fillTargetFor(item, leaveByFor(index));
      if (target !== null && target > clockMin) {
        remaining = { targetMin: target, min: Math.ceil(target - clockMin) };
      }
    }
    // No "Upcoming": a future stop's time and title already say
    // where it sits, and the word sat on nearly every row. The
    // states that carry something stay: done, ended, in progress.
    // Defect 30: standbys for this stop row
    const rowStandbys: { item: Item; past: boolean }[] = [];
    if (item.status !== 'done') {
      const standbys = input.standbysByTargetId?.get(item.id) ?? [];
      if (standbys.length > 0) {
        const isPast = progress.state === 'past';
        for (const sb of standbys) {
          rowStandbys.push({ item: sb, past: isPast });
        }
      }
    }

    const stateText =
      item.status === 'done'
        ? J.done
        : progress.state === 'past'
          ? J.ended
          : progress.state === 'now'
            ? remaining !== null
              ? J.minutesLeft(minutesToLabel(remaining.targetMin), remaining.min)
              : J.inProgress
            : '';
    const title = item.title.trim() !== '' ? item.title : J.untitledStop;
    const kindLabel = J.kindLabel(item.kind);
    const context = contextFor(item);
    return {
      type: 'stop',
      item,
      timeText,
      title,
      kindLabel,
      // Corrected by the run pass at the end of buildDayList,
      // once the whole rendered sequence is known.
      kindTag: true,
      fixed: item.kind !== 'bench',
      stay: item.kind === 'booking' && item.booking?.subtype === 'hotel',
      stateText,
      context,
      standbys: rowStandbys,
      text:
        timeText +
        '. ' +
        title +
        '. ' +
        kindLabel +
        (stateText ? '. ' + stateText : '') +
        '.' +
        (context ? ' ' + context : ''),
    };
  };

  const branchRow = (
    branch: Branch,
    memberIndexes: number[],
    startMin: number,
    endMin: number,
  ): DayListRow => {
    // A fork of untimed loose daypart picks: the segment's span is
    // window geometry the layout seated the picks in, not a clock
    // time anyone set. The journey's fork cards speak the daypart
    // for such picks, never the window derived span, and so does
    // this row: the first member's loose label is the time text.
    const memberItems = memberIndexes.map((j) => stops[j]);
    const looseLabel =
      memberItems.length > 0 &&
      memberItems.every((m) => m.startMin === null) &&
      looseTimeLabelFor(memberItems[0]) !== null
        ? listTimeTextFor(memberItems[0])
        : null;
    const timeText = looseLabel ?? rangeText(startMin, endMin);
    // The option's member stops, from the segment's own member
    // indexes into the builder's ordered stops (dropped items are
    // already out of that ordering). Every per option derivation
    // below reads this one list, and the row carries it to the
    // rendering, so membership is decided exactly once, here.
    const membersFor = (optionId: string): Item[] =>
      memberIndexes
        .map((j) => stops[j])
        .filter((item) => item.branchOptionId === optionId);
    const titlesFor = (option: Branch['options'][number]): string => {
      const members = membersFor(option.id);
      // A lone stop whose title only restates the option's own
      // name adds nothing after the label (iteration 10, set K
      // judging: "MAAT museum (if wet): MAAT museum" read the
      // name twice in one breath), so the line drops it and
      // reads label, condition, and length. An option holding
      // several stops keeps every name.
      if (members.length === 1) {
        const only = members[0].title.trim() !== '' ? members[0].title : J.untitledStop;
        const suffix = /^(.*?)\s*(\(if [^()]*\))\s*$/.exec(option.label.trim());
        const name = suffix ? suffix[1] : option.label;
        if (only === name || only === option.label) return '';
      }
      return members
        .map((item) => (item.title.trim() !== '' ? item.title : J.untitledStop))
        .join(', ');
    };
    // The option's own length, from the stops it holds: the span
    // of its timed stops, or the sum of its untimed stops' stated
    // durations. Anything less complete states nothing: a fork
    // option's length is never guessed from the fork's shared
    // window, because the two sides can differ.
    const durationFor = (optionId: string): string | null => {
      const members = membersFor(optionId);
      if (members.length === 0) return null;
      if (members.every((m) => m.startMin !== null && m.endMin !== null)) {
        const span =
          Math.max(...members.map((m) => m.endMin as number)) -
          Math.min(...members.map((m) => m.startMin as number));
        return span > 0 ? durationWords(span) : null;
      }
      if (members.every((m) => m.durationMin !== null)) {
        const total = members.reduce((sum, m) => sum + (m.durationMin as number), 0);
        return total > 0 ? durationWords(total) : null;
      }
      return null;
    };
    // The fork as its own block: every option gets its own line
    // (label, then the stops it holds after a colon, never nested
    // parentheses, then the option's own length in words), and one
    // resolution line says how it settles: the pick when one is
    // made, the pivot contract for an unchosen weather fork, or
    // that it is still to pick. The label splits into its
    // name and its condition suffix ("(if dry)") so the rendering
    // can bold the condition (iteration 7, leg C: the option lines
    // read dense as one unbroken run of words).
    const options = branch.options.map((o) => {
      const suffix = /^(.*?)\s*(\(if [^()]*\))\s*$/.exec(o.label.trim());
      return {
        label: o.label,
        name: suffix ? suffix[1] : o.label,
        condition: suffix ? suffix[2] : null,
        titles: titlesFor(o),
        durationText: durationFor(o.id),
        members: membersFor(o.id).map((item) => ({
          id: item.id,
          title: item.title.trim() !== '' ? item.title : J.untitledStop,
        })),
      };
    });
    const selected =
      branch.options.find((o) => o.id === branch.selectedOptionId) ?? null;
    // An unchosen weather fork carries the pivot contract, not a
    // bare "pick one" (iteration 7, leg C): "Pick one on the day"
    // as the only instruction contradicts the pivot card, where
    // the app picks the side that fits when the forecast settles
    // and a pick of your own locks it. The list states the same
    // contract in short form. A fork the pivot engine does not
    // claim (isPivotBranch is its own test) keeps the plain words.
    const resolution = selected
      ? J.goingWith(selected.label)
      : isPivotBranch(branch, stops)
        ? S.forkContract
        : J.pickOne;
    const optionText = options
      .map(
        (o) =>
          o.label +
          (o.titles ? ': ' + o.titles : '') +
          (o.durationText ? ' · ' + o.durationText : ''),
      )
      .join('. ');
    return {
      type: 'branch',
      branch,
      timeText,
      chosenLabel: selected ? selected.label : null,
      alternativeLabels: selected
        ? branch.options.filter((o) => o.id !== selected.id).map((o) => o.label)
        : branch.options.map((o) => o.label),
      options,
      resolution,
      text:
        timeText +
        '. ' +
        J.choiceTag +
        ': ' +
        branch.label +
        '. ' +
        optionText +
        '. ' +
        resolution +
        '.',
    };
  };

  // The timed account of the day is the journey track itself: its
  // segments, in its order (stops, loose picks, forks, gaps, and
  // protected spans). No second ordering or timing computation.
  const layout = layoutTrack({
    stops,
    branches: input.branches,
    protectedSpans: protectedSpansOf(input.day),
    leaveByByItemId: input.leaveByByItemId,
  });
  const rows: DayListRow[] = [];
  const placed = new Set<number>();
  for (let segIndex = 0; segIndex < layout.segments.length; segIndex++) {
    const seg = layout.segments[segIndex];
    if (seg.type === 'stop' || seg.type === 'loose') {
      placed.add(seg.stopIndex);
      rows.push(stopRow(stops[seg.stopIndex], seg.stopIndex));
    } else if (seg.type === 'fork') {
      for (const j of seg.memberIndexes) placed.add(j);
      rows.push(branchRow(seg.branch, seg.memberIndexes, seg.startMin, seg.endMin));
    } else if (seg.type === 'gap') {
      // A gap right after a stop segment starts, in the layout, at
      // that stop's DRAWN end, and the drawing falls back to start
      // plus 30 for an open ended stop. That fallback is geometry,
      // not a clock claim: the stop may still be in progress then.
      // The row's honest start is the stop's effective end by the
      // progress rule itself (fillTargetFor over leaveByFor: its own
      // end, else the next stop's leave by, else its duration).
      // Known: the gap starts there, and a target that leaves no
      // positive span leaves no unscheduled time row. Unknown: the
      // row states no start time, only the minute the unscheduled
      // time runs to.
      let startMin = seg.startMin;
      let startKnown = true;
      const prev = segIndex > 0 ? layout.segments[segIndex - 1] : undefined;
      if (prev && prev.type === 'stop') {
        const effectiveEnd = fillTargetFor(
          stops[prev.stopIndex],
          leaveByFor(prev.stopIndex),
        );
        if (effectiveEnd === null) startKnown = false;
        else startMin = effectiveEnd;
      }
      if (!startKnown) {
        rows.push({
          type: 'gap',
          startMin: seg.startMin,
          endMin: seg.endMin,
          timeText: null,
          lengthText: null,
          text: S.openTimeUntil(minutesToLabel(seg.endMin)),
        });
      } else if (startMin < seg.endMin) {
        // The gap states its length in words as well as its times:
        // a five hour span of unscheduled time is a fact about the
        // day, not a span the reader should have to subtract.
        const lengthText = S.openLength(seg.endMin - startMin);
        rows.push({
          type: 'gap',
          startMin,
          endMin: seg.endMin,
          timeText: rangeText(startMin, seg.endMin),
          lengthText,
          text:
            S.openTime(minutesToLabel(startMin), minutesToLabel(seg.endMin)) +
            '. ' +
            lengthText +
            '.',
        });
      }
    } else {
      const label = seg.label ?? J.doNothing;
      rows.push({
        type: 'protected',
        startMin: seg.startMin,
        endMin: seg.endMin,
        label,
        text: label + ', ' + rangeText(seg.startMin, seg.endMin),
      });
    }
  }
  // The untimed stops the track could not seat, in their own order
  // among the day's stops. An unscheduled Idea (a bench stop with
  // no clock time and no daypart seat) is not part of the day's
  // chronological account: it goes to the Ideas section. Any other
  // untimed stop (a booking or anchor with no set time) still rides
  // after the track, as before.
  const ideas: DayListRow[] = [];
  stops.forEach((item, index) => {
    if (item.startMin !== null || placed.has(index)) return;
    if (item.kind === 'bench') ideas.push(stopRow(item, index, true));
    else rows.push(stopRow(item, index));
  });
  // The Idea tag run pass (iteration 11, leg C): each rendered
  // list is one group, walked in render order through the
  // journey's one rule. A stop row contributes its kind; every
  // other row (fork, gap, protected span) ends a run, as does a
  // Fixed stop. Only a run's first Idea row renders the kind word
  // in its sub line; in the Ideas section, whose heading already
  // names the kind, that is the first row only.
  const markKindTags = (list: DayListRow[]): void => {
    const tags = kindTagForCards(
      list.map((row) => (row.type === 'stop' ? row.item.kind : null)),
    );
    list.forEach((row, i) => {
      if (row.type === 'stop') row.kindTag = tags[i];
    });
  };
  markKindTags(rows);
  markKindTags(ideas);
  // The lodging band: where the traveler sleeps is context for the
  // day, not a timed stop. One band per covering stay past check in
  // ("Night 2 of 4") and one per check out morning. The check in day
  // keeps its booking row (its time anchors the day) but the row is
  // drawn as lodging, see stopRow's stay flag.
  const stayBands: StayBand[] = [
    ...(input.stayPresence ?? [])
      .filter((presence) => !presence.isCheckInDay)
      .map((presence) => ({
        propertyName: presence.propertyName,
        label:
          presence.night != null && presence.nights != null
            ? 'Night ' + presence.night + ' of ' + presence.nights
            : 'Tonight',
        text: J.stayingAt(presence.propertyName),
      })),
    ...(input.stayCheckOuts ?? []).map((out) => ({
      propertyName: out.propertyName,
      label: 'Check out today',
      text: 'Check out of ' + out.propertyName,
    })),
  ];
  return { spanText, note, stayingLines, stayBands, zone, zoneText, rows, ideas };
}

// --- The list rendering ---------------------------------------------------------

export interface DayListHandle {
  update: (next: DayListOptions) => void;
  destroy: () => void;
}

export function mount(container: HTMLElement, options: DayListOptions): DayListHandle {
  let state: DayListOptions = { ...options };
  const root = document.createElement('section');
  root.className = 'day-list';
  root.setAttribute('aria-label', S.heading);
  container.appendChild(root);
  let destroyed = false;

  function render(): void {
    if (destroyed) return;
    // A re render rebuilds every node; if the traveler's focus
    // sits on a stop's select button, remember its item so focus
    // lands back on the replacement instead of being dropped to
    // the page top, the Journey's discipline. The button carries
    // no id of its own; its row does.
    const active = document.activeElement as HTMLElement | null;
    let focusItemId: string | null = null;
    if (active && root.contains(active)) {
      const holder = active.closest('[data-item-id]');
      focusItemId =
        (holder as HTMLElement | null)?.dataset?.itemId ?? active.dataset?.itemId ?? null;
    }
    root.replaceChildren();
    const data = buildDayList(state);
    const place = heroPlaceFor(state.day, state.items, state.destinations);
    const header = document.createElement('header');
    header.className = 'day-list__dayhead';
    // The same three blocks as the journey header (iteration 4,
    // item 2): date and place on the overline, the day theme alone
    // in the display serif, then the span in caption sans.
    const headDate = document.createElement('span');
    headDate.className = 'day-list__dayhead-date';
    headDate.textContent = dateLabel(state.day.date) + (place ? ' · ' + place : '');
    header.appendChild(headDate);
    const dayTitle = state.day.title.trim();
    if (dayTitle !== '') {
      const headMain = document.createElement('span');
      headMain.className = 'day-list__dayhead-main';
      headMain.textContent = dayTitle;
      header.appendChild(headMain);
    }
    const headSpan = document.createElement('span');
    headSpan.className = 'day-list__dayhead-span';
    headSpan.textContent = data.spanText;
    header.appendChild(headSpan);
    if (data.zoneText) {
      const headZone = document.createElement('span');
      headZone.className = 'day-list__dayhead-zone';
      headZone.textContent = data.zoneText;
      header.appendChild(headZone);
    }
    root.appendChild(header);
    // The sticky one line collapse on scroll (iteration 12).
    registerDayHead(header);

    // The day context, in the Journey's order and words: the day's
    // note, then one slim "Staying at" line per covering stay. Both
    // render even on a day with no rows, as the Journey renders
    // them before its own empty state.
    if (data.note) {
      const note = document.createElement('p');
      note.className = 'day-list__day-note';
      note.textContent = data.note;
      root.appendChild(note);
    }
    for (const band of data.stayBands) {
      const el = document.createElement('p');
      el.className = 'day-list__staying stay-band';
      el.setAttribute('aria-label', band.text);
      const label = document.createElement('span');
      label.className = 'stay-band__label';
      label.textContent = band.label;
      const name = document.createElement('span');
      name.className = 'stay-band__name';
      name.textContent = band.text;
      el.append(label, name);
      root.appendChild(el);
    }

    if (data.rows.length === 0 && data.ideas.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'day-list__empty';
      const wrapper = document.createElement('div');
      wrapper.className = 'empty-state empty-state--empty-day';
      const art = document.createElement('span');
      art.className = 'day-list__empty-art';
      art.innerHTML = emptyArt('empty-day');
      wrapper.appendChild(art);
      const bodyP = document.createElement('p');
      bodyP.className = 'empty-state__body';
      bodyP.textContent = S.emptyDay;
      wrapper.appendChild(bodyP);
      const demo = buildDemo('empty-day', wrapper);
      if (demo) wrapper.appendChild(demo);
      empty.appendChild(wrapper);
      root.appendChild(empty);
      return;
    }

    // Structured rows: a primary line (time, then the name in
    // bold) and, when there is anything more to say, a lighter
    // line under it. The markup is the visual structure: one li
    // per entry, its lines as spans inside it, so a screen reader
    // meets exactly what the eye meets.
    const mainLine = (timeText: string, name: string, bold: boolean): HTMLElement => {
      const main = document.createElement('span');
      main.className = 'day-list__row-main';
      const time = document.createElement('span');
      time.className = 'day-list__time';
      // "Fixed start" is a wordy restatement of the lock; it rides in
      // its own span so the compact Simple view can leave it out.
      const fixedTail = ' · ' + S.fixedStart;
      if (timeText.endsWith(fixedTail)) {
        time.appendChild(document.createTextNode(timeText.slice(0, -fixedTail.length)));
        const note = document.createElement('span');
        note.className = 'day-list__time-note';
        note.textContent = fixedTail;
        time.appendChild(note);
      } else {
        time.textContent = timeText;
      }
      main.appendChild(time);
      // A real separator between the time words and the name
      // (iteration 8, set I judging): a bare space let a time text
      // ending in words run straight into the title, as in
      // "10:30 AM · No set length Tram or train to Belém". The
      // middot is the same join the sub line below uses.
      main.appendChild(document.createTextNode(' · '));
      const title = document.createElement(bold ? 'strong' : 'span');
      title.className = 'day-list__title';
      title.textContent = name;
      main.appendChild(title);
      return main;
    };
    const subLine = (parts: string[]): HTMLElement | null => {
      const kept = parts.filter((p) => p !== '');
      if (kept.length === 0) return null;
      const sub = document.createElement('span');
      sub.className = 'day-list__row-sub';
      sub.textContent = kept.join(' · ');
      return sub;
    };
    const appendParts = (li: HTMLElement, parts: (HTMLElement | null)[]): void => {
      for (const part of parts) if (part) li.appendChild(part);
    };

    const stopContent = (row: Extract<DayListRow, { type: 'stop' }>): HTMLElement[] => {
      const parts: HTMLElement[] = [mainLine(row.timeText, row.title, true)];
      if (row.fixed) {
        // The one Fixed treatment (iteration 9): the badge leads
        // the sub line as an element, and the state and the context
        // (the item's notes, qualifier first) follow it as plain
        // text, joined the way the sub line always joins. The word
        // Fixed itself leaves the text run; the row's text field
        // still carries it for the plain text rendering.
        const sub = document.createElement('span');
        sub.className = 'day-list__row-sub';
        const badge = fixedBadgeElement();
        badge.style.color = KIND_TEXT_COLORS[row.item.kind];
        sub.appendChild(badge);
        const rest = [row.stateText, row.context].filter((p) => p !== '');
        if (rest.length > 0) {
          const note = document.createElement('span');
          note.className = 'day-list__row-note';
          note.textContent = ' · ' + rest.join(' · ');
          sub.appendChild(note);
        }
        parts.push(sub);
        return parts;
      }
      const sub = subLine([
        row.kindTag ? row.kindLabel : '',
        row.stateText,
        row.context,
      ]);
      if (sub) parts.push(sub);
      return parts;
    };

    const rowElement = (row: DayListRow): HTMLElement => {
      const li = document.createElement('li');
      li.className = 'day-list__row day-list__row--' + row.type;
      if (row.type === 'stop' && row.stay) li.classList.add('day-list__row--stay');
      if (row.type === 'stop') {
        // The row carries its item's id (iteration 11, leg A):
        // the change review's recap link finds the changed
        // item's row by it, as the Journey finds its card.
        li.dataset.itemId = row.item.id;
        const content = stopContent(row);
        if (state.onSelect) {
          // The stop's detail must be reachable from the list too:
          // the row's whole content becomes a button inside the li,
          // as the journey's stop buttons select their item. Branch
          // members carry the same affordance on their own elements
          // (see the branch rows below); gap rows stay plain.
          const onSelect = state.onSelect;
          const item = row.item;
          const select = document.createElement('button');
          select.type = 'button';
          select.className = 'day-list__row-select';
          for (const part of content) select.appendChild(part);
          select.addEventListener('click', () => onSelect(item));
          li.appendChild(select);
          li.appendChild(moreActionsButton(item.title, 'data-stop-more'));
        } else {
          appendParts(li, content);
        }
        // Defect 30: substitute chips on this stop's row
        if (row.standbys.length > 0) {
          for (const sb of row.standbys) {
            if (state.onSelectStandby) {
              const chip = document.createElement('button');
              chip.type = 'button';
              chip.className = 'substitute-chip' + (sb.past ? ' substitute-chip--past' : '');
              chip.textContent = '⤶ ' + sb.item.title;
              const cb = state.onSelectStandby;
              const target = row.item;
              const idea = sb.item;
              chip.addEventListener('click', () => cb(idea, target));
              li.appendChild(chip);
            } else {
              const chip = document.createElement('span');
              chip.className = 'substitute-chip' + (sb.past ? ' substitute-chip--past' : '');
              chip.textContent = '⤶ ' + sb.item.title;
              li.appendChild(chip);
            }
          }
        }
      } else if (row.type === 'branch') {
        appendParts(li, [
          mainLine(row.timeText, J.choiceTag + ': ' + row.branch.label, true),
        ]);
        for (const option of row.options) {
          // The members are the builder's own list, carried on
          // the row: membership was decided once, by the builder,
          // whose stop ordering excludes dropped items. Filtering
          // the raw items here instead would resurrect dropped
          // members the builder deliberately left out.
          const members = option.members;
          // A lone member whose title only restated the option's
          // name has no member text of its own (its line below
          // carries no titles): the line itself is that member's
          // element. It is decided before the line is built, so
          // that with a select handler the line can be the member's
          // button, as a named member's element is below.
          const loneMember =
            !option.titles && members.length === 1 ? members[0] : null;
          const line = document.createElement(
            loneMember && state.onSelect ? 'button' : 'span',
          );
          line.className = 'day-list__option';
          if (loneMember) {
            line.className += ' day-list__option-member';
            line.dataset.itemId = loneMember.id;
            if (state.onSelect) {
              const onSelect = state.onSelect;
              const member = loneMember;
              (line as HTMLButtonElement).type = 'button';
              line.className +=
                ' day-list__member-select day-list__member-select--line';
              line.addEventListener('click', () => {
                const full = state.items.find((i) => i.id === member.id);
                if (full) onSelect(full);
              });
            }
          }
          // The condition suffix is bold, so the eye lands on the
          // one word that tells the two sides apart; the option's
          // own length closes its line. The parts join to exactly
          // the row's text for this option.
          line.appendChild(document.createTextNode(option.name));
          if (option.condition) {
            line.appendChild(document.createTextNode(' '));
            const condition = document.createElement('strong');
            condition.className = 'day-list__option-condition';
            condition.textContent = option.condition;
            line.appendChild(condition);
          }
          // Each member stop carries its own item id on its own
          // element, so the change mark can reach a fork member in
          // the list form too, as it reaches a stop row. The
          // rendered text is unchanged: the members' titles joined
          // exactly as the row's text joins them. With a select
          // handler the member's element is a button firing it, the
          // same inspect affordance an ordinary stop row carries:
          // a fork member is openable from the list, not only from
          // the journey.
          if (option.titles && members.length > 0) {
            line.appendChild(document.createTextNode(': '));
            members.forEach((member, k) => {
              if (k > 0) line.appendChild(document.createTextNode(', '));
              const memberEl = document.createElement(
                state.onSelect ? 'button' : 'span',
              );
              memberEl.className = 'day-list__option-member';
              memberEl.dataset.itemId = member.id;
              memberEl.textContent =
                member.title.trim() !== '' ? member.title : J.untitledStop;
              if (state.onSelect) {
                const onSelect = state.onSelect;
                (memberEl as HTMLButtonElement).type = 'button';
                memberEl.className += ' day-list__member-select';
                memberEl.addEventListener('click', () => {
                  const full = state.items.find((i) => i.id === member.id);
                  if (full) onSelect(full);
                });
              }
              line.appendChild(memberEl);
            });
          } else if (option.titles) {
            line.appendChild(document.createTextNode(': ' + option.titles));
          }
          if (option.durationText) {
            line.appendChild(document.createTextNode(' · ' + option.durationText));
          }
          li.appendChild(line);
        }
        appendParts(li, [subLine([row.resolution])]);
      } else if (row.type === 'gap') {
        if (row.timeText !== null) {
          appendParts(li, [mainLine(row.timeText, J.openTime, false)]);
        } else {
          const main = document.createElement('span');
          main.className = 'day-list__row-main';
          main.textContent = S.openTimeUntil(minutesToLabel(row.endMin));
          li.appendChild(main);
        }
        appendParts(li, [subLine(row.lengthText ? [row.lengthText] : [])]);
      } else {
        appendParts(li, [mainLine(rangeText(row.startMin, row.endMin), row.label, true)]);
      }
      return li;
    };

    if (data.rows.length > 0) {
      const list = document.createElement('ul');
      list.className = 'day-list__list';
      for (const row of data.rows) list.appendChild(rowElement(row));
      root.appendChild(list);
    }
    if (data.ideas.length > 0) {
      const heading = document.createElement('h2');
      heading.className = 'day-list__ideas-title';
      heading.textContent = S.ideasHeading;
      root.appendChild(heading);
      const ideas = document.createElement('ul');
      ideas.className = 'day-list__list day-list__list--ideas';
      for (const row of data.ideas) ideas.appendChild(rowElement(row));
      root.appendChild(ideas);
    }
    if (focusItemId !== null) {
      for (const li of Array.from(root.querySelectorAll<HTMLElement>('li'))) {
        if (li.dataset.itemId !== focusItemId) continue;
        const select = li.querySelectorAll<HTMLButtonElement>('button')[0];
        if (select) select.focus();
        break;
      }
    }
  }

  render();
  return {
    update(next) {
      if (destroyed) return;
      state = { ...next };
      render();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      root.remove();
    },
  };
}

// --- The List / Journey toggle ----------------------------------------------------
// One mount for the day view: the toggle plus whichever rendering
// the traveler picked. The host (app.ts) mounts this once in place
// of the journey mount; both renderings receive the very same
// options object, so both come from the same derivation.
//
// The map (parity build step 2) is a second toggle beside the
// rendering choice, present only when the host supplies map
// options: on wide screens the stage splits, list and map side by
// side; on a phone the map takes the stage while it is on. The
// selection is one selection on both surfaces: a stop picked in
// the list highlights its pin, and a pin tap selects the stop
// through the very same onSelect the list uses, so the host opens
// the block exactly as for a list tap.

/** The host's map supply for one day view mount. Every piece is
 *  data or a loader the host owns; the view itself fetches and
 *  writes nothing. */
export interface DayViewMapOptions {
  /** Catalog coordinates for an item, or null when the item's
   *  place is unknown: the item is then simply not a stop. */
  resolveCoords: (item: Item) => LatLng | null;
  /** The day's city catalog, for corridor discovery along the
   *  route line: the app's existing places data only. */
  corridorPlaces: readonly {
    id: string;
    name: string;
    lat: number | null;
    lng: number | null;
  }[];
  /** The routed line for these stops, or null when it cannot be
   *  computed (offline, service failure): the map degrades to
   *  straight lines and states no numbers. */
  loadRoute: (stops: readonly DayStop[]) => Promise<DayRoute | null>;
  /** Builds a route optimization proposal on demand: the review
   *  to present plus the apply that lands it (through the host's
   *  own undoable writes), or null when the current order already
   *  travels the least. Absent: no optimize action. */
  buildOptimizeProposal?: () => Promise<{
    review: ChangeReview;
    apply: () => Promise<void>;
  } | null>;
  /** Where the day stands and, when shared, where the traveler is. */
  live?: DayMapLive;
  /** Present when location is off: the map offers "Show where I am". */
  onLocate?: () => void;
  /** Overrides the stored map choice for this mount (tests). */
  initialMapOn?: boolean;
  /** Fog of war: the day's walked track points, drawn on the map
   *  as a polyline layer. Absent or empty: no track layer. */
  trackPoints?: readonly LatLng[];
  /** Fog of war: clears the day's recorded track. Present only
   *  when the day has one; the map offers the action. */
  onClearTrack?: () => void;
  /** Fog upgrade: the day's explored cells, encoded (core/fog-grid),
   *  for the map's fog layer. Absent or empty: no fog layer. */
  fogCellsEncoded?: string;
}

export interface DayViewOptions extends JourneyOptions {
  /** Overrides the stored choice for this mount (tests, previews). */
  initialMode?: DayViewMode;
  /** The map supply; absent, the day view is exactly as before. */
  map?: DayViewMapOptions;
}

export interface DayViewHandle {
  update: (next: DayViewOptions) => void;
  destroy: () => void;
  mode: () => DayViewMode;
}

// The sheet stops this far below the top when fully open: the three floating
// quick buttons live in that strip, over the map.
const FLOAT_BAR_CLEARANCE = 60;
/** The pills float over the top of the sheet; when they wrap to a second row the sheet stops below them. */
function floatBarClearance(): number {
  const bar = typeof document !== 'undefined' ? document.querySelector('.today-quickbar') : null;
  const bottom = bar && typeof bar.getBoundingClientRect === 'function' ? bar.getBoundingClientRect().bottom : 0;
  return Math.max(FLOAT_BAR_CLEARANCE, Math.round(bottom) + 8);
}

export function mountDayView(
  container: HTMLElement,
  options: DayViewOptions,
): DayViewHandle {
  let state: DayViewOptions = { ...options };
  let mode: DayViewMode = state.initialMode ?? getDayViewMode();
  let mapOn: boolean = state.map?.initialMapOn ?? getDayMapOn();
  let selectedItemId: string | null = null;
  const root = document.createElement('div');
  root.className = 'day-view';
  container.appendChild(root);
  let destroyed = false;
  let child: { update: (next: DayViewOptions) => void; destroy: () => void } | null = null;

  const toggle = document.createElement('div');
  toggle.className = 'day-view__toggle';
  toggle.setAttribute('role', 'group');
  toggle.setAttribute('aria-label', S.toggleLabel);
  const journeyBtn = document.createElement('button');
  journeyBtn.type = 'button';
  journeyBtn.className = 'day-view__toggle-btn';
  journeyBtn.dataset.mode = 'journey';
  journeyBtn.textContent = S.journey;
  const listBtn = document.createElement('button');
  listBtn.type = 'button';
  listBtn.className = 'day-view__toggle-btn';
  listBtn.dataset.mode = 'list';
  listBtn.textContent = S.list;
  const mapBtn = document.createElement('button');
  mapBtn.type = 'button';
  mapBtn.className = 'day-view__toggle-btn day-view__toggle-btn--map';
  mapBtn.dataset.mapToggle = 'true';
  mapBtn.textContent = S.map;
  toggle.append(journeyBtn, listBtn);
  const stage = document.createElement('div');
  stage.className = 'day-view__stage';
  const content = document.createElement('div');
  content.className = 'day-view__content';
  const mapPane = document.createElement('div');
  mapPane.className = 'day-view__map-pane';
  const mapMountEl = document.createElement('div');
  mapMountEl.className = 'day-view__map-mount';
  const mapReviewSlot = document.createElement('div');
  mapReviewSlot.className = 'day-view__map-review';
  mapPane.append(mapMountEl, mapReviewSlot);
  stage.append(content, mapPane);
  root.append(toggle, stage);

  // --- The map pane -------------------------------------------------------------
  let mapHandle: DayMapHandle | null = null;
  let mapStopsKey = '';
  let mapRoute: DayRoute | null = null;
  let mapSeq = 0;

  function stopsForState(): DayStop[] {
    if (!state.map) return [];
    return buildDayStops(
      state.items.filter((i) => i.dayId === state.day.id),
      state.map.resolveCoords,
    );
  }

  function stopsKey(stops: readonly DayStop[]): string {
    return stops
      .map((s) => s.item.id + '@' + s.coords.lat.toFixed(6) + ',' + s.coords.lng.toFixed(6))
      .join('|');
  }

  function corridorForState(
    stops: readonly DayStop[],
    route: DayRoute | null,
  ): CorridorCandidate[] {
    if (!state.map) return [];
    const line = route ? route.geometry : stops.map((s) => s.coords);
    const onDay = new Set(
      state.items.filter((i) => i.dayId === state.day.id).map((i) => i.title),
    );
    return corridorCandidates(line, state.map.corridorPlaces, onDay);
  }

  function mapOptionsFor(stops: readonly DayStop[], route: DayRoute | null) {
    return {
      stops,
      route,
      corridor: corridorForState(stops, route),
      selectedItemId,
      onSelect: (item: Item) => select(item),
      ...(state.map?.live ? { live: state.map.live } : {}),
      ...(state.map?.onLocate ? { onLocate: state.map.onLocate } : {}),
      ...(state.map?.trackPoints ? { trackPoints: state.map.trackPoints } : {}),
      ...(state.map?.fogCellsEncoded ? { fogCellsEncoded: state.map.fogCellsEncoded } : {}),
      ...(state.map?.onClearTrack ? { onClearTrack: state.map.onClearTrack } : {}),
      ...(state.map?.buildOptimizeProposal
        ? { onOptimize: () => void runOptimize() }
        : {}),
    };
  }

  function refreshMap(): void {
    if (!state.map) return;
    const stops = stopsForState();
    const key = stopsKey(stops);
    renderRail();
    if (!mapHandle) {
      mapRoute = null;
      mapStopsKey = key;
      mapHandle = mountDayMap(mapMountEl, mapOptionsFor(stops, null), defaultDayMapAdapterFactory);
      if (lastVisible) mapHandle.setBottomInset(lastVisible);
    } else if (key !== mapStopsKey) {
      mapRoute = null;
      mapStopsKey = key;
      mapHandle.update(mapOptionsFor(stops, null));
    } else {
      mapHandle.update(mapOptionsFor(stops, mapRoute));
      return;
    }
    // Load the routed line for this stop sequence; the service
    // behind loadRoute caches on device, so a sequence already
    // routed costs no request. A late answer for a superseded
    // sequence is dropped by the seq guard.
    const seq = ++mapSeq;
    const mapSupply = state.map;
    void mapSupply
      .loadRoute(stops)
      .then((route) => {
        if (destroyed || !mapOn || seq !== mapSeq || !mapHandle) return;
        mapRoute = route;
        mapHandle.update(mapOptionsFor(stopsForState(), route));
        if (chromeInSheet) renderDigest();
        renderRail();
      })
      .catch(() => undefined);
  }

  function teardownMap(): void {
    mapSeq += 1;
    if (mapHandle) mapHandle.destroy();
    mapHandle = null;
    mapRoute = null;
    mapStopsKey = '';
    mapReviewSlot.replaceChildren();
  }

  async function runOptimize(): Promise<void> {
    const supply = state.map?.buildOptimizeProposal;
    if (!supply || destroyed) return;
    const proposal = await supply();
    if (destroyed || !mapOn) return;
    mapReviewSlot.replaceChildren();
    if (!proposal) {
      const note = document.createElement('p');
      note.className = 'day-view__map-note';
      note.textContent = S.optimizeNoBetter;
      mapReviewSlot.appendChild(note);
      return;
    }
    mapReviewSlot.appendChild(
      renderChangeReview(proposal.review, {
        onApply: () => {
          void (async () => {
            await proposal.apply();
            if (!destroyed) mapReviewSlot.replaceChildren();
          })();
        },
        onCancel: () => {
          mapReviewSlot.replaceChildren();
        },
      }),
    );
  }

  // --- Selection: one selection on both surfaces ---------------------------------
  function select(item: Item): void {
    selectedItemId = item.id;
    if (mapHandle) mapHandle.setSelected(item.id);
    if (chromeInSheet) renderDigest();
    renderRail();
    state.onSelect?.(item);
  }

  function effectiveOptions(): DayViewOptions {
    return { ...state, onSelect: (item: Item) => select(item) };
  }

  // The map's bottom sheet (ui/sheet-drag.ts): with the map on, the
  // mode switch and the day sit in a sheet over the full screen map.
  const sheetHandle = document.createElement('button');
  sheetHandle.type = 'button';
  sheetHandle.className = 'day-view__sheet-handle';
  sheetHandle.setAttribute('aria-label', 'Resize the day panel');
  let sheetCtl: SheetHandle | null = null;
  let sheetEl: HTMLElement | null = null;
  let chromeInSheet = false;
  let lastVisible = 0;
  // The time strip and card rail at the top of the sheet (ui/map-rail.ts): the page sheet's peek.
  const rail = mountMapRail((id) => {
    const stop = stopsForState().find((st) => st.item.id === id);
    if (stop) select(stop.item);
  });
  function renderRail(): void {
    if (!state.map) return;
    const stops = stopsForState();
    const model = buildDayMapModel(stops, mapRoute, selectedItemId);
    rail.update(buildRailModel(stops, model.legs.map((l) => l?.label ?? null), selectedItemId));
  }

  // The sheet's digest: what the map day needs at each snap, so the
  // information compresses instead of being clipped. Peek shows the
  // day line and a strip of numbered stops, half shows one compact
  // row per stop, full hands over to the whole day view.
  const digest = document.createElement('div');
  digest.className = 'map-digest';
  function renderDigest(): void {
    digest.replaceChildren();
    if (!state.map) return;
    const stops = stopsForState();
    const model = buildDayMapModel(stops, mapRoute, selectedItemId);
    const head = document.createElement('div');
    head.className = 'map-digest__head';
    const text = document.createElement('div');
    const eyebrow = document.createElement('p');
    eyebrow.className = 'map-digest__eyebrow';
    eyebrow.textContent = dateLabel(state.day.date);
    const title = document.createElement('h2');
    title.className = 'map-digest__title';
    title.textContent = state.day.title;
    text.append(eyebrow, title);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'map-digest__close';
    close.textContent = 'Close map';
    close.addEventListener('click', () => mapBtn.click());
    head.append(text, close);
    const meta = document.createElement('p');
    meta.className = 'map-digest__meta';
    meta.textContent =
      stops.length + (stops.length === 1 ? ' stop' : ' stops') +
      (mapRoute ? ' \u00B7 ' + model.summary.replace(S_TRAVEL_PREFIX, '') : '');
    const strip = document.createElement('ol');
    strip.className = 'map-digest__strip';
    const list = document.createElement('ol');
    list.className = 'map-digest__list';
    stops.forEach((stop, i) => {
      const leg = model.legs[i];
      for (const [host, cls] of [[strip, 'chip'], [list, 'row']] as const) {
        const li = document.createElement('li');
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'map-digest__' + cls + (stop.item.id === selectedItemId ? ' is-selected' : '') + (stop.fixed ? ' is-fixed' : '');
        b.setAttribute('aria-label', stop.number + ', ' + stop.item.title + ', ' + timeTextFor(stop.item));
        const num = document.createElement('span');
        num.className = 'map-digest__num';
        num.textContent = String(stop.number);
        const name = document.createElement('span');
        name.className = 'map-digest__name';
        name.textContent = stop.item.title;
        const when = document.createElement('span');
        when.className = 'map-digest__when';
        when.textContent = timeTextFor(stop.item);
        if (cls === 'row') {
          const body = document.createElement('span');
          body.className = 'map-digest__body';
          const sub = document.createElement('span');
          sub.className = 'map-digest__sub';
          sub.append(when);
          if (leg && leg.label) {
            const l = document.createElement('span');
            l.className = 'map-digest__leg';
            l.textContent = '\u2192 ' + leg.label;
            sub.append(l);
          }
          body.append(name, sub);
          b.append(num, body);
        } else {
          b.append(num, name);
        }
        b.addEventListener('click', () => select(stop.item));
        li.appendChild(b);
        host.appendChild(li);
      }
    });
    digest.append(head, meta, strip, list);
  }
  // In the app the sheet is the whole Today page (its main element): the
  // map sits on top with the day and its Now and Next cards scrolling
  // below it, so one screen holds everything. Without a main (tests,
  // previews) the day content is the sheet, as before.
  function placeChrome(): void {
    const sheetOn = mapOn && !!state.map && typeof content.insertBefore === 'function';
    const page = typeof root.closest === 'function' ? (root.closest('main') as HTMLElement | null) : null;
    if (sheetOn) {
      if (!sheetCtl) {
        sheetEl = page ?? content;
        sheetEl.dataset.dayMapSheet = 'on';
        sheetCtl = attachSheetDrag(sheetEl, sheetHandle, page ? 'quarter' : 'half', page ? 168 : 252, (_name, visible) => {
          lastVisible = visible;
          mapHandle?.setBottomInset(visible);
        }, page ? floatBarClearance : 0, page ? DAY_DETENTS : undefined, !!page);
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => sheetCtl?.snap(sheetCtl.current()));
      }
      if (sheetEl === content) {
        chromeInSheet = true;
        content.insertBefore(toggle, content.firstChild);
        content.insertBefore(digest, content.firstChild);
        content.insertBefore(sheetHandle, content.firstChild);
        renderDigest();
      } else if (sheetEl) {
        sheetEl.insertBefore(sheetHandle, sheetEl.firstChild);
        sheetHandle.after(rail.element);
        renderRail();
      }
    } else {
      releaseSheet();
      if (chromeInSheet) {
        chromeInSheet = false;
        sheetHandle.remove();
        digest.remove();
        root.insertBefore(toggle, root.firstChild);
      }
    }
  }
  function releaseSheet(): void {
    if (sheetCtl) {
      sheetCtl.destroy();
      sheetCtl = null;
    }
    if (sheetEl) {
      sheetEl.style.removeProperty('--sheet-y');
      delete sheetEl.dataset.snap;
      delete sheetEl.dataset.dayMapSheet;
      sheetEl.classList.remove('sheet--dragging');
      sheetHandle.remove();
      rail.element.remove();
      sheetEl = null;
    }
  }

  let mapBtnAttached = false;
  function syncToggle(): void {
    journeyBtn.setAttribute('aria-pressed', mode === 'journey' ? 'true' : 'false');
    listBtn.setAttribute('aria-pressed', mode === 'list' ? 'true' : 'false');
    journeyBtn.className =
      'day-view__toggle-btn' + (mode === 'journey' ? ' day-view__toggle-btn--active' : '');
    listBtn.className =
      'day-view__toggle-btn' + (mode === 'list' ? ' day-view__toggle-btn--active' : '');
    const hasMap = !!state.map;
    if (hasMap && !mapBtnAttached) {
      toggle.appendChild(mapBtn);
      mapBtnAttached = true;
    }
    if (!hasMap && mapBtnAttached) {
      mapBtn.remove();
      mapBtnAttached = false;
    }
    mapBtn.setAttribute('aria-pressed', mapOn ? 'true' : 'false');
    mapBtn.className =
      'day-view__toggle-btn day-view__toggle-btn--map' +
      (mapOn ? ' day-view__toggle-btn--active' : '');
    root.className = 'day-view' + (mapOn && hasMap ? ' day-view--map-on' : '');
    mapPane.hidden = !(mapOn && hasMap);
    placeChrome();
  }

  function renderContent(): void {
    if (child) {
      child.destroy();
      child = null;
    }
    content.replaceChildren();
    if (mode === 'list') {
      child = mount(content, effectiveOptions());
    } else {
      child = mountJourney(content, effectiveOptions()) as JourneyHandle;
    }
    placeChrome();
  }

  function choose(next: DayViewMode): void {
    if (destroyed || next === mode) return;
    mode = next;
    setDayViewMode(next);
    syncToggle();
    renderContent();
  }
  journeyBtn.addEventListener('click', () => choose('journey'));
  listBtn.addEventListener('click', () => choose('list'));
  mapBtn.addEventListener('click', () => {
    if (destroyed || !state.map) return;
    mapOn = !mapOn;
    setDayMapOn(mapOn);
    syncToggle();
    if (mapOn) {
      refreshMap();
    } else {
      teardownMap();
    }
  });

  syncToggle();
  renderContent();
  if (mapOn && state.map) refreshMap();
  return {
    update(next) {
      if (destroyed) return;
      state = { ...next };
      syncToggle();
      // A same mode update goes to the standing child, whose own
      // update preserves what a rebuild would throw away (the
      // Journey's focus restore above all). Destroying and
      // remounting on every host update bypassed that restore
      // entirely; only a mode switch, in choose(), rebuilds.
      if (child) {
        child.update(effectiveOptions());
      } else {
        renderContent();
      }
      if (mapOn && state.map) {
        refreshMap();
      } else if (mapHandle) {
        teardownMap();
      }
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      teardownMap();
      releaseSheet();
      if (child) child.destroy();
      child = null;
      root.remove();
    },
    mode: () => mode,
  };
}
