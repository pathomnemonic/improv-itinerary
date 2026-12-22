// Audit spot fixes 16: the fix on the spot items from the whole
// tree audit settlement for slice 72 (settlements/audit-slice-72
// -settlement-2026-12-22.md). One section per item:
//   S72-1 the wrapped poster's bookings tiles are guarded on a
//         nonzero subtype count, and the Bookings heading and
//         section are omitted when the total is zero, matching
//         the file's own dishes and checks omission rule.
//   S72-2 the wrapped story deck's go() reads the reduced motion
//         preference itself and passes behavior 'auto' when it
//         matches, instead of an explicit 'smooth' the
//         stylesheet's reduced motion rules cannot dispose of.
//   S72-3 the wallet deck's lead line renders only in the stack
//         branch, where passes are shown, not above the locked
//         and empty states.

import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { WRAPPED_STRINGS, mount as mountWrapped } from '../src/ui/wrapped';
import type { WrappedStats } from '../src/core/wrapped';
import { WALLET_DECK_STRINGS as WS, mount as mountWalletDeck } from '../src/ui/wallet-deck';
import { buildWallet, type WalletDocument, type WalletPass } from '../src/core/wallet';
import type { ScreenAwakeService } from '../src/services/capabilities';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';
import type { BookingSubtype, Day, Item } from '../src/core/types';

beforeAll(() => {
  installFakeDocument();
});

// ---------- S72-1 and S72-2: the wrapped poster ----------

function statsWith(
  bookings: Partial<Record<BookingSubtype, number>>,
  extra: Partial<WrappedStats> = {},
): WrappedStats {
  return {
    totalDays: 3,
    countriesCount: 1,
    countries: ['Japan'],
    dishesPicked: 0,
    dishesTried: 0,
    photosTaken: 0,
    itemsDone: 2,
    itemsPlanned: 2,
    completionRatio: 1,
    benchIdeasUnused: 0,
    swaps: 0,
    benchPromotions: 0,
    bookingsBySubtype: { flight: 0, hotel: 0, tour: 0, transport: 0, other: 0, ...bookings },
    checksCompleted: 0,
    checksTotal: 0,
    busiestDay: null,
    longestDayMinutes: 0,
    longestDayHasFlight: false,
    preview: false,
    ...extra,
  };
}

function renderWrapped(stats: WrappedStats): FakeElement {
  const container = new FakeElement('div');
  mountWrapped(container as unknown as HTMLElement, {
    stats,
    lines: [],
    tripTitle: 'Spring trip',
    dateSpan: null,
  });
  return container;
}

function bookingsHeadings(root: FakeElement): FakeElement[] {
  return findAll(root, 'h3').filter(
    (el) =>
      (el.className ?? '').split(' ').includes('wrapped__section') &&
      el.textContent === WRAPPED_STRINGS.bookingsHeading,
  );
}

function bookingTiles(root: FakeElement): Array<{ label: string; value: string }> {
  const list = root.querySelectorAll('.wrapped__bookings')[0];
  if (!list) return [];
  return list.querySelectorAll('.wrapped__stat').map((li) => ({
    label: li.querySelectorAll('.wrapped__stat-label')[0]?.textContent ?? '',
    value: li.querySelectorAll('.wrapped__stat-value')[0]?.textContent ?? '',
  }));
}

describe('S72-1: the wrapped bookings section follows the omission rule', () => {
  it('omits the heading and the list when the trip has no bookings at all', () => {
    const container = renderWrapped(statsWith({}));
    expect(bookingsHeadings(container)).toHaveLength(0);
    expect(container.querySelectorAll('.wrapped__bookings')).toHaveLength(0);
  });

  it('shows a tile only for subtypes with a nonzero count', () => {
    const container = renderWrapped(statsWith({ flight: 2, hotel: 1 }));
    expect(bookingsHeadings(container)).toHaveLength(1);
    expect(bookingTiles(container)).toEqual([
      { label: 'Flights', value: '2' },
      { label: 'Hotels', value: '1' },
    ]);
  });

  it('shows all five tiles when every subtype has bookings (preservation)', () => {
    const container = renderWrapped(
      statsWith({ flight: 1, hotel: 1, tour: 1, transport: 1, other: 1 }),
    );
    expect(bookingsHeadings(container)).toHaveLength(1);
    expect(bookingTiles(container).map((t) => t.label)).toEqual([
      'Flights',
      'Hotels',
      'Tours',
      'Transports',
      'Others',
    ]);
  });
});

