# Panel pickup list (Dec 7, 2026)

Work Orion can hand to the panel. Written for readers who may not hold the whole
codebase in their head, so every card is small, names the few files to read, and
says exactly what done looks like. Orion: pick a card, paste the brief below plus
the card, and take the result back as a branch.

## Brief to paste above every card

You are adding one small module to Improv Itinerary, a hash routed vanilla
TypeScript travel app. You do not need to understand the whole app. Stay inside
the files the card names.

Hard rules (each one has caused a real failure before):

- Create new files. Do not edit `src/ui/app.ts` (it is huge and others are
  editing it). If a card needs a mount, write a short "Mount note" at the bottom
  of your final message naming the one import and one call, and stop there.
- Do not edit `src/core/types.ts`. Do not invent fields on `Item`, `Day`, `Trip`
  or any model type. Items have no category, rating or tag field.
- Pure logic goes in `src/core/*.ts` with no DOM and no storage. Anything that
  reads a clock takes the time as a parameter.
- Every module ships with tests in `tests/<name>.test.ts` (vitest). Test the
  concrete cases the card lists, plus one empty input and one hostile input.
- All sample data is fictional. Never write a real person's name, email, phone,
  booking reference or trip. Say "the owner" if you must refer to one.
- User facing words are plain: no jargon, no em dashes, no "leverage", no
  exclamation marks. Say what happened and what to do.
- Bookings never move. Anything that proposes changes must treat
  `kind === 'booking'` as fixed and only flag it.
- Country names must be canonical (see `src/data/gazetteer.ts`, for example
  "Türkiye", "United States"). A test can check this with `canonicalCountry`.
- UI rules if a card touches CSS (`src/style.css`, append only): use the existing
  tokens (`--space-*`, `--type-*`, `--radius-*`), no px values off the grid, no
  dashed borders, no outlined boxes (use a tinted surface), scope list rules
  (`.my-card li`) because a global `li` rule adds padding and dividers, and give
  every tap target at least 44px. A design ratchet test reads the stylesheet and
  will fail if you break these.
- In the test fake DOM (`tests/fake-dom.ts`), `append` rejects plain strings.
  Append elements, not text.
- Storage keys start with `improv-itinerary.`. Device local settings live in
  `src/core/prefs.ts`; do not add a second settings store.

Check your work before handing back (all three must pass):

```bash
npx tsc --noEmit
npx vitest run tests/<your file>
npx vitest run
```

Then run `bash scripts/scan-personal.sh`. It reports a few known fictional
strings (`TESTE5`, `a@b.co`); any new hit is yours to fix. If
`design-audit-out/` shows as modified, run `git checkout design-audit-out`; it is
tracked and must not be committed.

Commit message ends with the two trailer lines the session uses. Do not open a PR.

## A. Pure core modules (best fit for the panel)

Each is one new file, one new test file, no UI.

**A1. Trip phase.** `src/core/trip-phase.ts`
- `tripPhase(trip, nowISO, zoneOffsetMin?) => 'before' | 'during' | 'after'`, plus
  `daysUntilStart` and `dayNumber` (1 based, null outside the trip).
- Read: `src/core/types.ts` (Trip only), `src/core/time.ts`.
- Cases: the day before start is `before`; start day through end day is `during`
  (inclusive); the day after end is `after`; a zone offset that moves "now"
  across midnight; a one day trip; end date before start date returns `during`
  never, and does not throw.
- Out of scope: hiding anything in the UI. That is the owner's decision.

**A2. Things to know ranker.** `src/core/things-to-know.ts`
- Takes the findings the Today screen already produces (heads up findings, meal
  notes, jet lag, budget and passport lines) as plain objects
  `{ id, kind, severity: 'note' | 'warn', text }` and returns at most four,
  ordered: warn before note, then a fixed kind order, then input order, with
  duplicates by `id` removed, plus `hiddenCount` for the rest.
- Read: `src/core/plan-lint.ts` and `src/ui/heads-up.ts` for the finding shape.
- Cases: 0 findings; exactly 4; 7 with mixed severity; duplicate ids; unknown kind
  sorts last; stable for equal items.

**A3. Command parser.** `src/core/command-parse.ts`
- `parseCommand(text, ctx) => Command | null` for typed or spoken lines such as
  "move lunch to 1", "add museum tomorrow at 10", "drop the boat tour", "what is
  next". `Command` is a union: `move`, `add`, `drop`, `ask`. `ctx` carries the
  current day's item titles and today's date so titles can be matched.
- Read: `src/parse/tier1.ts` (existing time and date reading, reuse it, do not
  copy it).
- Rules: never guess a booking target; if two titles match, return
  `{ kind: 'ambiguous', options }`. Nothing here applies a change.
- Cases: 12 hour and 24 hour times, "noon", "tomorrow", a title with a typo
  within one edit, ambiguous title, empty string, a very long string.

