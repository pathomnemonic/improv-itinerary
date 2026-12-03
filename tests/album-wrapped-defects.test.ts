import { beforeAll, describe, expect, it } from 'vitest';
import type { Album, AlbumCoverPage, AlbumDayPage } from '../src/core/album';
import type { Day, Item, Trip } from '../src/core/types';
import { dateLabel } from '../src/core/time';
import { buildWrapped, wrappedLines } from '../src/core/wrapped';
import { ALBUM_STRINGS, mount as mountAlbum } from '../src/ui/album';
import { HIGHLIGHTS_STRINGS, mount as mountHighlights } from '../src/ui/highlights';
import { renderShowCard } from '../src/ui/show-card';
import { WRAPPED_STRINGS, mount as mountWrapped } from '../src/ui/wrapped';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Fix tests for code pass round 1, slice 13b (album, highlights,
// show card, wrapped): the cover only album line, placeholder
// disambiguation, the promote label's origin and destination, the
// highlight meta's two facts, the show card's render on content
// rule, the wrapped zero tiles, and the percent guard. All data is
// fictional.

beforeAll(() => {
  installFakeDocument();
});

function byClass(root: FakeElement, className: string): FakeElement[] {
  return findAll(root, 'div')
    .concat(findAll(root, 'span'), findAll(root, 'p'), findAll(root, 'li'))
    .filter((el) => (el.className ?? '').split(' ').includes(className));
}

// ---------------------------------------------------------------- album

const coverPage: AlbumCoverPage = {
  kind: 'cover',
  title: 'Iberia in spring',
  startDate: '2027-04-03',
  endDate: '2027-04-04',
  destinations: ['Lisbon', 'Porto'],
  background: null,
};

function dayPage(overrides: Partial<AlbumDayPage> = {}): AlbumDayPage {
  return {
    kind: 'day',
    dayId: 'day_1',
    date: '2027-04-03',
    title: 'Lisbon',
    place: 'Lisbon',
    photoIds: [],
    journalLine: null,
    recapPhotoId: null,
    captions: [],
    background: null,
    gaps: [],
    ...overrides,
  };
}

function albumOf(pages: Album['pages']): Album {
  return { tripId: 'trip_1', title: 'Iberia in spring', pages, gaps: [] };
}

describe('album view, slice 13b fixes', () => {
  it('gives a cover only album its own no days line, not the no pages line', () => {
    const container = new FakeElement('div');
    const handle = mountAlbum(container as unknown as HTMLElement, {
      album: albumOf([coverPage]),
    });
    expect(container.textContent).toContain('Iberia in spring');
    expect(container.textContent).toContain(ALBUM_STRINGS.noDays);
    expect(container.textContent).not.toContain(ALBUM_STRINGS.empty);
    handle.destroy();
  });

  it('keeps the no pages line for an album with no pages at all', () => {
    const container = new FakeElement('div');
    const handle = mountAlbum(container as unknown as HTMLElement, {
      album: albumOf([]),
    });
    expect(container.textContent).toContain(ALBUM_STRINGS.empty);
    expect(container.textContent).not.toContain(ALBUM_STRINGS.noDays);
    handle.destroy();
  });

  it('numbers unnamed photos awaiting URLs so their placeholders differ', () => {
    const container = new FakeElement('div');
    const handle = mountAlbum(container as unknown as HTMLElement, {
      album: albumOf([coverPage, dayPage({ photoIds: ['ph_1', 'ph_2', 'ph_3'] })]),
      photoUrls: {},
      photoNames: { ph_2: 'named.jpg' },
    });
    const placeholders = byClass(container, 'album__photo-missing').map(
      (el) => el.textContent,
    );
    expect(placeholders).toEqual(['Photo 1', 'named.jpg', 'Photo 3']);
    handle.destroy();
  });
});

// ------------------------------------------------------------ highlights

const hTrip: Trip = {
  id: 'trip_1',
  title: 'Portugal in March',
  startDate: '2027-03-12',
  endDate: '2027-03-13',
  destinations: ['Lisbon'],
  createdBy: 'user_1',
  createdAtISO: '2026-11-01T00:00:00.000Z',
};

const hDays: Day[] = [
  { id: 'day_1', tripId: 'trip_1', date: '2027-03-12', title: 'Lisbon', note: '' },
  { id: 'day_2', tripId: 'trip_1', date: '2027-03-13', title: 'Lisbon', note: '' },
];

function hItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item_1',
    tripId: 'trip_1',
    dayId: 'day_2',
    kind: 'bench',
    title: 'Belém Tower',
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: 60,
    leaveByBufferMin: null,
    conditions: {},
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 10,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: '2026-11-01T00:00:00.000Z',
    ...overrides,
  };
}

