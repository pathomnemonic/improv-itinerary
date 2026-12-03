import { describe, expect, it } from 'vitest';
import type { Item } from '../src/core/types';
import { FALLBACK_ART_TONES, mount } from '../src/ui/expansion';
import { mount as mountPlaceView, buildPlaceViewData } from '../src/ui/place-view';
import { FakeElement, findAll } from './fake-dom';

// UI phase 2 capture defect: a detail card's photo area rendered as
// a large empty cream panel, intermittently, for the same card that
// showed its photo in another capture. Root cause: the place photo's
// src was assigned before its error listener was attached, so a fast
// failure (cached error, offline, instant 404) fired error before
// the handler existed and the fallback swap never ran; and while a
// photo was still loading the img painted nothing at all. The fix
// (wirePhotoImage in ui/expansion.ts): fallback dress and handlers
// before src, the already settled check after it, so the panel is
// never a bare blank. These tests pin each state.

function installFakeDom(): void {
  const doc = {
    createElement: (tag: string) => new FakeElement(tag),
    createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
    activeElement: null,
  };
  (globalThis as { document?: unknown }).document = doc;
  const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
}

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item_1',
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Tram 28 ride',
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

function artDivs(root: FakeElement): FakeElement[] {
  return findAll(root, 'div').filter((n) => n.className.split(' ').includes('expansion__art'));
}

function placeImg(root: FakeElement): FakeElement | undefined {
  return findAll(root, 'img').find((i) => i.className === 'expansion__photo');
}

describe('expansion photo fallback states', () => {
  it('while the place photo is loading, the panel carries the fallback dress, never a bare blank', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const item = makeItem();
    const handle = mount(container as unknown as HTMLElement, {
      item,
      photoUrl: 'https://example.test/tram.jpg',
    });
    const img = placeImg(container);
    expect(img).toBeDefined();
    // No load or error event has fired: the photo is still loading,
    // and the img already wears the item's duotone ground (the
    // fallback art's deep tone) as its background.
    expect(img!.dataset.photoState).toBe('loading');
    expect(img!.style.backgroundColor).toBe(FALLBACK_ART_TONES.anchor.deep);
    handle.destroy();
  });

  it('when the place photo loads, the fallback dress comes off', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: makeItem(),
      photoUrl: 'https://example.test/tram.jpg',
    });
    const img = placeImg(container);
    img!.dispatch('load', {});
    expect(img!.dataset.photoState).toBe('loaded');
    expect(img!.style.backgroundColor).toBe('');
    expect(artDivs(container)).toHaveLength(0);
    handle.destroy();
  });

  it('when the place photo fails after mounting, the fallback art swaps in', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: makeItem(),
      photoUrl: 'https://example.test/tram.jpg',
    });
    placeImg(container)!.dispatch('error', {});
    expect(placeImg(container)).toBeUndefined();
    expect(artDivs(container)).toHaveLength(1);
    handle.destroy();
  });

  it('a photo that already failed before the handler could observe an event still lands the fallback', () => {
    installFakeDom();
    // Simulate the race's settled case: every img the card creates
    // reports complete with no pixels, the state a cached or
    // instant failure leaves behind, where no error event will ever
    // fire again. The wiring must catch it synchronously.
    const proto = FakeElement.prototype as unknown as Record<string, unknown>;
    proto.complete = true;
    proto.naturalWidth = 0;
    try {
      const container = new FakeElement('div');
      const handle = mount(container as unknown as HTMLElement, {
        item: makeItem(),
        photoUrl: 'https://example.test/tram.jpg',
      });
      expect(placeImg(container)).toBeUndefined();
      expect(artDivs(container)).toHaveLength(1);
      handle.destroy();
    } finally {
      delete proto.complete;
      delete proto.naturalWidth;
    }
  });

  it('a failed own photo swaps in the fallback art inside its figure', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: makeItem(),
      ownPhotos: [{ id: 'photo_1', url: 'blob:revoked', name: 'mine.jpg' }],
    });
    const img = findAll(container, 'img')[0];
    expect(img).toBeDefined();
    expect(img.dataset.photoState).toBe('loading');
    img.dispatch('error', {});
    expect(findAll(container, 'img')).toHaveLength(0);
    expect(artDivs(container)).toHaveLength(1);
    handle.destroy();
  });
});

describe('place view photo fallback', () => {
  it('a failed place photo becomes a labeled placeholder, never a blank panel', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const data = buildPlaceViewData({
      name: 'Tram 28 ride',
      address: 'Praça Fictícia, Lisbon',
      photoUrl: 'https://example.test/tram.jpg',
    });
    const handle = mountPlaceView(container as unknown as HTMLElement, { data });
    const img = findAll(container, 'img').find((i) => i.className === 'place-view__photo');
    expect(img).toBeDefined();
    img!.dispatch('error', {});
    expect(findAll(container, 'img')).toHaveLength(0);
    const placeholder = findAll(container, 'p').find(
      (p) => p.className === 'place-view__photo-placeholder',
    );
    expect(placeholder?.textContent).toBe('Photo unavailable');
    handle.destroy();
  });
});
