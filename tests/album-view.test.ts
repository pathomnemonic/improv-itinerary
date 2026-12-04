import { beforeAll, describe, expect, it } from 'vitest';
import type { Branch, Day, Item, Trip } from '../src/core/types';
import {
  buildAlbum,
  type AlbumPhoto,
  type LicenseLedgerEntry,
} from '../src/core/album';
import { ALBUM_STRINGS, mount } from '../src/ui/album';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// View tests for the album route: the book the builder produces,
// rendered with the traveler's photos in front, licensed backgrounds
// credited, captions from the itinerary (including which swap won),
// and builder gaps shown rather than hidden.

beforeAll(() => {
  installFakeDocument();
});

const trip: Trip = {
  id: 'trip_1',
  title: 'Iberia in spring',
  startDate: '2027-04-03',
  endDate: '2027-04-04',
  destinations: ['Lisbon', 'Porto'],
  createdBy: 'user_1',
  createdAtISO: '2027-03-01T00:00:00Z',
};

const day1: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-04-03', title: 'Lisbon', note: '' };
const day2: Day = { id: 'day_2', tripId: 'trip_1', date: '2027-04-04', title: 'Porto', note: '' };

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item_1',
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Alfama walk',
    notes: '',
    startMin: 600,
    endMin: 660,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 1,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: '2027-03-01T00:00:00Z',
    ...overrides,
  };
}

const eveningBranch: Branch = {
  id: 'branch_evening',
  tripId: 'trip_1',
  dayId: 'day_1',
  label: 'Evening',
  scope: 'evening',
  options: [
    { id: 'opt_fado', label: 'Fado night' },
    { id: 'opt_ginjinha', label: 'Ginjinha crawl' },
  ],
  selectedOptionId: 'opt_fado',
  createdBy: 'user_1',
};

const items: Item[] = [
  makeItem(),
  makeItem({
    id: 'item_fado',
    title: 'Fado night',
    startMin: 1200,
    endMin: 1320,
    sortOrder: 2,
    branchId: 'branch_evening',
    branchOptionId: 'opt_fado',
  }),
];

const photos: AlbumPhoto[] = [
  { id: 'photo_1', itemId: 'item_1', takenAtISO: '2027-04-03T10:20:00+01:00' },
];

const ledger: LicenseLedgerEntry[] = [
  {
    imageRef: 'https://commons.example.test/lisbon.jpg',
    license: 'CC BY-SA 4.0',
    credit: 'Example Photographer',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Lisbon.jpg',
    place: 'Lisbon',
  },
];

