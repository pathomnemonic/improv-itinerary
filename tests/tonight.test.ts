import { describe, expect, it } from 'vitest';
import type { BookingDetails, Day, Item } from '../src/core/types';
import {
  filterTonight,
  normalizeTonightTitle,
  type TonightSourcedCandidate,
} from '../src/core/tonight';
import {
  TonightRegistry,
  tonightRegistry,
  type TonightCandidate,
  type TonightProvider,
} from '../src/services/tonight';
import { mount as mountTonightCard } from '../src/ui/tonight-card';
import { FakeElement, installFakeDocument } from './fake-dom';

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
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

function booking(overrides: Partial<BookingDetails> = {}): BookingDetails {
  return {
    subtype: 'tour',
    provider: 'Test Provider',
    reference: 'TESTBK',
    address: '',
    cutoffs: [],
    ...overrides,
  };
}

const DAY: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-01-10', title: 'Day 1', note: '' };

function candidate(overrides: Partial<TonightSourcedCandidate> = {}): TonightSourcedCandidate {
  return {
    title: 'Rooftop Cinema',
    kind: 'Film',
    place: 'Hilltop Arena',
    startsAtISO: '2027-01-10T20:00:00',
    sourceUrl: 'https://listings.example.test/rooftop-cinema',
    sourceName: 'Test Listings',
    ...overrides,
  };
}

function providerReturning(
  name: string,
  candidates: TonightCandidate[],
): TonightProvider {
  return { name, fetchTonight: async () => candidates };
}

describe('filterTonight title exclusion', () => {
  it('excludes a candidate whose title matches a planned item, folded', () => {
    const items = [makeItem({ title: 'Jazz Night at Riverside' })];
    const out = filterTonight(
      [candidate({ title: 'jazz night at riverside!', place: 'Elsewhere', startsAtISO: '2027-01-10T23:00:00' })],
      { days: [DAY], items },
    );
    expect(out).toEqual([]);
  });

  it('excludes a candidate whose title matches a bench item', () => {
    const bench = [makeItem({ kind: 'bench', title: 'Sunset River Cruise' })];
    const out = filterTonight([candidate({ title: 'Sunset River Cruise' })], {
      days: [DAY],
      items: [],
      bench,
    });
    expect(out).toEqual([]);
  });

  it('excludes on a listing wording variant that contains the item title', () => {
    const items = [makeItem({ title: 'Night Market' })];
    const out = filterTonight([candidate({ title: 'Night Market Food Stalls' })], {
      days: [DAY],
      items,
    });
    expect(out).toEqual([]);
  });

  it('does not exclude for a dropped item with the same title', () => {
    const items = [makeItem({ title: 'Rooftop Cinema', status: 'dropped' })];
    const out = filterTonight([candidate()], { days: [DAY], items });
    expect(out).toHaveLength(1);
  });

  it('keeps an unrelated candidate', () => {
    const items = [makeItem({ title: 'Museum Morning' })];
    const out = filterTonight([candidate()], { days: [DAY], items });
    expect(out).toHaveLength(1);
  });
});

describe('filterTonight place and time exclusion', () => {
  const theatreItem = () =>
    makeItem({
      kind: 'booking',
      title: 'Evening performance',
      booking: booking({ address: 'Riverside Theatre' }),
      startMin: 19 * 60,
      endMin: 21 * 60,
    });

  it('excludes a candidate at the same place overlapping a planned item', () => {
    const out = filterTonight(
      [candidate({ title: 'Late Show', place: 'Riverside Theatre', startsAtISO: '2027-01-10T20:00:00' })],
      { days: [DAY], items: [theatreItem()] },
    );
    expect(out).toEqual([]);
  });

  it('keeps a candidate at the same place once the planned item is over', () => {
    const out = filterTonight(
      [candidate({ title: 'Late Show', place: 'Riverside Theatre', startsAtISO: '2027-01-10T21:30:00' })],
      { days: [DAY], items: [theatreItem()] },
    );
    expect(out).toHaveLength(1);
  });

  it('keeps a candidate at a different place at the same time', () => {
    const out = filterTonight(
      [candidate({ title: 'Late Show', place: 'Hilltop Arena', startsAtISO: '2027-01-10T20:00:00' })],
      { days: [DAY], items: [theatreItem()] },
    );
    expect(out).toHaveLength(1);
  });

  it('keeps a candidate at the same place on a different day', () => {
    const out = filterTonight(
      [candidate({ title: 'Late Show', place: 'Riverside Theatre', startsAtISO: '2027-01-11T20:00:00' })],
      { days: [DAY], items: [theatreItem()] },
    );
    expect(out).toHaveLength(1);
  });
});

