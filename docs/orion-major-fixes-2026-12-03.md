# Major fixes to hand to other agents

Written Dec 4, 2026 (the filename keeps the date Orion asked for) from a full read of the current `origin/main` (`833ba1a`) and measurements of the rendered app. Each entry is meant to be executable by an agent who has not talked to me: it names files, says what the code does now and how I know, what it should do, why it matters, the steps, and the check that proves it is done.

Read `docs/design-language.md` first. Items 3 to 6 apply it.

## Ground rules for every item

- One item, one or more commits, each commit with a test. Suite green and `npx tsc --noEmit` clean after each. Baseline on `833ba1a` plus this pass: 363 test files, 5,144 tests.
- If `node_modules` is older than `package.json`, run `npm ci` first. On a stale install, 99 test files fail to load with `Cannot find package 'opening_hours'` and similar. That is the environment, not the repo.
- Run `scripts/scan-personal.sh` before any push. Sample and test data are fictional, always. Do not push to `main` without the normal gate.
- Do not widen the share sanitizer or move a booking in reflow (see `CLAUDE.md`).
- Verify before you change a color. The unit tests read `src/style.css` as text; the defects below only exist after the cascade. Use `tools/design-audit.mjs` and a screenshot.
- If an item needs an owner decision, it says **BLOCKED ON OWNER**. Do the parts that are not blocked and stop there.

## Already done in this pass (do not redo)

All with tests in `tests/design-language.test.ts`. All are on branch `claude/amazing-brown-tkzqui`, not pushed.

| Commit | What |
| --- | --- |
| `a8830f2` | Exports: share card text was cream on cream (1.0 to 1.6). Scope sets `color` and restates role aliases. |
| `3848a69` | Essentials: health advice was 1.01 to 1 (cream on a pale tint). Dark ground. |
| `b81c396` | One coral primary fill; hover no longer turns green; Home "Build a trip" and Vault "Unlock" were 1.88 to 1. |
| `686c175` | Type role tokens follow the text size; shape, motion and tap tokens added; back link is a 45px target. |
| `f601c84` | Four small-text shortfalls brought to 4.5 to 1 (check due date was 2.61). |
| `e33c96f` | Every measured target under 44px fixed (40+); one selected state for chips. |
| `18c4238` | `tools/design-audit.mjs`. |
| `4c29e8a` | `h1` and the emergency numbers follow the text size. |
| `4cd9347` | Focus ring no longer reshapes pills (999px to 6px). |
| `a300da6` | Typed fields 16px (WebKit zooms the page under 16px). Needs an on-device check, item 7. |

## Verified fine (do not spend time here)

- **Reduced motion.** With `prefers-reduced-motion: reduce`, no infinite animation runs on any screen. Without it, only the cloud bob and the backpacker bob run.
- **Text size.** At 200 percent text there is no horizontal overflow on any of the 16 trip routes, and no target under 44px.
- **Sync id collision.** I had raised a suspicion that fixed literal ids (the sample trip) could collide across accounts in the global uuid key (`src/services/id-map.ts` hashes the id with no user dimension). It is refuted: sample and fixture trips never sync (`src/services/fixture-trips.ts`, filter at `supabase-store.ts` around line 599, with a backstop for ids that predate the marker). The only residue is theoretical, for non-uuid legacy ids that two users both hold. If any exist in production, namespace the hash by owner; I found no evidence they do.

---

## 1. Essentials source line is wrong for 25 countries, and prints a repo path **BLOCKED ON OWNER** (wording)