function mountHighlightsView(
  items: Item[],
  currentDayId: string | null,
): FakeElement {
  const container = new FakeElement('div');
  mountHighlights(container as unknown as HTMLElement, {
    trip: hTrip,
    days: hDays,
    items,
    currentDayId,
    onPromote: () => {},
  });
  return container;
}

function promoteButtons(root: FakeElement): FakeElement[] {
  return findAll(root, 'button').filter((b) => b.dataset.action === 'highlight-promote');
}

describe('highlights view, slice 13b fixes', () => {
  it('labels a bench idea targeting today as an add', () => {
    const container = mountHighlightsView([hItem()], 'day_1');
    const buttons = promoteButtons(container);
    expect(buttons).toHaveLength(1);
    expect(buttons[0].dataset.dayId).toBe('day_1');
    expect(buttons[0].textContent).toBe(HIGHLIGHTS_STRINGS.promoteToday);
  });

  it('labels a dropped item targeting today as a restore into today', () => {
    const container = mountHighlightsView([hItem({ status: 'dropped' })], 'day_1');
    const buttons = promoteButtons(container);
    expect(buttons).toHaveLength(1);
    expect(buttons[0].dataset.dayId).toBe('day_1');
    expect(buttons[0].textContent).toBe(HIGHLIGHTS_STRINGS.promoteRestoreToday);
  });

  it('names the destination day when a dropped item restores to another day', () => {
    const container = mountHighlightsView([hItem({ status: 'dropped' })], null);
    const buttons = promoteButtons(container);
    expect(buttons).toHaveLength(1);
    expect(buttons[0].dataset.dayId).toBe('day_2');
    expect(buttons[0].textContent).toBe(
      HIGHLIGHTS_STRINGS.promoteRestoreDay(dateLabel('2027-03-13')),
    );
    expect(buttons[0].textContent).toContain('Mar 13');
  });

  it('shows both the duration and the former time for a dropped item', () => {
    const container = mountHighlightsView(
      [
        hItem({
          kind: 'anchor',
          status: 'dropped',
          dayId: 'day_1',
          durationMin: 60,
          startMin: 600,
        }),
      ],
      null,
    );
    const meta = byClass(container, 'highlights__meta');
    expect(meta).toHaveLength(1);
    expect(meta[0].textContent).toContain(HIGHLIGHTS_STRINGS.duration(60));
    expect(meta[0].textContent).toContain(HIGHLIGHTS_STRINGS.atTime(600));
  });
});

// ------------------------------------------------------------- show card

describe('show card, slice 13b fixes', () => {
  it('renders the secondary and tertiary text when no class is supplied', () => {
    const card = renderShowCard({
      rootClass: 'show-card',
      backLabel: 'Back',
      backClass: 'show-card__back',
      onBack: () => {},
      primary: 'PRIMARY LINE',
      primaryClass: 'show-card__primary',
      secondary: 'Secondary without a class',
      tertiary: 'Tertiary without a class',
    }) as unknown as FakeElement;
    const lines = findAll(card, 'p');
    const secondary = lines.find((p) => p.textContent === 'Secondary without a class');
    const tertiary = lines.find((p) => p.textContent === 'Tertiary without a class');
    expect(secondary).toBeDefined();
    expect(tertiary).toBeDefined();
    expect(secondary!.className).toBe('');
    expect(tertiary!.className).toBe('');
  });

  it('still applies the class when one is supplied with the text', () => {
    const card = renderShowCard({
      rootClass: 'show-card',
      backLabel: 'Back',
      backClass: 'show-card__back',
      onBack: () => {},
      primary: 'PRIMARY LINE',
      primaryClass: 'show-card__primary',
      secondary: 'Classed secondary',
      secondaryClass: 'show-card__secondary',
      tertiary: 'Classed tertiary',
      tertiaryClass: 'show-card__tertiary',
    }) as unknown as FakeElement;
    expect(byClass(card, 'show-card__secondary')).toHaveLength(1);
    expect(byClass(card, 'show-card__tertiary')).toHaveLength(1);
  });
});

