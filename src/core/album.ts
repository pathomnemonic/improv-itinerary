// The end of trip album builder. Pure function over the trip model: the
// traveler's own photos are the foreground, openly licensed place
// photography fills in as full page backgrounds only where the traveler's
// shots are thin, and captions are drawn from the itinerary itself.
//
// The album is an export, so it follows the share sanitizer's discipline:
// captions are built only from titles, times, and branch outcomes (never
// booking references, costs, or addresses), and every caption still runs
// through shareTextFindings; a caption that fails is dropped and reported
// as a gap, never published. Background imagery comes only from the license
// ledger handed in by the caller: a place with no ledger entry gets no
// background and a reported gap, never a silently borrowed image.

import type { Branch, Day, Item, Trip } from './types';
import { minutesToLabel } from './time';
import { shareTextFindings } from './share';
import { cityForDay } from './jit';

// One openly licensed background candidate, with its license recorded at
// selection time (see docs/content-atlas.md). An image that is not in the
// ledger must never appear in the album.
export interface LicenseLedgerEntry {
  imageRef: string;
  license: string;
  // The author credit exactly as recorded on the source page. CC BY and
  // CC BY-SA backgrounds are only usable with this attribution attached.
  credit: string;
  sourceUrl: string;
  place: string;
}

// The structural slice of a photo record the album needs. The service layer's
// PhotoRecord satisfies this shape.
export interface AlbumPhoto {
  id: string;
  itemId: string | null;
  dayId?: string | null;
  takenAtISO?: string | null;
}

export interface AlbumBackground {
  imageRef: string;
  license: string;
  credit: string;
  sourceUrl: string;
  place: string;
}

export interface AlbumCoverPage {
  kind: 'cover';
  title: string;
  startDate: string;
  endDate: string;
  destinations: string[];
  background: AlbumBackground | null;
}

// The evening recap's contribution to one day page, handed in by the
// caller from the day's recap (core/recap.ts DayRecap output): the
// traveler's own journal line and the photo they picked for the day.
// Both are optional; a day with no recap record contributes neither and
// its page is exactly the page the album has always built.
export interface AlbumRecapNote {
  dayId: string;
  journalLine?: string | null;
  recapPhotoId?: string | null;
}

export interface AlbumDayPage {
  kind: 'day';
  dayId: string;
  date: string;
  title: string;
  place: string;
  // The day's traveler photos, in capture order. Foreground, always first.
  photoIds: string[];
  // The traveler's journal line from the day's evening recap, when the
  // caller handed one in and it passed the share text scan (a line that
  // fails is dropped and reported as a gap, like any caption). It also
  // appears in captions, first: the traveler's own words lead the day.
  journalLine: string | null;
  // The day's recap photo pick, when the caller handed one in and it
  // names one of the day's own photos. A pick naming another day's
  // photo (or no photo of this day) is dropped to null: the page must
  // never claim a photo that is not on it.
  recapPhotoId: string | null;
  captions: string[];
  // Openly licensed background, only when the day has fewer than
  // BACKGROUND_BELOW_PHOTOS traveler photos and the ledger covers the place.
  background: AlbumBackground | null;
  gaps: string[];
}

export type AlbumPage = AlbumCoverPage | AlbumDayPage;

export interface Album {
  tripId: string;
  title: string;
  pages: AlbumPage[];
  // Every gap reported by any page, in page order: missing licensed
  // backgrounds and dropped captions are reported here, never hidden.
  // Photos that cannot be placed on any page are reported here too.
  gaps: string[];
}

export interface BuildAlbumOptions {
  // Private items are excluded from captions, and photos attached to them
  // are excluded too, unless the traveler explicitly includes them.
  includePrivate?: boolean;
  // Branch records for the trip. With them, day pages phrase which option
  // won each decision and leave the losing options' items out of the
  // captions (they did not happen). Without them, branch membership cannot
  // be resolved and all items are captioned.
  branches?: Branch[];
  // Evening recap notes per day (journal line and recap photo pick),
  // from core/recap.ts. Without them, day pages carry neither field's
  // content, exactly as before recap records existed.
  recaps?: readonly AlbumRecapNote[];
}

export const BACKGROUND_BELOW_PHOTOS = 2;

function ledgerByPlace(ledger: LicenseLedgerEntry[]): Map<string, LicenseLedgerEntry> {
  const map = new Map<string, LicenseLedgerEntry>();
  for (const entry of ledger) {
    const key = entry.place.trim().toLowerCase();
    if (key && !map.has(key)) map.set(key, entry);
  }
  return map;
}

