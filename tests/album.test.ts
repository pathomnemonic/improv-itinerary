import { describe, it, expect } from 'vitest';
import type { Branch, Day, Item, Trip } from '../src/core/types';
import {
  buildAlbum,
  type AlbumDayPage,
  type AlbumPhoto,
  type LicenseLedgerEntry,
} from '../src/core/album';

const trip: Trip = {
  id: 'trip_1',
  title: "Maya's long weekend in Lisbon",
  startDate: '2027-03-12',
  endDate: '2027-03-15',
  destinations: ['Lisbon', 'Porto'],
  createdBy: 'maya',
  createdAtISO: '2027-03-01T00:00:00Z',
};

const day1: Day = {
  id: 'day_1',
  tripId: 'trip_1',
  date: '2027-03-12',
  title: 'Arrive in Lisbon',
  note: '',
};
const day2: Day = {
  id: 'day_2',
  tripId: 'trip_1',
  date: '2027-03-13',
  title: 'Porto old town',
  note: '',
};
const day3: Day = {
  id: 'day_3',
  tripId: 'trip_1',
  date: '2027-03-14',
  title: 'Lisbon hills and trams',
  note: '',
};

let seq = 0;
function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Item ' + seq,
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
    createdBy: 'maya',
    visibility: 'shared',
    createdAtISO: '2027-03-01T00:00:00Z',
    ...overrides,
  };
}

const flight = makeItem({
  id: 'flight',
  kind: 'booking',
  title: 'TP841 London Heathrow to Lisbon',
  startMin: 570,
  endMin: 750,
  status: 'done',
});
const lunch = makeItem({
  id: 'lunch',
  title: 'Lunch at a tasca near Chiado',
  startMin: 790,
  endMin: 850,
  status: 'done',
});
const clinicCall = makeItem({
  id: 'clinic',
  title: 'Video call with the clinic',
  startMin: 900,
  endMin: 930,
  visibility: 'private',
});
// A title carrying a reference shaped token: the caption must be dropped.
const taxi = makeItem({
  id: 'taxi',
  kind: 'booking',
  title: 'Taxi pickup, confirmation K7QX2P',
  dayId: 'day_3',
  startMin: 600,
  endMin: 630,
  status: 'done',
});
const tram = makeItem({
  id: 'tram',
  title: 'Tram 28 from Martim Moniz',
  dayId: 'day_3',
  startMin: 660,
  endMin: 720,
  status: 'done',
});

// Day 1 evening branch: fado won, the ginjinha bar lost.
const eveningBranch: Branch = {
  id: 'branch_evening',
  tripId: 'trip_1',
  dayId: 'day_1',
  label: 'Evening plan',
  scope: 'evening',
  options: [
    { id: 'opt_fado', label: 'Fado dinner' },
    { id: 'opt_ginjinha', label: 'Ginjinha tasting' },
  ],
  selectedOptionId: 'opt_fado',
  createdBy: 'maya',
};
const fado = makeItem({
  id: 'fado',
  title: 'Fado dinner at Clube do Vale',
  startMin: 1170,
  endMin: 1290,
  status: 'done',
  branchId: 'branch_evening',
  branchOptionId: 'opt_fado',
});
const ginjinha = makeItem({
  id: 'ginjinha',
  title: 'Ginjinha tasting, then dinner at a Baixa tasca',
  startMin: 1170,
  endMin: 1290,
  branchId: 'branch_evening',
  branchOptionId: 'opt_ginjinha',
});

const items = [flight, lunch, clinicCall, taxi, tram, fado, ginjinha];

const photos: AlbumPhoto[] = [
  { id: 'photo_late', itemId: 'lunch', takenAtISO: '2027-03-12T13:30:00+00:00' },
  { id: 'photo_early', itemId: 'flight', takenAtISO: '2027-03-12T09:05:00+00:00' },
  { id: 'photo_private', itemId: 'clinic', takenAtISO: '2027-03-12T15:10:00+00:00' },
  { id: 'photo_hills', itemId: 'tram', takenAtISO: '2027-03-14T11:15:00+00:00' },
];

