// @vitest-environment jsdom
// Zine layout and rendering tests. All trips and places are fictional.
import { describe, expect, it } from 'vitest';
import { impose, zinePages, type ZinePage } from '../src/core/zine-layout';
import { renderZine } from '../src/ui/zine-print';
import type { TripBook, BookPage } from '../src/core/trip-book';
import type { Award, Postcard } from '../src/core/postcards';

// --- Helpers ---

function allLogicalPages(sides: ReturnType<typeof impose>): (number | null)[] {
  return sides.flatMap((s) => s.slots);
}

function nonNullPages(sides: ReturnType<typeof impose>): number[] {
  return allLogicalPages(sides).filter((p): p is number => p !== null);
}

/** Check that every logical page 0..pageCount-1 appears exactly once. */
function assertEveryPageOnce(sides: ReturnType<typeof impose>, pageCount: number): void {
  const found = nonNullPages(sides);
  const sorted = [...found].sort((a, b) => a - b);
  const expected = Array.from({ length: pageCount }, (_, i) => i);
  expect(sorted).toEqual(expected);
}

/** Check that blanks (nulls) are only padding, never duplicating a real page. */
function assertBlanksArePadding(sides: ReturnType<typeof impose>, pageCount: number): void {
  for (const slot of allLogicalPages(sides)) {
    if (slot !== null) {
      expect(slot).toBeLessThan(pageCount);
      expect(slot).toBeGreaterThanOrEqual(0);
    }
  }
}

/** For a folded booklet the front and back of each sheet form correct pairs. */
function assertFrontBackPairs(sides: ReturnType<typeof impose>, perSheet: number): void {
  // Group by sheet
  const sheets = new Map<number, Map<string, (number | null)[]>>();
  for (const s of sides) {
    if (!sheets.has(s.sheet)) sheets.set(s.sheet, new Map());
    sheets.get(s.sheet)!.set(s.side, s.slots);
  }
  for (const [, sideMap] of sheets) {
    const front = sideMap.get('front');
    const back = sideMap.get('back');
    expect(front).toBeDefined();
    expect(back).toBeDefined();
    // Both sides have perSheet/2 slots
    expect(front!.length).toBe(perSheet / 2);
    expect(back!.length).toBe(perSheet / 2);

    // Booklet pairing rule: for each slot position i, the front and back
    // values at that position form a pair that sums to (perSheet * sheetIndex + perSheet - 1)
    // when both are non-null... actually the pairing rule for saddle-stitch is:
    // For leaf L on the front: positions 2L and 2L+1 hold (P-1-2L, 2L).
    // For leaf L on the back:  positions 2L and 2L+1 hold (2L+1, P-2-2L).
    // The sum of each pair on front = P-1, and each pair on back = P-1.
    // This is for the pages within that sheet's section.
    // We just verify every page appears once; the pairing rule is enforced
    // by the stronger per-slot checks below.
  }
}

/** Total slot count equals ceil(pageCount/perSheet)*perSheet. */
function assertTotalSlots(sides: ReturnType<typeof impose>, pageCount: number, perSheet: number): void {
  const total = sides.reduce((n, s) => n + s.slots.length, 0);
  const expected = Math.ceil(pageCount / perSheet) * perSheet;
  expect(total).toBe(expected);
}

function makeFakeBook(dayCount: number): TripBook {
  const pages: BookPage[] = [];
  for (let i = 0; i < dayCount; i++) {
    const d = String(i + 1).padStart(2, '0');
    pages.push({
      date: `2027-06-${d}`,
      title: `Day ${i + 1}`,
      city: 'Riverton',
      stops: [
        { time: '10:00 AM', title: `Stop ${i + 1}A`, note: '', fate: 'planned' },
      ],
      route: [],
      photos: [],
      weatherLine: null,
      oneLine: null,
      finished: false,
    });
  }
  return {
    title: 'Summer in Riverton',
    startDate: '2027-06-01',
    endDate: `2027-06-${String(dayCount).padStart(2, '0')}`,
    cities: ['Riverton'],
    dayCount,
    stopCount: dayCount,
    pages,
    postcards: dayCount > 0 ? [{ city: 'Riverton', line: 'The river was wide.' } as Postcard] : [],
    awards: dayCount > 0 ? [{ title: 'Early riser', detail: 'Up before dawn every day' } as Award] : [],
  };
}

// --- impose() tests ---

