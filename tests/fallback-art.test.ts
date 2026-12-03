import { describe, expect, it } from 'vitest';
import type { Item } from '../src/core/types';
import {
  FALLBACK_ART_TONES,
  buildArt,
  fallbackArtKey,
  fallbackArtTones,
  mount,
  type FallbackArtKey,
} from '../src/ui/expansion';
import { FakeElement, findAll } from './fake-dom';

// The duotone motif system (UI-SPEC.md, "Fallback art"): every motif
// renders in exactly two tones derived from the item's kind accent,
// one motif per title category under a shared shape language, and
// the art appears only where no photo of any kind exists.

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

let seq = 0;

function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Untitled',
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
    visibility: 'shared',
    createdAtISO: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

const CATEGORY_TITLES: readonly (readonly [FallbackArtKey, string])[] = [
  ['sunrise', 'Sunrise at the pass'],
  ['temple', 'Wat Pho at opening'],
  ['market', 'Chatuchak Weekend Market'],
  ['waterfall', 'Kuang Si Waterfall swim'],
  ['train', 'Night train to Hanoi'],
  ['food', 'Cooking class and food tour'],
  ['beach', 'Beach afternoon on the island'],
  ['mountain', 'Mountain hike to the peak'],
  ['circus', 'Circus night at the school'],
  ['massage', 'Massage and spa afternoon'],
  ['generic', 'Quarterly planning review'],
];

function walk(el: FakeElement, visit: (node: FakeElement) => void): void {
  visit(el);
  for (const child of el.children) walk(child, visit);
}

/** Every paint value in the drawing, excluding 'none'. */
function paintsOf(svg: FakeElement): Set<string> {
  const paints = new Set<string>();
  walk(svg, (node) => {
    for (const attr of ['fill', 'stroke', 'stop-color']) {
      const value = node.getAttribute(attr);
      if (value && value !== 'none') paints.add(value);
    }
  });
  return paints;
}

/** A fingerprint of a motif's geometry, for telling motifs apart. */
function geometryOf(svg: FakeElement): string {
  const parts: string[] = [];
  walk(svg, (node) => {
    const d = node.getAttribute('d');
    if (d) parts.push(node.tagName + ':' + d);
    if (node.tagName === 'LINE') {
      parts.push(
        'LINE:' +
          [node.getAttribute('x1'), node.getAttribute('y1'), node.getAttribute('x2'), node.getAttribute('y2')].join(','),
      );
    }
    if (node.tagName === 'CIRCLE' || node.tagName === 'RECT') {
      parts.push(node.tagName + ':' + node.getAttribute('cx') + ',' + node.getAttribute('r'));
    }
  });
  return parts.join('|');
}

function artDivs(container: FakeElement): FakeElement[] {
  const found: FakeElement[] = [];
  walk(container, (node) => {
    if (node.className.split(' ').includes('expansion__art')) found.push(node);
  });
  return found;
}