function backgroundFor(
  place: string,
  byPlace: Map<string, LicenseLedgerEntry>,
): AlbumBackground | null {
  const entry = byPlace.get(place.trim().toLowerCase());
  if (!entry) return null;
  return {
    imageRef: entry.imageRef,
    license: entry.license,
    credit: entry.credit,
    sourceUrl: entry.sourceUrl,
    place: entry.place,
  };
}

// The place a day belongs to, derived the way the rest of the app derives
// it: cityForDay (the just in time cards' derivation, which Highlights
// also uses) reads the day's own items first (where the traveler sleeps,
// then where the day's flights land, then booking addresses, then a
// departure city) and falls back to the day title only when the items
// name nothing. The derived city is then refined to the trip destination
// or ledger place it names, when it names one. Keying on the title alone
// missed real days: "Belém and the riverside" names no city, but the
// day's dinner booking is addressed in Lisbon; and the Porto day trip
// day's first booking leaves from Lisbon, the traveler's base, which is
// the place its background can honestly show. A day whose data names no
// place at all falls back to the trip's only destination, then to the
// title itself, and the ledger lookup simply misses, as before.
function placeForDay(
  trip: Trip,
  day: Day,
  tripItems: Item[],
  byPlace: Map<string, LicenseLedgerEntry>,
): string {
  const derived = cityForDay(day, tripItems)?.city.trim() ?? '';
  if (derived) {
    const key = derived.toLowerCase();
    for (const destination of trip.destinations) {
      if (destination && key.includes(destination.toLowerCase())) return destination;
    }
    for (const place of byPlace.keys()) {
      if (place && key.includes(place)) {
        const entry = byPlace.get(place);
        if (entry) return entry.place;
      }
    }
    return derived;
  }
  if (trip.destinations.length === 1) return trip.destinations[0];
  return day.title;
}

function timeCaption(item: Item): string {
  if (item.startMin === null) return '';
  const start = minutesToLabel(item.startMin);
  if (item.endMin !== null && item.endMin !== item.startMin) {
    return ' (' + start + ' to ' + minutesToLabel(item.endMin) + ')';
  }
  return ' (' + start + ')';
}