describe('S72-2: the story deck scroll respects reduced motion', () => {
  const g = globalThis as {
    matchMedia?: (query: string) => { matches: boolean; media: string };
  };
  let savedMatchMedia: typeof g.matchMedia;

  beforeEach(() => {
    savedMatchMedia = g.matchMedia;
  });
  afterEach(() => {
    g.matchMedia = savedMatchMedia;
  });

  function clickNextWith(reduce: boolean): Array<{ left: number; behavior: string }> {
    g.matchMedia = (query: string) => ({ matches: reduce, media: query });
    // Two story cards at least (title card plus the plan card), so
    // the deck renders its Previous and Next buttons.
    const container = renderWrapped(statsWith({}, { completionRatio: 0.5 }));
    const track = container.querySelectorAll('.wrapped__story-track')[0];
    const calls: Array<{ left: number; behavior: string }> = [];
    const rec = track as unknown as {
      scrollTo: (opts: { left: number; behavior: string }) => void;
      clientWidth: number;
      scrollLeft: number;
    };
    rec.scrollTo = (opts) => {
      calls.push(opts);
    };
    rec.clientWidth = 300;
    rec.scrollLeft = 0;
    const next = findAll(container, 'button').filter(
      (b) => b.getAttribute('aria-label') === WRAPPED_STRINGS.storyNext,
    )[0];
    next.click();
    return calls;
  }

  it("passes behavior 'auto' when the traveler prefers reduced motion", () => {
    const calls = clickNextWith(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].behavior).toBe('auto');
    expect(calls[0].left).toBe(300);
  });

  it("keeps behavior 'smooth' when no reduced motion is preferred (preservation)", () => {
    const calls = clickNextWith(false);
    expect(calls).toHaveLength(1);
    expect(calls[0].behavior).toBe('smooth');
    expect(calls[0].left).toBe(300);
  });
});

// ---------- S72-3: the wallet deck lead line ----------

class FakeAwake implements ScreenAwakeService {
  supported = true;
  held = false;
  isSupported(): boolean {
    return this.supported;
  }
  async keepOn(): Promise<boolean> {
    this.held = true;
    return true;
  }
  async release(): Promise<void> {
    this.held = false;
  }
}

const DAY: Day = { id: 'd1', tripId: 't1', date: '2027-05-14', title: '', note: '' };
const NOW = { date: '2027-05-14', minutes: 480 };

function bookingItem(): Item {
  return {
    id: 'a',
    tripId: 't1',
    dayId: 'd1',
    kind: 'booking',
    title: 'Flight out',
    notes: '',
    startMin: 700,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: { subtype: 'flight', provider: 'Sample Air', reference: 'ZZ9ABC', address: '', cutoffs: [] },
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'u',
    visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00Z',
  };
}

function onePass(): WalletPass[] {
  const doc: WalletDocument = {
    id: 'd1',
    name: 'd1.file',
    mimeType: 'image/png',
    itemId: 'a',
    linkedItemId: 'a',
    createdAtISO: '2027-01-01T00:00:00Z',
  };
  return buildWallet([doc], [bookingItem()], [DAY], NOW);
}

function mountDeck(
  passes: readonly WalletPass[],
  locked?: { unlock: () => Promise<unknown>; onUnlocked: () => void },
): FakeElement {
  const container = new FakeElement('div');
  mountWalletDeck(container as unknown as HTMLElement, {
    tripId: 't1',
    passes,
    vault: { open: async () => new Blob(['x']) },
    awake: new FakeAwake(),
    locked,
    createObjectUrl: () => 'blob:1',
    revokeObjectUrl: () => undefined,
  });
  return container;
}

describe('S72-3: the wallet lead renders only with the stack', () => {
  it('renders the lead above the stack when passes are shown', () => {
    const container = mountDeck(onePass());
    const leads = container.querySelectorAll('.wallet__lead');
    expect(leads).toHaveLength(1);
    expect(leads[0].textContent).toBe(WS.lead);
    const root = container.children[0];
    const leadAt = root.children.indexOf(leads[0]);
    const stackAt = root.children.findIndex((el) =>
      (el.className ?? '').split(' ').includes('wallet__stack'),
    );
    expect(leadAt).toBeGreaterThanOrEqual(0);
    expect(stackAt).toBeGreaterThan(leadAt);
  });

  it('renders no lead in the empty state', () => {
    const container = mountDeck([]);
    expect(container.querySelectorAll('.wallet__lead')).toHaveLength(0);
    expect(container.textContent).not.toContain(WS.lead);
    expect(container.textContent).toContain(WS.emptyTitle);
  });

  it('renders no lead in the locked state', () => {
    const container = mountDeck([], {
      unlock: async () => undefined,
      onUnlocked: () => undefined,
    });
    expect(container.querySelectorAll('.wallet__lead')).toHaveLength(0);
    expect(container.textContent).not.toContain(WS.lead);
    expect(container.textContent).toContain(WS.lockedTitle);
  });
});
