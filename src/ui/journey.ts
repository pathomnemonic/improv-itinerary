// Journey day view: the day drawn as a journey on a true time scale
// (UI-SPEC.md, "Time scaled day view", binding Nov 28, 2026). The big
// photo hero is out; the day header is a slim line. The ribbon is the
// time axis: a stop's height is proportional to its duration, empty
// time is actual empty space on the ribbon carrying formed thought
// clouds of bench ideas, choices render as the one ribbon forking at
// full width into two half width option cards and rejoining, and the
// little backpacker walks the ribbon at the current time position,
// inked path behind him, pale sketched path ahead. Framework free.
// All user text is written with textContent, never innerHTML, because
// titles are user content on shared trips.
//
// Honesty rule (panel review): the backpacker's position is inferred
// from the plan, never from GPS. He always carries the "per the plan"
// caption so the app never pretends to know where the traveler is.
//
// Motion rule: the walker's stride, the gap clouds, and the fork pulse
// are CSS animations. They are decorative only: every state they show
// (progress, an open choice, an idea for a gap) is also stated in
// words on the same surface, and the stylesheet disables them under
// prefers-reduced-motion.

import { emptyArt } from './states';
import { moreActionsButton } from './long-press-menu';
import { buildDemo } from './empty-demos';
import {
  deriveDaySpan,
  freeSubSpans,
  protectedSpansOf,
  type Gap,
  type ProtectedSpan,
} from '../core/derive';
import { cityForDay } from '../core/jit';
import { DAYPART_LABEL, daypartOfPick, daypartWindow } from '../core/daypart';
import { authoredDayOrder } from '../core/day-order';
import { DEFAULT_BENCH_DURATION_MIN } from '../core/bench';
import { dateLabel, durationWords, minutesToLabel } from '../core/time';
import { zoneFor, zoneForCity } from '../core/tz';
import type { Branch, Day, Item, ItemKind } from '../core/types';
import type { LicenseLedgerEntry } from '../core/album';
import { resolveVariant } from './variants';
import { mascotGlyph, mascotPoseFor, type MascotPose } from './mascot';
import { balanceDueLabel } from './expansion';
import { fixedBadgeElement } from './fixed-badge';
import { registerDayHead } from './day-head';
import { LICENSE_LEDGER, PLACE_PHOTO_LEDGER, sizedPhotoRef } from '../data/license-ledger';
import { itemPhotoFor } from '../data/item-photos';
import { withoutPhotoLines } from '../core/photo-lines';
import { overrunMinutes, stretchLevel, stretchNote, shouldDrawIn } from '../core/journey-motion';

export const JOURNEY_STRINGS = {
  heading: 'Day journey',
  dayRuns: (start: string, end: string) => 'Day runs ' + start + ' to ' + end,
  dayStartsAt: (label: string) => 'Day starts at ' + label,
  dayFinished: 'No more scheduled plans today',
  openDay: 'Open day',
  stayingAt: (propertyName: string) => 'Staying at ' + propertyName,
  balanceDueAtProperty: (amount: string) => 'Balance due at property: ' + amount,
  empty: 'Nothing on the path yet.',
  youAreHere: 'You are here',
  // The now marker's visible tag word (iteration 8, set I
  // judging): the tag used to show the time alone, with "Now"
  // present only in the marker's aria label, so the eye met a
  // bare clock time on the rail and had to guess what it marked.
  // The tag now reads "Now · 9:20 AM".
  nowTag: 'Now',
  // The now marker's accessible name (iteration 6): the minute it
  // stands at, in the marker's own terms. Not a description of the
  // mascot drawing; the figure stays aria hidden and the time is
  // the fact.
  nowLabel: (label: string) => 'Now, ' + label,
  perThePlan: 'per the plan',
  done: 'Done',
  ended: 'Scheduled time ended',
  upcoming: 'Upcoming',
  inProgress: 'In progress, per the plan',
  noSetTime: 'No set time',
  // The remaining time, anchored to the plan it counts against
  // (iteration 6, set G judging): the planned end first, then the
  // approximate remainder. The old "About 40 min left, per the plan"
  // named neither the end nor the clock it was measured on. The
  // remainder is spelled in words since iteration 8, the app's one
  // duration system.
  minutesLeft: (targetLabel: string, min: number): string =>
    'Planned until ' + targetLabel + ' · about ' + durationWords(min) + ' left',
  // The elapsed bar's own name (iteration 10, set K judging): the
  // coral bar at the current card's bottom edge is the remaining
  // line's fact drawn, the share of the stop that has passed. It
  // used to be aria hidden and named nowhere, so the bar spoke
  // to no one: a screen reader met the fact only inside the
  // card's announcement, and a sighted reader could not tell
  // what the bar meant. The bar now names itself, with the
  // minutes passed where they are known (the stop in progress,
  // counted against the same target as the remaining line).
  elapsedBar: (elapsedMin: number | null): string =>
    'Time passed in this stop' +
    (elapsedMin !== null ? ': about ' + durationWords(elapsedMin) + ' so far' : ''),
  untitledStop: 'Untitled stop',
  choiceTag: 'Choice',
  pickOne: 'Pick one on the day',
  goingWith: (optionLabel: string) => 'Going with: ' + optionLabel,
  yourPick: 'Your pick',
  alternative: 'Alternative',
  // Unscheduled time label (iteration 15, set P judging): the span
  // is "unscheduled", matching the departure-horizon vocabulary
  // settled in iteration 14. The old "Open time" read as a claim
  // about availability; "Unscheduled time" names what the plan
  // actually says about the span: nothing is scheduled there.
  openTime: 'Unscheduled time',
  ideasForGap: 'Ideas for this gap',
  doNothing: 'Do nothing',
  // An unscheduled item says "No set time" (iteration 8, set I
  // judging): "Anytime" read as a claim about the place, that it
  // is open or available at any time, when the true claim is
  // about the plan, that it sets no time. The phrase was already
  // the app's own for the same fact (noSetTime below, the day
  // list), so the whole app now says it one way. The freedom the
  // old word reached for lives in the caption instead.
  anytime: 'No set time',
  anytimeToday: 'No set time',
  anytimeCaption: 'Fit these in when you like.',
  // Unscheduled time stated as a length reads "30 minutes
  // unscheduled" (iteration 15, set P judging, vocabulary pass):
  // the settled vocabulary from departure-horizon.ts. The old
  // "30 minutes open" survived from iteration 8; "open" can read
  // as costing nothing, and every other surface now says
  // "unscheduled" for the same fact. The word "buffer" is used
  // only where the label speaks of the plan's allowance for
  // getting somewhere; a bare gap pill names the time itself.
  freeTime: (duration: string): string => duration + ' unscheduled',
  photoCredit: (credit: string, license: string) =>
    'Photo: ' + credit + ' · ' + license,
  // The day view's credits disclosure (iteration 8): one quiet
  // summary line naming what opens, never the pooled paragraph.
  photoCredits: 'Photo credits',
  // The marker states the item's standing in the plan, never its
  // category (iteration 7, set H judging). Anchors and bookings
  // are both booked plans: the core says so in as many words
  // ("Bookings are fixed", core/derive.ts), and onboarding makes
  // the same split, the category in one slot (Flight, Hotel) and
  // the status Fixed, with its lock, in another (core/startup.ts,
  // anchorCategoryLabel beside ANCHOR_STATUS_LABEL). The old
  // mapping put the category word Booking in this slot beside
  // the status word Fixed, so one class of booked plan read as a
  // different class from the other. A booking stays distinct
  // without the word: its heavy border, its kind color, and the
  // booking details in its expansion all say what it is.
  kindLabel: (kind: ItemKind): string =>
    kind === 'bench' ? 'Idea' : 'Fixed',
  // Durations are spelled in words everywhere (iteration 8): the
  // shared formatter in core/time, the day list's system adopted
  // app wide. The short forms this used to print ("2 h",
  // "1 h 30 min") survive nowhere in user facing text.
  duration: (min: number): string => durationWords(min),
  // The mode word for a transfer whose own name carries none
  // (iteration 9, leg C): a ground transport booking titled with a
  // service number and a city still rides the ribbon as a transfer
  // row, and the row's mode slot needs a word to say.
  modeFallback: 'Transport',
};

const S = JOURNEY_STRINGS;

// Kind colors, set inline per stop as the --kind-color custom property so a
// future stylesheet can theme from the same source. Color is never the only
// signal: every stop also carries its kind label and bookings a heavy border.
export const KIND_COLORS: Record<ItemKind, string> = {
  booking: '#7c5cff',
  anchor: '#43a047',
  bench: '#f2a007',
};

// Text safe variants of the kind colors (accessibility audit). The bright
// KIND_COLORS fail 4.5:1 as text on a light card (violet 4.35, green 3.3,
// amber 2.1), so the kind label is written in these darkened variants and
// the time pill uses them as its background behind white text. The bright
// colors stay where they belong: borders, which carry no text. Every
// variant is at least 5:1 against white and against its own full
// fill wash; the tests pin the white ratio.
export const KIND_TEXT_COLORS: Record<ItemKind, string> = {
  booking: '#5f3df5',
  anchor: '#2a7030',
  bench: '#855700',
};

