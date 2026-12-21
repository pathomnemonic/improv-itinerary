# B8. Trip book pages as the trip happens (build half)

The look and the page furniture are mine; this is the build half for the fleet. All data is derived; no new stored field, no change to `src/core/types.ts`.

## What it is
Each finished day becomes a page of a living trip book: the route, up to four photos, the weather line, the traveler's one line. The page exists the moment the day is finished and is redrawn if the day changes.

## Build
- `src/core/trip-book.ts`: extend `BookPage` (a derived type in that module, not a stored model) with `route: {lat: number; lon: number}[]` (stop coordinates in day order, from the items' places), `photos: {id: string; takenAtISO: string | null}[]` (at most 4), `weatherLine: string | null`, `oneLine: string | null`. Add `pageForDay(trip, day, items, ctx): BookPage` that `buildTripBook` calls per day, so a single page can be built alone.
- Photos: read the existing photo records (`src/services/photos.ts`, `media-library.ts`). Choose up to 4: those attached to that day's items first, then by earliest taken time. Do not add a "chosen" flag; a traveler pick is a later model change that I will make.
- Weather: reuse the last good forecast (`services/forecast-last-good.ts`) for a past day; if none, `null` and the page omits the line. Never fetch for a past day.
- One line: the existing day recap text if present (`core/day-wrap.ts`, the recap draft); otherwise `null`. Do not generate prose.
- A day is finished by the same rule as `isDayFinished` used on Today.
- `src/ui/trip-book-pages.ts` (new): `renderBookPage(page): HTMLElement`, built with `createElement` and `textContent` (names come from imports). Structure and class names are in the table below; I write the styles in `src/style.css` under `.book-page*` so you do not touch that file.

| Element | Class |
|---|---|
| page | `book-page` |
| route drawing | `book-page__route` (an SVG polyline, you compute the points normalised to a 0 to 100 box) |
| photos | `book-page__photos` (up to 4 `img`, object URLs from the vault or library, revoked on cleanup) |
| weather and one line | `book-page__line` |
| stops list | `book-page__stops` |

## Must not
Send a photo or a coordinate anywhere. Include private notes unless `includePrivateNotes` is set (existing rule). Render coordinates as text.

## Proof
Unit tests in `tests/trip-book-pages.test.ts`: finished vs unfinished day, no photos, five photos capped at four, no coordinates, missing forecast, private notes excluded. jsdom test that the page renders with `textContent` only (a title containing `<b>` shows as text). Route smoke clean on `/trip/:id/book` at phone, tablet and desktop. I judge the look in the browser before it lands.
