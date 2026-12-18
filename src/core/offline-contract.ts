// Offline readiness contract: what works tomorrow with no
// connection, and what does not. Pure. No IO, no clock reads beyond
// the now instant the caller hands in, and no network calls.
//
// The contract is built from data that already exists, handed in
// explicitly:
//   - the trip state (trip, days, items, checks): the itinerary
//     itself lives in the local store, so the plan, tonight's stay
//     and tomorrow's first booking are on device by construction.
//     Tonight's stay is resolved the way the day views resolve it
//     (core/stay-days, for today's night); tomorrow's first booking
//     is tomorrow's first timed booking. A caller that has already
//     resolved either may hand it in directly instead.
//   - the bundle manifest (services/tomorrow-bundle.ts): the ONLY
//     authority on whether a ticket or photo file is on device. A
//     ticket counts as on device only when the bundle's own verified
//     state says so: the bundle must be complete or name its misses,
//     and a booking is named saved only within the verified saved
//     count (the verified only saved id lists, when the manifest
//     exposes them, govern over the counts). A booking the manifest
//     does not verify is listed under needs a connection, by the
//     name the manifest itself gives the miss, or as not checked.
//     When no bundle was prepared, or the bundle does not prove it
//     belongs to this trip and tomorrow, no ticket is claimed as on
//     device at all.
//   - phrase packs for the current country (data/phrases.ts): the
//     packs are bundled with the app, so a pack that exists is on
//     device. No pack for the country means translation needs a
//     connection; nothing is invented to fill the slot.
//   - emergency numbers (data/essentials-content.ts, through the
//     lifeline's emergency shape): also bundled, so numbers that
//     exist are on device. No entry means looking them up needs a
//     connection.
//
// The needs a connection list also carries the services that need a
// connection by nature (live status, maps and travel times, weather
// updates). They are never listed as on device.
//
// Same honesty discipline as the bundle and the lifeline: a piece
// that does not exist is omitted from the on device list rather than
// smoothed over, and there is no buddy phone line: no emergency
// contacts store exists in the app, so none is listed.

import { checkIsOpen } from './checks';
import type { CountryEssentials } from '../data/essentials-content';
import type { CountryPhrases } from '../data/phrases';
import { isPlaceholderTrip, PLACEHOLDER_LINE } from './placeholder';
import { stayPresenceForDay } from './stay-days';
import { addDays, minutesToLabel } from './time';
import type { Check, Day, Item, Trip } from './types';
import type { LifelineEmergency, LifelineStay } from './lifeline';

export const OFFLINE_READY_LINE = 'Tomorrow is ready offline';

export const OFFLINE_NEEDS_CONNECTION_LINES: readonly string[] = [
  'Live flight and transport status: needs a connection',
  'Maps, directions and travel times: needs a connection',
  'Weather forecast updates: needs a connection',
];

/** The structural slice of the tomorrow bundle this module reads.
 * services/tomorrow-bundle.ts's TomorrowBundle satisfies it exactly.
 * `missing` entries carry the pack item id in refId and the kind, the
 * same fields prepareTomorrowBundle writes. The verified only saved
 * id lists (savedTicketDocumentIds, savedPhotoDocumentIds) are vault
 * document ids, so they cannot name a booking; their lengths are the
 * verified counts and govern over ticketsSaved and photosSaved when
 * present. */
export interface OfflineBundleLike {
  dayId?: string;
  tripId?: string;
  date?: string;
  ticketsSaved: number;
  ticketsTotal: number;
  photosSaved: number;
  photosTotal: number;
  savedTicketDocumentIds?: readonly string[];
  savedPhotoDocumentIds?: readonly string[];
  missing: readonly { kind?: string; refId?: string; label: string }[];
  complete?: boolean;
}

export type OfflinePhrasePackLike =
  | CountryPhrases
  | { country: string; language: string; phraseCount?: number }
  | null
  | undefined;

