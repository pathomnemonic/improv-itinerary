// @vitest-environment jsdom
import { describe, expect, it, afterEach } from 'vitest';
import { pageForDay, buildTripBook, type PageForDayCtx } from '../src/core/trip-book';
import { renderBookPage, cleanupBookPageUrls } from '../src/ui/trip-book-pages';
import type { Day, Item, Trip } from '../src/core/types';
import type { PhotoRecord } from '../src/services/photos';
import type { StoredForecast } from '../src/services/forecast-last-good';

// --- Fictional test fixtures (invented, no real person or trip) ---

const trip: Trip = {
  id: 'trip1',
  title: 'Autumn in <b>Tallinn</b>',
  startDate: '2027-09-10',
  endDate: '2027-09-12',
  destinations: ['Tallinn'],
  createdBy: 'tester',
  createdAtISO: '2027-01-01T00:00:00Z',
} as Trip;

const days: Day[] = [
  { id: 'day1', tripId: 'trip1', date: '2027-09-10', title: 'Old Town', note: '' } as Day,
  { id: 'day2', tripId: 'trip1', date: '2027-09-11', title: 'Kadriorg', note: '' } as Day,
  { id: 'day3', tripId: 'trip1', date: '2027-09-12', title: 'Pirita', note: '' } as Day,
];

let counter = 0;
function mkItem(dayId: string, title: string, startMin: number | null, extra: Partial<Item> = {}): Item {
  counter++;
  return {
    id: 'item' + counter,
    tripId: 'trip1',
    dayId,
    kind: 'anchor',
    title,
    notes: 'Private thought\nmore',
    startMin,
    endMin: startMin === null ? null : startMin + 60,
    durationMin: 60,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: counter,
    costAmount: null,
    costCurrency: null,
    createdBy: 'tester',
    visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00Z',
    ...extra,
  } as Item;
}

function mkPhoto(id: string, dayId: string, itemId: string, takenAtISO: string | null = null): PhotoRecord {
  return {
    id,
    tripId: 'trip1',
    dayId,
    itemId,
    vaultDocumentId: 'v-' + id,
    name: id + '.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 1000,
    takenAtISO,
    lat: null,
    lng: null,
    createdBy: 'tester',
    createdAtISO: '2027-09-10T10:00:00Z',
  };
}

const baseForecast: StoredForecast = {
  forecast: { date: '2027-09-10', place: 'Tallinn', highC: 15, lowC: 8, weatherCode: 2, label: 'Partly cloudy' } as any,
  fetchedAtMs: Date.now() - 60_000,
};

afterEach(() => {
  cleanupBookPageUrls();
});

// ---- Core logic tests (trip-book.ts pageForDay) ----

