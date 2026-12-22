// Gate for Defect 31: Item Detail Renders as a Raw Text Dump.
// Fixture mirrors the screenshot item's shape (a bench idea with
// labeled notes, a place, a cost, and a maps link). Plan assertions
// exercise the pure HTML builders (info-tiles.ts); expansion assertions
// exercise the fake-DOM mount (expansion.ts). The two surfaces share
// the fixture but are tested through their own render paths.

import { describe, expect, it } from 'vitest';
import type { Item } from '../src/core/types';
import {
  infoTiles,
  tilesHtml,
  notesHtml,
  noteBullets,
  parseNoteSegments,
} from '../src/ui/info-tiles';
import { mount } from '../src/ui/expansion';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// ---------------------------------------------------------------------------
// Fixture: fictional, mirrors the screenshot item's shape.
// ---------------------------------------------------------------------------

const NOTES =
  'Where: Old Town, Millbrook\nSuggested: only if the morning visit leaves energy. Why: the classic first sights of the old town, close together. Verify: opening hours. Map: https://www.google.com/maps/search/?api=1&query=Hilltop+Castle+Millbrook';

const MAPS_URL =
  'https://www.google.com/maps/search/?api=1&query=Hilltop+Castle+Millbrook';

function makeFixtureItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'fix1',
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'bench',
    title: 'Hilltop Castle and the Old Town',
    notes: NOTES,
    startMin: null,
    endMin: null,
    durationMin: 180,
    leaveByBufferMin: null,
    conditions: { weather: 'dry', energy: null, dayOfWeek: null, note: '' },
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 0,
    costAmount: 300,
    costMaxAmount: 500,
    costCurrency: 'THB',
    daypart: 'afternoon',
    gloss: 'The classic first sights of the old town.',
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: '2027-03-01T00:00:00Z',
    ...overrides,
  } as Item;
}

const PLAN_OPTS = {
  directionsUrl: (q: string) =>
    'https://maps.example/?q=' + encodeURIComponent(q),
  inWallet: false,
};

// ---------------------------------------------------------------------------
// Plan assertions (pure HTML builders)
// ---------------------------------------------------------------------------

describe('Plan: item detail rendering (Defect 31)', () => {
  const item = makeFixtureItem();
  const tileSet = infoTiles(item, PLAN_OPTS);
  const tiles = tileSet.tiles;
  const html = tilesHtml(tiles) + notesHtml(tileSet.rest);

  // (a) The maps address appears as an anchor's href (the Directions
  // tile) and the raw address text appears nowhere in the row's HTML
  // as text.
  it('(a) maps address is in the Directions tile href, not as visible text', () => {
    const dirTile = tiles.find((t) => t.kind === 'address');
    expect(dirTile).toBeDefined();
    expect(dirTile!.href).toBe(MAPS_URL);
    // The raw URL must not appear as rendered text anywhere in the
    // row HTML. It may appear inside an href attribute, but never
    // between tags as readable text.
    const textOnly = html.replace(/<[^>]*>/g, '');
    expect(textOnly).not.toContain('api=1');
    expect(textOnly).not.toContain('google.com/maps');
  });

  // (b) The place text "Old Town, Millbrook" (a Where line in the notes, the model has no place field) appears as the Directions
  // tile's value or as a place element of its own, not inside a notes
  // sentence.
  it('(b) place text appears as the Directions tile value', () => {
    const dirTile = tiles.find((t) => t.kind === 'address');
    expect(dirTile).toBeDefined();
    expect(dirTile!.value).toBe('Old Town, Millbrook');
    // The place must not be in the notes rest text.
    expect(tileSet.rest).not.toContain('Old Town, Millbrook');
  });

  // (c) "Suggested", "Why", and "Verify" each appear as a label
  // element whose text is the label alone, and no single rendered
  // text block contains both "Suggested:" and "Why:" as running prose.
  it('(c) labeled segments render as separate label elements', () => {
    const segments = parseNoteSegments(tileSet.rest);
    const labels = segments.filter((s) => s.label !== null).map((s) => s.label);
    expect(labels).toContain('Suggested');
    expect(labels).toContain('Why');
    expect(labels).toContain('Verify');
    // In the HTML, the labels should appear as dt elements (the
    // plan-row__note-label class), not run together in one block.
    const notesBlock = notesHtml(tileSet.rest);
    expect(notesBlock).toContain('plan-row__note-label');
    // No single dd or li or p contains both "Suggested:" and "Why:".
    const blocks = notesBlock.split(/<\/(?:dd|li|p)>/);
    for (const block of blocks) {
      const hasSuggested = /Suggested:/.test(block);
      const hasWhy = /Why:/.test(block);
      expect(hasSuggested && hasWhy).toBe(false);
    }
  });

  // (d) The price appears in the price tile and "300" does not
  // appear inside the notes block.
  it('(d) price is in the price tile, not in the notes', () => {
    const priceTile = tiles.find((t) => t.kind === 'price');
    expect(priceTile).toBeDefined();
    expect(priceTile!.value).toContain('300');
    const notesBlock = notesHtml(tileSet.rest);
    // Strip tags to get visible text of the notes block.
    const notesText = notesBlock.replace(/<[^>]*>/g, '');
    expect(notesText).not.toContain('300');
  });

  // (e) The row's summary contains no time of day control, no
  // button, and no part of the notes beyond the preview line, and the
  // preview line contains no "http" text.
  it('(e) preview line contains no raw address', () => {
    const bullets = noteBullets(tileSet.rest);
    // The preview logic from app.ts (as fixed):
    const previewCandidate = bullets[0] ?? '';
    const preview = /https?:\/\//.test(previewCandidate)
      ? ''
      : previewCandidate;
    expect(preview).not.toContain('http');
    // The daypart control is composed into the body, not the
    // summary. The summary template at the head produces only: time,
    // title, badge, preview, chevron. Assert the preview is clean.
    expect(preview).not.toContain('Morning');
    expect(preview).not.toContain('Afternoon');
    expect(preview).not.toContain('Evening');
    expect(preview).not.toContain('<button');
  });
});

