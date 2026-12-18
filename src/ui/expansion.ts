// Type aware item expansion: what tapping an item opens.
// Framework free. All item text is written with textContent, never
// innerHTML, because titles and notes are user content on shared trips.
// The fallback art is built node by node from code owned shapes; no user
// content ever enters it. Anything that points somewhere acts: an address
// is a real anchor to the maps URL when one is provided, and a booking
// reference is a button that opens the booking through the host.

import { withoutPhotoLines } from '../core/photo-lines';
import type { BookingCutoff, BookingDetails, Check, Item } from '../core/types';
import type { PlanB } from '../core/plan-b';
import { needsCheckForItem, type NeedsCheckFieldKind } from '../core/needs-check';
import type { FieldConfirmation } from '../core/field-confirmations';
import type { RecoveryView } from '../core/recovery';
import {
  buildRecoverySequence,
  type ConfirmedReplacement,
} from '../core/recovery-sequence';
import { resolveReservationPhrase } from '../core/phrase-show';
import { buildRecoveryChangeReview } from '../core/change-review';
import { renderChangeReview } from './change-review';
import { dateLabel, daysBetween, durationWords, minutesToLabel } from '../core/time';
import { PLACE_HOURS_ATTRIBUTION } from '../core/place-hours';
import { phrasesForPlace } from '../data/phrases';
import {
  utcToLocal,
  utcToLocalForCity,
  utcToLocalInZone,
  wallTimeInZone,
  zoneFor,
  zoneForCity,
} from '../core/tz';
import { sizedPhotoRef } from '../data/license-ledger';
import { flightStatusUrl } from './ticket';
import { resolveVariant } from './variants';
import { fixedBadgeElement } from './fixed-badge';
import { linkLabel } from './linked-text';

export const EXPANSION_STRINGS = {
  flight: 'Flight',
  departs: 'Departs',
  arrives: 'Arrives',
  terminal: 'Terminal',
  reference: 'Reference',
  showTicket: 'Show ticket',
  openWallet: 'Open in wallet',
  checkFlightStatus: 'Check flight status',
  checkIn: 'Check in',
  checkOut: 'Check out',
  nights: 'Nights',
  room: 'Room',
  address: 'Address',
  hours: 'Hours',
  balanceDue: 'Balance due at property',
  provider: 'Provider',
  time: 'Time',
  route: 'Route',
  // An untimed item's time reads "No set time" (iteration 8), the
  // app's one phrase for the fact; "Any time" read as a claim
  // about the place's availability.
  anyTime: 'No set time',
  notes: 'Notes',
  whyBenched: 'Why this is an Idea',
  status: 'Status',
  notScheduled: 'Not scheduled yet',
  duration: 'Duration',
  weatherAny: 'Any weather',
  weatherRain: 'Best in the rain',
  weatherDry: 'Best in dry weather',
  energyAny: 'Any energy level',
  energyLow: 'Good on a low energy day',
  energyHigh: 'For a high energy moment',
  bestOn: (day: string) => 'Best on ' + day,
  openReferenceAria: (reference: string) => 'Open booking ' + reference,
  planB: 'Plan B',
  needsCheck: 'Needs a check',
  markAsChecked: 'Mark as checked',
  ifFallsThrough: 'If this falls through',
  laterThatDay: 'Later that day',
  cancellationDeadline: 'Cancellation deadline',
  whileDelayed: 'Things to do while delayed',
  done: 'Done',
  // Named for what it does (iteration 8): "Drop" under a booking
  // read as cancelling the reservation. The note below says the
  // true scope out loud on a booking's card.
  drop: 'Remove from itinerary',
  dropConfirm: 'Confirm removal',
  removeBookingNote:
    'Removing this takes it out of your itinerary. It never cancels the booking.',
  cuisine: 'Cuisine',
  price: 'Price',
  agreedPrice: 'Agreed price',
  reservationName: 'Reservation name',
  reservationTime: 'Reservation time',
  whatToOrder: 'What to order',
  pickup: 'Pickup point',
  dropPoint: 'Drop off point',
  contact: 'Contact',
  platform: 'Platform',
  withWhom: 'With',
  join: 'Join',
  setup: 'Setup',
  arrivalDetails: 'Arrival details',
  fromConfirmation: 'From the confirmation',
  addedByYou: 'Added by you',
  entrance: 'Entrance',
  buildingName: 'Building name',
  reception: 'Reception',
  checkInWindow: 'Check in window',
  lateArrival: 'Late arrival',
  meetingPoint: 'Meeting point',
  yourPhotos: 'Your photos',
  addPhoto: 'Add a photo',
  findPhoto: 'Find a photo',
  directions: 'Directions',
  more: 'More',
  removePhoto: 'Remove photo',
  removePhotoAria: (name: string) => 'Remove photo ' + name,
};

const S = EXPANSION_STRINGS;

export type ExpansionKind =
  | 'flight'
  | 'stay'
  | 'transport'
  | 'restaurant'
  | 'appointment'
  | 'booking'
  | 'anchor'
  | 'bench';

// Restaurant and appointment have no subtype in the model: they are
// anchors (a meal, an interview) or generic bookings, recognized by
// what the item itself says. The signals are the item's own title
// words and its labeled notes lines (a "Cuisine:" or "Platform:"
// line the traveler or the parser wrote), never a guess from
// unrelated text: an item that carries neither signal keeps the
// generic expansion it had before.
const RESTAURANT_WORDS = [
  'restaurant',
  'dinner',
  'lunch',
  'breakfast',
  'brunch',
  'cafe',
  'café',
  'bistro',
  'eatery',
  'trattoria',
  'izakaya',
  'taqueria',
  'taquería',
  'food hall',
  'steakhouse',
  'pizzeria',
  'bakery',
  'diner',
];

const APPOINTMENT_WORDS = [
  'interview',
  'appointment',
  'consultation',
  'meeting',
  'video call',
  'phone call',
];

// Word boundary title matching: a needle counts only where it
// stands as its own word (or phrase), never as a raw substring, so
// "diner" inside another word or "cafe" inside "cafeteria" cannot
// classify an item.
function titleHas(item: Item, words: readonly string[]): boolean {
  const title = item.title.toLowerCase();
  return words.some((w) => {
    const needle = w.toLowerCase();
    let from = 0;
    for (;;) {
      const i = title.indexOf(needle, from);
      if (i < 0) return false;
      const before = i === 0 ? '' : title.charAt(i - 1);
      const after = i + needle.length >= title.length ? '' : title.charAt(i + needle.length);
      if (!/[\p{L}\p{N}]/u.test(before) && !/[\p{L}\p{N}]/u.test(after)) return true;
      from = i + 1;
    }
  });
}

export function isRestaurantItem(item: Item): boolean {
  return labeledNoteValue(item.notes, ['Cuisine']) !== null || titleHas(item, RESTAURANT_WORDS);
}

// The Platform value that can corroborate an appointment: the
// labeled line's value, or null when the line is absent or its value
// is purely numeric (a railway "Platform: 9" names a platform, not a
// meeting platform, and never classifies or renders as one).
export function appointmentPlatform(item: Item): string | null {
  const value = labeledNoteValue(item.notes, ['Platform']);
  if (value === null) return null;
  if (/^\d+$/.test(value.trim())) return null;
  return value;
}

export function isAppointmentItem(item: Item): boolean {
  // A title word alone never classifies: "Meeting point at the
  // station" is an anchor, not an appointment. An appointment needs
  // the title word PLUS corroboration: a Platform label with a non
  // numeric value, a labeled join URL, or a booking behind the item.
  if (!titleHas(item, APPOINTMENT_WORDS)) return false;
  if (appointmentPlatform(item) !== null) return true;
  if (urlInText(item.notes) !== null) return true;
  if (item.booking) return true;
  return false;
}

export function expansionKind(item: Item): ExpansionKind {
  if (item.kind === 'bench') return 'bench';
  const subtype = item.booking?.subtype;
  if (item.kind === 'booking') {
    if (subtype === 'flight') return 'flight';
    if (subtype === 'hotel') return 'stay';
    if (subtype === 'transport') return 'transport';
  }
  if (item.kind === 'anchor' || subtype === 'other') {
    if (isAppointmentItem(item)) return 'appointment';
    if (isRestaurantItem(item)) return 'restaurant';
  }
  if (item.kind === 'anchor') return 'anchor';
  return 'booking';
}

// A ticket action belongs to any booking that has booking details:
// flights, stays, transport, and generic bookings alike. The decision
// is based on the item's own kind ('booking' with booking details),
// not the presentation kind from expansionKind, so a booking whose
// title or notes classify it as a restaurant or appointment for
// presentation purposes still keeps its Show ticket action. Anchors
// and bench Ideas never show one. (The caller still gates on an
// onShowTicket handler being provided.)
// Stay longer makes sense only where more time at the item is a real
// choice: a stay (a hotel booking), a visit, or an activity. It is
// meaningless on a transport leg or a flight, whose times are set by
// the carrier, on an appointment, and on an unscheduled bench idea.
// Transport legs stored as anchors are recognized by their own title
// words, the same word boundary discipline as the restaurant and
// appointment signals above.
const TRANSPORT_TITLE_WORDS = [
  'train',
  'bus',
  'flight',
  'ferry',
  'tram',
  'metro',
  'subway',
  'transfer',
  'taxi',
  'coach',
  'shuttle',
  'drive',
  'driving',
];

export function canStayLonger(item: Item): boolean {
  if (item.status !== 'planned' || item.startMin === null) return false;
  if (item.kind === 'bench') return false;
  if (item.kind === 'booking') return item.booking?.subtype === 'hotel';
  if (expansionKind(item) === 'appointment') return false;
  if (titleHas(item, TRANSPORT_TITLE_WORDS)) return false;
  return true;
}

export function showsTicketAction(item: Item): boolean {
  // Decide from the booking itself: any item of kind 'booking' with
  // booking details is ticket-eligible, whatever presentation kind
  // its title and notes give it. Anchors and bench ideas are excluded.
  if (item.kind !== 'booking') return false;
  return true;
}

// --- Fallback art -----------------------------------------------------------

export type FallbackArtKey =
  | 'sunrise'
  | 'temple'
  | 'market'
  | 'waterfall'
  | 'train'
  | 'food'
  | 'beach'
  | 'mountain'
  | 'circus'
  | 'massage'
  | 'generic';

const ART_WORDS: readonly (readonly [FallbackArtKey, readonly string[]])[] = [
  ['sunrise', ['sunrise', 'dawn', 'sunset']],
  ['waterfall', ['waterfall', 'falls', 'cascade']],
  ['train', ['train', 'railway', 'rail', 'sleeper']],
  ['temple', ['temple', 'wat', 'pagoda', 'shrine', 'angkor', 'stupa', 'monastery']],
  ['market', ['market', 'bazaar', 'souk']],
  ['beach', ['beach', 'island', 'snorkel', 'snorkeling', 'diving', 'seaside']],
  ['mountain', ['mountain', 'hike', 'hiking', 'trek', 'volcano', 'peak', 'cave']],
  ['food', ['food', 'cooking', 'restaurant', 'dinner', 'lunch', 'breakfast', 'brunch', 'cafe', 'coffee', 'bakery', 'noodle', 'noodles', 'ramen', 'sushi', 'pizza', 'barbecue', 'bbq', 'eat', 'eats', 'cuisine', 'dessert']],
  // Two categories the spec's own examples name (the circus school,
  // a massage) that previously fell through to generic. They sit last
  // so every pre existing category keeps its priority unchanged.
  ['circus', ['circus', 'carnival', 'acrobatics']],
  ['massage', ['massage', 'spa']],
];

export function fallbackArtKey(item: Item): FallbackArtKey {
  // Whole word matching on the same boundary rule titleHas uses:
  // a word is a run of Unicode letters and numbers (/[\p{L}\p{N}]/u),
  // never a raw substring. The title is diacritic folded first, so
  // an accented word that is the item's only signal still matches
  // its needle: an ASCII only split fragmented "Café" to 'caf',
  // which is no needle, and the item got generic art while the
  // same title classified as a restaurant above.
  const words = new Set(
    item.title
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length > 0),
  );
  for (const [key, needles] of ART_WORDS) {
    if (needles.some((n) => words.has(n))) return key;
  }
  return 'generic';
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function shape(tag: string, attrs: Record<string, string>): SVGElement {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  return node;
}

// The fallback art (UI-SPEC.md, "Fallback art"): a duotone motif
// system, the panel's unanimous direction. The flat cartoon scene
// library is retired everywhere fallback art appears: in its place,
// one motif per fallbackArtKey category, every motif drawn in
// exactly two tones derived from the item's kind accent: the kind's
// deep tone as the single ground, the kind's light tone as the only
// ink. No gradients, no opacity blends, no third color, so the art
// reads as illustration by its style alone and never pretends to be
// a photograph of the place. It never carries text. The place photo
// or the traveler's own photos carry the card wherever they exist;
// this band is the last resort only.
//
// The tones are not a new palette: the deep tones are the kind text
// colors already pinned in journey.ts (KIND_TEXT_COLORS: the
// --violet-strong and --leaf-strong custom properties, and the bench
// dark amber), and the light tones are the matching kind tints from
// style.css (--violet-tint, --leaf-tint, --amber-tint).
export interface FallbackArtTones {
  /** The single ground every motif sits on. */
  deep: string;
  /** The only ink a motif is drawn with. */
  light: string;
}

export const FALLBACK_ART_TONES: Record<Item['kind'], FallbackArtTones> = {
  booking: { deep: '#5f3df5', light: '#f6f2ff' },
  anchor: { deep: '#2a7030', light: '#eef7ec' },
  bench: { deep: '#855700', light: '#fff3d6' },
};

export function fallbackArtTones(item: Item): FallbackArtTones {
  return FALLBACK_ART_TONES[item.kind];
}

// One shape of a motif: geometry only. The builder assigns the paint
// (a stroked outline in the light tone, or a solid fill of it), so no
// motif can smuggle in a color of its own.
interface MotifShape {
  tag: string;
  attrs: Record<string, string>;
  paint: 'stroke' | 'fill';
}

const stroked = (tag: string, attrs: Record<string, string>): MotifShape => ({
  tag,
  attrs,
  paint: 'stroke',
});
const filled = (tag: string, attrs: Record<string, string>): MotifShape => ({
  tag,
  attrs,
  paint: 'fill',
});

// Every motif lives in the same 24 unit box and the same shape
// language: round caps and joins, one stroke weight, horizon lines
// and waves shared between motifs, so the categories read as one
// world drawn by one hand.
const WAVE = 'M3.5 20.5c2.2-1.8 4.3-1.8 6.5 0s4.3 1.8 6.5 0 3-1.5 4-0.8';