export function buildAlbum(
  trip: Trip,
  days: Day[],
  items: Item[],
  photos: AlbumPhoto[],
  licenseLedger: LicenseLedgerEntry[],
  options: BuildAlbumOptions = {},
): Album {
  const includePrivate = options.includePrivate === true;
  const byPlace = ledgerByPlace(licenseLedger);
  const gaps: string[] = [];

  const tripDays = days
    .filter((d) => d.tripId === trip.id)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const tripItems = items.filter((i) => i.tripId === trip.id);
  const itemById = new Map(tripItems.map((i) => [i.id, i]));
  const branchesByDay = new Map<string, Branch[]>();
  for (const branch of options.branches ?? []) {
    if (branch.tripId !== trip.id) continue;
    const list = branchesByDay.get(branch.dayId) ?? [];
    list.push(branch);
    branchesByDay.set(branch.dayId, list);
  }
  const recapByDay = new Map<string, AlbumRecapNote>();
  for (const note of options.recaps ?? []) {
    if (!recapByDay.has(note.dayId)) recapByDay.set(note.dayId, note);
  }

  // Cover page.
  const coverPlace = trip.destinations[0] ?? '';
  const coverBackground = coverPlace ? backgroundFor(coverPlace, byPlace) : null;
  if (coverPlace && !coverBackground) {
    gaps.push(
      'Cover: no openly licensed background for ' +
        coverPlace +
        ' in the license ledger; the cover runs without one.',
    );
  }
  const cover: AlbumCoverPage = {
    kind: 'cover',
    title: trip.title,
    startDate: trip.startDate,
    endDate: trip.endDate,
    destinations: [...trip.destinations],
    background: coverBackground,
  };

  const pages: AlbumPage[] = [cover];

  for (const day of tripDays) {
    const pageGaps: string[] = [];
    const place = placeForDay(trip, day, tripItems, byPlace);
    const dayBranches = branchesByDay.get(day.id) ?? [];

    // Items that lost their branch did not happen; keep them out entirely.
    const losingOptionIds = new Set<string>();
    for (const branch of dayBranches) {
      if (!branch.selectedOptionId) continue;
      for (const option of branch.options) {
        if (option.id !== branch.selectedOptionId) losingOptionIds.add(option.id);
      }
    }
    const isLoser = (item: Item): boolean =>
      item.branchOptionId !== null && losingOptionIds.has(item.branchOptionId);

    const visible = tripItems.filter(
      (i) =>
        i.dayId === day.id &&
        i.status !== 'dropped' &&
        !isLoser(i) &&
        (includePrivate || i.visibility !== 'private'),
    );

    // The day's recap note: the journal line joins the captions (first,
    // as the traveler's own words) only when it passes the same share
    // text scan as every caption; the recap photo pick is validated
    // against the day's photos below, once they are computed.
    const recapNote = recapByDay.get(day.id);
    let journalLine: string | null = null;
    const journalText = (recapNote?.journalLine ?? '').trim();
    if (journalText !== '') {
      const findings = shareTextFindings(journalText);
      if (findings.length > 0) {
        pageGaps.push(
          'Journal line dropped on ' + day.date + ': failed the share text scan (' + findings.join('; ') + ').',
        );
      } else {
        journalLine = journalText;
      }
    }

    // Captions: branch outcomes first (which option won), then the day's
    // headline items. Built only from titles, times, and branch labels, and
    // every caption still has to pass the share text scan.
    const rawCaptions: string[] = [];
    if (journalLine !== null) rawCaptions.push(journalLine);
    for (const branch of dayBranches) {
      if (!branch.selectedOptionId) continue;
      const winner = branch.options.find((o) => o.id === branch.selectedOptionId);
      if (!winner) continue;
      rawCaptions.push(branch.label + ': chose ' + winner.label);
    }
    const headlines = visible
      .filter((i) => i.kind === 'anchor' || i.kind === 'booking' || i.status === 'done')
      .sort(
        (a, b) =>
          (a.status === 'done' ? 0 : 1) - (b.status === 'done' ? 0 : 1) ||
          (a.startMin ?? Number.MAX_SAFE_INTEGER) - (b.startMin ?? Number.MAX_SAFE_INTEGER) ||
          a.sortOrder - b.sortOrder ||
          a.id.localeCompare(b.id),
      );
    for (const item of headlines) rawCaptions.push(item.title + timeCaption(item));

    const captions: string[] = [];
    for (const caption of rawCaptions) {
      const findings = shareTextFindings(caption);
      if (findings.length > 0) {
        pageGaps.push(
          'Caption dropped on ' + day.date + ': failed the share text scan (' + findings.join('; ') + ').',
        );
      } else {
        captions.push(caption);
      }
    }

    // The day's traveler photos, in capture order. A photo belongs to the
    // day of the item it is attached to; an unattached photo falls back to
    // its own dayId, then to the date it was taken.
    const dayPhotos = photos
      .filter((photo) => {
        const item = photo.itemId ? itemById.get(photo.itemId) : undefined;
        if (item) {
          if (item.dayId !== day.id) return false;
          return includePrivate || item.visibility !== 'private';
        }
        if (photo.dayId) return photo.dayId === day.id;
        return (photo.takenAtISO ?? '').slice(0, 10) === day.date;
      })
      .sort(
        (a, b) =>
          (a.takenAtISO ?? '').localeCompare(b.takenAtISO ?? '') || a.id.localeCompare(b.id),
      );

    // The recap pick counts only when it is one of this day's photos.
    const handedRecapPhotoId = recapNote?.recapPhotoId ?? null;
    const recapPhotoId =
      handedRecapPhotoId && dayPhotos.some((p) => p.id === handedRecapPhotoId)
        ? handedRecapPhotoId
        : null;

    let background: AlbumBackground | null = null;
    if (dayPhotos.length < BACKGROUND_BELOW_PHOTOS) {
      background = backgroundFor(place, byPlace);
      if (!background) {
        pageGaps.push(
          'No openly licensed background for ' +
            place +
            ' on ' +
            day.date +
            ' in the license ledger; the page runs on the traveler photos alone.',
        );
      }
    }

    gaps.push(...pageGaps);
    pages.push({
      kind: 'day',
      dayId: day.id,
      date: day.date,
      title: day.title,
      place,
      photoIds: dayPhotos.map((p) => p.id),
      journalLine,
      recapPhotoId,
      captions,
      background,
      gaps: pageGaps,
    });
  }

  // A photo with no item, no day, and no date taken matches no day
  // page above and would vanish without a trace. The album's
  // discipline is that gaps are reported, never hidden, so each such
  // photo is named here instead.
  for (const photo of photos) {
    if (photo.itemId) continue;
    if (photo.dayId) continue;
    if (photo.takenAtISO) continue;
    gaps.push(
      'Photo ' +
        photo.id +
        ' is attached to no item, carries no day, and has no date taken; it appears on no page of the album.',
    );
  }

  return { tripId: trip.id, title: trip.title, pages, gaps };
}