export type OfflineEmergencyLike =
  | LifelineEmergency
  | CountryEssentials
  | { country: string; numbers: readonly { label: string; number: string }[] }
  | null
  | undefined;

export interface OfflineContractInput {
  trip: Trip;
  days: readonly Day[];
  items: readonly Item[];
  checks?: readonly Check[];
  /** The verified tomorrow bundle, when the shell prepared one. */
  bundle?: OfflineBundleLike | null;
  /** Phrase pack for tomorrow's country, when one is bundled. */
  phrasePack?: OfflinePhrasePackLike;
  /** False when tomorrow is at home: no phrase pack is expected, so a missing one is not a gap. */
  phrasePackNeeded?: boolean;
  /** Emergency numbers for tomorrow's country, when content exists. */
  emergency?: OfflineEmergencyLike;
  now: Date | string;
  currentDayId?: string | null;
  /** Already resolved tonight's stay; wins over the stay-days
   * derivation from the trip state. */
  tonightStay?: LifelineStay | null;
  /** Already resolved tomorrow's first booking; wins over the
   * derivation from tomorrow's items. */
  tomorrowFirstBooking?: { id: string; title: string; startMin: number | null } | null;
}

export interface OfflineContract {
  tripId: string;
  todayDayId: string | null;
  todayDate: string;
  tomorrowDayId: string | null;
  tomorrowDate: string | null;
  tripEnds: boolean;
  /** True when the trip is the auto-created startup placeholder with
   *  no user content. Every surface that renders this contract must
   *  suppress live trip copy when this is true. */
  placeholder: boolean;
  /** Plain lines that work with no connection. */
  onDevice: string[];
  /** Plain lines that need a connection, misses named first. */
  needsConnection: string[];
  /** Names of the references that are not saved, exactly as the
   * bundle manifest names them, in manifest order. */
  missingNames: string[];
  /** True only when a bundle that proves it belongs to this trip
   * and tomorrow was handed in, it reports itself complete with
   * nothing missing, and its verified counts cover its totals and
   * tomorrow's bookings. */
  readyOffline: boolean;
  /** OFFLINE_READY_LINE when ready; otherwise what is missing, or
  * that no check has run, or that the trip ends, or the placeholder
  * line when the trip has no content yet. */
  confirmationLine: string;
  tonightStay: LifelineStay | null;
  tomorrowFirstBooking: { id: string; title: string; timeLabel: string | null } | null;
}

function nowDateKey(now: Date | string): string {
  const d = now instanceof Date ? now : new Date(now);
  // The traveler's local calendar date, read with the local getters
  // the way todayIso (core/time) reads it: the frame trip days are
  // named in. A UTC key (toISOString) names yesterday for a traveler
  // east of UTC in their morning hours and tomorrow for one far west
  // in their evening, so the day matched as "today" could be the
  // wrong itinerary day near midnight.
  const mm = d.getMonth() + 1 < 10 ? '0' + (d.getMonth() + 1) : String(d.getMonth() + 1);
  const dd = d.getDate() < 10 ? '0' + d.getDate() : String(d.getDate());
  return d.getFullYear() + '-' + mm + '-' + dd;
}

function phraseCountOf(pack: NonNullable<OfflinePhrasePackLike>): number | null {
  if ('categories' in pack && pack.categories) {
    return Object.values(pack.categories).reduce((n, list) => n + list.length, 0);
  }
  if ('phraseCount' in pack && typeof pack.phraseCount === 'number') return pack.phraseCount;
  return null;
}

function emergencyNumbersOf(
  emergency: NonNullable<OfflineEmergencyLike>,
): readonly { label: string; number: string }[] {
  if ('numbers' in emergency && emergency.numbers) return emergency.numbers;
  if ('emergency' in emergency && emergency.emergency) return emergency.emergency;
  return [];
}