const ledger: LicenseLedgerEntry[] = [
  {
    imageRef: 'commons/lisbon-alfama-panorama.jpg',
    license: 'CC BY-SA 4.0',
    credit: 'Example Photographer',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Lisbon_Alfama_panorama.jpg',
    place: 'Lisbon',
  },
];

function dayPages(album: ReturnType<typeof buildAlbum>): AlbumDayPage[] {
  return album.pages.filter((p): p is AlbumDayPage => p.kind === 'day');
}

describe('buildAlbum', () => {
  it('orders pages cover first, then days by date', () => {
    const album = buildAlbum(trip, [day3, day1, day2], items, photos, ledger, {
      branches: [eveningBranch],
    });
    expect(album.pages.map((p) => p.kind)).toEqual(['cover', 'day', 'day', 'day']);
    expect(dayPages(album).map((p) => p.dayId)).toEqual(['day_1', 'day_2', 'day_3']);
    const cover = album.pages[0];
    expect(cover.kind).toBe('cover');
    if (cover.kind === 'cover') {
      expect(cover.title).toBe(trip.title);
      expect(cover.startDate).toBe('2027-03-12');
      expect(cover.endDate).toBe('2027-03-15');
      expect(cover.background?.place).toBe('Lisbon');
    }
  });

  it('carries the evening recap journal line and photo pick onto the day page', () => {
    const album = buildAlbum(trip, [day1], items, photos, ledger, {
      branches: [eveningBranch],
      recaps: [
        {
          dayId: 'day_1',
          journalLine: 'Landed, found the tram, ate twice.',
          recapPhotoId: 'photo_late',
        },
      ],
    });
    const page = dayPages(album)[0];
    expect(page.journalLine).toBe('Landed, found the tram, ate twice.');
    expect(page.recapPhotoId).toBe('photo_late');
    // The journal line leads the captions: the traveler's own words first.
    expect(page.captions[0]).toBe('Landed, found the tram, ate twice.');
    expect(page.photoIds).toContain('photo_late');
  });

  it('drops a recap photo pick that names another day photo', () => {
    // photo_hills belongs to day_3 (attached to the tram item there).
    // Handing its id straight in as day_1's recap pick must not put it
    // on day_1's page: the pick is validated against the day's photos.
    const album = buildAlbum(trip, [day1, day3], items, photos, ledger, {
      recaps: [{ dayId: 'day_1', journalLine: 'Landed.', recapPhotoId: 'photo_hills' }],
    });
    const [page1, page3] = dayPages(album);
    expect(page1.recapPhotoId).toBeNull();
    expect(page1.photoIds).not.toContain('photo_hills');
    expect(page3.photoIds).toContain('photo_hills');

    const unknown = buildAlbum(trip, [day1], items, photos, ledger, {
      recaps: [{ dayId: 'day_1', recapPhotoId: 'photo_missing' }],
    });
    expect(dayPages(unknown)[0].recapPhotoId).toBeNull();
  });

  it('leaves journal and recap photo empty on days with no recap note', () => {
    const album = buildAlbum(trip, [day1], items, photos, ledger, {
      branches: [eveningBranch],
    });
    const page = dayPages(album)[0];
    expect(page.journalLine).toBeNull();
    expect(page.recapPhotoId).toBeNull();
  });

  it('puts the traveler photos first on a day page, in capture order', () => {
    const album = buildAlbum(trip, [day1], items, photos, ledger, {
      branches: [eveningBranch],
    });
    const page = dayPages(album)[0];
    expect(page.photoIds).toEqual(['photo_early', 'photo_late']);
  });

  it('captions headline items and phrases which branch option won', () => {
    const album = buildAlbum(trip, [day1], items, photos, ledger, {
      branches: [eveningBranch],
    });
    const page = dayPages(album)[0];
    expect(page.captions[0]).toBe('Evening plan: chose Fado dinner');
    expect(page.captions.some((c) => c.startsWith('TP841'))).toBe(true);
    expect(page.captions.some((c) => c.includes('Fado dinner at Clube do Vale'))).toBe(true);
    // The losing option did not happen and is never captioned.
    expect(page.captions.some((c) => c.includes('Ginjinha'))).toBe(false);
  });

  it('excludes private items and their photos unless includePrivate is passed', () => {
    const album = buildAlbum(trip, [day1], items, photos, ledger, {
      branches: [eveningBranch],
    });
    const page = dayPages(album)[0];
    expect(page.captions.some((c) => c.includes('clinic'))).toBe(false);
    expect(page.photoIds).not.toContain('photo_private');

    const included = buildAlbum(trip, [day1], items, photos, ledger, {
      branches: [eveningBranch],
      includePrivate: true,
    });
    const includedPage = dayPages(included)[0];
    expect(includedPage.captions.some((c) => c.includes('clinic'))).toBe(true);
    expect(includedPage.photoIds).toContain('photo_private');
  });

  it('fills a thin day with a ledger background only when the ledger covers the place', () => {
    const album = buildAlbum(trip, [day1, day2, day3], items, photos, ledger, {
      branches: [eveningBranch],
    });
    const [page1, page2] = dayPages(album);
    // Day 1 has two traveler photos after the private one is excluded, so
    // no background is needed.
    expect(page1.background).toBeNull();
    // Day 2 (Porto) has no photos and no ledger entry: no background, and
    // the gap is reported rather than silently filled.
    expect(page2.background).toBeNull();
    expect(page2.gaps.some((g) => g.includes('Porto'))).toBe(true);
    expect(album.gaps.some((g) => g.includes('Porto'))).toBe(true);
  });

  it('uses the ledger background on a day with fewer than two photos', () => {
    const album = buildAlbum(trip, [day3], items, photos, ledger, {});
    const page = dayPages(album)[0];
    expect(page.photoIds).toEqual(['photo_hills']);
    expect(page.background?.imageRef).toBe('commons/lisbon-alfama-panorama.jpg');
    expect(page.background?.license).toBe('CC BY-SA 4.0');
    expect(page.background?.credit).toBe('Example Photographer');
  });

  it('drops a caption that fails the share text scan and reports it', () => {
    const album = buildAlbum(trip, [day3], items, photos, ledger, {});
    const page = dayPages(album)[0];
    expect(page.captions.some((c) => c.includes('K7QX2P'))).toBe(false);
    expect(page.captions.some((c) => c.includes('Taxi pickup'))).toBe(false);
    expect(page.captions.some((c) => c.includes('Tram 28'))).toBe(true);
    expect(page.gaps.some((g) => g.startsWith('Caption dropped'))).toBe(true);
    expect(album.gaps.some((g) => g.startsWith('Caption dropped'))).toBe(true);
  });

  it('reports a photo with no item, day, or date as a gap and puts it on no page', () => {
    const orphan: AlbumPhoto = { id: 'photo_orphan', itemId: null };
    const album = buildAlbum(trip, [day1, day3], items, [...photos, orphan], ledger, {
      branches: [eveningBranch],
    });
    expect(album.gaps.some((g) => g.includes('photo_orphan'))).toBe(true);
    for (const page of dayPages(album)) {
      expect(page.photoIds).not.toContain('photo_orphan');
    }
    // Placed photos are not reported as gaps.
    expect(album.gaps.some((g) => g.includes('photo_late'))).toBe(false);
    expect(album.gaps.some((g) => g.includes('photo_hills'))).toBe(false);
  });

  it('never captions costs, references, or booking details', () => {
    const priced = makeItem({
      id: 'priced',
      title: 'Cooking class in Alfama',
      dayId: 'day_3',
      startMin: 900,
      endMin: 1020,
      status: 'done',
      costAmount: 85,
      costCurrency: 'EUR',
      booking: {
        subtype: 'tour',
        provider: 'Example Tours',
        reference: 'BK998877',
        address: 'Rua das Flores 12, Lisbon',
        cutoffs: [],
      },
    });
    const album = buildAlbum(trip, [day3], [...items, priced], photos, ledger, {});
    const page = dayPages(album)[0];
    const all = page.captions.join('\n');
    expect(all).toContain('Cooking class in Alfama');
    expect(all).not.toContain('BK998877');
    expect(all).not.toContain('85');
    expect(all).not.toContain('Rua das Flores');
  });
});