describe('filterTonight attribution', () => {
  it('preserves the source name and URL on survivors', () => {
    const out = filterTonight([candidate()], { days: [DAY], items: [] });
    expect(out).toHaveLength(1);
    expect(out[0].sourceName).toBe('Test Listings');
    expect(out[0].sourceUrl).toBe('https://listings.example.test/rooftop-cinema');
  });

  it('normalizes titles by folding case, punctuation, and whitespace', () => {
    expect(normalizeTonightTitle('  Jazz   Night! ')).toBe('jazz night');
  });
});

describe('TonightRegistry', () => {
  it('ships empty: the shared registry has no providers and collects nothing', async () => {
    expect(tonightRegistry.hasProviders()).toBe(false);
    await expect(tonightRegistry.collectTonight('Bangkok', '2027-01-10')).resolves.toEqual([]);
  });

  it('attaches the provider name to every candidate it returns', async () => {
    const registry = new TonightRegistry();
    registry.register(
      providerReturning('City Events', [
        { title: 'Gig', kind: 'Music', place: 'Hall', startsAtISO: '2027-01-10T20:00:00', sourceUrl: 'https://x.example.test/gig' },
      ]),
    );
    const out = await registry.collectTonight('Bangkok', '2027-01-10');
    expect(out).toHaveLength(1);
    expect(out[0].sourceName).toBe('City Events');
  });

  it('treats a throwing provider as silence, not an error', async () => {
    const registry = new TonightRegistry();
    registry.register({
      name: 'Broken Source',
      fetchTonight: async () => {
        throw new Error('offline');
      },
    });
    await expect(registry.collectTonight('Bangkok', '2027-01-10')).resolves.toEqual([]);
  });

  it('drops candidates with no source URL: unattributed candidates never appear', async () => {
    const registry = new TonightRegistry();
    registry.register(
      providerReturning('Sloppy Source', [
        { title: 'Mystery Event', kind: 'Music', place: 'Hall', startsAtISO: '2027-01-10T20:00:00', sourceUrl: '' },
      ]),
    );
    await expect(registry.collectTonight('Bangkok', '2027-01-10')).resolves.toEqual([]);
  });

  it('drops candidates whose source URL is not an http or https URL', async () => {
    const registry = new TonightRegistry();
    const bad = (title: string, sourceUrl: string): TonightCandidate => ({
      title,
      kind: 'Music',
      place: 'Hall',
      startsAtISO: '2027-01-10T20:00:00',
      sourceUrl,
    });
    registry.register(
      providerReturning('Hostile Source', [
        bad('Script', 'javascript:alert(1)'),
        bad('Data', 'data:text/html,<p>hi</p>'),
        bad('Ftp', 'ftp://listings.example.test/gig'),
        bad('Relative', '/listings/gig'),
        bad('Garbage', 'not a url'),
        bad('Good', 'http://listings.example.test/gig'),
      ]),
    );
    const out = await registry.collectTonight('Bangkok', '2027-01-10');
    expect(out.map((c) => c.title)).toEqual(['Good']);
  });

  it('stops asking later providers when the pause lands mid collection', async () => {
    const registry = new TonightRegistry();
    let secondAsked = false;
    registry.register({
      name: 'First Source',
      fetchTonight: async () => {
        // The shell applies the pause on render, which can land while
        // a collection is in flight.
        registry.setPaused(true);
        return [
          { title: 'Gig', kind: 'Music', place: 'Hall', startsAtISO: '2027-01-10T20:00:00', sourceUrl: 'https://x.example.test/gig' },
        ];
      },
    });
    registry.register({
      name: 'Second Source',
      fetchTonight: async () => {
        secondAsked = true;
        return [];
      },
    });
    const out = await registry.collectTonight('Bangkok', '2027-01-10');
    expect(secondAsked).toBe(false);
    expect(out.map((c) => c.title)).toEqual(['Gig']);
  });
});