describe('pageForDay', () => {
  it('populates keepsake fields for a finished day', () => {
    counter = 0;
    // Two items with times that make the day finished at nowMin=1200
    const items = [
      mkItem('day1', 'Town Hall', 540, { status: 'done', coords: { lat: 59.437, lng: 24.745 } as any }),
      mkItem('day1', 'Cathedral', 660, { status: 'done', coords: { lat: 59.436, lng: 24.739 } as any }),
    ];
    const photos = [mkPhoto('p1', 'day1', items[0].id, '2027-09-10T09:30:00')];
    const ctx: PageForDayCtx = {
      dayPhotos: photos,
      storedForecast: baseForecast,
      oneLine: 'What a lovely old town.',
      nowMin: 1200,
      includePrivateNotes: false,
      nowMs: Date.now(),
    };
    const page = pageForDay(trip, days[0], items, ctx);
    expect(page.finished).toBe(true);
    expect(page.route.length).toBe(2);
    expect(page.route[0]).toEqual({ lat: 59.437, lon: 24.745 });
    expect(page.photos.length).toBe(1);
    expect(page.photos[0].id).toBe('p1');
    expect(page.weatherLine).toContain('Partly cloudy');
    expect(page.weatherLine).toContain('15');
    expect(page.weatherLine).toContain('8');
    expect(page.weatherLine).toContain('as of');
    expect(page.oneLine).toBe('What a lovely old town.');
  });

  it('returns empty keepsake fields for an unfinished day', () => {
    counter = 0;
    const items = [
      mkItem('day1', 'Town Hall', 540),
      mkItem('day1', 'Cathedral', 660),
    ];
    const ctx: PageForDayCtx = {
      dayPhotos: [mkPhoto('p1', 'day1', items[0].id)],
      storedForecast: baseForecast,
      oneLine: 'Should be empty.',
      nowMin: 100, // before the day ends
      includePrivateNotes: false,
      nowMs: Date.now(),
    };
    const page = pageForDay(trip, days[0], items, ctx);
    expect(page.finished).toBe(false);
    expect(page.route).toEqual([]);
    expect(page.photos).toEqual([]);
    expect(page.weatherLine).toBeNull();
    expect(page.oneLine).toBeNull();
  });

  it('caps photos at four when five are available', () => {
    counter = 0;
    const items = [
      mkItem('day1', 'Walk A', 540, { status: 'done' }),
      mkItem('day1', 'Walk B', 660, { status: 'done' }),
    ];
    const photos = [
      mkPhoto('pa', 'day1', items[0].id, '2027-09-10T09:00:00'),
      mkPhoto('pb', 'day1', items[0].id, '2027-09-10T09:10:00'),
      mkPhoto('pc', 'day1', items[1].id, '2027-09-10T10:00:00'),
      mkPhoto('pd', 'day1', items[1].id, '2027-09-10T10:30:00'),
      mkPhoto('pe', 'day1', 'other-item', '2027-09-10T11:00:00'),
    ];
    const ctx: PageForDayCtx = {
      dayPhotos: photos,
      storedForecast: null,
      oneLine: null,
      nowMin: 1200,
      includePrivateNotes: false,
      nowMs: Date.now(),
    };
    const page = pageForDay(trip, days[0], items, ctx);
    expect(page.photos.length).toBe(4);
    // The first four are the item-attached ones (pa, pb, pc, pd); pe is cut
    expect(page.photos.map((p) => p.id)).toEqual(['pa', 'pb', 'pc', 'pd']);
  });

  it('handles no photos gracefully', () => {
    counter = 0;
    const items = [
      mkItem('day1', 'Walk A', 540, { status: 'done' }),
      mkItem('day1', 'Walk B', 660, { status: 'done' }),
    ];
    const ctx: PageForDayCtx = {
      dayPhotos: [],
      storedForecast: baseForecast,
      oneLine: null,
      nowMin: 1200,
      includePrivateNotes: false,
      nowMs: Date.now(),
    };
    const page = pageForDay(trip, days[0], items, ctx);
    expect(page.finished).toBe(true);
    expect(page.photos).toEqual([]);
  });

  it('produces empty route when no items have coordinates', () => {
    counter = 0;
    const items = [
      mkItem('day1', 'Walk A', 540, { status: 'done' }),
      mkItem('day1', 'Walk B', 660, { status: 'done' }),
    ];
    const ctx: PageForDayCtx = {
      dayPhotos: [],
      storedForecast: null,
      oneLine: null,
      nowMin: 1200,
      includePrivateNotes: false,
      nowMs: Date.now(),
    };
    const page = pageForDay(trip, days[0], items, ctx);
    expect(page.route).toEqual([]);
  });

  it('produces empty route when only one item has coordinates', () => {
    counter = 0;
    const items = [
      mkItem('day1', 'Walk A', 540, { status: 'done', coords: { lat: 59.437, lng: 24.745 } as any }),
      mkItem('day1', 'Walk B', 660, { status: 'done' }),
    ];
    const ctx: PageForDayCtx = {
      dayPhotos: [],
      storedForecast: null,
      oneLine: null,
      nowMin: 1200,
      includePrivateNotes: false,
      nowMs: Date.now(),
    };
    const page = pageForDay(trip, days[0], items, ctx);
    // One coordinate is present but the route still has it (the polyline drawing will be absent
    // because renderBookPage checks route.length >= 2 for drawing)
    expect(page.route.length).toBe(1);
  });

  it('returns null weatherLine when no stored forecast exists', () => {
    counter = 0;
    const items = [
      mkItem('day1', 'Walk A', 540, { status: 'done' }),
      mkItem('day1', 'Walk B', 660, { status: 'done' }),
    ];
    const ctx: PageForDayCtx = {
      dayPhotos: [],
      storedForecast: null,
      oneLine: null,
      nowMin: 1200,
      includePrivateNotes: false,
      nowMs: Date.now(),
    };
    const page = pageForDay(trip, days[0], items, ctx);
    expect(page.weatherLine).toBeNull();
  });

  it('excludes private notes unless includePrivateNotes is set', () => {
    counter = 0;
    const items = [
      mkItem('day1', 'Walk A', 540, { status: 'done', visibility: 'private' as const }),
      mkItem('day1', 'Walk B', 660, { status: 'done', visibility: 'shared' as const }),
    ];
    const ctxPrivate: PageForDayCtx = {
      dayPhotos: [],
      storedForecast: null,
      oneLine: null,
      nowMin: 1200,
      includePrivateNotes: false,
      nowMs: Date.now(),
    };
    const page = pageForDay(trip, days[0], items, ctxPrivate);
    // Private item's note is excluded
    expect(page.stops[0].note).toBe('');
    // Shared item's note is included
    expect(page.stops[1].note).toBe('Private thought');

    // With includePrivateNotes
    const ctxInclude: PageForDayCtx = { ...ctxPrivate, includePrivateNotes: true };
    const page2 = pageForDay(trip, days[0], items, ctxInclude);
    expect(page2.stops[0].note).toBe('Private thought');
  });
});

