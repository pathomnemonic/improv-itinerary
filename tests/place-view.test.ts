import { describe, expect, it, vi } from 'vitest';
import type { BookingDetails, Item } from '../src/core/types';
import { mount as mountExpansion } from '../src/ui/expansion';
import { PLACE_VIEW_STRINGS, buildPlaceViewData, mount } from '../src/ui/place-view';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Place view (UI-SPEC.md, "Expansion: tap any block"): tapping an
// address opens an in app place view, not a maps link out. The view
// carries a photo, the catalog gloss and popularity where the place
// matches the catalog, the address, and a Directions action.
//
// Honest data rule, pinned here: the app has no Google Places API,
// so the view must never fabricate ratings, hours, or review text.
// The popularity signal is labeled as popularity. All sample data
// here is fictional except the catalog's own reference entries.

const S = PLACE_VIEW_STRINGS;

function installDom(): void {
  installFakeDocument();
  const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
}

function hrefOf(el: FakeElement | undefined): string | undefined {
  return (el as unknown as { href?: string } | undefined)?.href;
}

function srcOf(el: FakeElement | undefined): string | undefined {
  return (el as unknown as { src?: string } | undefined)?.src;
}

describe('buildPlaceViewData', () => {
  it('carries the catalog gloss and popularity where the place matches the catalog', () => {
    const data = buildPlaceViewData({ name: 'Belém Tower', address: 'Av. Brasília, Lisbon' });
    expect(data.gloss).toContain('stone fortress');
    expect(data.popularity).toBe(5);
  });

  it('falls back to the item gloss and no popularity when the catalog has no match', () => {
    const data = buildPlaceViewData({
      name: 'Fictional Falls viewpoint',
      address: '1 Invented Road',
      gloss: 'A fictional gloss.',
    });
    expect(data.gloss).toBe('A fictional gloss.');
    expect(data.popularity).toBeNull();
  });

  it('has no gloss at all when neither the catalog nor the item carries one', () => {
    const data = buildPlaceViewData({ name: 'Fictional Falls viewpoint', address: '' });
    expect(data.gloss).toBeNull();
    expect(data.popularity).toBeNull();
  });
});

