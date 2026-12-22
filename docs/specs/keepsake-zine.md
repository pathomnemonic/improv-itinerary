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

## As built (Dec 22)
- `src/core/zine-layout.ts`: `impose(pageCount, perSheet = 8)` and `zinePages(book, perSheet)`; `src/ui/zine-print.ts`: `renderZine(book, { paper })`, mounted on the book page (`ui/app.ts`) with a paper switch (Letter or A4) and a Print button that calls `window.print()`. Print rules are `.zine*` under `@media print` with `@page`; fold marks are `.zine-fold`.
- Behaviour as specced: standard booklet imposition padded to a multiple of eight with blanks only as padding; one page per day, and from more days than fit two sheets two days per page, never dropping a day; cover, postcards page, awards page, back cover; private notes excluded by default; all text by `textContent`; no PDF library (the page tells the reader to choose Save as PDF in the print dialog).
- Proof: `tests/zine-layout.test.ts` (imposition for 1, 3, 4, 8, 12 and 16 pages, front and back pairs, 20 day condensing, empty trip, sheet counts for Letter and A4, `.zine-slot` and `.zine-fold`, textContent only) and `tests/zine-print-ui.test.ts`.
- Viewed as a Chromium PDF preview at both paper sizes when built. Not checked on a real printer or a copy shop's folding; that is an owner check.