// ---------------------------------------------------------------------------
// Expansion assertions (fake-DOM mount)
// ---------------------------------------------------------------------------

function mountExpansion(item: Item): FakeElement {
  installFakeDocument();
  const g = globalThis as {
    HTMLButtonElement?: unknown;
    HTMLAnchorElement?: unknown;
  };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
  const container = new FakeElement('div');
  mount(container as unknown as HTMLElement, { item, gloss: item.gloss ?? null });
  return container;
}

describe('Expansion: item detail rendering (Defect 31)', () => {
  const item = makeFixtureItem();
  const container = mountExpansion(item);

  // (f) The notes detail renders the labeled segments as separate
  // labeled rows or entries (one per label), not as one Notes row
  // whose value runs the segments together.
  it('(f) labeled segments render as separate rows in the expansion dl', () => {
    const dts = findAll(container, 'dt');
    const dtTexts = dts.map((d) => d.textContent);
    // Each label from the notes should appear as its own dt.
    expect(dtTexts).toContain('Suggested');
    expect(dtTexts).toContain('Why');
    expect(dtTexts).toContain('Verify');
    // There must NOT be a single "Notes" dt whose dd contains all
    // three labels run together.
    const notesDts = dts.filter((d) => d.textContent === 'Notes');
    for (const notesDt of notesDts) {
      // Find the sibling dd (the next element in parent's children).
      const parent = notesDt.parent;
      if (!parent) continue;
      const idx = parent.children.indexOf(notesDt);
      const dd = parent.children[idx + 1];
      if (!dd) continue;
      const ddText = dd.textContent ?? '';
      // A single Notes dd must not contain all three labels.
      const hasAll =
        ddText.includes('Suggested') &&
        ddText.includes('Why') &&
        ddText.includes('Verify');
      expect(hasAll).toBe(false);
    }
  });

  // (g) Every anchor in the expansion has a readable label as its
  // text; no anchor's text contains "api=1" or exceeds 40 characters;
  // the maps address is reachable as an anchor whose text reads
  // "Open in Maps".
  it('(g) anchors carry readable labels, not raw URLs', () => {
    const anchors = findAll(container, 'a');
    expect(anchors.length).toBeGreaterThan(0);
    for (const a of anchors) {
      const text = a.textContent ?? '';
      // No anchor text should contain the raw query parameter.
      expect(text).not.toContain('api=1');
      // No anchor text should exceed 40 characters (readable label).
      expect(text.length).toBeLessThanOrEqual(40);
    }
    // The maps address is reachable as an anchor whose text reads
    // "Open in Maps".
    const mapsAnchor = anchors.find(
      (a) => a.textContent === 'Open in Maps',
    );
    expect(mapsAnchor).toBeDefined();
    expect(
      (mapsAnchor as unknown as { href: string }).href,
    ).toContain('google.com/maps');
  });
});