const MOTIFS: Record<FallbackArtKey, readonly MotifShape[]> = {
  sunrise: [
    stroked('path', { d: 'M5 19a7 7 0 0 1 14 0' }),
    stroked('line', { x1: '12', y1: '6.2', x2: '12', y2: '3.4' }),
    stroked('line', { x1: '6.4', y1: '9.4', x2: '4.6', y2: '7.6' }),
    stroked('line', { x1: '17.6', y1: '9.4', x2: '19.4', y2: '7.6' }),
    stroked('line', { x1: '2.5', y1: '19', x2: '21.5', y2: '19' }),
    stroked('line', { x1: '8', y1: '21.8', x2: '16', y2: '21.8' }),
  ],
  temple: [
    stroked('line', { x1: '12', y1: '2.8', x2: '12', y2: '5.2' }),
    stroked('path', { d: 'M8 8.6 L12 5.2 L16 8.6' }),
    stroked('path', { d: 'M6 13 L12 9.4 L18 13' }),
    stroked('path', { d: 'M5.5 18 L12 14.5 L18.5 18' }),
    stroked('line', { x1: '9.5', y1: '18', x2: '9.5', y2: '21' }),
    stroked('line', { x1: '14.5', y1: '18', x2: '14.5', y2: '21' }),
    stroked('line', { x1: '4', y1: '21', x2: '20', y2: '21' }),
  ],
  market: [
    stroked('path', { d: 'M4 10 L5.5 5.5 H18.5 L20 10' }),
    stroked('path', {
      d: 'M4 10a2 2 0 0 0 4 0 a2 2 0 0 0 4 0 a2 2 0 0 0 4 0 a2 2 0 0 0 4 0',
    }),
    stroked('line', { x1: '6', y1: '12.2', x2: '6', y2: '20.5' }),
    stroked('line', { x1: '18', y1: '12.2', x2: '18', y2: '20.5' }),
    stroked('rect', { x: '9.5', y: '16.3', width: '5', height: '4.2', rx: '0.8' }),
    stroked('line', { x1: '4', y1: '20.5', x2: '20', y2: '20.5' }),
  ],
  waterfall: [
    stroked('path', { d: 'M3.5 4.5 H11' }),
    stroked('path', { d: 'M15 4.5 H20.5 V10' }),
    stroked('path', { d: 'M7.5 4.5c-1 3 1 4.5 0 7.5-.6 1.8-.4 3 .2 4.2' }),
    stroked('path', { d: 'M11 4.5c-1 3 1 4.5 0 7.5-.6 1.8-.4 3 .2 4.2' }),
    stroked('line', { x1: '5.6', y1: '15.4', x2: '4.9', y2: '17.2' }),
    stroked('line', { x1: '13.4', y1: '15.4', x2: '14.1', y2: '17.2' }),
    stroked('path', { d: WAVE }),
  ],
  train: [
    stroked('rect', { x: '4', y: '4.5', width: '16', height: '11', rx: '2' }),
    stroked('line', { x1: '4', y1: '10.5', x2: '20', y2: '10.5' }),
    stroked('line', { x1: '12', y1: '4.5', x2: '12', y2: '10.5' }),
    filled('circle', { cx: '8.5', cy: '18.2', r: '1.4' }),
    filled('circle', { cx: '15.5', cy: '18.2', r: '1.4' }),
    stroked('line', { x1: '2.5', y1: '21', x2: '21.5', y2: '21' }),
  ],
  food: [
    stroked('path', { d: 'M4.5 17a7.5 7.5 0 0 1 15 0' }),
    filled('circle', { cx: '12', cy: '8.2', r: '1.1' }),
    stroked('line', { x1: '4', y1: '17.5', x2: '20', y2: '17.5' }),
    stroked('line', { x1: '3', y1: '20.5', x2: '21', y2: '20.5' }),
  ],
  beach: [
    stroked('path', { d: 'M4 13a8 7 0 0 1 16 0' }),
    stroked('path', { d: 'M12 6 V16.8a2.3 2.3 0 0 1-4.6 0' }),
    stroked('path', { d: WAVE }),
  ],
  mountain: [
    stroked('path', { d: 'M3 19.5 L9.5 7 L13.5 13.5 L16 9.5 L21 19.5' }),
    stroked('path', { d: 'M8.1 9.7 L9.5 7.3 L10.9 9.7' }),
    stroked('line', { x1: '3', y1: '19.5', x2: '21', y2: '19.5' }),
  ],
  circus: [
    stroked('line', { x1: '12', y1: '5', x2: '12', y2: '2.8' }),
    filled('path', { d: 'M12 2.8 L15.2 3.9 L12 5 Z' }),
    stroked('path', { d: 'M4 15 L12 5 L20 15' }),
    stroked('line', { x1: '5.5', y1: '15', x2: '5.5', y2: '20' }),
    stroked('line', { x1: '18.5', y1: '15', x2: '18.5', y2: '20' }),
    stroked('path', { d: 'M9.8 20v-3.2a2.2 2.2 0 0 1 4.4 0V20' }),
    stroked('line', { x1: '4', y1: '20', x2: '20', y2: '20' }),
  ],
  massage: [
    stroked('path', {
      d: 'M12 5c1.8 2 2.6 3.8 2.6 5.8 0 2.4-1.2 4-2.6 4.8-1.4-.8-2.6-2.4-2.6-4.8C9.4 8.8 10.2 7 12 5Z',
    }),
    stroked('path', {
      d: 'M5 10.5c2.4.2 4.2 1 5.6 2.4.4 1.6-.6 3-2.2 3.4C6.4 15.7 5 13.6 5 10.5Z',
    }),
    stroked('path', {
      d: 'M19 10.5c-2.4.2-4.2 1-5.6 2.4-.4 1.6.6 3 2.2 3.4 2-.6 3.4-2.7 3.4-5.8Z',
    }),
    stroked('path', { d: 'M4.5 18.5c2.5 1.6 5 2.4 7.5 2.4s5-.8 7.5-2.4' }),
  ],
  generic: [
    stroked('path', {
      d: 'M12 21s-6.5-5.2-6.5-10.2A6.5 6.5 0 0 1 12 4.5a6.5 6.5 0 0 1 6.5 6.3C18.5 15.8 12 21 12 21Z',
    }),
    filled('circle', { cx: '12', cy: '10.8', r: '2.2' }),
  ],
};

/**
 * The bundled fallback art for an item: a duotone motif band. The
 * ground is one flat rect of the deep tone; a dotted route arc in
 * the light tone (the journey's ribbon, remembered at postcard
 * scale) sweeps behind the category motif, which is drawn in the
 * light tone alone under one shared stroke language. Exactly two
 * paint values appear in the whole drawing; the tests pin that.
 */
export function buildArt(item: Item): SVGSVGElement {
  const key = fallbackArtKey(item);
  const tones = fallbackArtTones(item);
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 400 64');
  svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  svg.setAttribute('class', 'expansion__art-svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('data-art-key', key);
  svg.appendChild(shape('rect', { x: '0', y: '0', width: '400', height: '64', fill: tones.deep }));
  svg.appendChild(
    shape('path', {
      d: 'M -8 50 C 90 28, 220 72, 408 24',
      fill: 'none',
      stroke: tones.light,
      'stroke-width': '5',
      'stroke-linecap': 'round',
      'stroke-dasharray': '0.5 12',
    }),
  );
  const g = document.createElementNS(SVG_NS, 'g');
  g.setAttribute('transform', 'translate(176 8) scale(2)');
  g.setAttribute('fill', 'none');
  g.setAttribute('stroke', tones.light);
  g.setAttribute('stroke-width', '1.9');
  g.setAttribute('stroke-linecap', 'round');
  g.setAttribute('stroke-linejoin', 'round');
  for (const motifShape of MOTIFS[key]) {
    if (motifShape.paint === 'fill') {
      g.appendChild(shape(motifShape.tag, { ...motifShape.attrs, fill: tones.light, stroke: 'none' }));
    } else {
      g.appendChild(shape(motifShape.tag, motifShape.attrs));
    }
  }
  svg.appendChild(g);
  return svg;
}

// --- Photo loading discipline ------------------------------------------------
// A detail card's photo panel must never render as a bare blank.
// Two failure shapes made it one, intermittently (UI phase 2
// capture defect: the same Tram detail card showed its Lisbon photo
// in one capture and a large empty cream panel in two others):
//
//   1. The race: the place photo's src used to be assigned BEFORE
//      its error listener was attached. A fast failure (a cached
//      error, an offline thumb, a 404 that returns at once) fires
//      the error event before the listener exists, the event is
//      lost, and the fallback swap never runs: the fixed height
//      img element stays in the card as an empty panel. A slow
//      failure fired after the listener attached and swapped in
//      the art, which is why the blank came and went.
//   2. The wait: while a remote photo is still loading, an img
//      paints nothing, so the panel showed the card's cream ground
//      for as long as the network took.
//
// wirePhotoImage closes both. The fallback dress goes on BEFORE the
// source is assigned: the item's duotone ground as the img's
// background color, and the bundled fallback illustration itself
// (the buildArt SVG, serialized) as its background image, so the
// panel shows the designed art while the photo loads and behind a
// broken image until the swap lands. The load and error listeners
// attach before src is assigned, and after the assignment the
// already settled case is checked synchronously (complete with no
// pixels is a failure that will never fire another event; complete
// with pixels is a load that already happened). On load the dress
// comes off; on failure the caller's fallback runs, once.

type PhotoSettle = 'pending' | 'loaded' | 'failed';

interface PhotoWire {
  /** The settle state after wiring and the synchronous check. */
  state: () => PhotoSettle;
  /** Call once the img is in the tree: a later failure then runs
   * the caller's attached fallback instead of only recording the
   * state for the caller's append step to read. */
  markAttached: () => void;
}

function fallbackArtDataUri(item: Item): string | null {
  try {
    const Serializer = (
      globalThis as { XMLSerializer?: new () => { serializeToString: (n: unknown) => string } }
    ).XMLSerializer;
    if (typeof Serializer !== 'function') return null;
    const markup = new Serializer().serializeToString(buildArt(item));
    if (!markup) return null;
    return 'data:image/svg+xml,' + encodeURIComponent(markup);
  } catch {
    return null;
  }
}

function wirePhotoImage(
  img: HTMLImageElement,
  item: Item,
  src: string,
  onFailAttached: () => void,
): PhotoWire {
  const tones = fallbackArtTones(item);
  img.dataset.photoState = 'loading';
  img.style.backgroundColor = tones.deep;
  const artUri = fallbackArtDataUri(item);
  if (artUri) {
    img.style.backgroundImage = 'url("' + artUri + '")';
    img.style.backgroundSize = 'cover';
    img.style.backgroundPosition = 'center';
  }
  let settle: PhotoSettle = 'pending';
  let attached = false;
  const cleanup = (): void => {
    img.removeEventListener('error', onError);
    img.removeEventListener('load', onLoad);
  };
  const onError = (): void => {
    if (settle !== 'pending') return;
    settle = 'failed';
    cleanup();
    if (attached) onFailAttached();
  };
  const onLoad = (): void => {
    if (settle !== 'pending') return;
    settle = 'loaded';
    cleanup();
    img.dataset.photoState = 'loaded';
    img.style.backgroundColor = '';
    img.style.backgroundImage = '';
    img.style.backgroundSize = '';
    img.style.backgroundPosition = '';
  };
  img.addEventListener('error', onError);
  img.addEventListener('load', onLoad);
  img.src = src;
  // The already settled case: a photo that failed (or loaded) from
  // cache before the listeners could observe an event fires none.
  if (img.complete === true && img.naturalWidth === 0) onError();
  else if (img.complete === true && img.naturalWidth > 0) onLoad();
  return {
    state: () => settle,
    markAttached: () => {
      attached = true;
    },
  };
}

function fallbackArtDiv(item: Item): HTMLElement {
  const art = document.createElement('div');
  art.className = 'expansion__art';
  art.appendChild(buildArt(item));
  return art;
}

// The stay's balance due at the property, formatted from the booking
// details: amount and currency, the amount alone when the balance was
// recorded without a currency. Null when the booking carries no balance
// (or a non finite one, which is data damage, not a number), so the row
// simply does not appear. This is the single derivation every surface
// uses (the stay card, this expansion, and the Money view through
// core/money.ts, which applies the same rule): a balance of zero or
// less is no balance due, so no surface renders one for it.
export function balanceDueLabel(booking: BookingDetails | null | undefined): string | null {
  if (!booking) return null;
  const amount = booking.balanceDueAmount;
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) return null;
  const text = amount.toFixed(2);
  const currency = (booking.balanceDueCurrency ?? '').trim().toUpperCase();
  return currency ? text + ' ' + currency : text;
}

// --- Text helpers -----------------------------------------------------------

function firstSentence(notes: string): string {
  const text = notes.trim();
  if (!text) return '';
  // A sentence ends at ., !, or ? only when whitespace or the end of
  // the text follows: the dot inside a URL ("example.test") or a
  // decimal ("3.30") is not a sentence end, and cutting there would
  // mangle the very text the gloss quotes.
  const match = text.match(/^[\s\S]*?[.!?](?=\s|$)/);
  return (match ? match[0] : text).trim();
}

// The comparison form a stored gloss is judged in when deciding
// whether it was seeded from the notes: case, whitespace runs, and
// terminal sentence punctuation are presentation, not content. A
// seeded gloss whose notes were later edited in any of those ways
// (a trailing space, a period swapped for an exclamation mark, a
// capitalization fix) is still the notes' own first sentence, not a
// supplied gloss. A letter level edit to the first sentence (a
// corrected typo) is beyond what a comparison can prove; such a
// gloss still reads as supplied, and the notes row then shows the
// full notes beside it, so nothing is hidden either way.
function glossComparisonForm(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[.!?]+$/, '');
}

/** True when the stored gloss is the notes' own first sentence
 *  under the comparison form above: it was seeded from the notes
 *  (the catalog seeding path), not supplied independently. */
export function glossSeededFromNotes(storedGloss: string, notes: string): boolean {
  if (!storedGloss.trim() || !notes.trim()) return false;
  return glossComparisonForm(storedGloss) === glossComparisonForm(firstSentence(notes));
}

function notesRemainder(
  notes: string,
  glossFromNotes: boolean,
  gloss?: string | null,
): string {
  const text = notes.trim();
  if (!text) return '';
  // Seeded items carry notes == gloss (the builder and the startup
  // bench seed both fields from the same catalog line): the notes
  // add nothing beyond the gloss paragraph, so no Notes row.
  if (gloss && text === gloss.trim()) return '';
  if (!glossFromNotes) return text;
  const first = firstSentence(text);
  return text.slice(first.length).trim();
}

// The value of the Notes row, for every kind. When a gloss was supplied, the
// notes were not consumed by the gloss, so the full notes render. When the
// gloss came from the notes themselves, only the remainder after the first
// sentence renders, so nothing is shown twice. Empty when there is nothing
// left to show, and empty when the notes are exactly the gloss.
export function notesRowValue(
  item: Item,
  glossProvided: boolean,
  gloss?: string | null,
): string {
  return notesRemainder(withoutPhotoLines(item.notes), !glossProvided, gloss);
}