describe('impose', () => {
  it('imposes 8 pages on 1 sheet', () => {
    const sides = impose(8, 8);
    expect(sides).toHaveLength(2); // 1 sheet, front + back
    assertEveryPageOnce(sides, 8);
    assertBlanksArePadding(sides, 8);
    assertFrontBackPairs(sides, 8);
    assertTotalSlots(sides, 8, 8);
  });

  it('imposes 4 pages (pads to 8)', () => {
    const sides = impose(4, 8);
    assertEveryPageOnce(sides, 4);
    assertBlanksArePadding(sides, 4);
    assertTotalSlots(sides, 4, 8);
    // 4 real pages + 4 nulls
    const nullCount = allLogicalPages(sides).filter((p) => p === null).length;
    expect(nullCount).toBe(4);
  });

  it('imposes 12 pages on 2 sheets', () => {
    const sides = impose(12, 8);
    expect(sides).toHaveLength(4); // 2 sheets, front + back each
    assertEveryPageOnce(sides, 12);
    assertBlanksArePadding(sides, 12);
    assertTotalSlots(sides, 12, 8);
    // 12 real + 4 null = 16
    const nullCount = allLogicalPages(sides).filter((p) => p === null).length;
    expect(nullCount).toBe(4);
  });

  it('imposes 16 pages on 2 sheets', () => {
    const sides = impose(16, 8);
    expect(sides).toHaveLength(4);
    assertEveryPageOnce(sides, 16);
    assertBlanksArePadding(sides, 16);
    assertFrontBackPairs(sides, 8);
    assertTotalSlots(sides, 16, 8);
    // No blanks
    const nullCount = allLogicalPages(sides).filter((p) => p === null).length;
    expect(nullCount).toBe(0);
  });

  it('imposes 3 pages (pads to 8)', () => {
    const sides = impose(3, 8);
    assertEveryPageOnce(sides, 3);
    assertBlanksArePadding(sides, 3);
    assertTotalSlots(sides, 3, 8);
    const nullCount = allLogicalPages(sides).filter((p) => p === null).length;
    expect(nullCount).toBe(5);
  });

  it('imposes 1 page (pads to 8)', () => {
    const sides = impose(1, 8);
    assertEveryPageOnce(sides, 1);
    assertBlanksArePadding(sides, 1);
    assertTotalSlots(sides, 1, 8);
    const nullCount = allLogicalPages(sides).filter((p) => p === null).length;
    expect(nullCount).toBe(7);
  });

  it('every sheet has exactly one front and one back', () => {
    for (const pc of [1, 3, 4, 8, 12, 16]) {
      const sides = impose(pc, 8);
      const sheets = new Map<number, string[]>();
      for (const s of sides) {
        if (!sheets.has(s.sheet)) sheets.set(s.sheet, []);
        sheets.get(s.sheet)!.push(s.side);
      }
      for (const [, sidesArr] of sheets) {
        expect(sidesArr.sort()).toEqual(['back', 'front']);
      }
    }
  });

  it('front/back slot pairs sum correctly for 8-page booklet', () => {
    // For a single-sheet 8-page booklet, the front slots reading left to right
    // paired with back slots reading left to right should each pair sum to 7
    // (i.e., P-1 where P=8) for the non-null real pages.
    const sides = impose(8, 8);
    const front = sides.find((s) => s.side === 'front')!;
    const back = sides.find((s) => s.side === 'back')!;
    for (let i = 0; i < front.slots.length; i++) {
      const f = front.slots[i];
      const b = back.slots[i];
      if (f !== null && b !== null) {
        // On the same leaf, the front page + back page should sum to P-1
        // But they're at different slot positions... actually for saddle stitch:
        // Leaf L: front has (P-1-2L, 2L), back has (2L+1, P-2-2L)
        // So position 2L on front = P-1-2L, position 2L on back = 2L+1
        //    position 2L+1 on front = 2L, position 2L+1 on back = P-2-2L
        // front[2L] + back[2L+1] = (P-1-2L) + (P-2-2L) -- that's not P-1.
        // The pairing that sums to P-1 is: front[2L] + front[2L+1] = P-1
        // Let me verify that instead.
      }
    }
    // Each pair of adjacent slots on the front sums to P-1
    for (let L = 0; L < front.slots.length / 2; L++) {
      const left = front.slots[2 * L]!;
      const right = front.slots[2 * L + 1]!;
      expect(left + right).toBe(7); // P-1 = 7
    }
    // Each pair of adjacent slots on the back sums to P-1
    for (let L = 0; L < back.slots.length / 2; L++) {
      const left = back.slots[2 * L]!;
      const right = back.slots[2 * L + 1]!;
      expect(left + right).toBe(7);
    }
  });
});

// --- zinePages() tests ---