function channelLuminance(value255: number): number {
  const c = value255 / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function relativeLuminance(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return (
    0.2126 * channelLuminance(r) +
    0.7152 * channelLuminance(g) +
    0.0722 * channelLuminance(b)
  );
}

/** WCAG contrast ratio between two #rrggbb colors, 1 to 21. */
export function contrastRatio(hexA: string, hexB: string): number {
  const la = relativeLuminance(hexA);
  const lb = relativeLuminance(hexB);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

export interface ItemProgress {
  state: 'past' | 'now' | 'future';
  /** 0 before the stop starts, 1 once it has fully elapsed. */
  fraction: number;
}

/**
 * The minute a stop's fill aims at, or null when its length is unknown.
 * The chain is the settled rule (end, then leave by, then duration) with
 * one guard: a leave by at or before the stop's own start is a "leave
 * for this stop" time, not a moment inside it, so it can never be the
 * target. Without the guard such a stop showed Ended at full fill from
 * its first minute, and the duration fallback was never reached.
 */
export function fillTargetFor(item: Item, leaveByMin?: number): number | null {
  if (item.startMin === null) return null;
  if (item.endMin !== null) return item.endMin;
  if (leaveByMin !== undefined && leaveByMin > item.startMin) return leaveByMin;
  return item.durationMin !== null ? item.startMin + item.durationMin : null;
}

/**
 * How far a stop has elapsed at nowMin. The fill target comes from
 * fillTargetFor. A stop whose length is unknown reports state 'now' with
 * fraction 0: no fill is claimed for a span nobody measured. A done stop
 * is always full, whatever the clock says.
 */
export function progressFor(item: Item, nowMin: number, leaveByMin?: number): ItemProgress {
  if (item.status === 'done') return { state: 'past', fraction: 1 };
  if (item.startMin === null) return { state: 'future', fraction: 0 };
  const start = item.startMin;
  if (nowMin < start) return { state: 'future', fraction: 0 };
  const end = fillTargetFor(item, leaveByMin);
  if (end === null) return { state: 'now', fraction: 0 };
  if (end <= start || nowMin >= end) return { state: 'past', fraction: 1 };
  return { state: 'now', fraction: (nowMin - start) / (end - start) };
}

/**
 * The leave by minute a stop's fill may aim at: the leave by recorded for
 * the IMMEDIATE next timed stop, and nothing further away. If that stop has
 * no leave by recorded, the stop's own entry is the fallback; a later stop's
 * deadline is never borrowed, because filling toward it would overstate how
 * much of this stop is left.
 */
export function leaveByTargetFor(
  stops: readonly Item[],
  index: number,
  map: Record<string, number> | undefined,
): number | undefined {
  if (!map) return undefined;
  for (let j = index + 1; j < stops.length; j++) {
    const next = stops[j];
    if (next.startMin === null) continue;
    const nextLeaveBy = map[next.id];
    if (nextLeaveBy !== undefined) return nextLeaveBy;
    break;
  }
  return map[stops[index].id];
}

// ---------------------------------------------------------------------
// Stop treatments (iteration 9, set J judging, leg C): the ribbon
// differentiates what a stop IS. A destination (a place the traveler
// goes to be somewhere) keeps the rich photo card. A transfer (the
// leg that moves the traveler between places: a tram, a train, a
// walk across town, a ground transport booking) renders as one
// compact row, clearly lighter, showing its time and its mode. A
// bench idea keeps the treatment it has always had. Unscheduled time
// is neither: it stays the gap segment, a restrained empty interval
// whose pill spells its length.
// ---------------------------------------------------------------------

export type JourneyStopTreatment = 'destination' | 'transfer' | 'idea';

/**
 * The travel modes a transfer's name can carry, word to display word.
 * The list is deliberately tight: these are vehicles and ways of
 * moving, never things a traveler goes to see. A flight is absent on
 * purpose: in this app a flight is a booking with a ticket and
 * cutoffs, not a hop between places, and a plain anchor whose title
 * leads with Flight is as likely an attraction as a leg.
 */
const TRANSFER_MODE_WORDS: Record<string, string> = {
  tram: 'Tram',
  train: 'Train',
  metro: 'Metro',
  // Accented forms ride beside their plain spellings: the word
  // split below is Unicode aware, so a title's own letters reach
  // the table intact, accents and all (code pass round 2,
  // slice 1, claim 17).
  'métro': 'Metro',
  subway: 'Subway',
  underground: 'Underground',
  bus: 'Bus',
  coach: 'Coach',
  ferry: 'Ferry',
  taxi: 'Taxi',
  cab: 'Cab',
  shuttle: 'Shuttle',
  funicular: 'Funicular',
  gondola: 'Gondola',
  walk: 'Walk',
  ride: 'Ride',
  drive: 'Drive',
  cycle: 'Cycle',
  bike: 'Bike',
  'vélo': 'Bike',
  'straßenbahn': 'Tram',
};

/**
 * The mode a title names, or null when it names none. Only the
 * title's first three words are read: a transfer announces how it
 * moves up front ("Tram or train to Belém", "Metro from the
 * airport", "Night train to Porto", "The 28 tram"), while a place
 * that merely mentions a vehicle deeper in its name ("Fictional
 * grand circular tram tour of every hill") is a destination wearing
 * the word, and the limit keeps it one. Title word reading has
 * precedent in this app (the per place photo ledger and the
 * fallback art both match on title words); it steers visual weight
 * only, never data, and the expansion still carries everything.
 */
export function transferModeWordFor(title: string): string | null {
  // The split reads Unicode letters, not just a to z: an ASCII
  // only split broke "Métro" into "m" and "tro", so an accented
  // mode word could never reach the table (code pass round 2,
  // slice 1, claim 17). NFC first, so a title carrying its accents
  // as combining marks still composes into the table's forms.
  const words = title
    .normalize('NFC')
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((w) => w !== '');
  for (const word of words.slice(0, 3)) {
    const mode = TRANSFER_MODE_WORDS[word];
    if (mode) return mode;
  }
  return null;
}

/**
 * The mode word a stop's transfer row says, or null when the stop
 * is no transfer. A ground transport booking is a leg by what it
 * is, whatever its title says: its title's own mode word when it
 * carries one, the plain fallback word when it does not. A plain
 * anchor is a leg only when its title names the mode. Bookings of
 * every other subtype (a flight, a stay, a tour) and bench items
 * are never transfers by title: a bus tour is a destination, and a
 * bench walk is an experience, not a way of getting somewhere.
 */
export function transferModeFor(item: Item): string | null {
  if (item.booking?.subtype === 'transport') {
    return transferModeWordFor(item.title) ?? S.modeFallback;
  }
  if (item.kind === 'anchor') return transferModeWordFor(item.title);
  return null;
}

/** Which treatment a stop receives on the ribbon. */
export function journeyTreatmentFor(item: Item): JourneyStopTreatment {
  if (item.kind === 'bench') return 'idea';
  if (transferModeFor(item) !== null) return 'transfer';
  return 'destination';
}

/**
 * Which cards in one rendered group wear the Idea kind tag
 * (iteration 11, leg C, set L judging: the tag stood on every idea
 * card until it stopped informing). The input is the group's
 * rendered sequence, one slot per element in render order: a stop
 * card's kind, or null for any other rendered element (a gap, a
 * protected span, a fork, a transfer row). A RUN is a maximal run
 * of consecutive bench slots in that sequence: any other slot ends
 * it. Only the first card of a run wears the tag; where ideas and
 * planned items interleave, every idea is a run of one and wears
 * it, because there the tag is the only thing telling the two
 * apart. The card's spoken announcement is untouched: it states
 * the kind on every card, as the plain list's text account does.
 * Pure; the renderers and the plain list share the rule through
 * this one function so the two views cannot drift.
 */
export function kindTagForCards(
  slots: readonly (ItemKind | null)[],
): boolean[] {
  let inRun = false;
  return slots.map((kind) => {
    if (kind === 'bench') {
      const head = !inRun;
      inRun = true;
      return head;
    }
    inRun = false;
    return false;
  });
}

/** The stop's time said in words; an untimed stop says so, never blanks. */
export function timeTextFor(item: Item): string {
  if (item.startMin !== null) {
    const start = minutesToLabel(item.startMin);
    if (item.endMin !== null && item.endMin !== item.startMin) {
      return start + ' to ' + minutesToLabel(item.endMin);
    }
    return start;
  }
  if (item.durationMin !== null) return S.duration(item.durationMin);
  return S.noSetTime;
}

/**
 * One stop announced in the order a listener needs it: title, time, state,
 * kind. Set as the card's aria-label so the announcement stays truthful and
 * chronological whatever order the visual rows are in. Done is the
 * traveler's own mark; a stop whose time merely ran out has had its
 * scheduled time end, which is not completion. An unscheduled stop
 * reads No set time, never Upcoming. A transfer row passes its mode
 * word as kindText: on a leg between places the mode is the fact the
 * announcement should land on, not the plan standing.
 */
export function announcementFor(
  item: Item,
  progress: ItemProgress,
  remaining: { targetMin: number; min: number } | null,
  timeText?: string,
  kindText?: string,
): string {
  const stateText =
    item.status === 'done'
      ? S.done
      : progress.state === 'past'
        ? S.ended
        : progress.state === 'now'
          ? remaining !== null
            ? S.minutesLeft(minutesToLabel(remaining.targetMin), remaining.min)
            : S.inProgress
          : item.startMin === null
            ? S.anytime
            : S.upcoming;
  return (
    (item.title.trim() !== '' ? item.title : S.untitledStop) +
    '. ' +
    (timeText ?? timeTextFor(item)) +
    '. ' +
    stateText +
    '. ' +
    (kindText ?? S.kindLabel(item.kind)) +
    '.'
  );
}

/**
 * The time words for a loose daypart pick: its daypart and its
 * duration (or no set time), never a clock time. The pick has no
 * startMin and the card must not invent one; "Afternoon · 2 hours" is
 * the whole claim. Null for anything that is not a loose pick.
 */
export function looseTimeLabelFor(item: Item): string | null {
  const daypart = daypartOfPick(item);
  if (item.startMin !== null || daypart === null) return null;
  return DAYPART_LABEL[daypart] + ' · ' + timeTextFor(item);
}

/**
 * The place the day's hero showed, derived the way the album derives it
 * (cityForDay reads the day's own items first: where the traveler
 * sleeps, where the day's flights land, booking addresses; the day
 * title only when the items name nothing), then refined to the trip
 * destination or ledger place it names. Keying on the title alone
 * missed real days: "Belém and the riverside" names no city, but the
 * day belongs to Lisbon.
 */
export function heroPlaceFor(
  day: Day,
  items: readonly Item[],
  destinations?: readonly string[],
): string | null {
  const derived = cityForDay(day, items)?.city.trim() ?? '';
  if (derived) {
    const key = derived.toLowerCase();
    for (const destination of destinations ?? []) {
      if (destination && key.includes(destination.toLowerCase())) return destination;
    }
    for (const entry of LICENSE_LEDGER) {
      if (key.includes(entry.place.toLowerCase())) return entry.place;
    }
    return derived;
  }
  if (destinations && destinations.length === 1) return destinations[0];
  const title = day.title.trim();
  return title === '' ? null : title;
}

/**
 * The IANA zone the day's times are shown in, derived from the
 * day's place through the existing zone machinery (round 2 item
 * 10b): the zone of the city the day belongs to (cityForDay, via
 * CITY_ZONES), then of the header place (heroPlaceFor, which may
 * refine that city to a trip destination), and finally of the
 * day's flight endpoints (AIRPORT_ZONES, landing airport first,
 * as cityForDay prefers the landing city). Destinations only
 * speak through heroPlaceFor, which names one only when the day
 * itself does (its derived city matches it, or the trip has
 * exactly one destination): a blanket pass over every trip
 * destination would label genuinely zoneless days with the first
 * destination's zone and outrank the day's own flight landing.
 * Null when the place has no zone in any of those: the headers
 * then state nothing about a zone, rather than naming one the
 * data does not support. Derived on every call, never stored and
 * never typed per day or per item.
 */
export function dayZoneFor(
  day: Day,
  items: readonly Item[],
  destinations?: readonly string[],
): string | null {
  const derivedCity = cityForDay(day, items)?.city;
  if (derivedCity) {
    const zone = zoneForCity(derivedCity);
    if (zone) return zone;
  }
  const place = heroPlaceFor(day, items, destinations);
  if (place) {
    const zone = zoneForCity(place);
    if (zone) return zone;
  }
  const flights = items
    .filter(
      (i) =>
        i.dayId === day.id &&
        i.status !== 'dropped' &&
        i.kind === 'booking' &&
        i.booking?.subtype === 'flight',
    )
    .sort((a, b) => a.sortOrder - b.sortOrder);
  if (flights.length > 0) {
    const last = flights[flights.length - 1];
    if (last.booking?.toCode) {
      const zone = zoneFor(last.booking.toCode);
      if (zone) return zone;
    }
  }
  for (const flight of flights) {
    for (const code of [flight.booking?.toCode, flight.booking?.fromCode]) {
      if (!code) continue;
      const zone = zoneFor(code);
      if (zone) return zone;
    }
  }
  return null;
}

/** The header label naming dayZoneFor's zone as a city label, or null when it has none. */
export function dayZoneTextFor(
  day: Day,
  items: readonly Item[],
  destinations?: readonly string[],
): string | null {
  const zone = dayZoneFor(day, items, destinations);
  if (!zone) return null;
  const place = heroPlaceFor(day, items, destinations);
  if (place && zoneForCity(place) === zone) return place + ' time';
  const last = zone.split('/').pop() ?? zone;
  return last.replace(/_/g, ' ') + ' time';
}

/** The ledger photo for a place, or null when the ledger has none. */
export function heroPhotoFor(place: string | null): LicenseLedgerEntry | null {
  if (place === null) return null;
  const key = place.trim().toLowerCase();
  return LICENSE_LEDGER.find((e) => e.place.toLowerCase() === key) ?? null;
}

/**
 * The stop's own place photo from the per place ledger, or null when
 * the ledger holds none for it. A stop card prefers this over the
 * day city's photo: the mockups give every stop its own place photo,
 * and two fork options sharing one picture read as a rendering bug
 * even when the data honestly holds only the city's (parity round 2,
 * Nov 29, 2026).
 */
export function placePhotoFor(item: Item): LicenseLedgerEntry | null {
  // A photo downloaded for this very item (from the AI's Commons link)
  // beats the catalog's place photo.
  const own = itemPhotoFor(item.id);
  if (own) return own;
  const title = item.title.toLowerCase();
  for (const entry of PLACE_PHOTO_LEDGER) {
    if (entry.match.some((needle) => title.includes(needle))) return entry;
  }
  return null;
}

/**
 * The Home cover photo for a trip (iteration 4, item 3): the first
 * of the trip's own places, in day order, that holds a ledger photo,
 * else the first destination with a hero photo, else null and the
 * card keeps its color gradient. Ledger photos only, so a cover is
 * always openly licensed and credited where it renders.
 */
export function tripCoverPhotoFor(
  trip: { destinations: readonly string[] },
  items: readonly Item[],
): LicenseLedgerEntry | null {
  const ordered = [...items].sort((a, b) => a.sortOrder - b.sortOrder);
  for (const item of ordered) {
    const photo = placePhotoFor(item);
    if (photo) return photo;
  }
  for (const destination of trip.destinations) {
    const photo = heroPhotoFor(destination);
    if (photo) return photo;
  }
  return null;
}

// Fallback hero accents, one per place, hashed from the place name so a
// place keeps its colors on every visit. Every stop of every gradient
// is dark enough for white text at 5:1 or better, in the spirit of the
// pinned hero contrast test; the stylesheet carries the actual values.
const HERO_ACCENT_COUNT = 4;

export function heroAccentIndex(place: string | null): number {
  if (place === null) return 0;
  let hash = 0;
  for (let i = 0; i < place.length; i++) {
    hash = (hash * 31 + place.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % HERO_ACCENT_COUNT;
}

// ---------------------------------------------------------------------
// The sequence track: layout in minutes, rendered in sequence order.
// ---------------------------------------------------------------------

/** Free spans shorter than this are absorbed into the track silently. */
const MIN_GAP_MIN = 25;
/** Protected spans shorter than this are not drawn as their own segment. */
const MIN_PROTECTED_MIN = 15;

export type TrackSegment =
  | {
      type: 'stop';
      startMin: number;
      endMin: number;
      stopIndex: number;
    }
  | {
      // A loose daypart pick seated in its window's free time. The
      // span is the window derived band the layout gave it, not a
      // time the traveler set: the card speaks its daypart, never
      // these minutes (see looseTimeLabelFor).
      type: 'loose';
      startMin: number;
      endMin: number;
      stopIndex: number;
    }
  | {
      type: 'fork';
      startMin: number;
      endMin: number;
      branch: Branch;
      memberIndexes: number[];
    }
  | {
      type: 'gap';
      startMin: number;
      endMin: number;
    }
  | {
      type: 'protected';
      startMin: number;
      endMin: number;
      label?: string;
    };

export interface TrackLayout {
  segments: TrackSegment[];
  /** The timed span the track covers, or nulls when nothing is timed. */
  startMin: number | null;
  endMin: number | null;
}

/** The minute a timed stop's drawn span ends (display only). */
function drawnEndFor(item: Item, leaveByMin?: number): number {
  const start = item.startMin ?? 0;
  return fillTargetFor(item, leaveByMin) ?? start + 30;
}

/**
 * Lay the day's timed stops out in sequence. A branch is placed as
 * one unit: when a branch has at least one timed member and more
 * than one member in all, every member (timed and untimed alike)
 * rides one fork segment spanning the timed members' slot, so a
 * mixed branch never splits into a track fork plus a separate loose
 * unit (code pass round 2, slice 1, claim 14). A branch with no
 * timed member is placed by the loose pass below instead. The free
 * minutes between entries become gap segments (with the day's
 * protected spans cut out of them as their own quiet segments).
 * Segments carry minutes and order only, no pixel geometry: the
 * rendering sizes cards to their content.
 */
export function layoutTrack(input: {
  stops: readonly Item[];
  branches?: readonly Branch[];
  protectedSpans?: readonly ProtectedSpan[];
  leaveByByItemId?: Record<string, number>;
}): TrackLayout {
  const stops = input.stops;
  const branchById = new Map((input.branches ?? []).map((b) => [b.id, b] as const));
  type Entry = {
    startMin: number;
    endMin: number;
    sortOrder: number;
    stopIndex?: number;
    branch?: Branch;
    memberIndexes?: number[];
    /** A loose daypart band: its span came from the pick's window,
     * not from a clock time on the item. */
    loose?: boolean;
  };
  const entries: Entry[] = [];
  const grouped = new Set<string>();
  // Branches seated as one track fork in this pass. The loose pass
  // consults it so a mixed branch's untimed members are not grouped
  // a second time into a separate loose unit.
  const trackSeatedBranches = new Set<string>();
  stops.forEach((item, i) => {
    if (item.startMin === null) return;
    const branch =
      item.branchId && item.branchOptionId ? branchById.get(item.branchId) : undefined;
    if (branch) {
      if (grouped.has(branch.id)) return;
      const allMemberIndexes = stops
        .map((s, j) => (s.branchId === branch.id && s.branchOptionId ? j : -1))
        .filter((j) => j >= 0);
      const timedMemberIndexes = allMemberIndexes.filter(
        (j) => stops[j].startMin !== null,
      );
      if (timedMemberIndexes.length >= 1 && allMemberIndexes.length > 1) {
        grouped.add(branch.id);
        trackSeatedBranches.add(branch.id);
        entries.push({
          startMin: Math.min(...timedMemberIndexes.map((j) => stops[j].startMin ?? 0)),
          endMin: Math.max(
            ...timedMemberIndexes.map((j) =>
              drawnEndFor(stops[j], input.leaveByByItemId?.[stops[j].id]),
            ),
          ),
          sortOrder: item.sortOrder,
          branch,
          memberIndexes: allMemberIndexes,
        });
        return;
      }
    }
    entries.push({
      startMin: item.startMin,
      endMin: drawnEndFor(item, input.leaveByByItemId?.[item.id]),
      sortOrder: item.sortOrder,
      stopIndex: i,
    });
  });

  // Loose daypart picks (panel decision, Nov 29, 2026): bench items
  // carrying a daypart preference and no clock time join the timed
  // day as flexible bands. Each unit takes the first free span of
  // its window (free of the timed entries, the day's protected
  // spans, and the bands already placed) that can hold at least
  // LOOSE_MIN_FREE_MIN, and occupies its duration's worth of it, or
  // the bench default when it states none. Two or more loose picks
  // on one branch form one loose fork in the window instead. That
  // grouping covers branches with no timed member; a branch with a
  // timed member was already seated as one track fork above, all
  // its members aboard. A pick
  // whose window has no room is not placed here: it stays with the
  // Anytime cards (the No set time cards, since iteration 8), its
  // daypart still written on it. The band's span
  // is window geometry, never a time the traveler set, and the card
  // speaks the daypart only (looseTimeLabelFor).
  const LOOSE_MIN_FREE_MIN = 30;
  const occupied: { startMin: number; endMin: number }[] = [
    ...entries.map((e) => ({ startMin: e.startMin, endMin: e.endMin })),
    ...(input.protectedSpans ?? []).map((s) => ({
      startMin: s.startMin,
      endMin: s.endMin,
    })),
  ];
  interface LooseUnit {
    memberIndexes: number[];
    branch?: Branch;
  }
  const looseUnits: LooseUnit[] = [];
  const looseByBranch = new Map<string, { branch: Branch; memberIndexes: number[] }>();
  stops.forEach((item, i) => {
    if (item.startMin !== null || item.status === 'dropped') return;
    if (daypartOfPick(item) === null) return;
    const branch =
      item.branchId && item.branchOptionId ? branchById.get(item.branchId) : undefined;
    // A branch with a timed member already rides the track as one
    // fork holding every member; its untimed members never form a
    // second, separate loose unit here.
    if (branch && trackSeatedBranches.has(branch.id)) return;
    if (branch) {
      const group = looseByBranch.get(branch.id) ?? { branch, memberIndexes: [] };
      group.memberIndexes.push(i);
      looseByBranch.set(branch.id, group);
    } else {
      looseUnits.push({ memberIndexes: [i] });
    }
  });
  for (const group of looseByBranch.values()) {
    looseUnits.push(
      group.memberIndexes.length > 1
        ? { memberIndexes: group.memberIndexes, branch: group.branch }
        : { memberIndexes: group.memberIndexes },
    );
  }
  const unitSortOrder = (u: LooseUnit): number =>
    Math.min(...u.memberIndexes.map((i) => stops[i].sortOrder));
  looseUnits.sort((a, b) => {
    const wa = daypartWindow(daypartOfPick(stops[a.memberIndexes[0]]) ?? 'morning').startMin;
    const wb = daypartWindow(daypartOfPick(stops[b.memberIndexes[0]]) ?? 'morning').startMin;
    return wa - wb || unitSortOrder(a) - unitSortOrder(b);
  });
  for (const unit of looseUnits) {
    const daypart = daypartOfPick(stops[unit.memberIndexes[0]]);
    if (daypart === null) continue;
    const win = daypartWindow(daypart);
    const need = Math.max(
      LOOSE_MIN_FREE_MIN,
      ...unit.memberIndexes.map((i) => stops[i].durationMin ?? DEFAULT_BENCH_DURATION_MIN),
    );
    const span = freeSubSpans(win.startMin, win.endMin, occupied).find(
      (g) => g.minutes >= LOOSE_MIN_FREE_MIN,
    );
    if (!span) continue;
    const endMin = span.startMin + Math.min(need, span.minutes);
    occupied.push({ startMin: span.startMin, endMin });
    entries.push({
      startMin: span.startMin,
      endMin,
      sortOrder: unitSortOrder(unit),
      ...(unit.branch
        ? { branch: unit.branch, memberIndexes: unit.memberIndexes }
        : { stopIndex: unit.memberIndexes[0] }),
      loose: true,
    });
  }

  entries.sort((a, b) => a.startMin - b.startMin || a.sortOrder - b.sortOrder);

  type RawSegment =
    | { type: 'stop'; stopIndex: number; startMin: number; endMin: number }
    | { type: 'loose'; stopIndex: number; startMin: number; endMin: number }
    | { type: 'fork'; branch: Branch; memberIndexes: number[]; startMin: number; endMin: number }
    | { type: 'gap'; startMin: number; endMin: number }
    | { type: 'protected'; label: string | null; startMin: number; endMin: number };
  const raw: RawSegment[] = [];
  let cursor: number | null = null;
  for (const entry of entries) {
    if (cursor !== null && entry.startMin > cursor) {
      const from = cursor;
      const to = entry.startMin;
      const blocked = (input.protectedSpans ?? []).filter(
        (s) => s.endMin > from && s.startMin < to,
      );
      const free = freeSubSpans(from, to, blocked);
      const pieces: { startMin: number; endMin: number; protectedSpan?: ProtectedSpan }[] = [];
      for (const g of free) {
        if (g.minutes >= MIN_GAP_MIN) {
          pieces.push({ startMin: g.startMin, endMin: g.endMin });
        }
      }
      for (const s of blocked) {
        const startMin = Math.max(s.startMin, from);
        const endMin = Math.min(s.endMin, to);
        if (endMin - startMin >= MIN_PROTECTED_MIN) {
          pieces.push({ startMin, endMin, protectedSpan: s });
        }
      }
      pieces.sort((a, b) => a.startMin - b.startMin);
      for (const piece of pieces) {
        if (piece.protectedSpan) {
          raw.push({
            type: 'protected',
            startMin: piece.startMin,
            endMin: piece.endMin,
            label: piece.protectedSpan.label ?? null,
          });
        } else {
          raw.push({ type: 'gap', startMin: piece.startMin, endMin: piece.endMin });
        }
      }
    }
    if (entry.branch) {
      raw.push({
        type: 'fork',
        startMin: entry.startMin,
        endMin: entry.endMin,
        branch: entry.branch,
        memberIndexes: entry.memberIndexes ?? [],
      });
    } else if (entry.loose) {
      raw.push({
        type: 'loose',
        startMin: entry.startMin,
        endMin: entry.endMin,
        stopIndex: entry.stopIndex ?? 0,
      });
    } else {
      raw.push({
        type: 'stop',
        startMin: entry.startMin,
        endMin: entry.endMin,
        stopIndex: entry.stopIndex ?? 0,
      });
    }
    if (cursor === null || entry.endMin > cursor) cursor = entry.endMin;
  }

  const segments: TrackSegment[] = raw.map((seg) => ({ ...seg }) as TrackSegment);
  return {
    segments,
    startMin: segments.length > 0 ? Math.min(...segments.map((s) => s.startMin)) : null,
    // The track ends at the LATEST segment end, not the last
    // segment's: segments stand in start order, and an overlapping
    // long stop (09:00 to 12:00) can outlast a shorter one nested
    // inside it (10:00 to 10:30) that stands later in the order.
    endMin: segments.length > 0 ? Math.max(...segments.map((s) => s.endMin)) : null,
  };
}

export type NowPlacement =
  | { type: 'before' }
  | { type: 'after' }
  | {
      // The minute falls in unscheduled time no segment covers: a short
      // gap the layout absorbs silently (under MIN_GAP_MIN), or the
      // span between one segment's end and the next one's start.
      // The minute belongs to no segment, so no surface may state
      // a fact about the segment it precedes; index names that
      // next segment.
      type: 'between';
      index: number;
    }
  | { type: 'segment'; index: number; fraction: number };

/**
 * Where the now marker stands on the track (iteration 9, set J
 * judging, leg C). The ribbon is the time axis (UI-SPEC, time scaled
 * day view, binding): the marker's place shows how far through the
 * day the traveler is, so inside a segment it stands at the elapsed
 * fraction of that segment's own span, never pinned to its top. At
 * 9:20 AM inside a 9:00 to 10:00 AM stop the fraction is a third.
 * The clamps are the day's own edges: before the first segment the
 * marker waits at the head, and once every segment has ended the
 * finished line closes the track. A segment boundary belongs to
 * the segment that starts there (fraction 0), and a zero length
 * segment reports fraction 0 rather than dividing by nothing.
 *
 * A placement inside a segment requires containment: the segment
 * must start at or before the minute and end after it (code pass
 * round 2, slice 1, GPT 4, 17, 18). Segments stand in start order,
 * so the first segment ending after the minute is the only
 * candidate; if it has not started yet, the minute is 'between'
 * segments (open time the layout drew no segment for, such as a
 * gap under MIN_GAP_MIN), never inside the stop that follows it.
 * Overlaps resolve the same way: a long stop still running keeps
 * the day open even when a shorter stop nested inside it, standing
 * later in start order, has already ended.
 */
export function nowPlacementFor(layout: TrackLayout, nowMin: number): NowPlacement {
  const segments = layout.segments;
  if (segments.length === 0) return { type: 'before' };
  if (nowMin < segments[0].startMin) return { type: 'before' };
  const index = segments.findIndex((seg) => seg.endMin > nowMin);
  if (index < 0) return { type: 'after' };
  const seg = segments[index];
  if (nowMin < seg.startMin) return { type: 'between', index };
  const span = seg.endMin - seg.startMin;
  const fraction =
    span > 0 ? Math.min(1, Math.max(0, (nowMin - seg.startMin) / span)) : 0;
  return { type: 'segment', index, fraction };
}

export type WalkerGait = 'amble' | 'brisk' | 'jog' | 'rest' | 'idle';

/**
 * How the walker moves, from the plan alone: at a stop he idles (the
 * photo moment), in a long open gap he rests with his pack down, and
 * his stride quickens as the next timed stop approaches. Pure plan
 * state; never a location claim.
 */
export function gaitFor(
  nowMin: number,
  stops: readonly Item[],
  progresses: readonly ItemProgress[],
  layout: TrackLayout,
  leaveByByItemId?: Record<string, number>,
): WalkerGait {
  // Idle only inside a stop whose resolved span actually contains
  // the minute. The span is the same one progressFor fills toward
  // (end, then the leave by leaveByTargetFor resolves, then
  // duration), so a stop measured by the next stop's leave by idles
  // to that minute. Only a stop with no measured span at all falls
  // back to the drawn span: an open ended stop (a transit leg with
  // no end) claims 'now' in progressFor long after its drawn span
  // has passed, and the walker must not stand idle in a gap because
  // of it.
  const insideActiveStop = stops.some(
    (stop, i) =>
      progresses[i]?.state === 'now' &&
      stop.startMin !== null &&
      nowMin >= stop.startMin &&
      nowMin < drawnEndFor(stop, leaveByTargetFor(stops, i, leaveByByItemId)),
  );
  if (insideActiveStop) return 'idle';
  // Time pressure beats rest: a long gap stops being a rest the
  // moment the next stop is close enough to hurry for.
  let nextStart: number | null = null;
  for (const stop of stops) {
    if (stop.startMin !== null && stop.startMin > nowMin) {
      if (nextStart === null || stop.startMin < nextStart) nextStart = stop.startMin;
    }
  }
  if (nextStart !== null) {
    const until = nextStart - nowMin;
    if (until <= 15) return 'jog';
    if (until <= 45) return 'brisk';
  }
  for (const seg of layout.segments) {
    if (
      seg.type === 'gap' &&
      seg.endMin - seg.startMin >= 45 &&
      nowMin >= seg.startMin &&
      nowMin < seg.endMin
    ) {
      return 'rest';
    }
  }
  return 'amble';
}

export interface JourneyOptions {
  day: Day;
  /** Pre filtered to this day by the caller; dropped items are excluded here. */
  items: readonly Item[];
  branches?: readonly Branch[];
  /**
   * The trip's destinations, used only to name the day's place for the
   * header (and its ledger photo). Omit and the place derives from the
   * day's items and title alone.
   */
  destinations?: readonly string[];
  /** Minutes after local midnight on the day. */
  nowMin: number;
  /**
   * Whether this day IS the traveler's today. Today falls back to the
   * first day before a trip and the last day after it, and wall clock
   * minutes on those days say nothing: with isToday false the journey
   * draws no live state at all (no past stops, no walker mid day, the
   * now marker waits at the head with its starts at line), the same
   * gating the behind schedule card and alert planning apply. Absent
   * means today, so existing callers keep their behavior.
   */
  isToday?: boolean;
  /** When the traveler must leave for (or by) an item, per item id. */
  leaveByByItemId?: Record<string, number>;
  /** When provided, each stop's title becomes a button that selects it. */
  onSelect?: (item: Item) => void;
  /** Unplaced bench ideas for this day, offered as thought clouds in gaps.
   *  cloudTitle is the catalog short name the cloud speaks when the
   *  item's place has one; the title stays full everywhere else. */
  gapIdeas?: readonly {
    title: string;
    cloudTitle?: string;
    durationMin: number | null;
  }[];
  /** Invoked by a gap's Ideas button. */
  onIdeas?: () => void;
  /**
   * Stays covering this day (core/stay-days stayPresenceForDay over
   * the trip's items). The check in day's own stay renders as its
   * full booking stop as today; a stay on a later covered day renders
   * as one slim "Staying at" line naming the property, never a second
   * copy of the booking card.
   */
  stayPresence?: readonly { propertyName: string; isCheckInDay: boolean; night?: number | null; nights?: number | null }[];
  /** Defect 30: standbys by target item id, built by the host. */
  standbysByTargetId?: ReadonlyMap<string, Item[]>;
  /** Defect 30: called when a substitute chip is tapped. */
  onSelectStandby?: (idea: Item, target: Item) => void;
}

export interface JourneyHandle {
  update: (next: JourneyOptions) => void;
  destroy: () => void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag: string, attrs: Record<string, string>): SVGElement {
  const el = document.createElementNS(SVG_NS, tag) as SVGElement;
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

// The traveler's drawing lives in ui/mascot.ts (iteration 5):
// the panel character system, hat plus daypack anchors, five
// poses. The Journey marker picks the pose from the day state
// (mascotPoseFor) while the gait class on the container keeps
// setting the animation tempo, and the "per the plan" caption
// still stands in text beside him.

// A duotone motif mark per kind, the fallback when a stop has no photo
// band: a simple glyph in the kind's dark text color on its tint.
function motifMark(kind: ItemKind): HTMLElement {
  const el = document.createElement('span');
  el.className = 'journey__motif';
  el.setAttribute('aria-hidden', 'true');
  el.style.backgroundColor = KIND_COLORS[kind] + '26';
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '19');
  svg.setAttribute('height', '19');
  const ink = KIND_TEXT_COLORS[kind];
  if (kind === 'booking') {
    svg.append(
      svgEl('rect', { x: '3', y: '7', width: '18', height: '10', rx: '2.5', fill: 'none', stroke: ink, 'stroke-width': '2' }),
      svgEl('line', { x1: '14.5', y1: '7.5', x2: '14.5', y2: '16.5', stroke: ink, 'stroke-width': '1.6', 'stroke-dasharray': '2 2.4' }),
      svgEl('circle', { cx: '8.7', cy: '12', r: '2.1', fill: ink }),
    );
  } else if (kind === 'anchor') {
    svg.append(
      svgEl('line', { x1: '6.5', y1: '3.5', x2: '6.5', y2: '20.5', stroke: ink, 'stroke-width': '2.2', 'stroke-linecap': 'round' }),
      svgEl('path', { d: 'M6.5 4.5 L18 7 L6.5 10.5 Z', fill: ink }),
    );
  } else {
    svg.append(
      svgEl('circle', { cx: '12', cy: '10', r: '5.4', fill: 'none', stroke: ink, 'stroke-width': '2' }),
      svgEl('line', { x1: '9.2', y1: '18.6', x2: '14.8', y2: '18.6', stroke: ink, 'stroke-width': '2', 'stroke-linecap': 'round' }),
      svgEl('line', { x1: '10.2', y1: '21', x2: '13.8', y2: '21', stroke: ink, 'stroke-width': '2', 'stroke-linecap': 'round' }),
    );
  }
  el.appendChild(svg);
  return el;
}

const MONTH_SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** The passport stamp pressed onto a done stop: check, DONE, the date. */
function stampFor(day: Day, index: number): HTMLElement {
  const stamp = document.createElement('div');
  stamp.className = 'journey__stamp';
  stamp.setAttribute('aria-hidden', 'true');
  stamp.style.transform = 'rotate(' + (-11 + (index % 3) * 4) + 'deg)';
  const check = document.createElement('span');
  check.className = 'journey__stamp-check';
  check.textContent = '✓';
  const word = document.createElement('span');
  word.className = 'journey__stamp-word';
  word.textContent = 'DONE';
  const date = document.createElement('span');
  date.className = 'journey__stamp-date';
  const parts = day.date.split('-');
  const month = MONTH_SHORT[Number(parts[1]) - 1] ?? '';
  date.textContent = month + ' ' + (parts[2] ?? '');
  stamp.append(check, word, date);
  return stamp;
}

/** One formed thought cloud naming a bench idea for a gap. */
function thoughtCloud(
  idea: { title: string; cloudTitle?: string; durationMin: number | null },
  index: number,
): HTMLElement {
  const cloud = document.createElement('div');
  cloud.className = 'journey__cloud' + (index === 0 ? ' journey__cloud--main' : '');
  cloud.style.animationDelay = [-0.5, -2.5, -5][index % 3] + 's';
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'journey__cloud-svg');
  svg.setAttribute('viewBox', '0 0 132 62');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  // A true thought bubble, built the mockup's way (parity round 3,
  // item 0B): a scalloped body, a row of five rounded bumps along
  // the top over a wide flat base, never the old two lobe blob
  // whose right lobe sat on the label's last letters. The body is
  // plumper since the Dec 3, 2026 fix: the cloud box now sizes to
  // its words (see .journey__cloud), so this shape stretches over
  // a taller box whenever a title wraps to a third line, and the
  // union has to contain the label at every size. The widened
  // base (x 14 to 118, y 30 to 60) and the bigger bump row hold a
  // continuous band across the label's whole padded zone, so no
  // lobe edge or base curve can cross the words.
  svg.append(
    svgEl('ellipse', { cx: '66', cy: '45', rx: '52', ry: '15' }),
    svgEl('circle', { cx: '26', cy: '34', r: '11' }),
    svgEl('circle', { cx: '44', cy: '27', r: '13' }),
    svgEl('circle', { cx: '64', cy: '24', r: '14' }),
    svgEl('circle', { cx: '84', cy: '27', r: '13' }),
    svgEl('circle', { cx: '102', cy: '34', r: '11' }),
  );
  const text = document.createElement('span');
  text.className = 'journey__cloud-text';
  // The cloud speaks the place's short name when the catalog has
  // one (round 3 item 5); the item's full title is unchanged
  // everywhere else.
  text.textContent =
    (idea.cloudTitle ?? idea.title) +
    (idea.durationMin !== null ? ' · ' + S.duration(idea.durationMin) : '');
  const d1 = document.createElement('i');
  d1.className = 'journey__cloud-dot journey__cloud-dot--1';
  const d2 = document.createElement('i');
  d2.className = 'journey__cloud-dot journey__cloud-dot--2';
  cloud.append(svg, text, d1, d2);
  return cloud;
}

// A day that is not today carries no live minute: -1 sits before
// every stop, so progress reads all future and the now marker takes
// its before the day branch. Applied at mount and at update alike.
function gatedState(options: JourneyOptions): JourneyOptions {
  return options.isToday === false ? { ...options, nowMin: -1 } : { ...options };
}

export function mount(container: HTMLElement, options: JourneyOptions): JourneyHandle {
  let state: JourneyOptions = gatedState(options);
  const root = document.createElement('section');
  root.className = 'journey journey--ts';
  root.setAttribute('aria-label', S.heading);
  container.appendChild(root);
  let destroyed = false;
  // The rail draws itself once per mount, never again on a refresh.
  let railDrawn = false;

  // The active UI variants for this mount, resolved per render from
  // the registry (src/ui/variants.ts): URL preview first, then the
  // device setting, then the settled defaults. Each component below
  // branches on its area's id; the default branch is the settled
  // design, and a second implementation registers its own id without
  // touching these.
  let activeVariants = {
    walker: resolveVariant('walker'),
    fork: resolveVariant('fork'),
    gapClouds: resolveVariant('gapClouds'),
    stamps: resolveVariant('stamps'),
    daySkin: resolveVariant('daySkin'),
  };

  // The photos the current render actually put on cards, in first
  // use order, keyed by image so a photo repeated across cards is
  // credited once. The credit line at the track's foot names every
  // one of them: with per place photos a day can show five
  // photographers, and crediting only the city's would leave the
  // other four uncredited on the very screen that shows their work.
  let usedPhotos = new Map<string, LicenseLedgerEntry>();
  function notePhotoUsed(photo: LicenseLedgerEntry | null): void {
    if (photo) usedPhotos.set(photo.imageRef, photo);
  }

  function visibleStops(): Item[] {
    // Branch members are NOT filtered out here, whatever the selection:
    // the journey draws a branch as one fork on the ribbon (see
    // render), with the selected option as the chosen path and the
    // rest as its alternatives. Filtering the losers away here (the
    // old visibleUnderBranch behavior) is what left the two options of
    // a branch reading as ordinary sequential stops in the launch
    // capture, frame 2, or hid the alternatives entirely.
    const items = state.items.filter((i) => i.status !== 'dropped');
    return authoredDayOrder(items);
  }

  // The minute the traveler has to leave this stop: see leaveByTargetFor.
  function leaveByFor(stops: Item[], index: number): number | undefined {
    return leaveByTargetFor(stops, index, state.leaveByByItemId);
  }

  function stopCard(
    item: Item,
    index: number,
    progress: ItemProgress,
    isWalkerStop: boolean,
    remaining: { targetMin: number; min: number } | null,
    opts: {
      photo: LicenseLedgerEntry | null;
      branchInfo?: { optionLabel: string; state: 'selected' | 'alternative' | 'open' };
      compact?: boolean;
      /** Fork option cards only: at half width the notes pushed the
       *  title off the card (captures, Nov 28), so the fork grid
       *  suppresses them. Track cards never pass this: an item's
       *  notes carry its unresolved checks, and they render on
       *  every track card, photo band or not (iteration 9, badge
       *  and note parity with the plain list). */
      hideNotes?: boolean;
      /** A very short stop: one slim row, motif, title, time pill. */
      slim?: boolean;
      /** A loose daypart pick: the card wears the flexible treatment
       *  and its time words come from timeLabel, never a clock time. */
      loose?: boolean;
      /** The time words for the pill and the announcement, overriding
       *  timeTextFor. Loose picks pass looseTimeLabelFor here. */
      timeLabel?: string;
      /** Whether this card wears the Idea kind tag (iteration 11,
       *  leg C): kindTagForCards decides per rendered group, and
       *  only a run's first idea card passes true. Absent means the
       *  tag renders, as it always did. Fixed items ignore this:
       *  the badge is the one marker and never thins. */
      kindTag?: boolean;
      /** This card stands in the untimed section as one of two or
       *  more (iteration 11, leg C): the section's own heading is
       *  the group's one "No set time" line, so the card drops its
       *  per card copy of that label, both the future state word
       *  and a pill that would say nothing else. A lone untimed
       *  card never passes this and keeps its label. */
      untimedGroup?: boolean;
    },
  ): HTMLElement {
    const color = KIND_COLORS[item.kind];
    const textColor = KIND_TEXT_COLORS[item.kind];
    const branchInfo = opts.branchInfo;
    const card = document.createElement('article');
    card.className =
      'journey__stop journey__stop--' +
      item.kind +
      (progress.state === 'past' ? ' journey__stop--past' : '') +
      (branchInfo ? ' journey__stop--branch-' + branchInfo.state : '') +
      (opts.compact ? ' journey__stop--compact' : '') +
      (opts.slim ? ' journey__stop--slim' : '') +
      (opts.loose ? ' journey__stop--loose' : '') +
      // A done stop renders as one completed line (iteration 4,
      // item 11): the stylesheet folds its photo band and notes
      // away, leaving the check, the title, and its time.
      (item.status === 'done' ? ' journey__stop--done-line' : '');
    // The card carries its item's id (iteration 11, leg A): the
    // change review's recap link finds the changed item's card
    // by it, the way the focus restore below finds its button.
    card.dataset.itemId = item.id;
    card.setAttribute('aria-label', announcementFor(item, progress, remaining, opts.timeLabel));
    card.style.setProperty('--kind-color', color);
    card.style.border = (item.kind === 'booking' ? '3px' : '2px') + ' solid ' + color;

    if (progress.fraction > 0) {
      // Elapsed time as a thin bar on the card's bottom edge (the
      // stylesheet sizes and colors it); the width is the fraction.
      // The bar names itself for assistive tech (iteration 10,
      // set K judging): it was aria hidden and labeled nowhere,
      // and the words that carry its fact (the remaining line,
      // the ended word) sit elsewhere on the card, untied to it.
      // As a labeled image it states the minutes passed, counted
      // against the same target the remaining line counts down
      // to; an ended stop's bar names the fact without minutes,
      // as its remaining is no longer kept.
      const fill = document.createElement('div');
      fill.className = 'journey__fill';
      fill.setAttribute('role', 'img');
      const elapsedMin =
        remaining !== null && item.startMin !== null
          ? Math.max(0, remaining.targetMin - item.startMin - remaining.min)
          : null;
      fill.setAttribute('aria-label', S.elapsedBar(elapsedMin));
      fill.style.width = Math.round(progress.fraction * 1000) / 10 + '%';
      card.appendChild(fill);
    }

    if (opts.photo) {
      // The place photo as a band at the card's head; the words live
      // on the solid panel below it, never on the photo. A photo that
      // fails to load turns its band into the illustrated placeholder
      // (UI phase 3): the band stays at its full height wearing the
      // app's horizon gradient and the kind's motif mark, never an
      // empty cream box and never a clipped sliver of a dead image.
      const band = document.createElement('div');
      band.className = 'journey__photo-band';
      const img = document.createElement('img');
      img.className = 'journey__photo-img';
      img.alt = '';
      img.setAttribute('aria-hidden', 'true');
      // The same loading discipline as expansion.ts's wirePhotoImage,
      // mirrored locally rather than reused: the error listener
      // attaches BEFORE the source is assigned, and the already
      // settled case is checked right after: a photo that already
      // failed from cache reports complete with no pixels and fires
      // no error event at all, so the old order (src first, onerror
      // after) never ran the fallback for it and the dead band
      // stayed on the card.
      const showPlaceholder = (): void => {
        img.remove();
        band.className += ' journey__photo-band--placeholder';
        band.appendChild(motifMark(item.kind));
      };
      img.addEventListener('error', showPlaceholder);
      // The band is at most the phone's width: load the ledger
      // photo's 960px rendition, never the multi megabyte original
      // (which timed out and took the band with it, Nov 28 captures).
      img.src = sizedPhotoRef(opts.photo.imageRef, 960);
      const alreadyFailed = img.complete === true && img.naturalWidth === 0;
      if (alreadyFailed) {
        // An already failed photo never enters the card as an img;
        // the band arrives as the placeholder instead.
        showPlaceholder();
      } else {
        band.appendChild(img);
      }
      card.appendChild(band);
    }

    const body = document.createElement('div');
    body.className = 'journey__stop-body';
    card.appendChild(body);

    const head = document.createElement('div');
    head.className = 'journey__stop-head';
    if (!opts.photo) head.appendChild(motifMark(item.kind));
    if (item.kind === 'bench' && opts.kindTag !== false) {
      const kind = document.createElement('span');
      kind.className = 'journey__kind';
      kind.style.color = textColor;
      kind.textContent = S.kindLabel(item.kind);
      head.appendChild(kind);
    } else if (item.kind !== 'bench') {
      // The one Fixed treatment (iteration 9): a Fixed item wears
      // the shared badge, never the bare kind word, and the badge
      // is not among the elements a slim row folds away, so the
      // marker reads on every card exactly as it reads in the
      // plain list. Its color is the kind text color, as the kind
      // label's was.
      const badge = fixedBadgeElement();
      badge.style.color = textColor;
      head.appendChild(badge);
    }
    const pillText = opts.timeLabel ?? timeTextFor(item);
    // In the untimed group a pill that would say only "No set
    // time" repeats the section heading's one group line, so it
    // does not render (iteration 11, leg C). A pill carrying any
    // other words (a duration, a daypart) always renders.
    if (!(opts.untimedGroup && pillText === S.noSetTime)) {
      const pill = document.createElement('span');
      pill.className = 'journey__pill';
      pill.style.backgroundColor = textColor;
      pill.textContent = pillText;
      head.appendChild(pill);
    }
    if (item.status === 'done') {
      const done = document.createElement('span');
      done.className = 'journey__done';
      done.textContent = '✓ ' + S.done;
      head.appendChild(done);
    } else if (progress.state === 'past') {
      const ended = document.createElement('span');
      ended.className = 'journey__ended';
      ended.textContent = S.ended;
      head.appendChild(ended);
    } else if (progress.state === 'future') {
      // Every stop states its state in words, not only elapsed ones.
      // An unscheduled stop reads No set time, never Upcoming (iteration
      // 4, item 4): it has no clock time to be upcoming against. In
      // the untimed group that word is the section heading's, said
      // once for the whole group, so the card states nothing here
      // (iteration 11, leg C).
      if (!(opts.untimedGroup && item.startMin === null)) {
        const upcoming = document.createElement('span');
        upcoming.className = 'journey__upcoming';
        upcoming.textContent = item.startMin === null ? S.anytime : S.upcoming;
        head.appendChild(upcoming);
      }
    }
    if (branchInfo) {
      // The option this stop belongs to, said on the card itself, so a
      // branch member never reads as an ordinary sequential stop.
      const option = document.createElement('span');
      option.className = 'journey__branch-option';
      option.textContent = branchInfo.optionLabel;
      head.appendChild(option);
      if (branchInfo.state === 'selected') {
        const pick = document.createElement('span');
        pick.className = 'journey__branch-pick';
        pick.textContent = S.yourPick;
        head.appendChild(pick);
      } else if (branchInfo.state === 'alternative') {
        const alt = document.createElement('span');
        alt.className = 'journey__branch-alt-tag';
        alt.textContent = S.alternative;
        head.appendChild(alt);
      }
    }
    // One card anatomy everywhere (iteration 4, item 4): media,
    // title, time, quiet status, one note. The head row (kind label,
    // time pill, status) follows the title, so the category label
    // never sits above the place name.
    // The title is a heading in both modes, so heading navigation works
    // whether or not the stop is selectable; the select button lives
    // inside the heading. An empty title still gets an accessible name.
    const titleText = item.title.trim() !== '' ? item.title : S.untitledStop;
    const title = document.createElement('h3');
    title.className = 'journey__stop-title';
    if (state.onSelect) {
      const onSelect = state.onSelect;
      const select = document.createElement('button');
      select.type = 'button';
      select.className = 'journey__stop-select';
      select.dataset.itemId = item.id;
      select.textContent = titleText;
      select.addEventListener('click', () => onSelect(item));
      title.appendChild(select);
    } else {
      title.textContent = titleText;
    }
    body.appendChild(title);
    if (state.onSelect) body.appendChild(moreActionsButton(titleText, 'data-stop-more'));
    body.appendChild(head);

    // Defect 30: substitute chips on this stop's card
    if (item.status !== 'done') {
      const standbys = state.standbysByTargetId?.get(item.id) ?? [];
      if (standbys.length > 0) {
        const past = progressFor(item, state.nowMin).state === 'past';
        for (const standby of standbys) {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'substitute-chip' + (past ? ' substitute-chip--past' : '');
          chip.textContent = '⤶ ' + standby.title;
          if (state.onSelectStandby) {
            const cb = state.onSelectStandby;
            const tgt = item;
            chip.addEventListener('click', () => cb(standby, tgt));
          }
          body.appendChild(chip);
        }
      }
    }

    if (remaining !== null) {
      // The fill, said in words for anyone who cannot read the bar.
      const remainingEl = document.createElement('p');
      remainingEl.className = 'journey__remaining';
      remainingEl.textContent = S.minutesLeft(minutesToLabel(remaining.targetMin), remaining.min);
      body.appendChild(remainingEl);
    } else if (progress.state === 'now') {
      // In progress with an unmeasured length: the state is still said.
      const inProgress = document.createElement('p');
      inProgress.className = 'journey__remaining';
      inProgress.textContent = S.inProgress;
      body.appendChild(inProgress);
    }

    if (withoutPhotoLines(item.notes) && !opts.hideNotes) {
      // The notes carry the item's unresolved checks, so they
      // render on every track card, with or without a photo band:
      // the plain list shows them, and this view must too
      // (iteration 9, note parity). Only the fork grid suppresses
      // them, through hideNotes.
      const notes = document.createElement('p');
      notes.className = 'journey__stop-notes';
      notes.textContent = withoutPhotoLines(item.notes);
      body.appendChild(notes);
    }

    if (item.kind === 'booking' && item.booking?.subtype === 'hotel') {
      // The balance due, on the stay's own card (ideal form round 1,
      // proposal 26): the same derivation the expansion and the Money
      // view use (balanceDueLabel over the booking details), never a
      // second computation. A stay with no balance recorded, or a zero
      // one, is fully paid as far as the data says and renders nothing.
      // The line renders on every card treatment (code pass round 2,
      // slice 1, claim 13): an obligation is not among the elements a
      // compact or slim card folds away, so a photo, including the
      // fallback city photo, never decides whether it shows.
      const balance = balanceDueLabel(item.booking);
      if (balance) {
        const line = document.createElement('p');
        line.className = 'journey__balance-due';
        line.textContent = S.balanceDueAtProperty(balance);
        body.appendChild(line);
      }
    }

    if (isWalkerStop && !opts.compact) {
      // The walker himself rides the ribbon at the now position; in
      // the card his presence is a plain flow line, so no glyph can
      // ever sit on the words. Compact cards are exempt: a photo
      // band on a card under 160px leaves no line to spare (the
      // 09:20 Feira card measured 23px of spill, Nov 29, 2026), and
      // there his time tag on the ribbon and the card's spoken
      // announcement carry his presence instead.
      const walkerNote = document.createElement('p');
      walkerNote.className = 'journey__walker-note';
      walkerNote.textContent = S.youAreHere + ', ' + S.perThePlan;
      body.appendChild(walkerNote);
    }

    if (item.status === 'done') {
      // Stamps area: 'passport' is the settled default. A second
      // stamp treatment registers its own id and branches here.
      if (activeVariants.stamps === 'passport') {
        card.appendChild(stampFor(state.day, index));
      }
    }
    return card;
  }

  // A transfer on the ribbon (iteration 9, leg C; iteration 10,
  // leg B): the leg between places is a connector seated on the
  // rail itself, not a card in the stop column. The element carries
  // no border box, no card background, and no destination sized
  // title: its mode mark sits centered on the rail line where a
  // stop's node would stand (the segment loop appends no node for
  // a transfer), and its facts (the badge, the name, its state
  // while it runs, and its time) read in one slim line beside the
  // line. No photo band, no fill bar, no stamp. The title keeps
  // the full text and the select behavior of any other stop, so
  // the expansion is one tap away exactly as on a card; the row's
  // aria label is the stop's announcement landing on its mode.
  // Two parities the slim row used to drop are restored (code
  // pass round 2, slice 1, claim 12): the notes ride as one
  // flattened line under the facts, the same one line of context
  // the plain list carries, because notes hold the leg's
  // unresolved checks (where to board, what is unconfirmed); and
  // a leg whose scheduled time is over says so visibly, with the
  // same ended words a card uses, instead of leaving the fact
  // to the aria label alone.
  function transferRow(
    item: Item,
    progress: ItemProgress,
    remaining: { targetMin: number; min: number } | null,
    mode: string,
  ): HTMLElement {
    const textColor = KIND_TEXT_COLORS[item.kind];
    const row = document.createElement('article');
    row.className =
      'journey__stop journey__stop--transfer journey__connector' +
      (progress.state === 'past' ? ' journey__stop--past' : '') +
      (item.status === 'done' ? ' journey__stop--done-line' : '');
    // The connector carries its item's id too (iteration 11,
    // leg A): a changed transfer is found by the recap's link
    // exactly as a changed stop card is.
    row.dataset.itemId = item.id;
    row.setAttribute(
      'aria-label',
      announcementFor(item, progress, remaining, undefined, mode),
    );
    row.style.setProperty('--kind-color', KIND_COLORS[item.kind]);

    const modeEl = document.createElement('span');
    modeEl.className = 'journey__transfer-mode';
    modeEl.style.color = textColor;
    modeEl.textContent = mode;
    row.appendChild(modeEl);

    // The one Fixed treatment rides the transfer row too (the
    // landing combination of legs B and C): a transfer is an
    // anchor or a booking, never a bench idea, and on a stop card
    // every such item wears the shared badge. Parity between the
    // views is the settled rule, so the compact row carries the
    // badge beside its mode word rather than dropping the marker
    // the plain list shows.
    const badge = fixedBadgeElement();
    badge.style.color = textColor;
    row.appendChild(badge);

    const titleText = item.title.trim() !== '' ? item.title : S.untitledStop;
    const title = document.createElement('h3');
    title.className = 'journey__stop-title';
    if (state.onSelect) {
      const onSelect = state.onSelect;
      const select = document.createElement('button');
      select.type = 'button';
      select.className = 'journey__stop-select';
      select.dataset.itemId = item.id;
      select.textContent = titleText;
      select.addEventListener('click', () => onSelect(item));
      title.appendChild(select);
    } else {
      title.textContent = titleText;
    }
    row.appendChild(title);
    if (state.onSelect) row.appendChild(moreActionsButton(titleText, 'data-stop-more'));

    // Defect 30: substitute chips on this stop's row (second site)
    if (item.status !== 'done') {
      const standbys = state.standbysByTargetId?.get(item.id) ?? [];
      if (standbys.length > 0) {
        const past = progressFor(item, state.nowMin).state === 'past';
        for (const standby of standbys) {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'substitute-chip' + (past ? ' substitute-chip--past' : '');
          chip.textContent = '⤶ ' + standby.title;
          if (state.onSelectStandby) {
            const cb = state.onSelectStandby;
            const tgt = item;
            chip.addEventListener('click', () => cb(standby, tgt));
          }
          row.appendChild(chip);
        }
      }
    }

    if (item.status === 'done') {
      const done = document.createElement('span');
      done.className = 'journey__done';
      done.textContent = '✓ ' + S.done;
      row.appendChild(done);
    } else if (progress.state === 'now') {
      // A leg in progress says so, with the same remaining words a
      // card uses.
      const stateEl = document.createElement('span');
      stateEl.className = 'journey__remaining';
      stateEl.textContent =
        remaining !== null
          ? S.minutesLeft(minutesToLabel(remaining.targetMin), remaining.min)
          : S.inProgress;
      row.appendChild(stateEl);
    } else if (progress.state === 'past') {
      // A leg already over says so on the row itself, in the same
      // words a card's head carries (claim 12: the ended state
      // used to live in the aria label alone).
      const ended = document.createElement('span');
      ended.className = 'journey__ended';
      ended.textContent = S.ended;
      row.appendChild(ended);
    }

    const pill = document.createElement('span');
    pill.className = 'journey__pill';
    pill.textContent = timeTextFor(item);
    row.appendChild(pill);

    if (item.notes) {
      // The notes line (claim 12): the notes flattened to the one
      // line of context the plain list shows for the same item.
      // The full text stays one tap away in the expansion, as on
      // a card.
      const notesText = withoutPhotoLines(item.notes).replace(/\s+/g, ' ').trim();
      if (notesText !== '') {
        const notes = document.createElement('p');
        notes.className = 'journey__stop-notes';
        notes.textContent = notesText;
        row.appendChild(notes);
      }
    }
    return row;
  }

  function render(): void {
    if (destroyed) return;
    activeVariants = {
      walker: resolveVariant('walker'),
      fork: resolveVariant('fork'),
      gapClouds: resolveVariant('gapClouds'),
      stamps: resolveVariant('stamps'),
      daySkin: resolveVariant('daySkin'),
    };
    root.dataset.variantSkin = activeVariants.daySkin;
    // A re render rebuilds every node; if the traveler's focus sits on a
    // stop's title button, remember which stop so focus lands back on its
    // replacement instead of being dropped to the page top (audit).
    const doc = root.ownerDocument;
    const active = doc ? (doc.activeElement as HTMLElement | null) : null;
    const focusItemId =
      active && root.contains(active) ? (active.dataset?.itemId ?? null) : null;
    root.replaceChildren();
    usedPhotos = new Map();
    const stops = visibleStops();
    const place = heroPlaceFor(state.day, state.items, state.destinations);
    const photo = heroPhotoFor(place);

    // The track is laid out before the header note is placed: a loose
    // daypart pick the layout seats in its window is on the track,
    // not in the No set time section, and the day note rides inside a fork's kick
    // area when the layout contains one.
    const layout = layoutTrack({
      stops,
      branches: state.branches,
      protectedSpans: protectedSpansOf(state.day),
      leaveByByItemId: state.leaveByByItemId,
    });
    const hasFork = layout.segments.some((seg) => seg.type === 'fork');

    // Day header, three stacked blocks (iteration 4, item 2): the
    // date and place on a short sans overline that never wraps, the
    // day theme alone in the display serif, then the day span plus
    // the zone's city label in caption sans, then the staying at
    // lines. The photo hero is out (binding, Nov 28, 2026).
    const header = document.createElement('header');
    header.className = 'journey__dayhead';
    const headDate = document.createElement('span');
    headDate.className = 'journey__dayhead-date';
    const dayTitle = state.day.title.trim();
    headDate.textContent = dateLabel(state.day.date) + (place ? ' · ' + place : '');
    header.appendChild(headDate);
    if (dayTitle !== '') {
      const headMain = document.createElement('span');
      headMain.className = 'journey__dayhead-main';
      headMain.textContent = dayTitle;
      header.appendChild(headMain);
    }
    const times = deriveDaySpan(stops);
    const headSpan = document.createElement('span');
    headSpan.className = 'journey__dayhead-span';
    const spanText =
      times.startMin === null || times.endMin === null
        ? S.openDay
        : minutesToLabel(times.startMin) + ' to ' + minutesToLabel(times.endMin);
    const zoneText = dayZoneTextFor(state.day, state.items, state.destinations);
    headSpan.textContent = spanText + (zoneText ? ' · ' + zoneText : '');
    header.appendChild(headSpan);
    root.appendChild(header);
    // The sticky one line collapse on scroll (iteration 12).
    registerDayHead(header);
    if (state.day.note && !hasFork) {
      const note = document.createElement('p');
      note.className = 'journey__day-note';
      note.textContent = state.day.note;
      root.appendChild(note);
    }

    // Staying at lines: a stay whose check in day was earlier still
    // covers this day, so the day names the property in one slim
    // line. The booking card itself stays on its check in day only.
    for (const presence of state.stayPresence ?? []) {
      if (presence.isCheckInDay) continue;
      const line = document.createElement('p');
      line.className = 'journey__staying stay-band';
      line.setAttribute('aria-label', S.stayingAt(presence.propertyName));
      const label = document.createElement('span');
      label.className = 'stay-band__label';
      label.textContent =
        presence.night != null && presence.nights != null
          ? 'Night ' + presence.night + ' of ' + presence.nights
          : 'Tonight';
      const name = document.createElement('span');
      name.className = 'stay-band__name';
      name.textContent = S.stayingAt(presence.propertyName);
      line.append(label, name);
      root.appendChild(line);
    }

    if (stops.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'journey__empty';
      const wrapper = document.createElement('div');
      wrapper.className = 'empty-state empty-state--empty-day';
      const art = document.createElement('span');
      art.className = 'journey__empty-art';
      art.innerHTML = emptyArt('empty-day');
      wrapper.appendChild(art);
      const bodyP = document.createElement('p');
      bodyP.className = 'empty-state__body';
      bodyP.textContent = S.empty;
      wrapper.appendChild(bodyP);
      const demo = buildDemo('empty-day', wrapper);
      if (demo) wrapper.appendChild(demo);
      empty.appendChild(wrapper);
      root.appendChild(empty);
      return;
    }

    const placedOnTrack = new Set<number>();
    for (const seg of layout.segments) {
      if (seg.type === 'stop' || seg.type === 'loose') placedOnTrack.add(seg.stopIndex);
      if (seg.type === 'fork') {
        for (const j of seg.memberIndexes) placedOnTrack.add(j);
      }
    }
    const untimed = stops.filter(
      (item, idx) => item.startMin === null && !placedOnTrack.has(idx),
    );
    const hasTrack = layout.segments.length > 0;

    const progresses = stops.map((item, i) =>
      progressFor(item, state.nowMin, leaveByFor(stops, i)),
    );
    // The fill target behind each progress, for the stop in progress to say
    // how much is left in words, and until when: the target travels
    // with the remainder so the sentence names the same planned end
    // the minutes are counted against. The same fillTargetFor
    // progressFor uses.
    const remaining = stops.map((item, i) => {
      if (progresses[i].state !== 'now' || item.startMin === null) return null;
      const target = fillTargetFor(item, leaveByFor(stops, i));
      if (target === null || target <= state.nowMin) return null;
      return { targetMin: target, min: Math.ceil(target - state.nowMin) };
    });
    // The card that carries the walker's note: when several stops
    // claim 'now' (an open ended transit leg overlaps the stop he is
    // really in), the one whose drawn span contains the minute wins;
    // otherwise the first claimant, as before.
    let walkerIndex = progresses.findIndex((p) => p.state === 'now');
    progresses.forEach((p, i) => {
      if (
        p.state === 'now' &&
        stops[i].startMin !== null &&
        state.nowMin >= (stops[i].startMin as number) &&
        state.nowMin < drawnEndFor(stops[i], leaveByFor(stops, i))
      ) {
        walkerIndex = i;
      }
    });

    // Photo credits close the day view as their own section, at the
    // very end of the render: one quiet "Photo credits" disclosure
    // that opens to the per photo list (iteration 8, set I
    // judging). The pooled paragraph this replaces strung every
    // photographer into one long muted block above the fold of the
    // day's end; the attribution is unchanged, every photo the day
    // showed is named in the list, but the day now ends on the
    // quiet line and the names sit one tap in.
    const appendCredit = (): void => {
      if (usedPhotos.size === 0) return;
      const credit = document.createElement('details');
      credit.className = 'journey__credit';
      const summary = document.createElement('summary');
      summary.className = 'journey__credit-summary';
      const mark = document.createElement('span');
      mark.className = 'journey__credit-mark';
      mark.setAttribute('aria-hidden', 'true');
      mark.textContent = 'ⓘ';
      summary.appendChild(mark);
      summary.appendChild(document.createTextNode(S.photoCredits));
      credit.appendChild(summary);
      const list = document.createElement('ul');
      list.className = 'journey__credit-list';
      for (const entry of usedPhotos.values()) {
        const li = document.createElement('li');
        li.textContent = S.photoCredit(entry.credit, entry.license);
        list.appendChild(li);
      }
      credit.appendChild(list);
      root.appendChild(credit);
    };

    // The untimed section is built before the track so its cards can
    // register their place photos ahead of the credit line. An
    // untimed stop whose place holds a ledger photo carries the photo
    // band like a timed card does. A place with no ledger photo keeps
    // the motif.
    let anytimeHead: HTMLElement | null = null;
    let anytimeCaption: HTMLElement | null = null;
    let anytimeWrap: HTMLElement | null = null;
    if (untimed.length > 0) {
      anytimeHead = document.createElement('h3');
      anytimeHead.className = 'journey__anytime-head';
      anytimeHead.textContent = S.anytimeToday;
      anytimeCaption = document.createElement('p');
      anytimeCaption.className = 'journey__anytime-caption';
      anytimeCaption.textContent = S.anytimeCaption;
      anytimeWrap = document.createElement('div');
      anytimeWrap.className = 'journey__anytime';
      // The section is one rendered group for the label rules
      // (iteration 11, leg C): its cards form runs in render order
      // for the Idea tag, and with two or more cards standing here
      // the heading above is the group's one "No set time" line,
      // so the cards drop their per card copies of it.
      const untimedTags = kindTagForCards(untimed.map((item) => item.kind));
      const untimedGrouped = untimed.length > 1;
      for (const [position, item] of untimed.entries()) {
        const i = stops.indexOf(item);
        const ownPhoto = placePhotoFor(item);
        notePhotoUsed(ownPhoto);
        anytimeWrap.appendChild(
          stopCard(item, i, progresses[i], i === walkerIndex, remaining[i], {
            photo: ownPhoto,
            // A daypart pick whose window had no room still says its
            // daypart here; it never gains a clock time by falling
            // back to the No set time section.
            timeLabel: looseTimeLabelFor(item) ?? undefined,
            kindTag: untimedTags[position],
            untimedGroup: untimedGrouped,
          }),
        );
      }
    }

    if (hasTrack) {
      const track = document.createElement('div');
      track.className = 'journey__track';
      const reducedMotion =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (shouldDrawIn(railDrawn, reducedMotion)) track.classList.add('journey__track--draw');
      railDrawn = true;
      const nowStopIdx = progresses.findIndex((p) => p?.state === 'now');
      const overMin = overrunMinutes({
        nowMin: state.nowMin,
        stop: nowStopIdx >= 0 ? stops[nowStopIdx] : null,
      });
      const stretch = stretchLevel(overMin);
      if (stretch > 0) {
        track.dataset.stretch = String(stretch);
        const note = document.createElement('p');
        note.className = 'journey__stretch-note';
        note.setAttribute('role', 'status');
        note.textContent = stretchNote(overMin) ?? '';
        track.appendChild(note);
      }
      const list = document.createElement('ol');
      list.className = 'journey__segments';
      track.appendChild(list);

      const gait = gaitFor(state.nowMin, stops, progresses, layout, state.leaveByByItemId);
      const makeWalker = (walkerGait: WalkerGait, pose: MascotPose): HTMLElement => {
        const walker = document.createElement('div');
        walker.className = 'journey__walker journey__walker--' + walkerGait;
        walker.setAttribute('aria-hidden', 'true');
        walker.dataset.variant = activeVariants.walker;
        walker.dataset.pose = pose;
        if (activeVariants.walker === 'gaited') {
          walker.appendChild(mascotGlyph(pose));
        }
        return walker;
      };
      const makeWalkerTag = (): HTMLElement => {
        const walkerTag = document.createElement('span');
        walkerTag.className = 'journey__walker-tag';
        // "Now" is visible since iteration 8: the word and the time
        // both show on the tag. The trailing "per the plan" stays
        // visually hidden, carried for the tag's full text content;
        // the marker's own aria label (nowLabel) speaks the time.
        const tagLead = document.createElement('span');
        tagLead.textContent = S.nowTag + ' · ';
        const tagTime = document.createElement('span');
        tagTime.textContent = minutesToLabel(state.nowMin);
        const tagTrail = document.createElement('span');
        tagTrail.className = 'visually-hidden';
        tagTrail.textContent = ' · ' + S.perThePlan;
        walkerTag.append(tagLead, tagTime, tagTrail);
        return walkerTag;
      };
      const makeNowLine = (text: string): HTMLElement => {
        const line = document.createElement('span');
        line.className = 'journey__now-line';
        line.textContent = text;
        return line;
      };
      const makeNowMarker = (
        walkerGait: WalkerGait,
        pose: MascotPose,
        content: HTMLElement,
      ): HTMLElement => {
        const marker = document.createElement('li');
        marker.className = 'journey__seg journey__seg--now';
        marker.append(makeWalker(walkerGait, pose), content);
        return marker;
      };
      const makeNode = (item: Item, progress: ItemProgress): HTMLElement => {
        const node = document.createElement('span');
        node.className =
          'journey__node journey__node--' +
          item.kind +
          (progress.state === 'past' ? ' journey__node--past' : '');
        node.setAttribute('aria-hidden', 'true');
        return node;
      };
      // Slim is decided by content, not pixels: a timed stop whose
      // drawn span is 40 minutes or less renders as the slim row.
      const spanMinFor = (item: Item, index: number): number => {
        if (item.startMin === null) return item.durationMin ?? 0;
        const target = fillTargetFor(item, leaveByFor(stops, index));
        if (target !== null) return target - item.startMin;
        return item.durationMin ?? 0;
      };

      const ideas = state.gapIdeas ?? [];
      // Thought clouds belong to real unscheduled time: gaps of 45 minutes
      // or more. The ideas are dealt across those gaps in order, so
      // one idea never repeats in every gap of the day.
      const cloudGapCount = layout.segments.filter(
        (seg) => seg.type === 'gap' && seg.endMin - seg.startMin >= 45,
      ).length;
      let cloudGapOrdinal = 0;
      let forkNoteUsed = false;
      // The track is one rendered group for the Idea tag rule
      // (iteration 11, leg C): one slot per segment in render
      // order, a stop or loose segment carrying its item's kind
      // and every other segment (gap, protected span, fork, and a
      // transfer, whose kind is never bench) ending a run.
      const segKindTags = kindTagForCards(
        layout.segments.map((seg) =>
          seg.type === 'stop' || seg.type === 'loose'
            ? stops[seg.stopIndex].kind
            : null,
        ),
      );
      const segLis: HTMLElement[] = [];
      for (const [segIndex, seg] of layout.segments.entries()) {
        const li = document.createElement('li');
        li.className = 'journey__seg journey__seg--' + seg.type;
        // Time scaling: the segment's minutes reach the stylesheet, which gives the segment a
        // height that grows with its span (capped), so a long stop or a long open gap reads as
        // long. The card inside keeps its own content height; the rail carries the difference.
        li.style.setProperty('--span-min', String(Math.max(0, seg.endMin - seg.startMin)));
        if (seg.type === 'stop') {
          const item = stops[seg.stopIndex];
          if (journeyTreatmentFor(item) === 'transfer') {
            // A leg between places: the connector, seated on the
            // rail itself, so no node is appended for it (its mode
            // mark stands on the line in the node's place), and no
            // photo is noted for the credit line either.
            li.appendChild(
              transferRow(
                item,
                progresses[seg.stopIndex],
                remaining[seg.stopIndex],
                transferModeFor(item) ?? S.modeFallback,
              ),
            );
          } else {
            li.appendChild(makeNode(item, progresses[seg.stopIndex]));
            const ownPhoto = placePhotoFor(item);
            const segPhoto = ownPhoto ?? photo;
            notePhotoUsed(segPhoto);
            li.appendChild(
              stopCard(item, seg.stopIndex, progresses[seg.stopIndex], seg.stopIndex === walkerIndex, remaining[seg.stopIndex], {
                photo: segPhoto,
                compact: segPhoto !== null,
                slim: spanMinFor(item, seg.stopIndex) <= 40,
                kindTag: segKindTags[segIndex],
              }),
            );
          }
        } else if (seg.type === 'loose') {
          const item = stops[seg.stopIndex];
          const ownPhoto = placePhotoFor(item);
          notePhotoUsed(ownPhoto);
          li.appendChild(makeNode(item, progresses[seg.stopIndex]));
          li.appendChild(
            stopCard(item, seg.stopIndex, progresses[seg.stopIndex], seg.stopIndex === walkerIndex, remaining[seg.stopIndex], {
              photo: ownPhoto,
              compact: ownPhoto !== null,
              slim: seg.endMin - seg.startMin <= 40,
              loose: true,
              timeLabel: looseTimeLabelFor(item) ?? undefined,
              kindTag: segKindTags[segIndex],
            }),
          );
        } else if (seg.type === 'fork') {
          const note: string | null =
            !forkNoteUsed && state.day.note ? state.day.note : null;
          forkNoteUsed = forkNoteUsed || note !== null;
          li.appendChild(renderForkSegment(seg.branch, seg.memberIndexes, note));
        } else if (seg.type === 'gap') {
          let slice: readonly {
            title: string;
            cloudTitle?: string;
            durationMin: number | null;
          }[] = [];
          if (seg.endMin - seg.startMin >= 45 && cloudGapCount > 0) {
            const ordinal = cloudGapOrdinal;
            cloudGapOrdinal += 1;
            slice = ideas.filter((_, idx) => idx % cloudGapCount === ordinal);
          }
          li.appendChild(gapSegment(seg, slice));
        } else {
          const box = document.createElement('div');
          box.className = 'journey__protected';
          const label = document.createElement('span');
          label.className = 'journey__protected-label';
          label.textContent = seg.label ?? S.doNothing;
          const span = document.createElement('span');
          span.className = 'journey__protected-span';
          span.textContent =
            minutesToLabel(seg.startMin) + ' to ' + minutesToLabel(seg.endMin);
          box.append(label, span);
          li.appendChild(box);
        }
        segLis.push(li);
      }

      // The now marker (iteration 9, leg C): before the day it waits
      // at the head with a starts at line, and after the day a
      // finished line closes the track, both as rows of their own,
      // with no clock label borrowed for a position they do not
      // hold. Inside the day the marker is no longer a row pinned
      // to the top of the segment that holds the minute: it stands
      // inside that segment's row at the elapsed fraction of the
      // segment's span (nowPlacementFor), so its place on the
      // ribbon reads as progress through the stop, the gap, or the
      // choice it falls in. The overlay is a div, not a row: it
      // lives inside the segment's own li, above the card, and
      // never takes a tap meant for the card.
      const placement = nowPlacementFor(layout, state.nowMin);
      const firstSeg = layout.segments[0];
      if (placement.type === 'before') {
        list.appendChild(
          makeNowMarker(
            'amble',
            mascotPoseFor({ dayPhase: 'before' }),
            makeNowLine(S.dayStartsAt(minutesToLabel(firstSeg.startMin))),
          ),
        );
        for (const li of segLis) list.appendChild(li);
      } else if (placement.type === 'after') {
        for (const li of segLis) list.appendChild(li);
        list.appendChild(
          makeNowMarker(
            'rest',
            mascotPoseFor({ dayPhase: 'after' }),
            makeNowLine(S.dayFinished),
          ),
        );
      } else {
        // Inside a segment the overlay stands at its elapsed
        // fraction; 'between' (a short gap with no row of its own)
        // the walker waits at the top of the next segment's row,
        // the threshold it is about to cross, and states no
        // position inside a stop it has not reached.
        const overlay = document.createElement('div');
        overlay.className = 'journey__seg journey__seg--now journey__seg--now-inspan';
        overlay.append(
          makeWalker(gait, mascotPoseFor({ gait, dayPhase: 'inside' })),
          makeWalkerTag(),
        );
        overlay.setAttribute('role', 'group');
        overlay.setAttribute('aria-label', S.nowLabel(minutesToLabel(state.nowMin)));
        const fraction = placement.type === 'segment' ? placement.fraction : 0;
        overlay.style.top = Math.round(fraction * 1000) / 10 + '%';
        segLis[placement.index].appendChild(overlay);
        for (const li of segLis) list.appendChild(li);
      }
      root.appendChild(track);
    }

    if (anytimeHead && anytimeWrap) {
      root.appendChild(anytimeHead);
      if (anytimeCaption) root.appendChild(anytimeCaption);
      root.appendChild(anytimeWrap);
    }
    appendCredit();

    if (focusItemId !== null) {
      const buttons = root.querySelectorAll<HTMLElement>('button.journey__stop-select');
      buttons.forEach((b) => {
        if (b.dataset.itemId === focusItemId) b.focus();
      });
    }
  }


  // One branch drawn as one choice on the ribbon: the ribbon sweeps in
  // from the spine, splits at full width into two paths running in the
  // gap between the two half width option cards (chosen inked, the
  // other the same ribbon pale and sketched), and rejoins back to the
  // spine. With no selection yet both paths breathe pale. The cards
  // keep the grouped branch semantics the day view has always carried.
  // Fork area dispatch: 'ribbon' is the settled default (one ribbon
  // at one width, splitting and rejoining). A second fork treatment
  // registers its own id in variants.ts and adds its case here,
  // leaving forkSegment itself untouched.
  function renderForkSegment(
    branch: Branch,
    memberIndexes: number[],
    note: string | null,
  ): HTMLElement {
    switch (activeVariants.fork) {
      case 'ribbon':
      default:
        return forkSegment(branch, memberIndexes, note);
    }
  }

  function forkSegment(
    branch: Branch,
    memberIndexes: number[],
    note: string | null,
  ): HTMLElement {
    const stops = visibleStops();
    const progresses = stops.map((item, i) =>
      progressFor(item, state.nowMin, leaveByFor(stops, i)),
    );
    const remaining = stops.map((item, i) => {
      if (progresses[i].state !== 'now' || item.startMin === null) return null;
      const target = fillTargetFor(item, leaveByFor(stops, i));
      if (target === null || target <= state.nowMin) return null;
      return { targetMin: target, min: Math.ceil(target - state.nowMin) };
    });
    let walkerIndex = progresses.findIndex((p) => p.state === 'now');
    progresses.forEach((p, i) => {
      if (
        p.state === 'now' &&
        stops[i].startMin !== null &&
        state.nowMin >= (stops[i].startMin as number) &&
        state.nowMin < drawnEndFor(stops[i], leaveByFor(stops, i))
      ) {
        walkerIndex = i;
      }
    });

    const group = document.createElement('section');
    group.className = 'journey__branch journey__fork';
    group.setAttribute('aria-label', S.choiceTag + ': ' + branch.label);

    const selected =
      branch.options.find((o) => o.id === branch.selectedOptionId) ?? null;

    const kick = document.createElement('div');
    kick.className = 'journey__fork-kick';
    const tag = document.createElement('span');
    tag.className = 'journey__branch-tag';
    tag.textContent = S.choiceTag;
    const label = document.createElement('span');
    label.className = 'journey__branch-label';
    label.textContent = branch.label;
    const stateLine = document.createElement('span');
    stateLine.className = 'journey__branch-state';
    stateLine.textContent = selected ? S.goingWith(selected.label) : S.pickOne;
    kick.append(tag, label, stateLine);
    if (note) {
      const branchNote = document.createElement('p');
      branchNote.className = 'journey__branch-note';
      branchNote.textContent = note;
      kick.appendChild(branchNote);
    }
    group.appendChild(kick);

    const optionsEl = document.createElement('div');
    optionsEl.className = 'journey__fork-options';
    // The branch's own option order, not time order: the members are
    // alternatives for one slot, and several stops may share an option.
    const ordered = memberIndexes.slice().sort((a, b) => {
      const oa = branch.options.findIndex((o) => o.id === stops[a].branchOptionId);
      const ob = branch.options.findIndex((o) => o.id === stops[b].branchOptionId);
      return (oa < 0 ? 99 : oa) - (ob < 0 ? 99 : ob) || a - b;
    });
    // The fork's option cards are one rendered group for the Idea
    // tag rule (iteration 11, leg C): the first idea card of the
    // group wears the tag, under the group's own Choice tag.
    const forkKindTags = kindTagForCards(ordered.map((i) => stops[i].kind));
    for (const [position, i] of ordered.entries()) {
      const item = stops[i];
      const option = branch.options.find((o) => o.id === item.branchOptionId);
      const optionState =
        branch.selectedOptionId === null
          ? ('open' as const)
          : item.branchOptionId === branch.selectedOptionId
            ? ('selected' as const)
            : ('alternative' as const);
      const cell = document.createElement('div');
      cell.className = 'journey__fork-cell';
      // Each option carries its own place photo from the per place
      // ledger (the riverside walk shows Belém Tower, MAAT shows
      // MAAT); the day city's photo is only the fallback for an
      // option the place ledger does not cover.
      const forkPhoto =
        placePhotoFor(item) ??
        heroPhotoFor(heroPlaceFor(state.day, state.items, state.destinations));
      notePhotoUsed(forkPhoto);
      cell.appendChild(
        stopCard(item, i, progresses[i], i === walkerIndex, remaining[i], {
          photo: forkPhoto,
          branchInfo: { optionLabel: option ? option.label : '', state: optionState },
          compact: true,
          hideNotes: true,
          // A fork made from daypart picks has untimed members: their
          // cards speak the daypart like any loose pick, never the
          // fork segment's window derived span.
          loose: looseTimeLabelFor(item) !== null,
          timeLabel: looseTimeLabelFor(item) ?? undefined,
          kindTag: forkKindTags[position],
        }),
      );
      optionsEl.appendChild(cell);
    }
    group.appendChild(optionsEl);

    // The drawn ribbon split: the rail forks into two paths running
    // beside the option columns and rejoins below. Selected path is
    // inked, alternative is pale and dashed; unresolved both breathe pale.
    const forkSvg = document.createElementNS(SVG_NS, 'svg');
    forkSvg.setAttribute('class', 'journey__fork-svg');
    forkSvg.setAttribute('preserveAspectRatio', 'none');
    forkSvg.setAttribute('aria-hidden', 'true');
    forkSvg.setAttribute('viewBox', '0 0 384 200');
    const inked = 'rgb(var(--ink-shell-rgb) / 0.7)';
    const pale = 'rgb(var(--ink-shell-rgb) / 0.18)';
    const hasSelection = branch.selectedOptionId !== null;
    const optionCount = branch.options.length;
    for (let col = 0; col < Math.min(optionCount, 4); col++) {
      const option = branch.options[col];
      const isSelected = hasSelection && option?.id === branch.selectedOptionId;
      const colFraction = optionCount > 1 ? col / (optionCount - 1) : 0.5;
      const colX = 60 + colFraction * 264;
      const spineX = 192;
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d',
        'M' + spineX + ' 0 ' +
        'C' + spineX + ' 30 ' + colX + ' 30 ' + colX + ' 50 ' +
        'L' + colX + ' 150 ' +
        'C' + colX + ' 170 ' + spineX + ' 170 ' + spineX + ' 200'
      );
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', isSelected || !hasSelection ? inked : pale);
      path.setAttribute('stroke-width', '2');
      if (!isSelected && hasSelection) {
        path.setAttribute('stroke-dasharray', '6 4');
      }
      forkSvg.appendChild(path);
    }

    // Insert the SVG before the options element. The fake DOM in the
    // test harness has no insertBefore; guard the same way
    // src/ui/day-list.ts does. Environments without insertBefore
    // exist only in tests, so there the fallback appends the SVG
    // after the options; real browsers always take the guarded path.
    if (typeof group.insertBefore === 'function') {
      group.insertBefore(forkSvg, optionsEl);
    } else {
      group.appendChild(forkSvg);
    }

    return group;
  }

  // An unscheduled gap in the sequence: labeled in words, with formed
  // thought clouds of bench ideas in a plain wrapping row and the Ideas
  // affordance. Protected gaps never reach here; they are their own
  // quiet segment and no cloud ever forms in them.
  function gapSegment(
    seg: Extract<TrackSegment, { type: 'gap' }>,
    ideas: readonly {
      title: string;
      cloudTitle?: string;
      durationMin: number | null;
    }[],
  ): HTMLElement {
    const box = document.createElement('div');
    box.className = 'journey__gap';
    // Unscheduled time reads as one small pill carrying the duration as
    // data (iteration 4, item 6), spelled as the day list spells
    // it since iteration 15: 30 minutes unscheduled. The words
    // "Unscheduled time" survive as the segment's accessible name.
    box.setAttribute('aria-label', S.openTime + ', ' + S.duration(seg.endMin - seg.startMin));
    const line = document.createElement('div');
    line.className = 'journey__gap-line';
    const pill = document.createElement('span');
    pill.className = 'journey__gap-pill';
    pill.textContent = S.freeTime(S.duration(seg.endMin - seg.startMin));
    line.appendChild(pill);
    box.appendChild(line);
    // The Ideas pill belongs to gaps that can hold ideas (45
    // minutes or more, the cloud rule).
    const hasPill = !!state.onIdeas && seg.endMin - seg.startMin >= 45;
    if (hasPill) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'journey__gap-btn';
      btn.textContent = S.ideasForGap;
      btn.addEventListener('click', () => state.onIdeas?.());
      box.appendChild(btn);
    }
    // Gap clouds area: 'thought' is the settled default (formed
    // thought clouds). Another gap treatment registers its own id
    // and branches here without touching the cloud builder.
    if (activeVariants.gapClouds === 'thought' && ideas.length > 0) {
      const clouds = document.createElement('div');
      clouds.className = 'journey__clouds';
      for (const [i, idea] of ideas.slice(0, 3).entries()) {
        const chip = thoughtCloud(idea, i);
        // Each idea is a tap target that opens the ideas for this gap.
        if (state.onIdeas) {
          chip.setAttribute('role', 'button');
          chip.tabIndex = 0;
          chip.addEventListener('click', () => state.onIdeas?.());
          chip.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              state.onIdeas?.();
            }
          });
        }
        clouds.appendChild(chip);
      }
      box.appendChild(clouds);
    }
    return box;
  }

  render();
  return {
    update(next) {
      if (destroyed) return;
      state = gatedState(next);
      render();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      root.remove();
    },
  };
}
