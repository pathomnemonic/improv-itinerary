# Keepsake you can hold: the printable zine

At trip end the trip book lays out as a printable, foldable zine: print at home or at a copy shop. Extends `src/core/trip-book.ts` and the route `/trip/:id/book`; depends on B8 (`pageForDay`) but can start with today's `BookPage`.

## Layout
One sheet, both sides, folded once into a booklet of 8 pages (cover, 6 content pages, back), or two sheets for 16 pages. Letter and A4, chosen from the locale with a visible switch. Page order follows standard booklet imposition.

## Build
- `src/core/zine-layout.ts` (new, pure): `impose(pageCount: number, perSheet = 8): {sheet: number; side: 'front' | 'back'; slots: (number | null)[]}[]` returning which logical page sits in which slot, with `null` for blank filler pages, padded to a multiple of `perSheet`; and `zinePages(book: TripBook): ZinePage[]` mapping the trip book to logical pages: cover, one page per day (days beyond six per sheet carry to the next sheet), postcards page, awards page, back cover. Condense: if there are more days than fit in two sheets, group two days per page (never drop a day).
- `src/ui/zine-print.ts` (new): `renderZine(book, opts: {paper: 'letter' | 'a4'}): HTMLElement` building the sheets with `createElement`; each slot is a `.zine-slot` with the page content from `renderBookPage` (B8) or a simple text page if B8 is not landed.
- Print CSS under `@media print` with `@page { size: letter | A4; margin: 0 }`, fold line marks on the sheet edges (`.zine-fold`), cut marks off by default. I write the rules in `src/style.css` (`.zine*`); you add the structure and class names.
- A Print button on the book page that calls `window.print()`; a "Save as PDF" hint that says to choose it in the print dialog (no PDF library).

## Rules
All text through `textContent`. Private notes excluded by default (existing `includePrivateNotes` rule). No photos beyond what B8 chooses. No network.

## Proof
`tests/zine-layout.test.ts`: imposition for 4, 8, 12, 16, 3 and 1 pages (every logical page appears once, blanks only as padding, front/back pairs correct for a folded booklet); condensing for 20 days; empty trip. jsdom test that `renderZine` makes the right number of sheets for letter and A4. Route smoke clean. I judge a printed preview (Chromium `page.pdf`) at both paper sizes before it lands.