export function buildOfflineContract(input: OfflineContractInput): OfflineContract {
  const days = [...input.days]
    .filter((d) => d.tripId === input.trip.id)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const todayDateKey = nowDateKey(input.now);
  let today: Day | null = null;
  if (input.currentDayId) today = days.find((d) => d.id === input.currentDayId) ?? null;
  if (!today) today = days.find((d) => d.date === todayDateKey) ?? null;

  // Tomorrow is the next CALENDAR day, not the next stored day. On
  // a trip whose stored days have gaps (July 1, July 3, July 5), the
  // day after July 1 is July 2, which has no stored day: the contract
  // then covers today only and reports no tomorrow, rather than
  // preparing July 3's tickets under tomorrow's name. When today
  // itself was not found, the same rule applies from the calendar:
  // tomorrow is the stored day dated today plus one, if one exists.
  let tomorrow: Day | null = null;
  if (today) {
    tomorrow = days.find((d) => d.date === addDays(today.date, 1)) ?? null;
  } else {
    tomorrow = days.find((d) => d.date === addDays(todayDateKey, 1)) ?? null;
  }
  const tripEnds = tomorrow === null;

  // Placeholder detection (Defect 13): the auto-created startup trip
  // with no user content must not inherit live trip copy. The items
  // scoped to this trip drive the check; a trip with any item at all
  // is not a placeholder.
  const tripItems = input.items.filter((i) => i.tripId === input.trip.id);
  const placeholder = isPlaceholderTrip(input.trip, tripItems);

  // On a placeholder trip the contract is honest and empty: no last
  // day messaging, no tomorrow preparation, no offline readiness
  // claims. The placeholder line says what the traveler can do next.
  if (placeholder) {
    return {
      tripId: input.trip.id,
      todayDayId: today?.id ?? null,
      todayDate: today?.date ?? todayDateKey,
      tomorrowDayId: null,
      tomorrowDate: null,
      tripEnds: true,
      placeholder: true,
      onDevice: [],
      needsConnection: [],
      missingNames: [],
      readyOffline: false,
      confirmationLine: PLACEHOLDER_LINE,
      tonightStay: null,
      tomorrowFirstBooking: null,
    };
  }

  // Tonight's stay: the stay covering today's night, resolved the
  // lifeline way (first presence in the stays' own order).
  let tonightStay: LifelineStay | null;
  if (input.tonightStay !== undefined) {
    tonightStay = input.tonightStay;
  } else if (today) {
    const presences = stayPresenceForDay(today, days, input.items)
      .slice()
      .sort(
        (a, b) =>
          a.item.sortOrder - b.item.sortOrder ||
          (a.item.id < b.item.id ? -1 : a.item.id > b.item.id ? 1 : 0),
      );
    const first = presences[0] ?? null;
    tonightStay = first
      ? {
          name: first.propertyName.trim(),
          address: first.item.booking?.address.trim() ? first.item.booking.address : null,
        }
      : null;
  } else {
    tonightStay = null;
  }

  // Tomorrow's bookings and first booking, from tomorrow's own items.
  const tomorrowItems = tomorrow
    ? input.items.filter(
        (i) => i.tripId === input.trip.id && i.dayId === tomorrow.id && i.status !== 'dropped',
      )
    : [];
  const tomorrowBookings = tomorrowItems
    .filter((i) => i.kind === 'booking')
    .slice()
    .sort(
      (a, b) =>
        (a.startMin ?? 9999) - (b.startMin ?? 9999) ||
        a.sortOrder - b.sortOrder ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
  let firstBooking: OfflineContract['tomorrowFirstBooking'];
  if (input.tomorrowFirstBooking !== undefined) {
    const f = input.tomorrowFirstBooking;
    firstBooking = f
      ? {
          id: f.id,
          title: f.title.trim() || 'Untitled booking',
          timeLabel: f.startMin === null ? null : minutesToLabel(f.startMin),
        }
      : null;
  } else {
    const timed = tomorrowBookings.filter((i) => i.startMin !== null);
    const first = timed[0] ?? null;
    firstBooking = first
      ? {
          id: first.id,
          title: first.title.trim() || 'Untitled booking',
          timeLabel: minutesToLabel(first.startMin ?? 0),
        }
      : null;
  }

  // The bundle counts only when it proves it belongs to this trip
  // and tomorrow, the readiness-next rule: it must carry tomorrow's
  // day id and this trip's id (a bundle lacking either proves
  // nothing and is treated as no bundle), and when it carries a
  // date the date must be tomorrow's. Anything else is not
  // tomorrow's saved truth and is ignored, never attributed.
  const bundle =
    input.bundle &&
    tomorrow &&
    input.bundle.dayId === tomorrow.id &&
    input.bundle.tripId === input.trip.id &&
    (input.bundle.date === undefined || input.bundle.date === tomorrow.date)
      ? input.bundle
      : null;
  const missing = bundle ? bundle.missing : [];
  // The bundle's own verified state. The verified only saved id
  // lists govern over the counts when the manifest exposes them.
  const verifiedTickets = bundle
    ? bundle.savedTicketDocumentIds
      ? bundle.savedTicketDocumentIds.length
      : bundle.ticketsSaved
    : 0;
  const verifiedPhotos = bundle
    ? bundle.savedPhotoDocumentIds
      ? bundle.savedPhotoDocumentIds.length
      : bundle.photosSaved
    : 0;
  // A bundle that says it is not complete while naming nothing
  // missing has failed verification globally: nothing it carries is
  // claimed, and tomorrow reads as not checked. (A bundle with named
  // misses is the ordinary partial case: the misses explain the
  // incompleteness, and the verified counts still name what saved.)
  const globallyUnverified = bundle !== null && bundle.complete === false && missing.length === 0;
  const missingNames = missing.map((m) => m.label);
  const missingRefIds = new Set(
    missing.map((m) => m.refId).filter((id): id is string => typeof id === 'string' && id !== ''),
  );
  const missingLabels = new Set(missingNames);

  const onDevice: string[] = [];
  const needsConnection: string[] = [];

  if (!tripEnds && tomorrow) {
    onDevice.push("Tomorrow's plan and itinerary (stored on this device)");
  }
  if (tonightStay) {
    onDevice.push("Tonight's stay: " + tonightStay.name);
    if (tonightStay.address) onDevice.push("Tonight's stay address: " + tonightStay.address);
  }
  if (firstBooking) {
    onDevice.push(
      "Tomorrow's first booking: " +
        firstBooking.title +
        (firstBooking.timeLabel ? ' at ' + firstBooking.timeLabel : ''),
    );
  }

  // Tickets and photos: the bundle's verified rule, and nothing else.
  // A booking is named saved only when the manifest verifies it: it
  // is not named in missing (by refId, or by title, which under
  // claims on a title collision rather than risk naming the wrong
  // booking saved) and it falls within the verified saved count.
  // Anything else is not checked or named as a miss, never claimed.
  const unverifiedTitles: string[] = [];
  if (!tripEnds) {
    if (bundle && !globallyUnverified) {
      let verifiedBudget = verifiedTickets;
      let namedSaved = 0;
      for (const booking of tomorrowBookings) {
        const title = booking.title.trim() || 'Untitled booking';
        const isMissing = missingRefIds.has(booking.id) || missingLabels.has(booking.title.trim());
        if (isMissing) continue;
        if (verifiedBudget > 0) {
          verifiedBudget -= 1;
          namedSaved += 1;
          onDevice.push('Ticket saved offline: ' + title);
        } else {
          unverifiedTitles.push(title);
          needsConnection.push('Ticket not checked for offline storage: ' + title);
        }
      }
      // Bookings the caller did not hand in cannot be named; when the
      // bundle verified tickets beyond the named ones, count them
      // generically rather than dropping the fact.
      if (verifiedTickets > namedSaved) {
        const extra = verifiedTickets - namedSaved;
        onDevice.push(extra + (extra === 1 ? ' ticket' : ' tickets') + ' saved offline (verified)');
      }
      if (verifiedPhotos > 0) {
        onDevice.push(
          verifiedPhotos + (verifiedPhotos === 1 ? ' photo' : ' photos') + ' saved offline (verified)',
        );
      }
      for (const miss of missing) {
        needsConnection.push(
          (miss.kind === 'photo' ? 'Photo not saved offline: ' : 'Ticket not saved offline: ') +
            miss.label,
        );
      }
    } else if (tomorrowBookings.length > 0) {
      for (const booking of tomorrowBookings) {
        needsConnection.push(
          'Ticket not checked for offline storage: ' + (booking.title.trim() || 'Untitled booking'),
        );
      }
    }
  }

  // Open checks due tomorrow live in the local store too.
  if (!tripEnds && tomorrow && input.checks) {
    for (const check of input.checks) {
      if (check.tripId !== input.trip.id || !checkIsOpen(check)) continue;
      if (check.deadline.slice(0, 10) === tomorrow.date) {
        onDevice.push('Check due tomorrow: ' + (check.title.trim() || 'Untitled check'));
      }
    }
  }

  // Phrase pack: bundled with the app when it exists.
  const pack = input.phrasePack ?? null;
  if (pack) {
    const count = phraseCountOf(pack);
    onDevice.push(
      'Phrase pack on device: ' +
        pack.language +
        ' for ' +
        pack.country +
        (count !== null && count > 0 ? ' (' + count + ' phrases)' : ''),
    );
  } else if (!tripEnds && input.phrasePackNeeded !== false) {
    needsConnection.push('Phrase pack for tomorrow: not bundled, needs a connection for translation');
  }

  // Emergency numbers: bundled essentials content when it exists.
  const emergency = input.emergency ?? null;
  const emergencyNumbers = emergency ? emergencyNumbersOf(emergency) : [];
  if (emergency && emergencyNumbers.length > 0) {
    for (const n of emergencyNumbers) {
      onDevice.push('Emergency number on device: ' + emergency.country + ', ' + n.label + ' ' + n.number);
    }
  } else if (!tripEnds) {
    needsConnection.push("Emergency numbers for tomorrow's country: needs a connection to look up");
  }

  if (!tripEnds) {
    for (const line of OFFLINE_NEEDS_CONNECTION_LINES) needsConnection.push(line);
  }

  // Ready only on the bundle's own verified state: complete, with
  // nothing missing, and verified counts that cover both the
  // bundle's own totals and every booking tomorrow actually has.
  const readyOffline =
    !tripEnds &&
    bundle !== null &&
    bundle.complete === true &&
    missing.length === 0 &&
    verifiedTickets >= bundle.ticketsTotal &&
    verifiedTickets >= tomorrowBookings.length &&
    verifiedPhotos >= bundle.photosTotal;
  const notReadyNames = [...missingNames, ...unverifiedTitles];
  const confirmationLine = tripEnds
    ? 'This is the last day of the trip.'
    : bundle === null || globallyUnverified
      ? 'Tomorrow has not been checked for offline storage yet.'
      : readyOffline
        ? OFFLINE_READY_LINE
        : notReadyNames.length > 0
          ? 'Tomorrow is not ready offline: not saved: ' + notReadyNames.join(', ')
          : 'Tomorrow is not ready offline.';

  return {
    tripId: input.trip.id,
    todayDayId: today?.id ?? null,
    todayDate: today?.date ?? todayDateKey,
    tomorrowDayId: tomorrow?.id ?? null,
    tomorrowDate: tomorrow?.date ?? null,
    tripEnds,
    placeholder: false,
    onDevice,
    needsConnection,
    missingNames,
    readyOffline,
    confirmationLine,
    tonightStay,
    tomorrowFirstBooking: firstBooking,
  };
}