**Files.** `src/data/essentials-content.ts` (`ESSENTIALS_CONTENT_SOURCE_NOTE`, line ~44; every one of the 25 `country:` entries sets `sourceNote` to it), rendered by `src/ui/essentials-safety.ts` (~line 295). Tests that pin it: `tests/essentials-trust.test.ts:74` (asserts every country's note equals the shared constant), `tests/essentials-safety-defects.test.ts:31`.

**Current behavior.** The Essentials screen for Portugal shows, under the safety notes: "Source: Southeast Asia handbook content atlas (docs/content-atlas.md); this content was authored from it on Nov 28, 2026. The atlas is named as the source, not as a verification." The same line shows for Japan, Mexico, France, the Netherlands, Greece, Spain, Germany, the United Kingdom and the rest. Verified in the rendered Essentials screen.

**Why it is wrong.** `docs/content-atlas.md` is titled "Content Atlas: raw content plan for a global product". It is a plan, not Southeast Asia source material. Counting country mentions in it: Portugal 1, Japan 1, Spain 1, Germany 1, France 1, Mexico 1, Thailand 0, Netherlands 0, Greece 0, United Kingdom 0. It cannot be the source of 25 countries' emergency numbers and safety notes, and the line tells a traveler in Lisbon the opposite of what is true. It also prints an internal file path.

**Wanted.** Every country entry carries a traveler-facing provenance line that is true for that entry, names no file path or repo term, and keeps the existing invariant that it states a source and never a verification. The shared constant is replaced by a per-country value.

**Why it matters.** This is the safety screen. A false provenance claim on emergency numbers is worse than none, and a repo path is unprofessional in a shipped app.

**Steps.**
1. Owner supplies, per country or per group of countries, what the real source is (official government pages, the embassy list, who checked, on what date). Until then, do not invent wording.
2. Change `CountryEssentials.sourceNote` to be authored per entry; delete the shared constant or reduce it to the invariant's suffix.
3. Update `tests/essentials-trust.test.ts` to assert: no note contains `docs/` or `.md`; every note contains a date; no note reads as a verification ("verified", "confirmed", "official" unless the owner says so).
4. Re-check `src/data/entry-rules.ts:3` (a code comment, harmless) and `src/core/album.ts:20` for the same path in anything user visible.

**Done when.** `rg "content-atlas|\.md" src/ui src/data/essentials-content.ts` shows no user-visible string; the test above passes; the Portugal Essentials screen shows a line the owner approved.

## 2. Add the rendered-design check to CI, and make its contrast measure exact

**Files.** `tools/design-audit.mjs` (new, in this pass), `.github/workflows/ui-iteration.yml` or `tests.yml`, `tests/design-language.test.ts`.

**Current behavior.** The suite has 5,144 tests and shipped cream text on a cream card (1.0 to 1.6), health advice at 1.01 to 1, a primary button at 1.88 to 1 and 40+ targets under 44px, because every CSS test reads `src/style.css` as text and none looks at the cascade. The new tool measures the rendered app but is not run by CI, and its contrast number is an estimate: it composites each element's color over the nearest ancestors' backgrounds, skips gradients, and misjudges text on a translucent layer (the Today header's "Now" line reports 1.83 and reads fine).

**Wanted.**
1. CI builds the app and seed page (the three commands are in the tool's header and in `ui-iteration.yml` lines 50 to 64), runs `STRICT=1 node tools/design-audit.mjs` and `TEXT_SCALE=2 STRICT=1 node tools/design-audit.mjs`, and fails the build on any target under 44px or any horizontal overflow. Both pass today.
2. Replace the estimated contrast with a measured one: screenshot the element's bounding box with its own text hidden (`color: transparent` on the element via `page.addStyleTag`), sample the median pixel as the real backdrop, then compute against the computed text color. Then make `lowContrast` strict too.
3. The nine current Today leads (`.today-header__label` and `.today-header__text`, three each; `.fixed-badge`, two; the `h3` "Today" kicker, one) are the first test cases. The check due date was a tenth and was a real defect, already fixed in `f601c84`. Each must resolve to a number you trust, then be fixed or dismissed with a recorded reason.

**Why it matters.** It is the only thing that would have caught this pass's defects, and the fleet will run four more iterations. Without a gate, the next slice re-breaks what this one fixed.

**Done when.** CI fails on a deliberately broken commit (set a `.btn-primary` fill to `#3cbfae` and confirm the job fails with that pair named); passes on the branch; the Today leads are resolved.

## 3. Migrate literal type, space and radius to the tokens, with ratchet tests

**Files.** `src/style.css` and whatever replaces it (item 4).

**Current behavior (measured today).**
- 132 `font-size` declarations are not tokens (123 are literal px). Examples: `15.5px` (Plan row `span.title`, 25 elements), `14.5px` (`p.trip-meta`), `13.5px`, `12.5px`, `19px` (every card `h2`, 17 elements on 6 routes).
- 152 of 262 `border-radius` declarations are literals off the ladder (10, 16, 18, 22, 24, 26px and others).
- About 58 percent of padding, margin and gap literals are off the 4pt grid (628 against 447).
- Elements whose text does not follow the text setting. Run `TEXT_SCALE=2 node tools/design-audit.mjs`: 228 elements at 200 percent do not double (Plan 86, Discover 60, Money 39, Today 24, Exports 16, Trails 2, Trip 1). The report names each element.

**Wanted.** Zero of each. Every size is a token in rem; every radius is on the ladder (`--radius-pill/-card/-panel/-control/-chip`); every space is a `--space-*` or the named exceptions in `docs/design-language.md` section 4. Where a literal falls between tokens, take the nearest and say so in the commit; do not add a token to hold a one-off.

**Why it matters.** Half of the text in the app ignores the phone's text size, and the 16 percent that is off scale is where each slice drifts. Screens read as different products.

**Steps.**
1. First commit, before any migration: ratchet tests. Count the three literal families in `tests/design-language.test.ts` and assert `count <= N` with N set to today's numbers (132, 152, and the spacing literal count from the same regex). Every later commit lowers N. A ratchet cannot be gamed by adding a new literal.
2. Migrate one route per commit, worst first: Plan, Discover, Money, Today, Exports. After each, `TEXT_SCALE=2` shows that route's count at 0, and you have screenshots at 1x and 2x.
3. The 145 text elements that render at the unstyled 16px default (`.expansion-transfer__title`, `.journey__branch-note`, `.evening-recap__offline-heading`, `.cut-order__title`, `.money__budget-*`, `.discover__meta` and others) have no role. Give each a role token; do not set `body` to 16px.
4. Do not change layouts. If a one pixel change wraps a line, keep the token and fix the wrap.

**Done when.** The three ratchet counts reach 0 and the ratchet is deleted in favor of an equality-to-zero assertion; `TEXT_SCALE=2` reports 0 off-scale on every route; before and after screenshots of the 16 routes are in the PR.

## 4. Split `src/style.css` (13,100 lines) into ordered files and delete the dead layers

**Files.** `src/style.css`, `src/main.ts` or wherever it is imported, 23 tests that read it.

**Current behavior.** One file with four `:root` blocks (lines ~10, ~5353, ~7544, ~8010), 469 hex literals (192 distinct), 18 `!important`, and a stack of "iteration" and "unification" layers that patch earlier rules. `.btn-primary` is declared five times; the last wins. Every defect in this pass came from the layering: an alias frozen at `:root` (a), a token re-based to a text color but still used as a fill (b), a light tint missed in the dark unification (c), and a `border-radius` in a global focus rule (d). The first `#app` background, `header > a { color: #b3541e }` and the first `:focus-visible` are dead (overridden later).

**Wanted.** `src/styles/` with: `tokens.css` (the only place a hex value is declared), `base.css`, `components/*.css`, `screens/*.css`, `scopes.css` (the preservation scopes), imported in that order. No rule is overridden at equal specificity by a later one. Hex values appear only in `tokens.css`. Tokens are split by meaning: `--text-*` for text on the dark ground, `--fill-*` for fills that carry cream words, so a text token can never sit under cream words again. `--amber-dark` (`#ffb84d`, the same value as `--amber-bright`) and `--danger` (the same as `--coral-strong`) are renamed or documented as aliases.

**Why it matters.** The layering is why each fix in this pass needed a browser to find. A flat, ordered system makes the cascade readable and the audit result trustworthy.

**Steps (this order matters).**
1. Add a test helper `readStyles()` that concatenates the style files in import order, and change the 23 tests that read `src/style.css` to call it. Many slice by string search (`css.indexOf('Dark unification')`), so keep that text for now. This commit changes no CSS.
2. Move the token blocks into `tokens.css` unchanged. Then components. Then screens. One commit per move, with `STRICT=1 node tools/design-audit.mjs` and a pixel diff of the 16 route screenshots (Playwright `toHaveScreenshot`, threshold 0.1 percent) before and after.
3. Only after the files exist, delete overridden duplicates, one component at a time, with the pixel diff as the proof of "no change".

**Done when.** `rg '#[0-9a-fA-F]{3,8}\b' src/styles | rg -v tokens.css` is empty; no selector is declared twice at equal specificity (script this); all 16 route screenshots match.

## 5. Split the `App` class (`src/ui/app.ts`, 11,357 lines)

**Files.** `src/ui/app.ts`; new `src/ui/screens/*.ts`; the 21 tests that read `app.ts` as text.

**Current behavior.** One class, `App`, from line 628 to the end, with 66 methods and 10,350 lines. The largest: `renderToday` (line 4829, about 2,600 lines), `handleAction` (line 9806, about 1,450 lines, one switch over every `data-action` in the app), `renderTrip` (2838, 670), `daypartControl` (3972, 669), `renderExports` (7946, 489), `statementImportHtml` (8529, 354). 63 uses of `innerHTML` with hand-concatenated strings and manual `esc()`. `CLAUDE.md` says "app.ts changes stay at one import and one mount per feature"; the file does not follow it.

**Wanted.** `app.ts` is the router and shell, under 1,500 lines. Each route is a module in `src/ui/screens/` exporting `render(ctx)` and its own action map; `handleAction` dispatches to the screen that owns the action. Behavior, markup, class names and `data-action` strings are unchanged.

**Why it matters.** Every slice edits this one file, so diffs are unreviewable and slices collide. It is also why screens drift: there is no seam to hold a screen's anatomy.

**Steps.**
1. Extract the smallest route first (`renderEssentials`, 109 lines) to prove the seam: a `ScreenContext` with the repo, the route params, `esc` and `navigate`. No behavior change.
2. One route per commit. Order: Essentials, Vault, Wrapped, Exports, Money, Trip, Plan, Today last.
3. Split `handleAction` by the first segment of the action name as each screen leaves; the dispatcher keeps a table `{ 'money-': moneyActions, ... }`.
4. For the 21 tests that read `app.ts` as text: point them at the new file. Do not weaken an assertion to make one pass.
5. Do not convert the string-built HTML to a framework here. That is a separate decision.

**Done when.** `wc -l src/ui/app.ts` under 1,500; no method over 300 lines in `src/ui/screens`; the suite and the audit are unchanged; manual route walk is identical.

## 6. Form field borders do not identify the control (lead: verify, then fix)

**Files.** The base rule `input, textarea, select` (`src/style.css` line ~575), and the cream scope.

**Current behavior.** Typed fields measure 44px high with a 1px `--hairline-strong` (`#476b78`) border. Against the dark card (`#123a46`) that is 2.12 to 1, and inside a cream card the border is `#e3d5c0` on `#f7e9d0`, 1.20 to 1. A control's boundary needs 3 to 1 when the boundary is what identifies it. Measured from computed styles on the Trip, Money, Exports and Vault routes; every field on those screens has a visible label above it, which is why this is a lead and not a certain failure.

**Wanted.** A `--field-border` token at 3 to 1 or better against the ground each field sits on. Candidates, computed: dark `#6f9aa8` (3.99 on the card, 4.45 on the page); cream `#857557` (3.74 on `#f7e9d0`). Check the focused state still reads against it (3px violet ring).

**Done when.** The audit lists every field border at 3 to 1 or better; a screenshot of the Trip form and the Exports share card shows fields that read as fields.

## 7. Verify on a real phone what a desktop browser cannot **NEEDS A DEVICE**

I could not run any of these. Do not mark them done from a desktop browser.

- **iOS field zoom.** Typed fields are now 16px (`a300da6`); confirm that tapping any field in the iOS wrapper no longer zooms the page, on a device or the simulator.
- **Safe areas.** The tab bar reserve uses `env(safe-area-inset-bottom)`; confirm that nothing sits under the bar or the home indicator on a notched phone, on Today (the longest screen) and in the Documents list.
- **Real Dynamic Type and Android font scale** at the largest setting, not the 200 percent emulation. Look for clipped text inside cards that set `overflow: hidden`; the audit does not detect clipping.
- **Screen reader pass** (VoiceOver, TalkBack) on Today, Essentials and the share card: heading order, the Fixed badge announcing "Fixed", the tab bar's `aria-current`, the swap deck's controls.
- **Sunlight legibility** of `--muted` (`#c9ba97`) captions, which are the dimmest text allowed (6.37 to 1 on the card).

## 8. `CLAUDE.md` describes a repo that no longer exists **BLOCKED ON OWNER** (the rewrite)

**File.** `CLAUDE.md`. I changed only the test count line and added the design pointers.

**Stale, verified.** "Drafts, NOT wired and NOT applied anywhere: `src/services/auth.ts`, `supabase-client.ts`, `supabase-store.ts`": sync is wired (`src/main.ts` imports `supabase-store` at line 16 and builds an `AccountSyncController` at line 85). "Open conflict, settle first" (uuid versus text ids): ruled and recorded in `docs/decisions/0001-schema-shape.md`. "Spec only" lists items that now have screens (the journey rebuild, the wallet, the album, packing, Discover, Learn, Trails, Highlights, Money). It refers to `UI-SPEC.md`, `BUILDLOG.md`, `docs/panel/` and `mockups/`, which were removed from the repo and now live in an archive. It says `createdBy` is `'maya'`.

**Wanted.** Rewrite the "what is built" and "open conflict" sections from the current tree and the ADR. The owner decides what is spec-only and what is shipped; a model agent should not.

**Why it matters.** It is the first file every agent reads. Agents currently plan against a project state that is two weeks old.

## 9. Danger and action share one text color **BLOCKED ON OWNER** (design decision)

**Files.** `--danger` and `--coral-strong` are both `#ff8a70` (`src/style.css`, root block).

**Current behavior.** On the dark ground a red warning and a coral call to action are the same hue. They are separated today only by a word ("Remove", "Drop") and the red-brown ground `#47231f`. Documented as ruling R6 in the design language.

**Decision needed.** Keep it (cheapest, relies on words and ground), or introduce a distinct danger hue. A red that separates from coral and still holds 4.5 to 1 on `#123a46` and `#47231f` has to be computed, not eyeballed; `contrast()` in `tests/design-language.test.ts` does it. If a new hue is chosen, change `--danger`, the armed-fill `#b3261e` pairing, and any test that pins them (`rg 'b3261e|--danger' tests`).

---

## Suggested order for four fleet iterations

1. Items 2, 6 and the unblocked part of 1. Gate first; everything after is checked by it. Item 1's wording needs the owner, so ask early.
2. Item 3, Plan and Discover first. Ratchet tests first.
3. Item 4, steps 1 and 2 (no deletion yet), plus item 3's remaining routes.
4. Item 5 through Essentials, Vault, Wrapped and Exports, then Today if the diffs stay reviewable. Items 7 to 9 run in parallel when the owner has a device and a decision.

When you come back for the next round, run `STRICT=1 node tools/design-audit.mjs` and `TEXT_SCALE=2 node tools/design-audit.mjs` on the new build and send me the two reports and the screenshots; I will compare them against this list.