describe('place view rendering', () => {
  it('renders photo, catalog gloss, labeled popularity, address, and Directions', () => {
    installDom();
    const container = new FakeElement('div');
    const data = buildPlaceViewData({
      name: 'Belém Tower',
      address: 'Av. Brasília, Lisbon',
      photoUrl: 'https://photos.example.test/belem.jpg',
      directionsUrl: 'https://maps.example.test/dir/?destination=belem',
    });
    const handle = mount(container as unknown as HTMLElement, { data });
    const img = findAll(container, 'img').find((i) => i.className === 'place-view__photo');
    expect(srcOf(img)).toBe('https://photos.example.test/belem.jpg');
    const gloss = findAll(container, 'p').find((p) => p.className === 'place-view__gloss');
    expect(gloss?.textContent).toContain('stone fortress');
    const dts = findAll(container, 'dt').map((d) => d.textContent);
    const dds = findAll(container, 'dd').map((d) => d.textContent);
    expect(dts).toContain(S.popularity);
    expect(dds).toContain('5 of 5');
    expect(dts).toContain(S.address);
    expect(dds).toContain('Av. Brasília, Lisbon');
    const directions = findAll(container, 'a').find((a) => a.className === 'place-view__directions btn-primary');
    expect(directions?.textContent).toBe(S.directions);
    expect(hrefOf(directions)).toBe('https://maps.example.test/dir/?destination=belem');
    handle.destroy();
  });

  it('never fabricates ratings, hours, or review text', () => {
    installDom();
    const container = new FakeElement('div');
    const data = buildPlaceViewData({
      name: 'Belém Tower',
      address: 'Av. Brasília, Lisbon',
      photoUrl: 'https://photos.example.test/belem.jpg',
      directionsUrl: 'https://maps.example.test/dir',
    });
    const handle = mount(container as unknown as HTMLElement, { data });
    const text = container.textContent.toLowerCase();
    // Semantics, not string absence: the popularity signal carries
    // an explicit not a rating disclaimer, and no row is labeled as
    // a rating, an hours entry, or a review.
    const note = findAll(container, 'p').find((p) => p.className === 'place-view__popularity-note');
    expect(note?.textContent).toBe(S.popularityNote);
    expect(note?.textContent).toContain('not a rating');
    const labels = findAll(container, 'dt').map((d) => d.textContent);
    expect(labels).toContain(S.popularity);
    expect(labels).not.toContain('Rating');
    expect(labels).not.toContain('Hours');
    expect(labels).not.toContain('Reviews');
    expect(text).not.toContain('★');
    expect(text).toContain('popularity');
    handle.destroy();
  });

  it('renders no photo, gloss, or popularity rows for an unmatched place without them', () => {
    installDom();
    const container = new FakeElement('div');
    const data = buildPlaceViewData({
      name: 'Fictional Falls viewpoint',
      address: '1 Invented Road',
      directionsUrl: 'https://maps.example.test/dir',
    });
    const handle = mount(container as unknown as HTMLElement, { data });
    expect(findAll(container, 'img')).toHaveLength(0);
    expect(findAll(container, 'p').some((p) => p.className === 'place-view__gloss')).toBe(false);
    const dts = findAll(container, 'dt').map((d) => d.textContent);
    expect(dts).toEqual([S.address]);
    handle.destroy();
  });

  it('updates and destroys cleanly', () => {
    installDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      data: buildPlaceViewData({ name: 'Fictional Falls viewpoint', address: '1 Invented Road' }),
    });
    handle.update({
      data: buildPlaceViewData({ name: 'Belém Tower', address: 'Av. Brasília, Lisbon' }),
    });
    expect(container.textContent).toContain('Belém Tower');
    handle.destroy();
    expect(container.children).toHaveLength(0);
  });
});

describe('expansion address wiring', () => {
  let seq = 0;
  function makeItem(overrides: Partial<Item> = {}): Item {
    seq += 1;
    return {
      id: 'item_' + seq,
      tripId: 'trip_1',
      dayId: 'day_1',
      kind: 'booking',
      title: 'Fictional Hotel',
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
      createdAtISO: '2027-03-01T00:00:00Z',
      ...overrides,
    };
  }

  function makeBooking(overrides: Partial<BookingDetails> = {}): BookingDetails {
    return { subtype: 'hotel', provider: '', reference: '', address: '', cutoffs: [], ...overrides };
  }

  it('an address row is a place button that hands the item to the host', () => {
    installDom();
    const container = new FakeElement('div');
    const item = makeItem({ booking: makeBooking({ address: '9 Invented Lane' }) });
    const onOpenPlace = vi.fn();
    const handle = mountExpansion(container as unknown as HTMLElement, {
      item,
      mapsUrl: () => 'https://maps.example.test/?q=hotel',
      onOpenPlace,
    });
    const button = findAll(container, 'button').find((b) => b.dataset.action === 'place');
    expect(button?.textContent).toBe('9 Invented Lane');
    // No maps anchor: the link out is not the primary path anymore.
    expect(findAll(container, 'a').some((a) => a.className === 'expansion__address')).toBe(false);
    button?.dispatch('click', {});
    expect(onOpenPlace).toHaveBeenCalledWith(item);
    handle.destroy();
  });

  it('without a place handler the address keeps its maps link, as before', () => {
    installDom();
    const container = new FakeElement('div');
    const item = makeItem({ booking: makeBooking({ address: '9 Invented Lane' }) });
    const handle = mountExpansion(container as unknown as HTMLElement, {
      item,
      mapsUrl: () => 'https://maps.example.test/?q=hotel',
    });
    const link = findAll(container, 'a').find((a) => a.className === 'expansion__address');
    expect(hrefOf(link)).toBe('https://maps.example.test/?q=hotel');
    handle.destroy();
  });
});