// --------------------------------------------------------------- wrapped

const wTrip: Trip = {
  id: 'trip_1',
  title: 'Spring trip',
  startDate: '2025-04-01',
  endDate: '2025-04-03',
  destinations: ['Japan'],
  createdBy: 'user_1',
  createdAtISO: '2025-03-01T00:00:00Z',
};

const wDay: Day = { id: 'd1', tripId: 'trip_1', date: '2025-04-01', title: 'd1', note: '' };

function wItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'i1',
    tripId: 'trip_1',
    dayId: 'd1',
    kind: 'anchor',
    title: 'Stop',
    notes: '',
    startMin: 540,
    endMin: 660,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'done',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: '2025-03-01T00:00:00Z',
    ...overrides,
  };
}

const baseStats = buildWrapped({
  trip: wTrip,
  days: [wDay],
  items: [wItem(), wItem({ id: 'i2', status: 'planned', startMin: 720, endMin: 800 })],
  events: [],
  checks: [],
  nowISO: '2025-04-03',
});

function mountPoster(stats: typeof baseStats): FakeElement {
  const container = new FakeElement('div');
  mountWrapped(container as unknown as HTMLElement, {
    stats,
    lines: wrappedLines(stats),
    tripTitle: wTrip.title,
    dateSpan: 'Tue, Apr 1, 2025 to Thu, Apr 3, 2025',
  });
  return container;
}

describe('wrapped view, slice 13b fixes', () => {
  it('omits the dishes and checks tiles when their populations are zero', () => {
    expect(baseStats.dishesPicked).toBe(0);
    expect(baseStats.checksTotal).toBe(0);
    const container = mountPoster(baseStats);
    const labels = byClass(container, 'wrapped__stat-label').map((el) => el.textContent);
    expect(labels).not.toContain(WRAPPED_STRINGS.dishes);
    expect(labels).not.toContain(WRAPPED_STRINGS.checks);
    expect(container.textContent).not.toContain('0 of 0');
  });

  it('renders the dishes and checks tiles exactly as before when counts exist', () => {
    const stats = {
      ...baseStats,
      dishesPicked: 3,
      dishesTried: 2,
      checksTotal: 4,
      checksCompleted: 3,
    };
    const container = mountPoster(stats);
    const labels = byClass(container, 'wrapped__stat-label').map((el) => el.textContent);
    expect(labels).toContain(WRAPPED_STRINGS.dishes);
    expect(labels).toContain(WRAPPED_STRINGS.checks);
    expect(container.textContent).toContain(WRAPPED_STRINGS.dishesValue(2, 3));
    expect(container.textContent).toContain(WRAPPED_STRINGS.checksValue(3, 4));
  });

  it('renders the no plan line instead of a non finite percentage', () => {
    expect(WRAPPED_STRINGS.percent(Number.NaN)).toBe(WRAPPED_STRINGS.noPlan);
    expect(WRAPPED_STRINGS.percent(Number.POSITIVE_INFINITY)).toBe(WRAPPED_STRINGS.noPlan);
    expect(WRAPPED_STRINGS.percent(0.426)).toBe('43%');

    const container = mountPoster({ ...baseStats, completionRatio: Number.NaN });
    const hero = byClass(container, 'wrapped__hero-value');
    expect(hero).toHaveLength(1);
    expect(hero[0].textContent).toBe(WRAPPED_STRINGS.noPlan);
    expect(container.textContent).not.toContain('NaN%');
  });
});