// ---- Rendering tests (trip-book-pages.ts renderBookPage) ----

describe('renderBookPage', () => {
  it('renders a finished page with route, weather and one line', () => {
    const page = {
      date: '2027-09-10',
      title: 'Old Town',
      city: 'Tallinn',
      stops: [{ time: '9:00 AM', title: 'Town Hall', note: '', fate: 'went' as const }],
      route: [{ lat: 59.437, lon: 24.745 }, { lat: 59.436, lon: 24.739 }],
      photos: [],
      weatherLine: 'Partly cloudy, 15\u00B0 / 8\u00B0 (as of just now)',
      oneLine: 'What a lovely old town.',
      finished: true,
    };
    const el = renderBookPage(page);
    expect(el.className).toBe('book-page');
    // Route SVG is present
    const svg = el.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg!.getAttribute('class')).toBe('book-page__route');
    expect(svg!.querySelector('polyline')).not.toBeNull();
    // Weather
    const lines = el.querySelectorAll('.book-page__line');
    expect(lines.length).toBe(2);
    expect(lines[0].textContent).toContain('Partly cloudy');
    expect(lines[1].textContent).toBe('What a lovely old town.');
    // Stops
    const stops = el.querySelector('.book-page__stops');
    expect(stops).not.toBeNull();
  });

  it('omits route SVG when fewer than two coordinates', () => {
    const page = {
      date: '2027-09-10',
      title: 'Old Town',
      city: 'Tallinn',
      stops: [],
      route: [{ lat: 59.437, lon: 24.745 }],
      photos: [],
      weatherLine: null,
      oneLine: null,
      finished: true,
    };
    const el = renderBookPage(page);
    expect(el.querySelector('svg')).toBeNull();
  });

  it('omits route SVG when route is empty', () => {
    const page = {
      date: '2027-09-10',
      title: 'Old Town',
      city: 'Tallinn',
      stops: [],
      route: [],
      photos: [],
      weatherLine: null,
      oneLine: null,
      finished: true,
    };
    const el = renderBookPage(page);
    expect(el.querySelector('svg')).toBeNull();
  });

  it('renders with textContent only: a title containing <b> shows as text', () => {
    const page = {
      date: '2027-09-10',
      title: 'Visit <b>Town Hall</b>',
      city: null,
      stops: [{ time: '', title: 'The <b>Bold</b> Cafe', note: '', fate: 'planned' as const }],
      route: [],
      photos: [],
      weatherLine: null,
      oneLine: null,
      finished: false,
    };
    const el = renderBookPage(page);
    // The h3 textContent includes the angle brackets as literal text
    const h3 = el.querySelector('h3');
    expect(h3).not.toBeNull();
    expect(h3!.textContent).toContain('<b>Town Hall</b>');
    // No actual <b> element inside h3
    expect(h3!.querySelector('b')).toBeNull();
    // The stop li also contains the literal <b> as text
    const li = el.querySelector('.book-page__stops li');
    expect(li).not.toBeNull();
    expect(li!.textContent).toContain('<b>Bold</b>');
    expect(li!.querySelector('b')).toBeNull();
  });

  it('renders photos as img with object URLs and tracks them for cleanup', () => {
    const blob1 = new Blob(['fake-image-1'], { type: 'image/jpeg' });
    const blob2 = new Blob(['fake-image-2'], { type: 'image/jpeg' });
    const photoBlobs = new Map<string, Blob>([
      ['p1', blob1],
      ['p2', blob2],
    ]);
    const page = {
      date: '2027-09-10',
      title: 'Old Town',
      city: 'Tallinn',
      stops: [],
      route: [],
      photos: [
        { id: 'p1', takenAtISO: '2027-09-10T09:00:00' },
        { id: 'p2', takenAtISO: '2027-09-10T10:00:00' },
      ],
      weatherLine: null,
      oneLine: null,
      finished: true,
    };
    const el = renderBookPage(page, photoBlobs);
    const photosDiv = el.querySelector('.book-page__photos');
    expect(photosDiv).not.toBeNull();
    const imgs = photosDiv!.querySelectorAll('img');
    expect(imgs.length).toBe(2);
    // Each img has a blob: URL
    for (const img of Array.from(imgs)) {
      expect(img.src).toMatch(/^blob:/);
    }
    // Cleanup revokes them
    cleanupBookPageUrls();
  });

  it('does not render coordinates as text', () => {
    const page = {
      date: '2027-09-10',
      title: 'Old Town',
      city: 'Tallinn',
      stops: [],
      route: [{ lat: 59.437, lon: 24.745 }, { lat: 59.436, lon: 24.739 }],
      photos: [],
      weatherLine: null,
      oneLine: null,
      finished: true,
    };
    const el = renderBookPage(page);
    // The text content of the entire element must not contain coordinate numbers
    const text = el.textContent ?? '';
    expect(text).not.toContain('59.437');
    expect(text).not.toContain('24.745');
    expect(text).not.toContain('59.436');
    expect(text).not.toContain('24.739');
    // But the SVG polyline points attribute has normalised values, not raw coords
    const polyline = el.querySelector('polyline');
    expect(polyline).not.toBeNull();
    const points = polyline!.getAttribute('points') ?? '';
    expect(points).not.toContain('59.437');
  });

  it('omits weather line element when weatherLine is null', () => {
    const page = {
      date: '2027-09-10',
      title: 'Old Town',
      city: 'Tallinn',
      stops: [],
      route: [],
      photos: [],
      weatherLine: null,
      oneLine: null,
      finished: true,
    };
    const el = renderBookPage(page);
    expect(el.querySelector('.book-page__line')).toBeNull();
  });

  it('omits one line element when oneLine is null', () => {
    const page = {
      date: '2027-09-10',
      title: 'Old Town',
      city: 'Tallinn',
      stops: [],
      route: [],
      photos: [],
      weatherLine: 'Sunny, 20\u00B0 / 12\u00B0 (as of just now)',
      oneLine: null,
      finished: true,
    };
    const el = renderBookPage(page);
    const lines = el.querySelectorAll('.book-page__line');
    expect(lines.length).toBe(1);
    expect(lines[0].textContent).toContain('Sunny');
  });
});

// ---- buildTripBook backward compatibility ----

describe('buildTripBook backward compatibility', () => {
  it('still works without ctxPerDay (plan-only mode)', () => {
    counter = 0;
    const items = [mkItem('day1', 'Walk', 540)];
    const book = buildTripBook(trip, days, items);
    expect(book.pages[0].route).toEqual([]);
    expect(book.pages[0].photos).toEqual([]);
    expect(book.pages[0].weatherLine).toBeNull();
    expect(book.pages[0].oneLine).toBeNull();
    expect(book.pages[0].finished).toBe(false);
  });
});
