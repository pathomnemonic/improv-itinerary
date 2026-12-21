// Zine layout: booklet imposition and logical page mapping for the printable trip zine.
// Pure module, no DOM, no network. The imposition follows standard booklet folding:
// one sheet folded once yields 4 panels per side (8 pages per sheet). Pages are
// ordered so that when printed duplex and folded, the logical page numbers read
// in sequence.

import type { TripBook } from './trip-book';

/** A logical page in the zine. */
export interface ZinePage {
  kind: 'cover' | 'day' | 'postcards' | 'awards' | 'back';
  /** Index into TripBook.pages for day pages (may hold two indices when condensed). */
  dayIndices: number[];
  label: string;
}

/** One side of one physical sheet, with the logical page numbers that sit in each slot. */
export interface ImposedSide {
  sheet: number;
  side: 'front' | 'back';
  /** Logical page numbers (0-based) in slot order, left to right. null = blank filler. */
  slots: (number | null)[];
}

/**
 * Standard booklet imposition for a folded booklet.
 *
 * pageCount is padded up to a multiple of perSheet with null blanks.
 * A section of P pages has P/4 leaves. Leaf L (0 based, 0 = outermost):
 *   front slots: P - 1 - 2L, then 2L
 *   back slots:  2L + 1, then P - 2 - 2L
 * Each leaf's two front pages sum to P - 1, and so do its two back pages.
 * For P = 8: front [7, 0, 5, 2], back [1, 6, 3, 4].
 * Sheets beyond the first carry the next perSheet pages (base offset).
 */
export function impose(pageCount: number, perSheet = 8): ImposedSide[] {
  if (perSheet < 4 || perSheet % 4 !== 0) {
    throw new Error('perSheet must be a positive multiple of 4');
  }

  // Pad to a multiple of perSheet
  const total = Math.ceil(pageCount / perSheet) * perSheet;
  const sheetCount = total / perSheet;
  const result: ImposedSide[] = [];

  for (let s = 0; s < sheetCount; s++) {
    const base = s * perSheet;
    const P = perSheet;
    const leaves = P / 4;
    const fSlots: (number | null)[] = [];
    const bSlots: (number | null)[] = [];

    for (let L = 0; L < leaves; L++) {
      fSlots.push(mapPage(base + P - 1 - 2 * L, pageCount));
      fSlots.push(mapPage(base + 2 * L, pageCount));
      bSlots.push(mapPage(base + 2 * L + 1, pageCount));
      bSlots.push(mapPage(base + P - 2 - 2 * L, pageCount));
    }

    result.push({ sheet: s + 1, side: 'front', slots: fSlots });
    result.push({ sheet: s + 1, side: 'back', slots: bSlots });
  }

  return result;
}
/** Map a 0-based page index to itself if within pageCount, else null (blank filler). */
function mapPage(index: number, pageCount: number): number | null {
  return index < pageCount ? index : null;
}

/**
 * Map a TripBook to logical zine pages: cover, one page per day,
 * postcards, awards, back cover. Condense when needed so everything
 * fits in at most two sheets (16 pages with perSheet = 8).
 */
export function zinePages(book: TripBook, perSheet = 8): ZinePage[] {
  const maxSheets = 2;
  const maxPages = maxSheets * perSheet;
  // Fixed pages: cover (1) + postcards (1 if any) + awards (1 if any) + back cover (1)
  const hasPostcards = book.postcards.length > 0;
  const hasAwards = book.awards.length > 0;
  const fixedCount = 1 + (hasPostcards ? 1 : 0) + (hasAwards ? 1 : 0) + 1;
  const daySlots = maxPages - fixedCount;
  const dayCount = book.pages.length;

  const pages: ZinePage[] = [];

  // Cover
  pages.push({ kind: 'cover', dayIndices: [], label: book.title });

  if (dayCount === 0) {
    // No days: just fixed pages
  } else if (dayCount <= daySlots) {
    // One day per page, fits fine
    for (let i = 0; i < dayCount; i++) {
      pages.push({
        kind: 'day',
        dayIndices: [i],
        label: book.pages[i].title || book.pages[i].date,
      });
    }
  } else {
    // Condense: group two days per page, never drop a day
    for (let i = 0; i < dayCount; i += 2) {
      const indices = [i];
      if (i + 1 < dayCount) indices.push(i + 1);
      const labels = indices.map((idx) => book.pages[idx].title || book.pages[idx].date);
      pages.push({
        kind: 'day',
        dayIndices: indices,
        label: labels.join(' / '),
      });
    }
  }

  // Postcards
  if (hasPostcards) {
    pages.push({ kind: 'postcards', dayIndices: [], label: 'Postcards' });
  }

  // Awards
  if (hasAwards) {
    pages.push({ kind: 'awards', dayIndices: [], label: 'Awards' });
  }

  // Back cover
  pages.push({ kind: 'back', dayIndices: [], label: '' });

  return pages;
}