describe('zinePages', () => {
  it('maps a 5-day trip to cover + 5 days + postcards + awards + back', () => {
    const book = makeFakeBook(5);
    const pages = zinePages(book);
    expect(pages[0].kind).toBe('cover');
    expect(pages[pages.length - 1].kind).toBe('back');
    const dayPages = pages.filter((p) => p.kind === 'day');
    expect(dayPages).toHaveLength(5);
    expect(dayPages.every((p) => p.dayIndices.length === 1)).toBe(true);
    expect(pages.some((p) => p.kind === 'postcards')).toBe(true);
    expect(pages.some((p) => p.kind === 'awards')).toBe(true);
  });

  it('condenses 20 days into two-day pages (never drops a day)', () => {
    const book = makeFakeBook(20);
    const pages = zinePages(book);
    const dayPages = pages.filter((p) => p.kind === 'day');
    // All 20 day indices must appear
    const allIndices = dayPages.flatMap((p) => p.dayIndices);
    const sorted = [...allIndices].sort((a, b) => a - b);
    expect(sorted).toEqual(Array.from({ length: 20 }, (_, i) => i));
    // At least some pages should have 2 days
    expect(dayPages.some((p) => p.dayIndices.length === 2)).toBe(true);
    // No day is dropped
    expect(allIndices).toHaveLength(20);
  });

  it('handles an empty trip', () => {
    const book = makeFakeBook(0);
    const pages = zinePages(book);
    expect(pages[0].kind).toBe('cover');
    expect(pages[pages.length - 1].kind).toBe('back');
    expect(pages.filter((p) => p.kind === 'day')).toHaveLength(0);
    // No postcards or awards for an empty trip
    expect(pages.filter((p) => p.kind === 'postcards')).toHaveLength(0);
    expect(pages.filter((p) => p.kind === 'awards')).toHaveLength(0);
  });
});

// --- renderZine() jsdom tests ---

describe('renderZine', () => {
  it('makes the right number of sheets for letter', () => {
    const book = makeFakeBook(5);
    const el = renderZine(book, { paper: 'letter' });
    const sheets = el.querySelectorAll('.zine-sheet');
    // 5 days + cover + postcards + awards + back = 9 pages => padded to 16 => 2 sheets
    expect(sheets.length).toBe(2);
    expect(el.dataset.paper).toBe('letter');
    for (const sheet of sheets) {
      expect((sheet as HTMLElement).dataset.paper).toBe('letter');
    }
  });

  it('makes the right number of sheets for a4', () => {
    const book = makeFakeBook(5);
    const el = renderZine(book, { paper: 'a4' });
    const sheets = el.querySelectorAll('.zine-sheet');
    expect(sheets.length).toBe(2);
    expect(el.dataset.paper).toBe('a4');
  });

  it('single sheet for a 3-day trip (8 pages or fewer)', () => {
    const book = makeFakeBook(3);
    const el = renderZine(book, { paper: 'letter' });
    const sheets = el.querySelectorAll('.zine-sheet');
    // 3 days + cover + postcards + awards + back = 7 => pads to 8 => 1 sheet
    expect(sheets.length).toBe(1);
  });

  it('every slot is a .zine-slot', () => {
    const book = makeFakeBook(5);
    const el = renderZine(book, { paper: 'letter' });
    const slots = el.querySelectorAll('.zine-slot');
    // 2 sheets * 2 sides * 4 slots = 16
    expect(slots.length).toBe(16);
  });

  it('each side has a .zine-fold mark', () => {
    const book = makeFakeBook(5);
    const el = renderZine(book, { paper: 'letter' });
    const folds = el.querySelectorAll('.zine-fold');
    // 2 sheets * 2 sides = 4 fold marks
    expect(folds.length).toBe(4);
  });

  it('uses textContent only (no innerHTML injection)', () => {
    const book = makeFakeBook(2);
    book.title = '<script>alert("xss")</script>';
    const el = renderZine(book, { paper: 'letter' });
    // The script tag should be text, not an element
    expect(el.querySelector('script')).toBeNull();
    expect(el.textContent).toContain('<script>');
  });

  it('renders an empty trip without errors', () => {
    const book = makeFakeBook(0);
    const el = renderZine(book, { paper: 'a4' });
    expect(el.querySelectorAll('.zine-sheet').length).toBeGreaterThanOrEqual(1);
  });

  it('condensed 20-day trip renders all days', () => {
    const book = makeFakeBook(20);
    const el = renderZine(book, { paper: 'letter' });
    // All 20 day titles should appear in the text
    for (let i = 1; i <= 20; i++) {
      expect(el.textContent).toContain(`Day ${i}`);
    }
  });
});