describe('fallbackArtTones', () => {
  it('derives both tones from the kind accent, one pair per kind', () => {
    expect(fallbackArtTones(makeItem({ kind: 'booking' }))).toEqual(FALLBACK_ART_TONES.booking);
    expect(fallbackArtTones(makeItem({ kind: 'anchor' }))).toEqual(FALLBACK_ART_TONES.anchor);
    expect(fallbackArtTones(makeItem({ kind: 'bench' }))).toEqual(FALLBACK_ART_TONES.bench);
    for (const tones of Object.values(FALLBACK_ART_TONES)) {
      expect(tones.deep).not.toBe(tones.light);
      expect(tones.deep).toMatch(/^#[0-9a-f]{6}$/);
      expect(tones.light).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});

describe('buildArt', () => {
  it('renders every category in exactly the two kind tones', () => {
    installFakeDom();
    for (const kind of ['booking', 'anchor', 'bench'] as const) {
      const tones = FALLBACK_ART_TONES[kind];
      for (const [key, title] of CATEGORY_TITLES) {
        const svg = buildArt(makeItem({ kind, title })) as unknown as FakeElement;
        expect(svg.getAttribute('data-art-key'), title).toBe(key);
        expect(paintsOf(svg), title + ' / ' + kind).toEqual(new Set([tones.deep, tones.light]));
      }
    }
  });

  it('paints the ground with the deep tone and draws the motif in the light tone alone', () => {
    installFakeDom();
    const item = makeItem({ kind: 'booking', title: 'Wat Pho at opening' });
    const svg = buildArt(item) as unknown as FakeElement;
    const tones = fallbackArtTones(item);
    const ground = svg.children.find((c) => c.tagName === 'RECT');
    expect(ground?.getAttribute('fill')).toBe(tones.deep);
    const motif = svg.children.find((c) => c.tagName === 'G');
    expect(motif).toBeDefined();
    walk(motif as FakeElement, (node) => {
      const fill = node.getAttribute('fill');
      const stroke = node.getAttribute('stroke');
      if (fill && fill !== 'none') expect(fill).toBe(tones.light);
      if (stroke && stroke !== 'none') expect(stroke).toBe(tones.light);
    });
  });

  it('uses no gradients, no opacity, and no text, so it never reads as a photograph', () => {
    installFakeDom();
    for (const [, title] of CATEGORY_TITLES) {
      const svg = buildArt(makeItem({ title })) as unknown as FakeElement;
      walk(svg, (node) => {
        expect(node.tagName).not.toBe('LINEARGRADIENT');
        expect(node.tagName).not.toBe('TEXT');
        expect(node.getAttribute('opacity')).toBeNull();
      });
      expect(svg.textContent).toBe('');
    }
  });

  it('draws a distinct motif per category under one stroke language', () => {
    installFakeDom();
    const geometries = new Set<string>();
    for (const [key, title] of CATEGORY_TITLES) {
      const svg = buildArt(makeItem({ title })) as unknown as FakeElement;
      geometries.add(geometryOf(svg));
      const motif = svg.children.find((c) => c.tagName === 'G');
      expect(motif?.getAttribute('stroke-width'), key).toBe('1.9');
      expect(motif?.getAttribute('stroke-linecap'), key).toBe('round');
      expect(motif?.getAttribute('stroke-linejoin'), key).toBe('round');
    }
    expect(geometries.size).toBe(CATEGORY_TITLES.length);
  });

  it('matches the motif to the same key fallbackArtKey picks', () => {
    installFakeDom();
    for (const [, title] of CATEGORY_TITLES) {
      const item = makeItem({ title });
      const svg = buildArt(item) as unknown as FakeElement;
      expect(svg.getAttribute('data-art-key')).toBe(fallbackArtKey(item));
    }
  });
});

describe('fallback art in the expansion card', () => {
  it('renders the duotone art when the item has no photo of any kind', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: makeItem({ title: 'Night train to Hanoi' }),
    });
    const art = artDivs(container);
    expect(art).toHaveLength(1);
    const svg = findAll(art[0], 'svg')[0];
    expect(svg.getAttribute('data-art-key')).toBe('train');
    expect(findAll(container, 'img')).toHaveLength(0);
    handle.destroy();
  });

  it('renders no art when a place photo is present', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: makeItem({ title: 'Night train to Hanoi' }),
      photoUrl: 'https://example.test/place.jpg',
    });
    expect(artDivs(container)).toHaveLength(0);
    expect(findAll(container, 'svg')).toHaveLength(0);
    const images = findAll(container, 'img');
    expect(images).toHaveLength(1);
    expect(images[0].className).toBe('expansion__photo');
    handle.destroy();
  });

  it('renders no art when the traveler has attached their own photos', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: makeItem({ title: 'Night train to Hanoi' }),
      ownPhotos: [{ id: 'photo_1', url: 'blob:own-1', name: 'mine.jpg' }],
    });
    expect(artDivs(container)).toHaveLength(0);
    expect(findAll(container, 'img').map((i) => i.src)).toEqual(['blob:own-1']);
    handle.destroy();
  });

  it('on place photo error with own photos set, removes the broken img and adds no art', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: makeItem({ title: 'Night train to Hanoi' }),
      photoUrl: 'https://example.test/place.jpg',
      ownPhotos: [{ id: 'photo_1', url: 'blob:own-1', name: 'mine.jpg' }],
    });
    const placeImg = findAll(container, 'img').find((i) => i.className === 'expansion__photo');
    expect(placeImg).toBeDefined();
    placeImg!.dispatch('error', {});
    expect(artDivs(container)).toHaveLength(0);
    expect(findAll(container, 'img').map((i) => i.src)).toEqual(['blob:own-1']);
    handle.destroy();
  });

  it('keeps the traveler photos ahead of the place photo, with no art anywhere', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: makeItem({ title: 'Night train to Hanoi' }),
      photoUrl: 'https://example.test/place.jpg',
      ownPhotos: [{ id: 'photo_1', url: 'blob:own-1', name: 'mine.jpg' }],
    });
    expect(artDivs(container)).toHaveLength(0);
    expect(findAll(container, 'img').map((i) => i.src)).toEqual([
      'blob:own-1',
      'https://example.test/place.jpg',
    ]);
    handle.destroy();
  });
});