describe('tonight card rendering', () => {
  function flush(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }

  it('renders nothing with the shipped empty registry', async () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const handle = mountTonightCard(container as unknown as HTMLElement, {
      place: 'Bangkok',
      dateISO: '2027-01-10',
      days: [DAY],
      items: [],
    });
    await flush();
    expect(container.children).toEqual([]);
    handle.update({ place: 'Bangkok', dateISO: '2027-01-10', days: [DAY], items: [] });
    handle.destroy();
    expect(container.children).toEqual([]);
  });

  it('renders nothing when the only provider returns no candidates', async () => {
    installFakeDocument();
    const registry = new TonightRegistry();
    registry.register(providerReturning('Empty Source', []));
    const container = new FakeElement('div');
    mountTonightCard(container as unknown as HTMLElement, {
      place: 'Bangkok',
      dateISO: '2027-01-10',
      days: [DAY],
      items: [],
      registry,
    });
    await flush();
    expect(container.children).toEqual([]);
  });

  it('renders nothing when every candidate is already on the itinerary', async () => {
    installFakeDocument();
    const registry = new TonightRegistry();
    registry.register(
      providerReturning('City Events', [
        { title: 'Rooftop Cinema', kind: 'Film', place: 'Hilltop Arena', startsAtISO: '2027-01-10T20:00:00', sourceUrl: 'https://x.example.test/cinema' },
      ]),
    );
    const container = new FakeElement('div');
    mountTonightCard(container as unknown as HTMLElement, {
      place: 'Bangkok',
      dateISO: '2027-01-10',
      days: [DAY],
      items: [makeItem({ title: 'Rooftop Cinema' })],
      registry,
    });
    await flush();
    expect(container.children).toEqual([]);
  });

  it('renders survivors labelled with their live source, never as app picks', async () => {
    installFakeDocument();
    const registry = new TonightRegistry();
    registry.register(
      providerReturning('City Events', [
        { title: 'Rooftop Cinema', kind: 'Film', place: 'Hilltop Arena', startsAtISO: '2027-01-10T20:00:00', sourceUrl: 'https://x.example.test/cinema' },
      ]),
    );
    const container = new FakeElement('div');
    const handle = mountTonightCard(container as unknown as HTMLElement, {
      place: 'Bangkok',
      dateISO: '2027-01-10',
      days: [DAY],
      items: [],
      registry,
    });
    await flush();
    expect(container.children).toHaveLength(1);
    const text = container.textContent;
    expect(text).toContain('Tonight near you');
    expect(text).toContain('Rooftop Cinema');
    expect(text).toContain('From City Events');
    handle.destroy();
    expect(container.children).toEqual([]);
  });

  it('renders no link for a candidate whose URL is not a web URL, however it arrived', async () => {
    installFakeDocument();
    // A registry whose collection hands the card a candidate the seam
    // would have rejected: the sink re checks before setting an href,
    // so a javascript: URL never reaches an anchor.
    class LooseRegistry extends TonightRegistry {
      override async collectTonight(): Promise<TonightSourcedCandidate[]> {
        return [
          candidate({ title: 'Trap Night', sourceUrl: 'javascript:alert(1)' }),
          candidate({ title: 'Rooftop Cinema' }),
        ];
      }
    }
    const registry = new LooseRegistry();
    registry.register(providerReturning('City Events', []));
    const container = new FakeElement('div');
    const handle = mountTonightCard(container as unknown as HTMLElement, {
      place: 'Bangkok',
      dateISO: '2027-01-10',
      days: [DAY],
      items: [],
      registry,
    });
    await flush();
    const hrefs: string[] = [];
    const walk = (el: FakeElement): void => {
      if (el.tagName === 'A') hrefs.push(el.getAttribute('href') ?? '');
      for (const child of el.children) walk(child);
    };
    walk(container);
    expect(container.textContent).toContain('Trap Night');
    expect(hrefs).toEqual(['https://listings.example.test/rooftop-cinema']);
    handle.destroy();
  });
});

describe('filterTonight containment substance bar', () => {
  it('keeps a short titled candidate that an unrelated longer item merely contains', () => {
    const items = [makeItem({ title: 'Jazz history museum walking tour' })];
    const out = filterTonight([candidate({ title: 'Jazz', place: 'Elsewhere' })], {
      days: [DAY],
      items,
    });
    expect(out).toHaveLength(1);
  });

  it('still excludes a near duplicate whose shorter title is most of the longer', () => {
    const items = [makeItem({ title: 'Jazz Night at Riverside' })];
    const out = filterTonight(
      [candidate({ title: 'Jazz Night at Riverside Hall', place: 'Elsewhere' })],
      { days: [DAY], items },
    );
    expect(out).toEqual([]);
  });

  it('keeps a candidate whose short place name is merely contained in the planned venue', () => {
    const hotelItem = makeItem({
      kind: 'booking',
      title: 'Hotel check in',
      booking: booking({ address: 'Barcelo Hotel, Seafront' }),
      startMin: 19 * 60,
      endMin: 21 * 60,
    });
    const out = filterTonight(
      [candidate({ title: 'Live Set', place: 'Bar', startsAtISO: '2027-01-10T20:00:00' })],
      { days: [DAY], items: [hotelItem] },
    );
    expect(out).toHaveLength(1);
  });
});