// --- Abbreviation aware sentence segmentation --------------------------------
// Notes are read as segments (lines, then sentences inside a line) so
// the builder's multi label notes ("Dish: X. Order: Y. Local test: Z.")
// parse the same way as one label per line. The sentence splitter must
// not break at a recognized abbreviation's period: "Reservation name:
// Mr. Alvarez" is one segment, not two. The abbreviation list covers the
// honorifics and common short forms that appear in traveler data; it is
// intentionally small so that a real sentence end after a short word
// (a city name that happens to be two letters, a note that ends with
// "etc.") still splits correctly by falling through to the default rule.
const ABBREVIATIONS: ReadonlySet<string> = new Set([
  'mr', 'mrs', 'ms', 'dr', 'prof', 'sr', 'jr', 'st', 'ave', 'blvd',
  'dept', 'est', 'approx', 'govt', 'inc', 'corp', 'ltd', 'vs', 'etc',
  'ft', 'mt', 'gen', 'sgt', 'capt', 'lt', 'col', 'maj', 'rev',
]);
function sentenceSegmentsIndexed(line: string): string[] {
  const segments: string[] = [];
  let start = 0;
  // Walk through each potential split: [.!?] followed by \s+
  const re = /[.!?]\s+/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(line)) !== null) {
    const punctIndex = match.index; // index of the . ! or ?
    // Extract the word immediately before the punctuation.
    const before = line.slice(start, punctIndex);
    const wordMatch = before.match(/([A-Za-z\u00C0-\u024F]+)$/);
    const lastWord = wordMatch ? wordMatch[1].toLowerCase() : '';
    if (ABBREVIATIONS.has(lastWord)) {
      // Abbreviation: skip this split point, continue scanning.
      continue;
    }
    // Real sentence boundary: segment is from start through the
    // punctuation character (not including the trailing whitespace).
    const segEnd = punctIndex + 1; // include the punctuation
    segments.push(line.slice(start, segEnd));
    start = punctIndex + match[0].length; // skip the whitespace
  }
  // Whatever remains is the last segment.
  if (start < line.length) {
    segments.push(line.slice(start));
  } else if (segments.length === 0) {
    segments.push(line);
  }
  return segments;
}
/**
 * Split notes text into segments: first by newlines, then each line
 * into sentence segments, with abbreviation awareness. This is the
 * single segmentation every notes reader uses.
 */
function noteSegments(notes: string): string[] {
  return notes
    .split(/\n+/)
    .flatMap((line) => sentenceSegmentsIndexed(line));
}

/**
 * The value of a labeled line in the notes ("Cuisine: Khmer"), or
 * null when the notes carry no such line. Notes are read as segments
 * (lines, or sentences in a paragraph) so the builder's dish notes
 * ("Dish: X. Order: Y. Local test: Z.") parse the same way as one
 * label per line. Labels match case insensitively at a segment's
 * start; the value keeps its own words, minus a trailing period.
 * This is the only notes parsing the type expansions do: a value the
 * notes do not label is absent, never inferred.
 *
 * The sentence segmentation does not split at a recognized
 * abbreviation (Dr., Mr., Mrs., Ms., St., and their kin), so a
 * labeled value containing one keeps its full text; the builder's
 * multi label sentence notes parse exactly as before.
 */
export function labeledNoteValue(notes: string, labels: readonly string[]): string | null {
  const wanted = labels.map((l) => l.trim().toLowerCase());
  const segments = noteSegments(notes);
  for (const segment of segments) {
    const match = segment.match(/^\s*([^:]{1,40}):\s*(.+)$/);
    if (!match) continue;
    if (!wanted.includes(match[1].trim().toLowerCase())) continue;
    const value = match[2].trim().replace(/[.!?]+$/, '').trim();
    if (value) return value;
  }
  return null;
}

// A phone number for a transport contact. The notes are the only
// place the model carries a driver or host contact outside a
// booking's provider line, but a bare digit run in free text is not
// a phone number: dates ("2026-12-29"), booking references
// ("12345678") and prices all scan as one. A number is extracted
// only from a labeled segment (Driver:, Contact:, Phone:, Tel:),
// read through the same labeled line mechanism as every other notes
// field, and an ISO date shape is rejected regardless of its label.
// Conservative shape inside the labeled value: at least seven
// digits, in one run of digits and phone punctuation. Returns the
// number as written, or null.
export function phoneInText(text: string): string | null {
  const labeled = labeledNoteValue(text, ['Driver', 'Contact', 'Phone', 'Tel']);
  if (labeled === null) return null;
  // A segment of the labeled value that names itself a reference
  // is never the phone (now-mode finding 4, same discipline there):
  // "Contact: reference 12345678 only" carries a reference, not a
  // number to call. Clean segments are preferred in order.
  for (const segment of labeled.split(/[,;]+/)) {
    if (/\b(?:reference|ref|confirmation|conf|pnr|record\s+locator|booking\s+(?:code|no|number|ref))\b/i.test(segment)) continue;
    const matches = segment.match(/\+?\d[\d\s().-]{5,}\d/g) ?? [];
    for (const raw of matches) {
      const candidate = raw.trim();
      if (/^\d{4}-\d{2}-\d{2}/.test(candidate)) continue;
      const digits = candidate.replace(/\D/g, '');
      if (digits.length < 7) continue;
      return candidate;
    }
  }
  return null;
}

// --- Balanced URL extraction ------------------------------------------------
// fix/expansion-url-balanced-parens: the initial regex greedily
// grabs everything that is clearly part of a URL (stops at
// whitespace, quotes, and angle brackets). A second pass then
// strips trailing closing parentheses and brackets that do NOT
// balance an opener inside the URL, so surrounding prose brackets
// are still kept out but a URL whose path itself contains balanced
// pairs — like https://example.test/room/team(alpha) — is
// delivered whole.
// The greedy URL pattern: matches as far as possible, including
// parentheses and brackets, stopping only at whitespace, quotes,
// and angle brackets.
const URL_GREEDY_RE = /https?:\/\/[^\s<>"']+/g;
/**
 * Given a raw URL candidate matched by the greedy regex, strip
 * trailing ) and ] characters that do not balance an opener inside
 * the URL. Also strips trailing sentence punctuation as before.
 */
export function balanceUrlClosers(raw: string): string {
  let url = raw;
  // Strip unmatched trailing closers one at a time from the end.
  // Each pass removes one trailing closer whose opener count inside
  // the URL is less than its closer count. Repeat until stable.
  for (;;) {
    if (url.length === 0) break;
    const last = url.charAt(url.length - 1);
    if (last === ')') {
      const opens = countChar(url, '(');
      const closes = countChar(url, ')');
      if (closes > opens) {
        url = url.slice(0, -1);
        continue;
      }
    } else if (last === ']') {
      const opens = countChar(url, '[');
      const closes = countChar(url, ']');
      if (closes > opens) {
        url = url.slice(0, -1);
        continue;
      }
    }
    break;
  }
  // Strip trailing sentence punctuation (unchanged from before).
  url = url.replace(/[.,;:!?]+$/, '');
  return url;
}
function countChar(s: string, ch: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    if (s.charAt(i) === ch) n++;
  }
  return n;
}

// A join link for an appointment. Not every URL in the notes is a
// join link: an unrelated information URL must never become the
// Join action. A URL counts only when its own segment labels it as
// one (Join:, Join link:, Meeting link:, Link:) or the segment's
// text says "join" ("Join at https://..."). Segments are read the
// same way labeledNoteValue reads them. Trailing sentence
// punctuation is not part of the link.
const JOIN_URL_LABELS = ['join', 'join link', 'meeting link', 'link'];