**A4. Time scrubber maths.** `src/core/scrub.ts`
- `scrubAt(items, minute) => { current: Item | null, next: Item | null,
  between: { from: Item, to: Item } | null, label: string }` for dragging a finger
  along the day. Label is plain ("At 3:00 PM: Museum", "Between Museum and
  Dinner, free for 40 minutes").
- Read: `src/core/derive.ts` for how day gaps are already computed.
- Cases: before the first stop, after the last, inside a stop, exactly on a
  boundary, overlapping stops, a day with no timed stops.

**A5. Consequence line.** `src/core/consequence.ts`
- `consequenceOf(change, dayItems, prefs?) => string` for `{type:'drop'|'add'|
  'move', ...}`. One sentence built from the existing Energy score
  (`src/core/energy.ts` `dayLoad`) and meal check (`src/core/meal-gaps.ts`):
  "Adds about 20 minutes of walking. The day goes from Steady to Full."
- Rule: say nothing alarming for small changes; return `''` when the level and
  meal findings are unchanged.
- Cases: a drop that lightens the day; an add that crosses into Heavy; a move
  that removes the only lunch gap; a booking move request returns a refusal line.

**A6. Group decision inbox.** `src/core/decision-inbox.ts`
- Takes votes, branches and conflicts (`src/core/votes.ts`,
  `src/core/group-conflicts.ts`) and returns the open decisions in one list:
  `{ id, title, state: 'split' | 'tied' | 'waiting', who: string[] }`.
- Cases: nobody voted yet is `waiting`; unanimous is not listed; a changed vote
  replaces the old one; a branch with one option is not a decision.

**A7. Compass bearing.** `src/core/bearing.ts`
- `bearingDeg(from, to)`, `relativeArrow(bearing, heading)` and
  `distanceWords(m)` (reuse `src/core/navigation.ts` for the words).
- Cases: due north, due east, across the date line, same point, heading
  wrap-around (350 to 10 degrees).

**A8. Clipboard booking sniff.** `src/core/clipboard-sniff.ts`
- `looksLikeBooking(text) => { yes: boolean, kind?: string }` using
  `src/parse/tier1.ts`. It must be conservative: a grocery list or a poem is `no`.
- Cases: 5 real looking fictional confirmations (flight, hotel, restaurant,
  ticket, train), 5 near misses, empty, 10 000 characters.

## B. Content and data (needs sources, flagged as unverified)

Authoring only. Every line must say "about" where a time or number appears, carry
a source line like the existing files, and avoid fares and prices. State plainly
in the final message that nothing was verified.

- **B1.** Grow `src/data/airports.ts` from 28 to about 60 airports. Keep the
  `AirportCard` shape; `tests/airports.test.ts` guards the invariants.
- **B2.** Grow `src/data/money-customs.ts` coverage beyond 30 countries using the
  gazetteer names. Read `tests/content-coverage.test.ts` first.
- **B3.** Grow `src/core/season-note.ts` `NOTES` for more countries and months.
  Only things reliably true in that season, worded "usually".
- **B4.** A "phrase of the day" list: per country, 30 short polite phrases with
  a plain pronunciation, as `src/data/phrase-of-day.ts` plus a pure
  `phraseOfDay(country, dateISO)` that picks one deterministically by date.

## C. Audits (report only, do not change code)

Each produces a markdown report under `docs/audits/` and a list of concrete
findings with file and line. No fixes in the same branch.

- **C1. Label audit round two.** List every user visible string containing
  jargon such as Fixed, bench, Idea, reflow, anchor, branch, payload. Propose a
  plain replacement for each and note which tests pin the old text.
- **C2. Gesture equivalence audit.** For every swipe, drag and long press in
  `src/ui`, name the keyboard and mouse equivalent, or mark "missing".
- **C3. Screen card count.** For Today, Itinerary, Wallet, Explore and Trip at
  phone width in the harness, count top level cards and filled primaries. This
  becomes the baseline for the clutter ratchet (task #103).
- **C4. Contrast at 200 percent text** across five palettes using the axe script
  in `tools/design-audit.mjs` guidance; list anything that fails.

## D. Native and ecosystem specs (docs, for Orion's builds)

Each is a spec in `docs/native/<name>.md`: the data the app already exposes,
the exact payload shape, what the native side must do, and the checks that need
a device. No app code.

- **D1.** Share extension and Android share target into the capture box.
- **D2.** Home and lock screen widget contract (read `src/services/widget-bridge.ts`).
- **D3.** Live Activity payload for the leave by countdown.
- **D4.** Actionable notification actions: Running late, Snooze 10, Done.
- **D5.** App Intents and Assistant shortcuts: "What is next", "Where is my hotel".
- **D6.** Boarding pass wallet export (what must be signed, and by whom).

## E. Server drafts (never applied by the panel)

- **E1.** A migration file tightening `create_share_link` to the same
  `^[0-9a-f]{64}$` check as `get_shared_trip`. Put it in `supabase/migrations/`
  with a header saying DRAFT, NOT APPLIED, plus a test file in `supabase/tests`
  in the existing style. Orion applies it.

## Handing back

Reply with: the branch name, the files you created, the test counts, anything you
could not verify, and the Mount note if the card needed one. Orion lands it;
Claude wires mounts into the app in a separate small commit so `app.ts` has one
editor at a time.

## Known traps (read before starting)

- `tests/` reads `src/style.css` for design rules. A new CSS rule can fail a test
  in a file you never opened. Run the full suite.
- Prefer returning plain objects over classes; the code base is functional.
- Time is minutes after midnight (`startMin`, `endMin`), dates are `YYYY-MM-DD`
  strings. There are no `Date` objects in the model.
- `Item.status` is `'planned' | 'done' | 'dropped'`. Only planned items count.
- The traveler's settings are device local in `getPrefs()`; do not read them in a
  module that should be deterministic unless the card says so.