describe('album view', () => {
  it('renders the cover, the day pages, captions with the swap winner, and a credited background', () => {
    const album = buildAlbum(trip, [day1, day2], items, photos, ledger, {
      branches: [eveningBranch],
    });
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      album,
      photoUrls: { photo_1: 'blob:photo-1' },
      photoNames: { photo_1: 'alfama-morning.jpg' },
    });

    expect(container.textContent).toContain('Iberia in spring');
    expect(container.textContent).toContain('Lisbon · Porto');

    // The traveler's photo renders, in front, with its name as alt.
    const images = findAll(container, 'img');
    const own = images.filter((i) => i.src === 'blob:photo-1');
    expect(own).toHaveLength(1);
    expect(own[0].alt).toBe(ALBUM_STRINGS.photoAlt('alfama-morning.jpg'));

    // Day 1 has one photo (thin) and the ledger covers Lisbon: the
    // background renders with its license credited and source linked.
    const backgrounds = images.filter((i) => i.src === 'https://commons.example.test/lisbon.jpg');
    expect(backgrounds.length).toBeGreaterThan(0);
    expect(container.textContent).toContain('CC BY-SA 4.0');
    expect(container.textContent).toContain('Example Photographer');
    const sourceLinks = findAll(container, 'a').filter(
      (a) => a.getAttribute('href') === 'https://commons.wikimedia.org/wiki/File:Lisbon.jpg',
    );
    expect(sourceLinks.length).toBeGreaterThan(0);

    // Captions come from the itinerary, the swap winner first.
    expect(container.textContent).toContain('Evening: chose Fado night');
    expect(container.textContent).toContain('Alfama walk (10:00 AM to 11:00 AM)');
    // The losing option's item never happened and is not captioned.
    expect(container.textContent).not.toContain('Ginjinha crawl');

    // Day 2 (Porto) has no ledger entry: the gap is shown, not hidden.
    expect(container.textContent).toContain('No openly licensed background for Porto');

    handle.destroy();
    expect(container.children.length).toBe(0);
  });

  it('renders a named placeholder for a photo with no readable URL', () => {
    const album = buildAlbum(trip, [day1], items, photos, ledger, {
      branches: [eveningBranch],
    });
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      album,
      photoUrls: {},
      photoNames: { photo_1: 'unreadable.jpg' },
    });
    expect(findAll(container, 'img').filter((i) => i.src.startsWith('blob:'))).toHaveLength(0);
    expect(container.textContent).toContain('unreadable.jpg');
    handle.destroy();
  });

  it('replaces a traveler photo with the named placeholder when the image fails to load', () => {
    const album = buildAlbum(trip, [day1], items, photos, ledger, {
      branches: [eveningBranch],
    });
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      album,
      photoUrls: { photo_1: 'blob:revoked' },
      photoNames: { photo_1: 'broken-shot.jpg' },
    });

    // Before the error fires, the img element should be present.
    const images = findAll(container, 'img').filter((i) => i.src === 'blob:revoked');
    expect(images).toHaveLength(1);

    // Simulate the image load failure. FakeElement carries no onerror
    // member, so the handler the view attached is read through a cast.
    (images[0] as FakeElement & { onerror?: (() => void) | null }).onerror!();

    // After the error, the img should be gone and the named placeholder
    // should appear, exactly like the no-URL path.
    const imagesAfter = findAll(container, 'img').filter((i) => i.src === 'blob:revoked');
    expect(imagesAfter).toHaveLength(0);
    expect(container.textContent).toContain('broken-shot.jpg');

    handle.destroy();
  });

  it('replaces a failed unnamed photo with a numbered placeholder', () => {
    const twoPhotos: AlbumPhoto[] = [
      { id: 'ph_a', itemId: 'item_1', takenAtISO: '2027-04-03T10:20:00+01:00' },
      { id: 'ph_b', itemId: 'item_1', takenAtISO: '2027-04-03T10:25:00+01:00' },
    ];
    const album = buildAlbum(trip, [day1], items, twoPhotos, ledger, {
      branches: [eveningBranch],
    });
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      album,
      photoUrls: { ph_a: 'blob:a', ph_b: 'blob:b' },
      // No names provided — unnamed photos get numbered placeholders.
    });

    // Fire onerror on the second photo.
    const imgB = findAll(container, 'img').filter((i) => i.src === 'blob:b');
    expect(imgB).toHaveLength(1);
    (imgB[0] as FakeElement & { onerror?: (() => void) | null }).onerror!();

    // The placeholder should be numbered "Photo 2" (its strip index + 1).
    expect(container.textContent).toContain('Photo 2');

    // The first photo is still intact.
    expect(findAll(container, 'img').filter((i) => i.src === 'blob:a')).toHaveLength(1);

    handle.destroy();
  });

  it('update swaps in photo URLs resolved after the first render', () => {
    const open = buildAlbum(trip, [day1], items, photos, ledger, {
      branches: [eveningBranch],
    });
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, { album: open });
    expect(findAll(container, 'img').some((i) => i.src === 'blob:late')).toBe(false);
    handle.update({ album: open, photoUrls: { photo_1: 'blob:late' } });
    expect(findAll(container, 'img').some((i) => i.src === 'blob:late')).toBe(true);
    handle.destroy();
  });
});