export function urlInText(text: string): string | null {
  const segments = noteSegments(text);
  for (const segment of segments) {
    const match = segment.match(/https?:\/\/[^\s<>"']+/);
    if (!match) continue;
    const url = balanceUrlClosers(match[0]);
    const labelMatch = segment.match(/^\s*([^:]{1,40}):\s*/);
    const label = labelMatch ? labelMatch[1].trim().toLowerCase() : null;
    if ((label !== null && JOIN_URL_LABELS.includes(label)) || /\bjoin\b/i.test(segment)) {
      return url;
    }
  }
  return null;
}

// --- Linkified note text ----------------------------------------------------

// One piece of a note's text after linkification: a run of plain
// text, or one URL the traveler can tap. Only http and https URLs
// linkify; anything else (a javascript: string, a bare domain, an
// email address) stays plain text. The URL pattern matches
// urlInText's: it ends at whitespace or a quote or angle bracket,
// and trailing unbalanced closers and sentence punctuation are not
// part of the link, so "See https://example.test/tour. Meet
// outside." links the URL and leaves the period as text, and
// "Join: https://example.test/room/team(alpha)" keeps the balanced
// parentheses in the link.
export type LinkifiedSegment = { kind: 'text'; text: string } | { kind: 'link'; url: string };

export function linkifySegments(text: string): LinkifiedSegment[] {
  const segments: LinkifiedSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(URL_GREEDY_RE)) {
    const url = balanceUrlClosers(match[0]);
    const start = match.index ?? 0;
    if (start > last) segments.push({ kind: 'text', text: text.slice(last, start) });
    if (url) segments.push({ kind: 'link', url });
    last = start + url.length;
  }
  if (last < text.length) segments.push({ kind: 'text', text: text.slice(last) });
  return segments;
}

// Fills an element with a note's text, turning its URLs into
// tappable anchors that open in a new external context. Built from
// text nodes and textContent only, never innerHTML, so markup in a
// note renders as inert text exactly as before. Text with no URL
// takes the plain textContent path, unchanged from before.
// Item 1 (Defect 31): anchor text is a short readable label
// (linkLabel from linked-text.ts), never the raw URL.
function setTextWithLinks(el: HTMLElement, text: string): void {
  const segments = linkifySegments(text);
  if (!segments.some((s) => s.kind === 'link')) {
    el.textContent = text;
    return;
  }
  for (const segment of segments) {
    if (segment.kind === 'link') {
      const a = document.createElement('a');
      a.className = 'expansion__note-link';
      a.href = segment.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = linkLabel(segment.url);
      a.setAttribute('aria-label', linkLabel(segment.url) + ' (opens in your browser)');
      el.appendChild(a);
    } else if (segment.text) {
      el.appendChild(document.createTextNode(segment.text));
    }
  }
}

// An item's own cost as a display label: amount and currency, the
// amount alone when no currency was recorded. Null when the item
// carries no finite cost, so price rows appear only from real data.
export function costLabel(item: Item): string | null {
  const amount = item.costAmount;
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return null;
  const max = item.costMaxAmount;
  // A range reads "8.00 to 12.00 EUR"; a max at or below the low end is
  // not a range and is ignored.
  const text =
    typeof max === 'number' && Number.isFinite(max) && max > amount
      ? amount.toFixed(2) + ' to ' + max.toFixed(2)
      : amount.toFixed(2);
  const currency = (item.costCurrency ?? '').trim().toUpperCase();
  return currency ? text + ' ' + currency : text;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "2026-12-29T09:40:00Z" -> "Dec 29, 2026, 9:40 AM UTC". Falls back to the
// raw string when the value does not parse.
function utcLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const h24 = d.getUTCHours();
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return (
    MONTHS[d.getUTCMonth()] +
    ' ' +
    d.getUTCDate() +
    ', ' +
    d.getUTCFullYear() +
    ', ' +
    h12 +
    ':' +
    mm +
    ' ' +
    suffix +
    ' UTC'
  );
}

// The other end of a flight, passed to flightLocalLabel so the
// arrival label can state the day change against the departure's
// local date. Mirrors ticket.ts's FlightTimeReference.
export interface FlightLocalReference {
  iso: string | undefined;
  code: string | undefined;
  city: string | undefined;
}

// One flight endpoint resolved to its local date and time label. The
// zone resolves from the airport code, falling back to the catalog
// city's zone (the parser's CITY_ZONES path) — the fallback ticket.ts
// lacks, and the reason the day marker logic lives here too rather
// than reusing flightTimeLabel. Null when neither resolves.
function flightLocalEnd(
  iso: string,
  code: string | undefined,
  city: string | undefined,
): { dateIso: string; label: string; zone: string } | null {
  return (code ? utcToLocal(code, iso) : null) ?? (city ? utcToLocalForCity(city, iso) : null);
}

// A flight instant as the traveler reads it: the local time at the
// endpoint's own airport, in the ticket view's format (date, then
// time), with the endpoint's city appended so the Departs and Arrives
// rows cannot be confused. The zone resolves from the airport code,
// falling back to the catalog city's zone (the parser's CITY_ZONES
// path). Null when neither resolves; the caller then keeps the
// explicit UTC rendering rather than inventing a conversion.
//
// When a reference end is given (the departure, for an arrival row)
// and the two local dates differ, the label carries the same day
// change marker as the ticket view ("· +1 day", "· -1 day" across
// the date line), placed before the city suffix: without it a date
// line flight's Arrives row shows a date earlier than its Departs
// row with nothing flagging why. Same day arrivals, and labels with
// no reference end, stay byte identical.
export function flightLocalLabel(
  iso: string,
  code: string | undefined,
  city: string | undefined,
  relativeTo?: FlightLocalReference,
): string | null {
  const local = flightLocalEnd(iso, code, city);
  if (!local) return null;
  const place = (city ?? '').trim() || (code ?? '').trim();
  let marker = '';
  if (relativeTo && relativeTo.iso) {
    const ref = flightLocalEnd(relativeTo.iso, relativeTo.code, relativeTo.city);
    if (ref) {
      const delta = daysBetween(ref.dateIso, local.dateIso);
      if (delta !== 0) {
        marker =
          ' · ' +
          (delta > 0 ? '+' + delta : String(delta)) +
          (Math.abs(delta) === 1 ? ' day' : ' days');
      }
    }
  }
  return dateLabel(local.dateIso) + ' · ' + local.label + marker + (place ? ' · ' + place : '');
}

/**
 * A flight instant with every time labeled whose time it is
 * (round 2 item 10b): the local time at the endpoint, with its
 * IANA zone named, in flightLocalLabel's format plus the zone
 * after the clock time; and, when a second zone is supplied and
 * differs from the endpoint's own, the same instant in that zone,
 * labeled "(device time)". The second zone is the device zone the
 * host reads from the runtime (core/tz deviceZone): the app has
 * no home zone setting and none is invented here, so a caller
 * with no device zone value passes nothing and the row carries
 * the local label alone. The day change marker against a
 * reference end rides exactly as in flightLocalLabel. Null when
 * the endpoint's zone cannot be resolved; the caller then keeps
 * the explicit UTC rendering.
 */
export function flightZonedLabel(
  iso: string,
  code: string | undefined,
  city: string | undefined,
  options: {
    relativeTo?: FlightLocalReference;
    secondZone?: string | null;
  } = {},
): string | null {
  const local = flightLocalEnd(iso, code, city);
  if (!local) return null;
  const place = (city ?? '').trim() || (code ?? '').trim();
  let marker = '';
  const relativeTo = options.relativeTo;
  if (relativeTo && relativeTo.iso) {
    const ref = flightLocalEnd(relativeTo.iso, relativeTo.code, relativeTo.city);
    if (ref) {
      const delta = daysBetween(ref.dateIso, local.dateIso);
      if (delta !== 0) {
        marker =
          ' · ' +
          (delta > 0 ? '+' + delta : String(delta)) +
          (Math.abs(delta) === 1 ? ' day' : ' days');
      }
    }
  }
  let label =
    dateLabel(local.dateIso) +
    ' · ' +
    local.label +
    ' ' +
    local.zone +
    marker +
    (place ? ' · ' + place : '');
  const secondZone = (options.secondZone ?? '').trim();
  if (secondZone && secondZone !== local.zone) {
    const second = utcToLocalInZone(secondZone, iso);
    if (second) {
      label +=
        ' · ' +
        dateLabel(second.dateIso) +
        ' · ' +
        second.label +
        ' ' +
        secondZone +
        ' (device time)';
    }
  }
  return label;
}

/**
 * A flight booking's cutoff (check in closes, boarding ends) in the
 * flight's own local zone: the origin airport's zone, resolved the
 * same way as the Departs row, and labeled with its zone, consistent
 * with the rest of the flight card. Null when the cutoff carries no
 * time or the zone cannot be resolved; the caller then keeps the
 * explicit UTC rendering rather than inventing a conversion.
 */
export function flightCutoffLabel(
  cutoff: BookingCutoff,
  booking: BookingDetails,
): string | null {
  if (!cutoff.atISO.includes('T')) return null;
  if (isOffsetlessDatetime(cutoff.atISO)) {
    // Stored wall time: print it as written, in the origin's zone.
    const zone =
      (booking.fromCode ? zoneFor(booking.fromCode) : null) ??
      (booking.fromCity ? zoneForCity(booking.fromCity) : null);
    if (!zone) return null;
    const wall = wallTimeInZone(zone, cutoff.atISO);
    if (!wall) return null;
    return dateLabel(wall.dateIso) + ' · ' + wall.label + ' ' + zone;
  }
  const local = flightLocalEnd(cutoff.atISO, booking.fromCode, booking.fromCity);
  if (!local) return null;
  return dateLabel(local.dateIso) + ' · ' + local.label + ' ' + local.zone;
}

// True when a datetime string carries no zone designator: by the
// app's storage convention it is then a wall time at its own place,
// not an instant, and must never be fed to Date.parse (which would
// read it in the device zone and shift the printed time).
function isOffsetlessDatetime(atISO: string): boolean {
  return !/([zZ]|[+-]\d{2}:?\d{2})\s*$/.test(atISO.trim());
}

// An offsetless datetime printed as the wall time it stores: its own
// date and clock fields, unconverted. Used for cutoffs that are not
// on a flight, whose place zone this surface does not resolve; the
// stored reading is still the truth, where a UTC conversion of a
// device zone parse is not.
function wallLabel(atISO: string): string {
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/.exec(atISO.trim());
  if (!m) return atISO;
  return dateLabel(m[1]) + ' · ' + minutesToLabel(Number(m[2]) * 60 + Number(m[3]));
}

function cutoffLabel(cutoff: BookingCutoff, flightBooking?: BookingDetails): string {
  if (flightBooking) {
    const local = flightCutoffLabel(cutoff, flightBooking);
    if (local) return local;
  }
  if (!cutoff.atISO.includes('T')) return dateLabel(cutoff.atISO);
  return isOffsetlessDatetime(cutoff.atISO) ? wallLabel(cutoff.atISO) : utcLabel(cutoff.atISO);
}

function timeRange(item: Item): string {
  if (item.startMin === null) return S.anyTime;
  if (item.endMin !== null && item.endMin !== item.startMin) {
    return minutesToLabel(item.startMin) + ' to ' + minutesToLabel(item.endMin);
  }
  return minutesToLabel(item.startMin);
}

// Durations spelled in words (iteration 8): the shared formatter,
// the app's one duration system.
function durationLabel(min: number): string {
  return durationWords(min);
}

function benchWhy(item: Item): string {
  const c = item.conditions;
  if (!c) return '';
  const parts: string[] = [];
  if (c.weather === 'rain') parts.push(S.weatherRain);
  else if (c.weather === 'dry') parts.push(S.weatherDry);
  else if (c.weather === 'any') parts.push(S.weatherAny);
  if (c.energy === 'low') parts.push(S.energyLow);
  else if (c.energy === 'high') parts.push(S.energyHigh);
  else if (c.energy === 'any') parts.push(S.energyAny);
  if (c.dayOfWeek) parts.push(S.bestOn(c.dayOfWeek));
  if (c.note) parts.push(c.note);
  return parts.join('. ');
}

// --- Notes labeled segment splitting for the expansion (Item 2, Defect 31) ---
// The notes remainder is split into labeled and unlabeled segments
// using the same noteSegments segmentation this file already owns.
// Labeled segments become their own rows in the expansion's dl;
// unlabeled segments stay in a single Notes row. This is the same
// pattern parseNoteSegments uses in info-tiles.ts for the Plan row.

interface NotesLabeledRow {
  label: string;
  value: string;
}

function splitNotesIntoRows(notesValue: string): { labeled: NotesLabeledRow[]; unlabeled: string } {
  const segments = noteSegments(notesValue);
  const labeled: NotesLabeledRow[] = [];
  const unlabeledParts: string[] = [];
  for (const segment of segments) {
    const m = segment.match(/^\s*([^:]{1,40}):\s*(.+)$/);
    // A value starting '//' means the colon matched was a URL scheme
    // colon ("Book at https://..."), not a label colon: the segment is
    // prose, and its link linkifies whole in the Notes row.
    if (m && !m[2].trim().startsWith('//')) {
      const value = m[2].trim().replace(/[.!?]+$/, '').trim();
      if (value) {
        labeled.push({ label: m[1].trim(), value });
        continue;
      }
    }
    const trimmed = segment.trim();
    if (trimmed) unlabeledParts.push(trimmed);
  }
  return { labeled, unlabeled: unlabeledParts.join(' ') };
}

// --- View -------------------------------------------------------------------

export interface OwnPhoto {
  id: string;
  /** Object URL for the photo bytes, owned and revoked by the caller. */
  url: string;
  name: string;
  /** For a photo downloaded from Wikimedia Commons: its credit, licence and source page. */
  credit?: string;
  license?: string;
  sourceUrl?: string;
}

const STAMP_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

export interface ExpansionOptions {
  item: Item;
  /** The day's ISO date (yyyy-mm-dd). A done item's card carries
   *  the passport stamp with this date, as the mockup's expanded
   *  card does; without it no stamp is pressed. */
  dayDate?: string | null;
  /** Place photo URL. When absent, the bundled fallback art is drawn. */
  photoUrl?: string | null;
  /** The traveler's own photos for this item, shown first, ahead of the
   *  place photo. URLs are object URLs owned by the caller. */
  ownPhotos?: readonly OwnPhoto[];
  /** Model written gloss. Wins over the item's own gloss field;
   *  either one falls back to the first sentence of the notes. */
  gloss?: string | null;
  /** Preformatted balance due label for a stay. When not provided, the
   *  row is derived from the booking's balanceDueAmount fields. */
  balanceDue?: string | null;
  /** Caller supplied local time labels for a flight. When provided,
   *  one wins over the label computed from the endpoint airport's
   *  zone; without one the row is computed, and only an endpoint
   *  whose zone cannot be resolved renders in labeled UTC. */
  departureLocalLabel?: string | null;
  arrivalLocalLabel?: string | null;
  /**
   * The device's IANA zone, read by the host from the runtime
   * (core/tz deviceZone) and passed in. A flight's Departs and
   * Arrives rows then also state each instant in this zone,
   * labeled "(device time)", when it differs from the endpoint's
   * own zone. The app has no home zone setting, so this device
   * zone is the only second zone that exists; omit it (or pass
   * null) and no second label is shown. Caller supplied local
   * labels above still win over the computed zoned labels.
   */
  deviceZone?: string | null;
  /** Address shown for an anchor, whose address is not structured data. */
  address?: string | null;
  /**
   * Today's hours line for the item's place, precomputed by the
   * host from the catalog candidate's OpenStreetMap hours
   * (core/place-hours), or null. Null (or omitted) renders no Hours
   * row and no trace that hours exist as a feature: the line is
   * additive only, present exactly when real hours data backs it.
   */
  placeHours?: string | null;
  /** Builds the maps link for an address. Null means no link. */
  mapsUrl?: (item: Item) => string | null;
  /** The checks linked to this item (Check.itemId). An appointment's
   *  expansion draws its setup state from them; other kinds ignore
   *  the list. */
  checks?: readonly Check[];
  /** Follows an appointment's join link, read from its notes. When
   *  not provided, the join action renders as a plain link to the
   *  same URL. */
  onJoin?: (item: Item, url: string) => void;
  /** Opens the in app place view for the item's address. When
   *  provided, address rows act through it instead of linking out
   *  to maps; the maps link remains as the place view's own
   *  Directions action. */
  onOpenPlace?: (item: Item) => void;
  /** Opens the in app ticket for a booking. */
  onShowTicket?: (item: Item) => void;
  /** Opens the booking's pass in the ticket wallet. Provided only for
   *  bookings that have a ticket document in the vault. */
  onOpenWallet?: (item: Item) => void;
  /** Opens the booking behind a reference. */
  onOpenReference?: (item: Item) => void;
  /** The booking's Plan B, built by core/plan-b.ts from the trip's own
   *  data. Rendered as a block under the rows for booking items only;
   *  the core returns null for anything that is not a booking. */
  planB?: PlanB | null;
  /** The booking's assembled recovery view (core/recovery.ts): the
   *  Plan B block's first action, ready to use resources, money and
   *  deadline, and affected downstream items, rendered ahead of the
   *  Plan B text inside the same block. Bookings only, and only
   *  when its bookingId matches the item. */
  recovery?: RecoveryView | null;
  /** The trip's items, passed to the recovery sequence so its
   *  alternatives are read off their own records (held state and
   *  constraint labels), never off the Plan B titles alone. */
  items?: readonly Item[];
  /** The alternative the traveler selected, where the host knows
   *  one; passed to the recovery sequence unchanged. */
  selectedAlternativeId?: string | null;
  /** A confirmed replacement the host knows of, where one exists;
   *  passed to the recovery sequence unchanged. */
  confirmedReplacement?: ConfirmedReplacement | null;
  /** Landed here from Now's This went wrong: the recovery view is
   * the destination, not a block under a menu of other sections.
   * The recovery first action renders as the very first element of
   * the card and the Plan B block moves ahead of the ordinary rows. */
  recoveryFirst?: boolean;
  /** Stored per field confirmations for this item
   * (core/field-confirmations.ts): a confirmed field's derived
   * certainty is overridden to 'certain' and leaves the needs check
   * list. Omit for the pure derivation. */
  fieldConfirmations?: readonly FieldConfirmation[];
  /** Persists a confirmation for one needs check field, through the
   * host. When provided, every non certain field in the needs check
   * block carries a "Mark as checked" button calling this. */
  onConfirmField?: (item: Item, field: NeedsCheckFieldKind) => void;
  /** Defect 30, Item 6: the host wires this for a bench item with
   *  substituteForIds. The expansion renders a primary "Swap in"
   *  button when this callback is provided. The string is the
   *  target item's id (the first element of substituteForIds). */
  onSwapIn?: (item: Item, targetId: string) => void;
  /** The title of the swap target, shown in the confirmation line. */
  swapTargetTitle?: string;
  /** Marks the item done, through the host's status path. The Done
   *  and Remove pair closes the card, as in the mockup's expanded card;
   *  it renders only for a planned item, mirroring the Plan rows. */
  onDone?: (item: Item) => void;
  /** Removes the item from the itinerary, through the host's status
   *  path. The action is destructive to the plan (never to any
   *  booking behind the item): it carries the Plan rows' treatment
   *  (red ink, a first tap that only arms, a second tap on Confirm
   *  removal that applies), never a single tap. */
  onDrop?: (item: Item) => void;
  nextAction?: boolean;
  directionsUrl?: string | null;
  /** The in app step by step walking guide for this stop, when it has a place. */
  navigateHref?: string | null;
  /** Attaches a photo the traveler picked to this item. */
  onAttachPhoto?: (item: Item, file: File) => void;
  /** Opens the open licence photo finder for this item. */
  onFindPhoto?: (item: Item) => void;
  /** Removes one of the traveler's own photos from this item. */
  onRemovePhoto?: (item: Item, photoId: string) => void;
  /** Trip comments on this block (collaboration foundation, parity
   *  build step 1), precomputed by the host from
   *  services/collaboration.ts: the host resolves authorship and the
   *  delete rule (author or trip owner) into canDelete, so this file
   *  renders no policy. Undefined means the host has no collaboration
   *  session (signed out, local only, or not a member): no block at
   *  all, exactly like an absent field elsewhere in these options. */
  comments?: readonly ExpansionComment[];
  /** Posts a comment on this block, through the host. When absent,
   *  the thread renders read only. */
  onAddComment?: (item: Item, body: string) => void;
  /** Deletes one comment, through the host. Buttons render only on
   *  comments whose canDelete is true. */
  onDeleteComment?: (item: Item, commentId: string) => void;
}

/** One comment as the expansion renders it (see options.comments). */
export interface ExpansionComment {
  id: string;
  authorLabel: string;
  body: string;
  createdAtISO: string;
  canDelete: boolean;
}

export interface ExpansionHandle {
  update: (next: ExpansionOptions) => void;
  destroy: () => void;
}

function addClass(el: HTMLElement, cls: string): void {
  const anyEl = el as unknown as {
    classList?: { add: (c: string) => void };
    className: string;
  };
  if (anyEl.classList && typeof anyEl.classList.add === 'function') {
    anyEl.classList.add(cls);
    return;
  }
  const parts = anyEl.className.split(/\s+/).filter(Boolean);
  if (!parts.includes(cls)) parts.push(cls);
  anyEl.className = parts.join(' ');
}

interface Row {
  label: string;
  value: string;
  href?: string;
  /** A phone number value: renders as a tel: link so a tap calls. */
  tel?: string;
  action?: 'reference' | 'place';
}

// --- Focus mark -------------------------------------------------------------
// fix/expansion-focus-control-identity: the focus mark records the
// control's distinguishing data alongside its action (the photo id
// for remove-photo, the field kind for confirm-field), and
// restoration matches on action plus identity, with a stated
// fallback when that control no longer exists, so focus never lands
// on a sibling control that merely shares the action.
interface FocusMark {
  kind: 'button';
  action: string;
  /** The distinguishing identity datum: data-photo for remove-photo,
   *  data-field for confirm-field, absent for all other actions. */
  identity: string | null;
}
interface FocusMarkAnchor {
  kind: 'anchor';
  href: string;
}

export function mount(container: HTMLElement, options: ExpansionOptions): ExpansionHandle {
  let state = options;
  let destroyed = false;
  let photoInput: HTMLInputElement | null = null;
  // Drop's arm, held per item: arming one item never arms another,
  // and an update carrying a different item starts unarmed. The arm
  // mutates the button in place rather than re rendering the card,
  // so the traveler's focus and scroll never move under the tap.
  let dropArmed = false;
  let dropArmItemId: string | null = null;
  let overflowOpen = false;
  let overflowItemId: string | null = null;
  // The Done micro interaction's guard: one completion per tap
  // sequence, so a double tap never applies the status twice.
  let completing = false;
  let completingItemId: string | null = null;
  // The pending delayed completion, if any. Held so an update or a
  // destroy inside the flash window can cancel it: a completion
  // applies to the item the traveler tapped, never to whatever
  // item the state happens to hold when the timer would fire.
  let doneTimer: ReturnType<typeof setTimeout> | null = null;
  // fix/expansion-done-update-cancel: the item ID the pending
  // completion belongs to, captured when the Done tap starts the
  // timer. An update checks this against the incoming item: only a
  // different item (or the same item no longer planned) cancels the
  // pending completion; a display refresh of the same planned item
  // lets the timer run.
  let doneTimerItemId: string | null = null;

  // fix/expansion-photo-picker-item: the item and callback captured
  // at the moment the file input was created and its picker opened.
  // A change event that fires after the card has moved to a different
  // item delivers the selection to its origin (the item the picker
  // was opened for), never to whatever item state holds at event time.
  // When the originating item is no longer the card's item and no
  // callback survives for it, the selection is discarded.
  let pickerItem: Item | null = null;
  let pickerCallback: ((item: Item, file: File) => void) | null = null;

  function clearDoneTimer(): void {
    if (doneTimer !== null) {
      clearTimeout(doneTimer);
      doneTimer = null;
    }
    doneTimerItemId = null;
  }
  const root = document.createElement('section');
  root.className = 'expansion';
  const body = document.createElement('div');
  root.appendChild(body);
  container.appendChild(root);

  function rowsFor(item: Item): Row[] {
    const kind = expansionKind(item);
    const rows: Row[] = [];
    const booking = item.booking;
    const address = booking?.address || state.address || '';
    const pushAddress = (label: string = S.address): void => {
      if (!address) return;
      // With a place view wired, the address acts inside the app
      // first (UI-SPEC.md): it opens the place view, and the maps
      // link survives only as that view's Directions action. Without
      // one, the address keeps its maps link, as before.
      if (state.onOpenPlace) {
        rows.push({ label, value: address, action: 'place' });
        return;
      }
      const href = state.mapsUrl ? state.mapsUrl(item) : null;
      rows.push({ label, value: address, href: href ?? undefined });
    };
    const pushReference = (): void => {
      if (booking && booking.reference) {
        rows.push({ label: S.reference, value: booking.reference, action: 'reference' });
      }
      if (booking && booking.ticketNumber) rows.push({ label: 'Ticket number', value: booking.ticketNumber });
      if (booking && booking.paidWith) rows.push({ label: 'Paid with', value: booking.paidWith });
    };
    const pushCutoffs = (list: BookingCutoff[], flightBooking?: BookingDetails): void => {
      for (const cutoff of list)
        rows.push({ label: cutoff.label, value: cutoffLabel(cutoff, flightBooking) });
    };

    if (kind === 'flight' && booking) {
      const carrier = booking.carrierName || booking.carrier || '';
      const flight = [carrier, booking.flightNumber ?? ''].filter((p) => p.length > 0).join(' ');
      if (flight) rows.push({ label: S.flight, value: flight });
      const from = booking.fromCity || booking.fromCode || '';
      const to = booking.toCity || booking.toCode || '';
      if (from && to) rows.push({ label: S.route, value: from + ' to ' + to });
      else if (from || to) rows.push({ label: S.route, value: from || to });
      if (booking.departureUtc) {
        // Local at the origin airport is the row's value; the UTC
        // rendering survives only when no zone resolves for the
        // endpoint, and then it keeps its explicit UTC label.
        const local =
          state.departureLocalLabel ??
          flightZonedLabel(booking.departureUtc, booking.fromCode, booking.fromCity, {
            secondZone: state.deviceZone ?? null,
          });
        rows.push({ label: S.departs, value: local ?? utcLabel(booking.departureUtc) });
      }
      if (booking.arrivalUtc) {
        // The departure is the reference end, so a date line arrival
        // carries its day change marker on this row.
        const local =
          state.arrivalLocalLabel ??
          flightZonedLabel(booking.arrivalUtc, booking.toCode, booking.toCity, {
            relativeTo: {
              iso: booking.departureUtc,
              code: booking.fromCode,
              city: booking.fromCity,
            },
            secondZone: state.deviceZone ?? null,
          });
        rows.push({ label: S.arrives, value: local ?? utcLabel(booking.arrivalUtc) });
      }
      if (booking.terminal) rows.push({ label: S.terminal, value: booking.terminal });
      pushReference();
      // The rebooking contact, from a labeled confirmation segment in
      // the notes (Contact:, Phone:, Tel:), read through the same
      // labeled line mechanism as the transport expansion's contact.
      // A flight is exactly the booking a traveler must rebook, so
      // the contact belongs on this card too, as a tap to call row;
      // unlabeled digit runs in the notes are never read as one.
      const phone = phoneInText(item.notes);
      if (phone) rows.push({ label: S.contact, value: phone, tel: phone });
      pushCutoffs(booking.cutoffs, booking);
    } else if (kind === 'stay' && booking) {
      if (booking.checkInDate) rows.push({ label: S.checkIn, value: dateLabel(booking.checkInDate) });
      if (booking.checkOutDate)
        rows.push({ label: S.checkOut, value: dateLabel(booking.checkOutDate) });
      if (booking.nights !== undefined && booking.nights !== null) {
        rows.push({ label: S.nights, value: String(booking.nights) });
      }
      if (booking.roomType) rows.push({ label: S.room, value: booking.roomType });
      pushAddress();
      // A caller supplied label wins; otherwise the row is derived from
      // the booking's own balance fields. No balance, no row.
      const balance = state.balanceDue ?? balanceDueLabel(booking);
      if (balance) rows.push({ label: S.balanceDue, value: balance });
      pushReference();
      pushCutoffs(booking.cutoffs);
    } else if (kind === 'transport' && booking) {
      // Transport: where it picks you up, who runs it and how to
      // reach them, what it costs, how long, where it drops you.
      // Every field comes from the booking details, the item's cost,
      // its times, or a labeled notes line; absent data stays absent.
      if (booking.provider) rows.push({ label: S.provider, value: booking.provider });
      pushReference();
      // "Pickup point" is claimed only when a labeled Pickup line
      // says so; the booking's address on its own is just an
      // address, and keeps the generic label.
      const pickupLine = labeledNoteValue(item.notes, ['Pickup point', 'Pickup']);
      if (pickupLine) rows.push({ label: S.pickup, value: pickupLine });
      else pushAddress(S.address);
      const phone = phoneInText(item.notes);
      if (phone) rows.push({ label: S.contact, value: phone, tel: phone });
      const price = costLabel(item);
      if (price) rows.push({ label: S.price, value: price });
      const duration =
        item.durationMin ??
        (item.startMin !== null && item.endMin !== null ? item.endMin - item.startMin : null);
      if (duration !== null && duration > 0) {
        rows.push({ label: S.duration, value: durationLabel(duration) });
      }
      // The drop off point comes from a labeled notes line only;
      // the booking's destination city is not a drop off point.
      const drop = labeledNoteValue(item.notes, ['Drop off point', 'Drop point', 'Drop off']);
      if (drop) rows.push({ label: S.dropPoint, value: drop });
      pushCutoffs(booking.cutoffs);
    } else if (kind === 'restaurant') {
      // Restaurant: cuisine and price sense, the reservation as
      // booked, the address, and what to order when the notes say.
      const cuisine = labeledNoteValue(item.notes, ['Cuisine']);
      if (cuisine) rows.push({ label: S.cuisine, value: cuisine });
      const price = labeledNoteValue(item.notes, ['Price']) ?? costLabel(item);
      if (price) rows.push({ label: S.price, value: price });
      const reservationName = labeledNoteValue(item.notes, [
        'Reservation name',
        'Booked under',
        'Reservation',
      ]);
      if (reservationName) rows.push({ label: S.reservationName, value: reservationName });
      if (item.startMin !== null) {
        // "Reservation time" only when a reservation actually
        // exists (a booking behind the item, or a Reservation label
        // in the notes); a plain start time is just the time.
        const hasReservation = booking != null || reservationName !== null;
        rows.push({
          label: hasReservation ? S.reservationTime : S.time,
          value: timeRange(item),
        });
      }
      pushAddress();
      const order = labeledNoteValue(item.notes, ['What to order', 'Order']);
      if (order) rows.push({ label: S.whatToOrder, value: order });
      if (booking) pushReference();
    } else if (kind === 'appointment') {
      // Appointment: the platform, who it is with, and when. The
      // join action and the setup state render as their own blocks
      // below the rows (see render).
      // Platform comes from the labeled Platform line only (and
      // never from a purely numeric value); the booking's provider
      // is a different fact and is not relabeled as a platform.
      const platform = appointmentPlatform(item);
      if (platform) rows.push({ label: S.platform, value: platform });
      const withWhom = labeledNoteValue(item.notes, ['With', 'Interviewer', 'Host']);
      if (withWhom) rows.push({ label: S.withWhom, value: withWhom });
      rows.push({ label: S.time, value: timeRange(item) });
      pushAddress();
      if (booking) pushReference();
    } else if (kind === 'booking' && booking) {
      if (booking.provider) rows.push({ label: S.provider, value: booking.provider });
      pushReference();
      pushAddress();
      pushCutoffs(booking.cutoffs);
    } else if (kind === 'bench') {
      // A bench idea is not on any day yet: the card says so on its
      // face, ahead of the why and the duration.
      rows.push({ label: S.status, value: S.notScheduled });
      const why = benchWhy(item);
      if (why) rows.push({ label: S.whyBenched, value: why });
      if (item.durationMin !== null) {
        rows.push({ label: S.duration, value: durationLabel(item.durationMin) });
      }
      if (item.startMin !== null) rows.push({ label: S.time, value: timeRange(item) });
    } else {
      rows.push({ label: S.time, value: timeRange(item) });
      pushAddress();
    }
    // The place's hours sit with its address, when the host brought
    // a real line for this item's place. No line, no row: the card
    // is exactly as it was for every place without hours data.
    if (state.placeHours) {
      const addressIndex = rows.findIndex((r) => r.label === S.address);
      const row: Row = { label: S.hours, value: state.placeHours };
      if (addressIndex >= 0) rows.splice(addressIndex + 1, 0, row);
      else rows.push(row);
    }
    return rows;
  }

  function buildPlanBBlock(item: Item): HTMLElement | null {
    // Plan B: what happens if this booking falls through, built from
    // the trip's own data by the caller (bench alternatives, the
    // booking's checks and cutoffs, its provider). Bookings only.
    if (state.planB && item.kind === 'booking') {
      const block = document.createElement('div');
      block.className = 'expansion__plan-b';
      const heading = document.createElement('h4');
      heading.className = 'expansion__plan-b-title';
      // A flight or other transport has no "backup": the useful thing is what to do
      // when it is missed or cancelled, so the heading says that instead.
      const sub = item.booking?.subtype;
      heading.textContent = sub === 'flight' || sub === 'transport' ? 'If it goes wrong' : S.planB;
      block.appendChild(heading);
      // The recovery presentation (ideal form round 1, proposal 4):
      // the assembled view ahead of the Plan B text, ordered first
      // action, resources ready to use, money and deadline, then
      // the affected downstream items. Every section renders only
      // when the assembly carries it; absent data stays absent.
      // The disruption actions themselves stay in their own flow
      // below the expansion (preview, confirm, exact undo).
      const recovery =
        state.recovery && state.recovery.bookingId === item.id ? state.recovery : null;
      if (recovery) {
        const section = document.createElement('div');
        section.className = 'expansion__recovery';
        const sub = document.createElement('h5');
        sub.className = 'expansion__plan-b-sub';
        sub.textContent = S.ifFallsThrough;
        section.appendChild(sub);
        // Under recoveryFirst the first action already renders
        // once, as the card's top element (finding 8): this block
        // does not re render it.
        if (recovery.firstAction && !state.recoveryFirst) {
          const first = document.createElement('p');
          first.className = 'expansion__recovery-first';
          first.textContent = recovery.firstAction;
          section.appendChild(first);
        }
        const resourceRows: Row[] = [];
        if (recovery.contact) {
          resourceRows.push({ label: S.contact, value: recovery.contact, tel: recovery.contact });
        }
        if (recovery.reference) {
          resourceRows.push({
            label: S.reference,
            value: recovery.reference,
            action: 'reference',
          });
        }
        if (recovery.address) {
          if (state.onOpenPlace) {
            resourceRows.push({ label: S.address, value: recovery.address, action: 'place' });
          } else {
            const href = state.mapsUrl ? state.mapsUrl(item) : null;
            resourceRows.push({
              label: S.address,
              value: recovery.address,
              href: href ?? undefined,
            });
          }
        }
        if (resourceRows.length > 0) {
          const dl = document.createElement('dl');
          dl.className = 'expansion__rows expansion__recovery-resources';
          for (const row of resourceRows) {
            const dt = document.createElement('dt');
            dt.textContent = row.label;
            const dd = document.createElement('dd');
            if (row.action === 'reference' && state.onOpenReference) {
              const button = document.createElement('button');
              button.type = 'button';
              button.className = 'expansion__reference';
              button.dataset.action = 'reference';
              button.setAttribute('aria-label', S.openReferenceAria(row.value));
              button.textContent = row.value;
              dd.appendChild(button);
            } else if (row.action === 'reference') {
              // No host behind the reference: it still reads aloud
              // at the large type role, ready to quote on a call.
              const span = document.createElement('span');
              span.className = 'expansion__recovery-reference';
              span.textContent = row.value;
              dd.appendChild(span);
            } else if (row.action === 'place' && state.onOpenPlace) {
              const button = document.createElement('button');
              button.type = 'button';
              button.className = 'expansion__place';
              button.dataset.action = 'place';
              button.textContent = row.value;
              button.addEventListener('click', () => state.onOpenPlace?.(state.item));
              dd.appendChild(button);
            } else if (row.tel) {
              const a = document.createElement('a');
              a.className = 'expansion__contact';
              a.href = 'tel:' + row.tel.replace(/[^\d+]/g, '');
              a.textContent = row.value;
              dd.appendChild(a);
            } else if (row.href) {
              const a = document.createElement('a');
              a.className = 'expansion__address';
              a.href = row.href;
              a.textContent = row.value;
              dd.appendChild(a);
            } else {
              dd.textContent = row.value;
            }
            dl.append(dt, dd);
          }
          section.appendChild(dl);
        }
        const moneyLines: string[] = [];
        if (recovery.moneyLine) moneyLines.push(recovery.moneyLine);
        if (recovery.cancellationCheck) {
          moneyLines.push(
            S.cancellationDeadline +
              ': ' +
              recovery.cancellationCheck.deadlineLabel +
              (recovery.cancellationCheck.done ? ' (' + S.done.toLowerCase() + ')' : '') +
              '.',
          );
        }
        if (moneyLines.length > 0) {
          const money = document.createElement('ul');
          money.className = 'expansion__recovery-money';
          for (const line of moneyLines) {
            const li = document.createElement('li');
            li.textContent = line;
            money.appendChild(li);
          }
          section.appendChild(money);
        }
        if (recovery.affected.length > 0) {
          const affectedTitle = document.createElement('h6');
          affectedTitle.className = 'expansion__recovery-affected-title';
          affectedTitle.textContent = S.laterThatDay;
          section.appendChild(affectedTitle);
          const affected = document.createElement('ul');
          affected.className = 'expansion__recovery-affected';
          for (const entry of recovery.affected) {
            const li = document.createElement('li');
            li.textContent = entry.fact;
            affected.appendChild(li);
          }
          section.appendChild(affected);
        }
        // The recovery sequence (ideal form round 2, item 3): the
        // Plan B as ordered, numbered steps, built by
        // core/recovery-sequence.ts from this same booking, Plan B,
        // and recovery view. A stay rehearses its no reservation
        // failure; every other booking opens with the missed
        // sequence, whose fallback first order is the time critical
        // one. At the sequence's reservation phrase seam the
        // renderer resolves the "I have a reservation" phrase
        // from the stay's phrase pack (the translations have
        // landed in the packs); the core sequence itself carries
        // the seam name only, never phrase text. Where the stay's
        // place resolves to no pack, the seam renders nothing.
        const sequence = buildRecoverySequence({
          booking: item,
          planB: state.planB,
          recovery,
          entry: item.booking?.subtype === 'hotel' ? 'stay-rehearsal' : 'missed',
          items: state.items,
          selectedAlternativeId: state.selectedAlternativeId ?? null,
          confirmedReplacement: state.confirmedReplacement ?? null,
        });
        if (sequence && sequence.steps.length > 0) {
          const seqTitle = document.createElement('h6');
          seqTitle.className = 'expansion__recovery-affected-title';
          seqTitle.textContent = 'Recovery steps';
          section.appendChild(seqTitle);
          // The change review header: this sequence is a plan to
          // work through, not an applied change. It opens with
          // that state and a one line summary (what the steps do,
          // what leaves the plan: nothing), ahead of the steps.
          const reviewBox = document.createElement('div');
          reviewBox.className = 'expansion__recovery-review';
          reviewBox.appendChild(
            renderChangeReview(
              buildRecoveryChangeReview({ sequence, bookingTitle: item.title }),
            ),
          );
          section.appendChild(reviewBox);
          const seqState = document.createElement('p');
          seqState.className = 'expansion__recovery-sequence-state';
          seqState.textContent = sequence.stateLabel;
          section.appendChild(seqState);
          const list = document.createElement('ol');
          list.className = 'expansion__recovery-sequence';
          for (const step of sequence.steps) {
            const li = document.createElement('li');
            li.textContent = step.instruction;
            list.appendChild(li);
          }
          section.appendChild(list);
          // The reservation phrase at its seam: resolved from the
          // stay's place (the booking address's city, then its
          // endpoint cities, the same places phrasesForPlace is
          // fed elsewhere) through the pack the place names. The
          // local text is the show text, with its romanization
          // and the English line under it; Arabic renders right
          // to left, as in the phrase show view. An unresolved
          // pack or phrase renders nothing.
          if (sequence.reservationPhraseSeam) {
            const booking = item.booking;
            const addressCity = booking?.address
              ? (booking.address.split(',').pop()?.trim() ?? '')
                  .replace(/^\d{3,}\s+/, '')
                  .replace(/\.$/, '')
                  .trim()
              : '';
            const places = [addressCity, booking?.toCity ?? '', booking?.fromCity ?? ''];
            let reservationPhrase: ReturnType<typeof resolveReservationPhrase> = null;
            let reservationPack: ReturnType<typeof phrasesForPlace> = null;
            for (const place of places) {
              if (!place) continue;
              const pack = phrasesForPlace(place);
              if (!pack) continue;
              const phrase = resolveReservationPhrase(pack);
              if (!phrase) continue;
              reservationPack = pack;
              reservationPhrase = phrase;
              break;
            }
            if (reservationPhrase && reservationPack) {
              const phraseBox = document.createElement('div');
              phraseBox.className = 'expansion__reservation-phrase';
              phraseBox.dataset.seam = sequence.reservationPhraseSeam;
              const local = document.createElement('p');
              local.className = 'expansion__reservation-phrase-local';
              local.textContent = reservationPhrase.local;
              if (reservationPack.language === 'Arabic') local.setAttribute('dir', 'rtl');
              phraseBox.appendChild(local);
              if (reservationPhrase.romanized) {
                const romanized = document.createElement('p');
                romanized.className = 'expansion__reservation-phrase-romanized';
                romanized.textContent = reservationPhrase.romanized;
                phraseBox.appendChild(romanized);
              }
              const english = document.createElement('p');
              english.className = 'expansion__reservation-phrase-en';
              english.textContent = reservationPhrase.en;
              phraseBox.appendChild(english);
              section.appendChild(phraseBox);
            }
          }
        }
        block.appendChild(section);
      }
      const list = document.createElement('ul');
      list.className = 'expansion__plan-b-lines';
      for (const line of state.planB.lines) {
        // Under recoveryFirst the first action line is the card's
        // top element, its single rendering (finding 8): the Plan B
        // lines do not re render it either.
        if (state.recoveryFirst && recovery?.firstAction && line === recovery.firstAction) continue;
        const li = document.createElement('li');
        li.textContent = line;
        list.appendChild(li);
      }
      block.appendChild(list);
      // Transport bookings keep their sightseeing picks on the card
      // under their own heading: filling the delay is not the Plan B,
      // and the card keeps the two apart (panel decision, Nov 29,
      // 2026). Rendered only when the trip actually holds such picks.
      if (state.planB.delayIdeas.length > 0) {
        const sub = document.createElement('h5');
        sub.className = 'expansion__plan-b-sub';
        sub.textContent = S.whileDelayed;
        block.appendChild(sub);
        const ideas = document.createElement('ul');
        ideas.className = 'expansion__plan-b-ideas';
        for (const idea of state.planB.delayIdeas) {
          const li = document.createElement('li');
          li.textContent = idea.title + ' (' + idea.when + ')';
          ideas.appendChild(li);
        }
        block.appendChild(ideas);
      }
      return block;
    }
    return null;
  }

  function render(): void {
    if (destroyed) return;
    const active = document.activeElement;
    // fix/expansion-focus-control-identity: record the control's
    // distinguishing data alongside its action so restoration
    // matches on action plus identity, not action alone.
    let focusMark: FocusMark | FocusMarkAnchor | null = null;
    if (active instanceof HTMLButtonElement && body.contains(active) && active.dataset.action) {
      const action = active.dataset.action;
      // The identity datum that distinguishes sibling controls
      // sharing the same action: data-photo for remove-photo
      // buttons, data-field for confirm-field buttons.
      let identity: string | null = null;
      if (action === 'remove-photo' && active.dataset.photo) {
        identity = active.dataset.photo;
      } else if (action === 'confirm-field' && active.dataset.field) {
        identity = active.dataset.field;
      }
      focusMark = { kind: 'button', action, identity };
    } else if (active instanceof HTMLAnchorElement && body.contains(active)) {
      focusMark = { kind: 'anchor', href: active.getAttribute('href') ?? '' };
    }
    const item = state.item;
    if (dropArmItemId !== item.id) {
      dropArmItemId = item.id;
      dropArmed = false;
    }
    if (overflowItemId !== item.id) {
      overflowItemId = item.id;
      overflowOpen = false;
    }
    if (completingItemId !== item.id) {
      completingItemId = item.id;
      completing = false;
    }
    // A stale completion check never survives a re-render.
    for (const child of [...root.children]) {
      if (child !== body) child.remove();
    }
    body.replaceChildren();
    // This went wrong landing: the recovery first action is the
    // first thing on the card, ahead of photos, title, and rows.
    const recoveryForItem =
      state.recovery && state.recovery.bookingId === item.id ? state.recovery : null;
    if (state.recoveryFirst && recoveryForItem?.firstAction) {
      const first = document.createElement('p');
      first.className = 'expansion__recovery-first-top';
      first.dataset.recoveryFirst = 'true';
      first.textContent = recoveryForItem.firstAction;
      body.appendChild(first);
    }
    const planBBlock = buildPlanBBlock(item);
    root.setAttribute('aria-label', item.title);
    root.className = 'expansion expansion--' + expansionKind(item);
    if (state.nextAction) addClass(root, 'expansion--next-action');
    photoInput = null;

    // The traveler's own photos come first, ahead of the place photo:
    // what they actually saw, before what the place looks like in
    // general. The first of them is the card's hero, at a designed
    // aspect; the rest ride as thumbnails beside it.
    const ownPhotos = state.ownPhotos ?? [];
    if (ownPhotos.length > 0) {
      const strip = document.createElement('div');
      strip.className = 'expansion__own-photos';
      strip.setAttribute('aria-label', S.yourPhotos);
      let first = true;
      for (const photo of ownPhotos) {
        const figure = document.createElement('figure');
        figure.className =
          'expansion__own-photo' + (first ? ' expansion__own-photo--hero' : '');
        first = false;
        const img = document.createElement('img');
        img.alt = photo.name;
        // The same loading discipline as the place photo below
        // (wirePhotoImage): fallback dress and handlers before the
        // source, the already settled check after it, so a failed
        // own photo swaps in the fallback art instead of leaving a
        // broken, blank figure.
        const wire = wirePhotoImage(img, item, photo.url, () => {
          img.replaceWith(fallbackArtDiv(item));
        });
        if (wire.state() === 'failed') {
          figure.appendChild(fallbackArtDiv(item));
        } else {
          figure.appendChild(img);
          wire.markAttached();
        }
        if (photo.sourceUrl) {
          const cap = document.createElement('figcaption');
          cap.className = 'expansion__own-photo-credit';
          const link = document.createElement('a');
          link.href = photo.sourceUrl;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.textContent = [photo.credit, photo.license].filter(Boolean).join(' · ') || 'Wikimedia Commons';
          cap.appendChild(link);
          figure.appendChild(cap);
        }
        if (state.onRemovePhoto) {
          const remove = document.createElement('button');
          remove.type = 'button';
          remove.className = 'expansion__own-photo-remove';
          remove.dataset.action = 'remove-photo';
          remove.dataset.photo = photo.id;
          remove.setAttribute('aria-label', S.removePhotoAria(photo.name));
          remove.textContent = S.removePhoto;
          figure.appendChild(remove);
        }
        strip.appendChild(figure);
      }
      body.appendChild(strip);
    }

    if (state.photoUrl) {
      const img = document.createElement('img');
      img.className = 'expansion__photo';
      img.alt = item.title;
      // A photo that fails to load (offline, uncached) falls back
      // to the bundled art for the item, once. The wiring is
      // wirePhotoImage's: dress and handlers before the source is
      // assigned, the already settled check after, so a fast
      // failure can no longer slip past the handler and leave the
      // panel blank (see the photo loading discipline note above).
      // The detail photo spans the card at most: the 1280px
      // rendition of a ledger photo, never the original file.
      const wire = wirePhotoImage(img, item, sizedPhotoRef(state.photoUrl, 1280), () => {
        if (ownPhotos.length > 0) {
          // The traveler's own photos already carry the card: just
          // drop the broken place photo, never swap in fallback art.
          img.remove();
          return;
        }
        img.replaceWith(fallbackArtDiv(item));
      });
      if (wire.state() === 'failed') {
        // Already failed before it could be attached (a cached or
        // instant failure): the fallback lands directly, and the
        // broken img never enters the card at all.
        if (ownPhotos.length === 0) body.appendChild(fallbackArtDiv(item));
      } else {
        body.appendChild(img);
        wire.markAttached();
      }
    } else if (ownPhotos.length === 0) {
      // No photo of any kind: the bundled duotone motif fills in.
      // When the traveler has attached their own photos those are
      // the card's imagery and the fallback art stays out entirely.
      const art = document.createElement('div');
      art.className = 'expansion__art';
      art.appendChild(buildArt(item));
      body.appendChild(art);
    }

    const title = document.createElement('h3');
    title.className = 'expansion__title';
    title.textContent = item.title;
    body.appendChild(title);
    if (state.nextAction) {
      if (item.startMin !== null) {
        const meta = document.createElement('p');
        meta.className = 'expansion__meta';
        meta.textContent = timeRange(item);
        body.appendChild(meta);
      }
      const dirUrl = state.directionsUrl ?? null;
      if (dirUrl && dirUrl.startsWith('https://')) {
        const directions = document.createElement('a');
        directions.className = 'expansion__directions btn-primary';
        directions.href = dirUrl;
        directions.textContent = S.directions;
        body.appendChild(directions);
      }
      if (state.navigateHref && /^#\/trip\/[^/]+\/go\/[^/]+$/.test(state.navigateHref)) {
        const guide = document.createElement('a');
        guide.className = 'expansion__guide btn-secondary';
        guide.href = state.navigateHref;
        guide.textContent = 'Step by step, works offline';
        body.appendChild(guide);
      }
    }
    // This went wrong landing: the whole Plan B block follows the
    // title directly, ahead of the gloss and the ordinary rows.
    if (planBBlock && state.recoveryFirst) body.appendChild(planBBlock);

    // The gloss paragraph: a caller supplied gloss wins, then the
    // item's own gloss field, then the first sentence of the notes.
    // Only the last of those consumes the notes, so only then does
    // the Notes row show just the remainder.
    const storedGloss = state.gloss ?? item.gloss ?? null;
    // Stale seeded gloss: a stored gloss that matches the first
    // sentence of the current notes under glossSeededFromNotes'
    // comparison was seeded from those notes (the catalog seeding
    // path). It must not permanently shadow the notes: treat it as
    // the notes fallback, so edits to the notes show through and
    // nothing renders twice. The comparison forgives case,
    // whitespace, and terminal punctuation edits; the exact string
    // equality this replaced let a stored gloss go stale and shadow
    // the edited sentence after any of those trivial edits (pass 3
    // slice 13 finding 6).
    const suppliedGloss =
      storedGloss && glossSeededFromNotes(storedGloss, item.notes) ? null : storedGloss;
    const glossFromNotes = !suppliedGloss;
    const gloss = suppliedGloss ? suppliedGloss : firstSentence(item.notes);
    if (gloss) {
      const p = document.createElement('p');
      p.className = 'expansion__gloss';
      // The gloss is note text (the item's own gloss field, or the
      // notes' first sentence): a URL inside it linkifies like the
      // Notes row below.
      setTextWithLinks(p, gloss);
      body.appendChild(p);
    }

    let rows = rowsFor(item);
    if (state.nextAction) {
      rows = rows.filter((r) => r.label !== S.time);
    }
    // Item 2 (Defect 31): the notes remainder splits into labeled
    // segments (one row each in the dl) and an unlabeled remainder
    // (a single Notes row), instead of one monolithic Notes row.
    const notesValue = notesRowValue(item, !glossFromNotes, gloss);
    if (notesValue) {
      const { labeled, unlabeled } = splitNotesIntoRows(notesValue);
      for (const seg of labeled) {
        rows.push({ label: seg.label, value: seg.value });
      }
      if (unlabeled) {
        rows.push({ label: S.notes, value: unlabeled });
      }
    }
    if (rows.length > 0) {
      const dl = document.createElement('dl');
      dl.className = 'expansion__rows';
      for (const row of rows) {
        const dt = document.createElement('dt');
        dt.textContent = row.label;
        const dd = document.createElement('dd');
        if (row.action === 'reference' && state.onOpenReference) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'expansion__reference';
          button.dataset.action = 'reference';
          button.setAttribute('aria-label', S.openReferenceAria(row.value));
          button.textContent = row.value;
          dd.appendChild(button);
        } else if (row.action === 'place' && state.onOpenPlace) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'expansion__place';
          button.dataset.action = 'place';
          button.textContent = row.value;
          button.addEventListener('click', () => state.onOpenPlace?.(state.item));
          dd.appendChild(button);
        } else if (row.tel) {
          const a = document.createElement('a');
          a.className = 'expansion__contact';
          a.href = 'tel:' + row.tel.replace(/[^\d+]/g, '');
          a.textContent = row.value;
          dd.appendChild(a);
        } else if (row.href) {
          const a = document.createElement('a');
          a.className = 'expansion__address';
          a.href = row.href;
          a.textContent = row.value;
          dd.appendChild(a);
        } else {
          // Plain rows carry note text (the Notes row itself, and
          // the labeled values read out of the notes): a URL inside
          // one renders as a tappable link, the rest as inert text.
          setTextWithLinks(dd, row.value);
        }
        dl.append(dt, dd);
      }
      // On the Up next card the first screen is the answer (what, when,
      // directions). Hours, notes and their attribution fold behind one
      // quiet line; the other expansions keep them open.
      let rowsHost: HTMLElement = body;
      if (state.nextAction) {
        const details = document.createElement('details');
        details.className = 'expansion__more';
        const summary = document.createElement('summary');
        summary.className = 'expansion__more-summary';
        summary.textContent = 'Hours and notes';
        details.appendChild(summary);
        body.appendChild(details);
        rowsHost = details;
      }
      rowsHost.appendChild(dl);
      if (state.placeHours) {
        const note = document.createElement('p');
        note.className = 'expansion__hours-note';
        note.textContent = PLACE_HOURS_ATTRIBUTION;
        rowsHost.appendChild(note);
      }
    }

    // Arrival details: the last 200 metres, in their own blocks,
    // attributed by who could have written each field. The fields
    // the confirmation extraction can set render under the from
    // the confirmation label, so they never read as the traveler's
    // own notes. Traveler entered fields (buildingName is entry
    // only: the parser never sets it) render in a separate block
    // labeled as added by the traveler, so a hand entered detail
    // never borrows the confirmation's authority. Stays show every
    // stated field; flights show what a flight can state (a
    // meeting point). Absent fields show nothing: no guessed
    // entrance, no inferred instruction.
    const arrival = item.booking?.arrival;
    const arrivalKind = expansionKind(item);
    if (arrival && (arrivalKind === 'stay' || arrivalKind === 'flight')) {
      const confirmationRows: Row[] = [];
      if (arrivalKind === 'stay') {
        if (arrival.entrance) {
          confirmationRows.push({ label: S.entrance, value: arrival.entrance });
        }
        if (arrival.reception) {
          confirmationRows.push({ label: S.reception, value: arrival.reception });
        }
        if (arrival.checkInWindow) {
          confirmationRows.push({ label: S.checkInWindow, value: arrival.checkInWindow });
        }
        if (arrival.lateArrival) {
          confirmationRows.push({ label: S.lateArrival, value: arrival.lateArrival });
        }
      }
      if (arrival.meetingPoint) {
        confirmationRows.push({ label: S.meetingPoint, value: arrival.meetingPoint });
      }
      const ownRows: Row[] = [];
      if (arrival.buildingName) {
        ownRows.push({ label: S.buildingName, value: arrival.buildingName });
      }
      const renderArrivalBlock = (className: string, sourceText: string, rows: Row[]): void => {
        if (rows.length === 0) return;
        const block = document.createElement('div');
        block.className = className;
        const heading = document.createElement('h4');
        heading.className = className + '-title';
        heading.textContent = S.arrivalDetails;
        block.appendChild(heading);
        const source = document.createElement('p');
        source.className = className + '-source';
        source.textContent = sourceText;
        block.appendChild(source);
        const dl = document.createElement('dl');
        dl.className = 'expansion__rows ' + className + '-rows';
        for (const row of rows) {
          const dt = document.createElement('dt');
          dt.textContent = row.label;
          const dd = document.createElement('dd');
          dd.textContent = row.value;
          dl.append(dt, dd);
        }
        block.appendChild(dl);
        body.appendChild(block);
      };
      renderArrivalBlock('expansion__arrival', S.fromConfirmation, confirmationRows);
      renderArrivalBlock('expansion__arrival-own', S.addedByYou, ownRows);
    }

    // Needs a check: the shared certain versus guessed derivation
    // (core/needs-check.ts, the same one the paste review uses) for
    // this booking's high consequence fields. Bookings only, and
    // only when a field actually needs a check: a booking whose
    // date, time, terminal, address, and cancellation deadline are
    // all recorded gets no block. The list is derived from the item
    // at render, overridden only by the item's stored per field
    // confirmations (state.fieldConfirmations): a field the traveler
    // has marked as checked no longer appears.
    if (item.kind === 'booking' && item.booking) {
      const needs = needsCheckForItem(item, {
        dayDate: state.dayDate ?? null,
        confirmations: state.fieldConfirmations,
      });
      if (needs.hasNeedsCheck) {
        const block = document.createElement('div');
        block.className = 'expansion__needs-check';
        const heading = document.createElement('h4');
        heading.className = 'expansion__needs-check-title';
        heading.textContent = S.needsCheck;
        block.appendChild(heading);
        const list = document.createElement('ul');
        list.className = 'expansion__needs-check-lines';
        for (const field of needs.fields) {
          const li = document.createElement('li');
          li.textContent = field.label + ': ' + field.message;
          if (state.onConfirmField) {
            const confirmBtn = document.createElement('button');
            confirmBtn.type = 'button';
            confirmBtn.className = 'expansion__needs-check-confirm btn-secondary';
            confirmBtn.dataset.action = 'confirm-field';
            confirmBtn.dataset.field = field.field;
            confirmBtn.textContent = S.markAsChecked;
            confirmBtn.addEventListener('click', () => {
              state.onConfirmField?.(state.item, field.field);
            });
            li.appendChild(document.createTextNode(' '));
            li.appendChild(confirmBtn);
          }
          list.appendChild(li);
        }
        block.appendChild(list);
        body.appendChild(block);
      }
    }

    // Comments on this block (collaboration foundation): the host
    // supplies the thread (state.comments) once its collaboration
    // session answers; before that, and for non members, the block
    // simply is not there. Text renders through textContent only,
    // like everything else in this file: comment bodies are other
    // people's words on a shared trip.
    if (state.comments !== undefined) {
      const block = document.createElement('div');
      block.className = 'expansion__comments';
      const heading = document.createElement('h4');
      heading.className = 'expansion__comments-title';
      heading.textContent = 'Comments';
      block.appendChild(heading);
      if (state.comments.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'expansion__comments-empty';
        empty.textContent = 'No comments yet.';
        block.appendChild(empty);
      } else {
        const list = document.createElement('ul');
        list.className = 'expansion__comments-lines';
        for (const comment of state.comments) {
          const li = document.createElement('li');
          const meta = document.createElement('strong');
          meta.textContent = comment.authorLabel + ' ';
          li.appendChild(meta);
          const bodyText = document.createElement('span');
          bodyText.textContent = comment.body;
          li.appendChild(bodyText);
          if (comment.canDelete && state.onDeleteComment) {
            const del = document.createElement('button');
            del.type = 'button';
            del.className = 'expansion__comments-delete btn-quiet';
            del.dataset.action = 'delete-comment';
            del.dataset.commentId = comment.id;
            del.textContent = 'Delete';
            del.addEventListener('click', () => {
              state.onDeleteComment?.(state.item, comment.id);
            });
            li.appendChild(document.createTextNode(' '));
            li.appendChild(del);
          }
          list.appendChild(li);
        }
        block.appendChild(list);
      }
      if (state.onAddComment) {
        const form = document.createElement('div');
        form.className = 'expansion__comments-form';
        const input = document.createElement('textarea');
        input.className = 'expansion__comments-input';
        input.rows = 2;
        input.maxLength = 2000;
        input.placeholder = 'Say something about this stop';
        input.setAttribute('autocomplete', 'off');
        const send = document.createElement('button');
        send.type = 'button';
        send.className = 'btn-secondary';
        send.textContent = 'Comment';
        send.addEventListener('click', () => {
          const body = input.value.trim();
          if (body.length > 0) state.onAddComment?.(state.item, body);
        });
        form.append(input, send);
        block.appendChild(form);
      }
      body.appendChild(block);
    }

    if (planBBlock && !state.recoveryFirst) body.appendChild(planBBlock);

    // An appointment's setup state: the checks linked to this item,
    // drawn as a plain list with each one's state on its face.
    // Only what the checks carry; no checks, no block.
    // Defense in depth: the setup block draws only this item's own
    // checks, even when a caller hands mount an unfiltered list.
    const ownChecks = (state.checks ?? []).filter((c) => c.itemId === item.id);
    if (expansionKind(item) === 'appointment' && ownChecks.length > 0) {
      const block = document.createElement('div');
      block.className = 'expansion__setup';
      const heading = document.createElement('h4');
      heading.className = 'expansion__setup-title';
      heading.textContent = S.setup;
      block.appendChild(heading);
      const list = document.createElement('ul');
      list.className = 'expansion__setup-lines';
      for (const check of ownChecks) {
        const li = document.createElement('li');
        li.textContent = (check.done ? '✓ ' : '○ ') + check.title;
        list.appendChild(li);
      }
      block.appendChild(list);
      body.appendChild(block);
    }

    // An appointment's join action, inside the expansion: the join
    // link is read from the item's own notes. With a host handler it
    // is a button through the host; without one, a plain link to the
    // same URL. No link in the notes, no action: never fabricated.
    if (expansionKind(item) === 'appointment') {
      const joinUrl = urlInText(item.notes);
      if (joinUrl) {
        if (state.onJoin) {
          // No listener of its own: the delegated body handler owns
          // the 'join' action, like every other action in this file.
          // A direct listener here fired the host a second time when
          // the same click bubbled up to the body.
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'expansion__join btn-primary';
          button.dataset.action = 'join';
          button.textContent = S.join;
          body.appendChild(button);
        } else {
          const a = document.createElement('a');
          a.className = 'expansion__join btn-primary';
          a.href = joinUrl;
          a.textContent = S.join;
          body.appendChild(a);
        }
      }
    }

    if (showsTicketAction(item) && state.onShowTicket) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'expansion__ticket btn-primary';
      button.dataset.action = 'ticket';
      button.textContent = S.showTicket;
      body.appendChild(button);
    }

    if (item.kind === 'booking' && state.onOpenWallet) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'expansion__wallet btn-secondary';
      button.dataset.action = 'wallet';
      button.textContent = S.openWallet;
      body.appendChild(button);
    }

    // The flight status link out (UI-SPEC: links out are the fallback
    // path): flight bookings only, rendered only when the booking's
    // carrier code and flight number build a URL at render time (the
    // URL is never stored on the booking). A plain anchor out, like
    // the appointment join fallback above; the label promises a check
    // elsewhere, never live status inside the app.
    if (expansionKind(item) === 'flight' && item.booking) {
      const statusUrl = flightStatusUrl(item.booking.carrier, item.booking.flightNumber);
      if (statusUrl) {
        const link = document.createElement('a');
        link.className = 'expansion__flight-status';
        link.href = statusUrl;
        link.textContent = S.checkFlightStatus;
        body.appendChild(link);
      }
    }

    let attachButton: HTMLButtonElement | null = null;
    if (state.onAttachPhoto) {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.hidden = true;
      // fix/expansion-photo-picker-item: capture the item and the
      // callback at the moment the input is created (render time).
      // The file picker is asynchronous: between the click that
      // opens it and the change event that delivers the selection,
      // state.item may have changed (the card re-rendered for a
      // different item). The captured values pin the selection to
      // the item that was on screen when the picker opened.
      const inputItem = item;
      const inputCallback = state.onAttachPhoto;
      input.addEventListener('change', () => {
        const file = input.files && input.files.length > 0 ? input.files[0] : null;
        // Reset so picking the same file again still fires a change.
        input.value = '';
        if (!file) return;
        // Deliver the selection to its origin item, never to
        // whatever item state happens to hold now. When the
        // originating item is still the card's item, use the
        // current callback (it may have been refreshed by an
        // update). When the originating item is no longer the
        // card's item, deliver to the origin through the
        // callback that was live when the picker opened; if
        // that callback is gone, discard the selection.
        if (state.item.id === inputItem.id) {
          // Still the same item: prefer the latest callback
          // (an update may have replaced it), fall back to the
          // one captured at render.
          const cb = state.onAttachPhoto ?? inputCallback;
          cb(inputItem, file);
        } else {
          // The card moved on: deliver to the origin through
          // the callback captured when the picker opened.
          inputCallback(inputItem, file);
        }
      });
      photoInput = input;
      body.appendChild(input);
      const attach = document.createElement('button');
      attach.type = 'button';
      attach.className = 'expansion__attach';
      attach.dataset.action = 'attach-photo';
      attach.textContent = S.addPhoto;
      attachButton = attach;
      if (!state.nextAction) body.appendChild(attach);
    }
    let findButton: HTMLButtonElement | null = null;
    if (state.onFindPhoto) {
      const find = document.createElement('button');
      find.type = 'button';
      find.className = 'expansion__attach';
      find.dataset.action = 'find-photo';
      find.textContent = S.findPhoto;
      findButton = find;
      if (!state.nextAction) body.appendChild(find);
    }

    // The card closes with the Done and Remove pair, as the mockup's
    // expanded card does (parity round 2, Nov 29, 2026: round 1 left
    // the pair out and the punch list's item 10 stood open). Planned
    // items only, mirroring the Plan rows, and only when the host
    // wires the status path. Done is the standard button, at Plan's
    // Done's weight; Remove carries the destructive treatment from
    // the Plan rows (the shared btn-drop classes): red ink at rest, a
    // first tap that only arms it in place, and the armed Confirm
    // removal whose tap applies the removal through the host.
    // A bench idea is not scheduled yet, so Done makes no sense on
    // its card: only Remove remains, as a secondary action. Placement
    // is the bench card's primary action and lives on the Plan rows
    // (Promote to anchor), where the day it would land on is known.
    const doneOffered = item.kind !== 'bench' && state.onDone;
    const buildDropButton = (): HTMLButtonElement => {
      const drop = document.createElement('button');
      drop.type = 'button';
      drop.className = 'btn-drop' + (dropArmed ? ' btn-drop--armed' : '');
      drop.dataset.action = dropArmed ? 'drop-confirm' : 'drop';
      drop.textContent = dropArmed ? S.dropConfirm : S.drop;
      drop.addEventListener('click', () => {
        if (!dropArmed) {
          dropArmed = true;
          drop.className = 'btn-drop btn-drop--armed';
          drop.dataset.action = 'drop-confirm';
          drop.textContent = S.dropConfirm;
          return;
        }
        dropArmed = false;
        state.onDrop?.(state.item);
      });
      return drop;
    };
    // Defect 30: Swap in button for a bench idea with substituteForIds.
    if (item.status === 'planned' && item.kind === 'bench' && state.onSwapIn && (item.substituteForIds ?? []).length > 0) {
      const swapActions = document.createElement('div');
      swapActions.className = 'expansion__actions';
      let swapArmed = false;
      const swapNote = document.createElement('p');
      swapNote.className = 'muted';
      swapNote.style.display = 'none';
      swapNote.textContent = 'This replaces ' + (state.swapTargetTitle ?? '') + ' and moves it to backup plans';
      const swapBtn = document.createElement('button');
      swapBtn.type = 'button';
      swapBtn.className = 'btn-primary';
      swapBtn.textContent = 'Swap in';
      swapBtn.addEventListener('click', () => {
        if (!swapArmed) {
          swapArmed = true;
          swapBtn.textContent = 'Confirm swap';
          swapNote.style.display = 'block';
          return;
        }
        swapArmed = false;
        state.onSwapIn!(state.item, (state.item.substituteForIds ?? [])[0]);
      });
      swapActions.appendChild(swapNote);
      swapActions.appendChild(swapBtn);
      body.appendChild(swapActions);
    }
    if (item.status === 'planned' && (doneOffered || state.onDrop)) {
      const actions = document.createElement('div');
      actions.className = 'expansion__actions';
      if (doneOffered) {
        const done = document.createElement('button');
        done.type = 'button';
        done.className = 'expansion__done btn-secondary';
        done.dataset.action = 'done';
        done.textContent = S.done;
        done.addEventListener('click', () => {
          // The Done micro interaction (iteration 4, item 11): the
          // card flashes to the success tint and a check fades in,
          // then the host applies the status and the re-render
          // collapses the stop to its completed line. Reduced
          // motion applies at once, with no flash and no wait.
          const onDone = state.onDone;
          if (!onDone) return;
          // fix/expansion-done-reduced-motion-guard: apply the one
          // completion guard BEFORE the motion branch, so both the
          // reduced motion path and the animated path are protected
          // identically. Previously the reduced path returned before
          // setting completing or disabling the button, so repeated
          // taps under reduced motion called onDone multiple times.
          if (completing) return;
          completing = true;
          done.disabled = true;
          const w = globalThis as { matchMedia?: (q: string) => { matches: boolean } };
          const reduced =
            typeof w.matchMedia === 'function' &&
            w.matchMedia('(prefers-reduced-motion: reduce)').matches;
          if (reduced) {
            onDone(state.item);
            return;
          }
          addClass(root, 'expansion--completing');
          const check = document.createElement('span');
          check.className = 'expansion__complete-check';
          check.setAttribute('aria-hidden', 'true');
          check.textContent = '✓';
          root.appendChild(check);
          const tappedItem = state.item;
          // fix/expansion-done-update-cancel: record the tapped
          // item's ID so update() can tell whether the incoming
          // state supersedes it or is merely a display refresh.
          doneTimerItemId = tappedItem.id;
          doneTimer = setTimeout(() => {
            doneTimer = null;
            doneTimerItemId = null;
            onDone(tappedItem);
          }, 480);
        });
        actions.appendChild(done);
      }
      if (state.nextAction) {
        const more = document.createElement('button');
        more.type = 'button';
        more.className = 'btn-secondary';
        more.dataset.action = 'more';
        more.setAttribute('aria-expanded', overflowOpen ? 'true' : 'false');
        more.textContent = S.more;
        more.addEventListener('click', () => {
          overflowOpen = !overflowOpen;
          render();
        });
        actions.appendChild(more);
        const overflow = document.createElement('div');
        overflow.className =
          'expansion__overflow' + (overflowOpen ? ' expansion__overflow--open' : '');
        if (attachButton) overflow.appendChild(attachButton);
        if (findButton) overflow.appendChild(findButton);
        if (state.onDrop) overflow.appendChild(buildDropButton());
        actions.appendChild(overflow);
      } else if (state.onDrop) {
        actions.appendChild(buildDropButton());
      }
      body.appendChild(actions);
      // A booking's card states the remove action's scope in
      // words (iteration 8, set I judging): removing a booking
      // from the itinerary could read as cancelling the
      // reservation itself, and the button's new name alone does
      // not close that reading. The note sits with the actions it
      // explains, on booking cards only.
      if (item.kind === 'booking' && state.onDrop) {
        const note = document.createElement('p');
        note.className = 'expansion__remove-note';
        note.textContent = S.removeBookingNote;
        body.appendChild(note);
      }
    } else if (state.nextAction && (attachButton || findButton)) {
      const actions = document.createElement('div');
      actions.className = 'expansion__actions';
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'btn-secondary';
      more.dataset.action = 'more';
      more.setAttribute('aria-expanded', overflowOpen ? 'true' : 'false');
      more.textContent = S.more;
      more.addEventListener('click', () => {
        overflowOpen = !overflowOpen;
        render();
      });
      actions.appendChild(more);
      const overflow = document.createElement('div');
      overflow.className =
        'expansion__overflow' + (overflowOpen ? ' expansion__overflow--open' : '');
      if (attachButton) overflow.appendChild(attachButton);
      if (findButton) overflow.appendChild(findButton);
      actions.appendChild(overflow);
      body.appendChild(actions);
    }

    // A done item's card is stamped, as the mockup's expanded card
    // is (ui-expansion.html: the 66px passport stamp at the card's
    // top right). The journey cards carry the small stamp; the
    // detail card carries the full one. Passport variant only, the
    // same gate the journey stamps stand behind.
    if (item.status === 'done' && state.dayDate && resolveVariant('stamps') === 'passport') {
      const stamp = document.createElement('div');
      stamp.className = 'expansion__stamp';
      stamp.setAttribute('aria-hidden', 'true');
      const check = document.createElement('span');
      check.className = 'expansion__stamp-check';
      check.textContent = '✓';
      const word = document.createElement('span');
      word.className = 'expansion__stamp-word';
      word.textContent = 'DONE';
      const date = document.createElement('span');
      date.className = 'expansion__stamp-date';
      const parts = state.dayDate.split('-');
      const month = STAMP_MONTHS[Number(parts[1]) - 1] ?? '';
      date.textContent = month + ' ' + (parts[2] ?? '');
      stamp.append(check, word, date);
      body.appendChild(stamp);
    }

    // fix/expansion-focus-control-identity: restore focus matching
    // on action plus identity. When the exact control (same action
    // and same identity datum) no longer exists after the re-render,
    // fall back to the first button with the same action, so focus
    // never disappears entirely; but when even the action is gone,
    // let the browser decide.
    if (focusMark?.kind === 'button') {
      const action = focusMark.action;
      const identity = focusMark.identity;
      const allWithAction = Array.from(
        body.querySelectorAll<HTMLButtonElement>(
          'button[data-action="' + action + '"]',
        ),
      );
      let match: HTMLButtonElement | null = null;
      if (identity !== null) {
        // Try exact match first: action + distinguishing datum.
        if (action === 'remove-photo') {
          match =
            allWithAction.find((b) => b.dataset.photo === identity) ?? null;
        } else if (action === 'confirm-field') {
          match =
            allWithAction.find((b) => b.dataset.field === identity) ?? null;
        }
      }
      // Fallback: when the exact control no longer exists (the photo
      // was removed, the field was confirmed), land on the first
      // button that shares the action rather than losing focus.
      if (!match && allWithAction.length > 0) {
        match = allWithAction[0];
      }
      match?.focus();
    } else if (focusMark?.kind === 'anchor' && focusMark.href) {
      const match = Array.from(body.querySelectorAll<HTMLAnchorElement>('a')).find(
        (a) => a.getAttribute('href') === focusMark.href,
      );
      match?.focus();
    }
  }

  function onClick(event: Event): void {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>('button[data-action]');
    if (!button || !body.contains(button) || button.disabled) return;
    if (button.dataset.action === 'ticket') state.onShowTicket?.(state.item);
    else if (button.dataset.action === 'wallet') state.onOpenWallet?.(state.item);
    else if (button.dataset.action === 'join') {
      const url = urlInText(state.item.notes);
      if (url) state.onJoin?.(state.item, url);
    } else if (button.dataset.action === 'reference') state.onOpenReference?.(state.item);
    else if (button.dataset.action === 'attach-photo') {
      // fix/expansion-photo-picker-item: snapshot the item and
      // callback at the moment the picker opens (the tap), so
      // the change handler's captured values match this instant.
      // photoInput was created by render() with its own captured
      // item and callback already baked in; this click is what
      // opens the native picker. The captured values in the
      // input's change listener were set at render time, which
      // is the same item as now (render just ran or the button
      // would not be in the tree), so no additional snapshot is
      // needed here — the input's own closure is the authority.
      pickerItem = state.item;
      pickerCallback = state.onAttachPhoto ?? null;
      photoInput?.click();
    } else if (button.dataset.action === 'find-photo') {
      state.onFindPhoto?.(state.item);
    } else if (button.dataset.action === 'remove-photo' && button.dataset.photo) {
      state.onRemovePhoto?.(state.item, button.dataset.photo);
    }
  }

  body.addEventListener('click', onClick);
  render();
  return {
    update(next) {
      if (destroyed) return;
      // fix/expansion-done-update-cancel: cancel a pending delayed
      // completion only when the update supersedes the tapped item.
      // An update carrying a different item, or the same item no
      // longer planned, means the tapped completion no longer
      // applies: the timer is cleared and the completing state
      // resets. An update carrying the same item still planned
      // (a photo arriving, a field confirmation landing, any
      // display-only refresh) lets the pending completion run, so
      // a display refresh can never discard a tapped Done.
      if (doneTimer !== null) {
        const supersedes =
          next.item.id !== doneTimerItemId ||
          next.item.status !== 'planned';
        if (supersedes) {
          clearDoneTimer();
          completing = false;
          completingItemId = null;
        }
      }
      state = next;
      render();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      clearDoneTimer();
      body.removeEventListener('click', onClick);
      root.remove();
    },
  };
}

// --- The next item detail's movement form (iteration 10, leg B) --------
// When Today's next item is a transfer (the classification is the
// Journey's own, computed by the host: journeyTreatmentFor in
// ui/journey.ts, which this module cannot import without a cycle),
// the detail Today mounts for it is not the destination expansion
// above. A leg is not a place: the movement form carries the mode,
// the name, the time, the one Fixed badge, and the leg's state,
// in the words the Journey's connector row says them, with no
// photo band and no Directions button at primary weight.
// Directions and every other fact stay reachable in the item's own
// expansion, which the day views still open on a tap; this form is
// only the Up Next surface's. The handle answers the expansion's
// own contract so the host's mount point can swap forms without
// a second lifecycle: updates addressed to the full expansion
// (its photos, its field confirmations) have no surface here and
// are accepted and set aside, and Today re renders the detail
// wholesale whenever the day itself changes.

export interface TransferDetailOptions {
  item: Item;
  /** The mode word the Journey's classification gives this leg. */
  mode: string;
  /** Minutes after local midnight, for the leg's state words. */
  nowMin: number;
}

/** The leg's time, the Journey row's own text: a start, a range
 *  where the record carries an end, a length where it carries
 *  only that, and the app's one phrase where it carries neither. */
export function transferTimeText(item: Item): string {
  if (item.startMin !== null) {
    const start = minutesToLabel(item.startMin);
    if (item.endMin !== null && item.endMin !== item.startMin) {
      return start + ' to ' + minutesToLabel(item.endMin);
    }
    return start;
  }
  if (item.durationMin !== null) return durationWords(item.durationMin);
  return 'No set time';
}

/**
 * The leg's state in the Journey row's words, or null where the
 * row itself stays silent: an upcoming leg's time is its state,
 * and a leg whose time merely ran out keeps its state in the
 * spoken announcement alone. The end a running leg counts against
 * is its recorded end, else its start plus its recorded length;
 * a leg with neither says it is in progress, per the plan.
 */
export function transferStateText(item: Item, nowMin: number): string | null {
  if (item.status === 'done') return '✓ Done';
  if (item.startMin === null || nowMin < item.startMin) return null;
  const target =
    item.endMin ??
    (item.durationMin !== null ? item.startMin + item.durationMin : null);
  if (target === null) return 'In progress, per the plan';
  if (nowMin >= target) return null;
  return (
    'Planned until ' +
    minutesToLabel(target) +
    ' · about ' +
    durationWords(Math.ceil(target - nowMin)) +
    ' left'
  );
}

export function mountTransferDetail(
  container: HTMLElement,
  options: TransferDetailOptions,
): ExpansionHandle {
  const { item, mode } = options;
  let destroyed = false;
  const root = document.createElement('section');
  root.className = 'expansion expansion--transfer';

  const titleText = item.title.trim() !== '' ? item.title : 'Untitled stop';
  const timeText = transferTimeText(item);
  const stateText = transferStateText(item, options.nowMin);
  const spokenState =
    item.status === 'done'
      ? 'Done'
      : stateText !== null
        ? stateText
        : item.startMin === null
          ? 'No set time'
          : options.nowMin >= item.startMin
            ? 'Scheduled time ended'
            : 'Upcoming';
  root.setAttribute(
    'aria-label',
    titleText + '. ' + timeText + '. ' + spokenState + '. ' + mode + '.',
  );

  const modeEl = document.createElement('span');
  modeEl.className = 'journey__transfer-mode';
  modeEl.textContent = mode;
  root.appendChild(modeEl);

  // The one Fixed treatment, as on the Journey connector and in
  // the plain list: a transfer is an anchor or a booking, never a
  // bench idea, so the badge rides the form as it rides the row.
  if (item.kind !== 'bench') {
    root.appendChild(fixedBadgeElement());
  }

  const title = document.createElement('span');
  title.className = 'expansion-transfer__title';
  title.textContent = titleText;
  root.appendChild(title);

  if (stateText !== null) {
    const state = document.createElement('span');
    state.className = 'expansion-transfer__state';
    state.textContent = stateText;
    root.appendChild(state);
  }

  const time = document.createElement('span');
  time.className = 'expansion-transfer__time';
  time.textContent = timeText;
  root.appendChild(time);

  container.appendChild(root);
  return {
    update() {
      // The form states the item's own facts at mount. Host
      // updates carry the full expansion's photos and field
      // confirmations, which have no surface here.
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      root.remove();
    },
  };
}
