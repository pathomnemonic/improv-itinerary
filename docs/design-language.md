# Improv Itinerary design language

Written Dec 4, 2026, for agents who build the app one slice at a time. Read it before you touch any UI. It describes the app as it renders today, rules on the places where the stylesheet contradicts itself, and says how to check your work. Every number here was measured in the running app or computed from a token's value. Where the code still breaks a rule, the rule says so and points at `docs/orion-major-fixes-2026-12-03.md`.

## How to use this document

When you build or change a screen:

1. Pick every color from a role, every size from a token, every space from the 4pt ladder. If no token fits, you are probably inventing a new thing; use the nearest token and say so in your commit. Do not add a hex value to a component rule.
2. Assemble the screen from the anatomy in section 8. Do not draw a new kind of card, chip or button.
3. Run the checks in section 11 before you push. The unit tests read the stylesheet as text. They did not catch cream text on a cream card, or health advice at 1.01 to 1 contrast, because those failures only exist after the cascade. Only the rendered app tells you.

The tokens live in `src/style.css`. The guards live in `tests/design-language.test.ts`. The renderer check is `tools/design-audit.mjs`.

Sections 2 to 8 describe the app as it renders and mark where it still falls short. Sections 1, 9 and 10 are rulings. Where a sentence says "must" or "never", it is a rule and, where a test exists, the test enforces it.

## 1. What the app is, and what that asks of the design

Improv Itinerary is a plan that bends. A traveler holds a few anchors (flights, stays, fixed tickets) and a bench of optional ideas, and the app rearranges the day around what actually happens. It is used one handed on a phone, often outdoors, offline, tired, or at night.

That sets five rules for everything else:

- **One thing to do.** Each screen or card offers one primary action. If two actions compete for the filled coral button, one of them is miscast.
- **Calm by default, loud when it matters.** The ground is a deep, quiet teal. Saturated color is spent on meaning: what is fixed, what is a choice, what changed, what needs attention.
- **Color is never the only signal.** Every colored thing also carries a word, an icon or a shape. A traveler in glare, or with color blindness, reads the same screen.
- **It still works in the worst conditions.** Text meets 4.5 to 1. Targets are 44px. Type follows the phone's text size. Motion stops when the phone asks it to.
- **The day is the hero.** Place and trip names get the serif. Everything that operates the app gets the plain sans.

## 2. Color

### 2.1 Two families of ground

The app column is a dark teal ground. Cards on it are a slightly lighter teal. A small, named set of cards is cream instead, "paper": the artifacts a traveler reads or shares.

| Ground | Token | Value | Used for |
| --- | --- | --- | --- |
| Page | `--paper` | `#0e323d` | the app column, via the `#app` gradient `#0a2530` to `--paper` to `--paper-deep` |
| Deep | `--paper-deep` | `#0b2831` | recessed tracks, the tab bar, the bottom of the page |
| Card | `--surface` | `#123a46` | every `.card`, list row, panel |
| Cream paper | `#f7e9d0` (`--surface` inside a scope) | | the Today detail card, the stay longer card, the pivot peek, the export card |

Cream paper exists only as one of those four **preservation scopes**, declared once at the end of `src/style.css`. A scope restores the light token ladder for everything inside it. A new cream card must join that list. It must never set its own cream background.

**Scope rule (this broke the Exports screen).** A custom property resolves where it is declared. The role aliases (`--role-ink: var(--ink)`) are declared on `:root`, so they froze at the dark values and never followed a token redeclared on a card. Text that names no color inherits the body's computed cream, not the restored ink. A scope therefore must do both of the following, and `tests/design-language.test.ts` fails if it does not:

- set `color: var(--ink)`;
- redeclare every `--role-*` alias whose source token the scope overrides.

**Tint rule.** A light tint (`--teal-tint` `#ddeeed`, `--violet-tint`, `--amber-tint`, `--leaf-tint`) is a ground for dark words. Under the dark scheme's cream ink it cannot carry text. Use a tint only on a surface that sets its own dark ink, such as a chip with its `*-ink` token. For a tinted panel on the dark ground, use a deep ground (the red surfaces `#47231f`, the health panel `#0d4540`) with a hairline.

### 2.2 Ink

| Token | Value | On page / card / deep | Use |
| --- | --- | --- | --- |
| `--ink` | `#f3e9d2` | 11.28 / 10.12 / 12.77 | body and titles |
| `--ink-soft` | `#e9ddc0` | 10.09 / 9.05 / 11.43 | secondary lines |
| `--muted` | `#c9ba97` | 7.10 / 6.37 / 8.04 | captions, meta, dates, helper text |

Inside a cream scope the same names resolve to `--ink #110c1d` (16.01 on `#f7e9d0`) and `--muted #635844` (5.82).

`--muted` is the dimmest text allowed. Do not mix a dimmer color from a literal. A due date was `#5a7a76` (2.61 to 1) until this pass.

### 2.3 Kind language: what each hue means

A hue always means one thing. Components take the **role** token, never a raw kind color, so a header can only clash if a role is misassigned.

| Role | Meaning | Text on dark | Fill (with cream words) | Where it speaks |
| --- | --- | --- | --- | --- |
| Action, coral | the next thing to do; primary | `--coral-strong` `#ff8a70` (5.31 on card) | `--action-fill` `#b73a28` (4.77), hover `--action-fill-hover` `#9d2f20` (6.08) | primary buttons, the Next card, kickers of actions |
| Booking, violet | a booking you hold | `--violet` `#a894f5` (4.78), `--violet-strong` `#b7a6ff` (5.76) | `#6c4fd8` (4.64) | Show ticket, booking heads |
| Fixed, leaf | cannot move | `--leaf-strong` `#95cf87` (6.72) | `#2a7030` (5.03) | the Fixed badge, plan row time pill |
| Choice, amber | an idea, a swap slot, a selection | `--amber-bright` `#ffb84d` (7.10) | `--amber-bright` with dark `#241a08` words (9.96) | Idea kind, swap deck, selected pill |
| Review, teal | a check, a confirmation, safe | `--teal` `#3cbfae` (5.38) | `#0f766e` (4.53), the Done button | task and review states |
| Change, plum | something the plan changed | not a text color on the dark ground (`#8a2ed8` is 2.01 on the card) | | `--change-accent` `#8a2ed8` on its tint chip `#ede0f9` (4.80), for applied change values only; nothing else may use it |
| Danger | destructive or unsafe | `--danger` `#ff8a70` | `#b3261e` armed (5.42) | Drop, errors |

Two facts to design around:

- `--danger` and `--coral-strong` are the same value (`#ff8a70`). Red text on this ground does not separate "act" from "danger", so a danger message always carries a word ("Remove", "Drop", a warning icon) and the red-brown ground `#47231f`. Never rely on the hue.
- A text token and a fill token are different values on purpose. The dark ground needs bright text; a fill that carries cream words needs a deep value. Never put a text token under cream words. That is exactly how the primary button became `#3cbfae` under cream (1.88 to 1) on Home and the Vault.

### 2.4 Contrast floors (measured, not aspirational)

- Text under 18.66px bold or 24px: **4.5 to 1**. Large text: 3 to 1.
- Words on a fill: compute with the pair in the table above before using a new combination.
- Non-text boundaries: hairlines are decoration, not identification (`--hairline` is 1.48 and `--hairline-strong` 2.36 against the page). A control is identified by its label and shape, never by its border alone.
- A new pair is computed, not eyeballed. `contrastRatio` in `src/ui/journey.ts` and `contrast()` in `tests/design-language.test.ts` do it.

### 2.5 Time of day

Today's shell takes one radial tint keyed to the hour (`.today-shell[data-tod]`): morning cool green, afternoon pale gold, evening warm amber, night deep blue, all at 10 to 22 percent over the teal. It tints the ground only. It never changes a card, a fill or a contrast pair. No other screen takes it.

## 3. Typography

### 3.1 Families

- **UI sans** (system stack, `-apple-system` to `Roboto`): all interface text. Works offline, no download.
- **Display serif** (`--font-display`: Iowan Old Style, Palatino, Georgia): the day title in both day views (`.journey__dayhead-main`, `.day-list__dayhead-main`) and the Plan day card's `h2` (`.card.day h2`), and by the panel's type roles trip names. Screen titles (`h1`: "Documents", "Exports"), stop titles and detail titles are the sans on purpose; an earlier pass put the serif on them and a later one took it back. A serif anywhere else means a screen has drifted.
- Tabular numerals on every time, countdown, duration (`font-variant-numeric: tabular-nums`, already applied to `[class*="__time"]` and similar). Any new element that shows a time, money or a count gets it.

### 3.2 The scale

Every size is a token in **rem**, so type follows the phone's text size. A px size ignores the setting; at 200 percent text the body would grow and that element would not.

| Token | rem | px at default | Role |
| --- | --- | --- | --- |
| `--type-display` | 2.125 | 34 | trip name hero, once per screen at most |
| `--type-screen` | 1.5 | 24 | the screen title (`h1`) |
| `--type-callout` | 1.375 | 22 | a figure that must be read at a glance (emergency numbers) |
| `--type-title` (alias `--type-heading`) | 1.125 | 18 | card and section titles |
| `--type-body` (alias `--type-subheading`) | 0.9375 | 15 | reading text |
| `--type-button` | 0.875 | 14 | buttons, chips, controls |
| `--type-caption` | 0.8125 | 13 | meta lines, helper text |
| `--type-label` | 0.75 | 12 | kickers, overlines |
| `--type-micro` (alias `--type-overline`) | 0.6875 | 11 | badges, the smallest text; nothing is smaller |

Rules:

- **No half steps and no px.** `15.5px`, `13.5px`, `12.5px`, `14.5px` and a literal `19px` exist in the stylesheet today. They are debt, not precedent. Use the nearest token.
- **Weights.** 400 reading, 600 meta, 700 controls and badges, 800 titles, kickers and the primary button, 850 the screen title and the heaviest figures. Do not add a weight. 650, 750, 900 and 500 appear 23 times in the stylesheet today; they are debt.
- **Kicker.** Small caps label above a block: `--type-label`, weight 800, `letter-spacing` 1 to 1.5px, uppercase, the amber family. Back links use it in `--amber-soft`.
- **Line height.** 1.45 for reading text, 1.15 to 1.25 for titles.
- **Measure.** The column is at most 480px wide. Never set a fixed width on text.
- **Truncation.** Names wrap to two lines. They never ellipsize on a card, because the full name is the information (the swap deck's rear peek wraps for this reason).

## 4. Space

A 4pt ladder. These are the only spaces governed surfaces take.

| Token | px |
| --- | --- |
| `--space-1` | 4 |
| `--space-2` | 8 |
| `--space-3` | 12 |
| `--space-4` | 16 |
| `--space-5` | 20 |
| `--space-6` | 24 |

- `--page-margin` 16. `--card-pad` 16. Cards are separated by `--space-4`.
- Inside a card: `--space-3` between a title and its content, `--space-2` between rows of related text.
- The **tap floor** is `--tap-min`, 44px, for the whole hit area of anything a finger must hit. A text link of one line is not a target: pad it to 44 and give the space back with an equal negative margin, as the back link does.
- Allowed off-grid: 1px and 1.5px borders, and 2px optical nudges. Nothing else. About 58 percent of the padding and margin literals in the stylesheet are off the grid today; that is debt, tracked in the fix list.
- Respect the safe areas. The tab bar reserve is `--tab-bar-reserve`; nothing may sit under the bar.

## 5. Shape

| Token | px | Used for |
| --- | --- | --- |
| `--radius-pill` | 999 | buttons, chips, toggles, the time pill, badges |
| `--radius-card` | 20 | cards |
| `--radius-panel` | 14 | a panel inside a card, a card head, a list row |
| `--radius-control` | 12 | inputs, selects, small panels |
| `--radius-chip` | 8 | small tags that are not pills |

- Controls that act are **pills**. Containers are **rounded rectangles**. A control never becomes a rectangle and a container never becomes a pill.
- A focus ring must not change the element's shape. Do not set `border-radius` on `:focus-visible`. Until this pass a keyboard focused pill snapped from 999px to 6px.
- Borders: 1px `--hairline` on cards, 1px `--hairline-strong` on fields, 1.5px on pill controls. A colored edge (amber, coral) marks a card's role. No dashed borders anywhere.
- Elevation has two steps: `--shadow-card` and `--shadow-lift` (a card being moved or a raised overlay). A card is never lifted at rest.
- The existing values 10, 16, 18, 22, 24 and 26px radius are debt; migrate them to the ladder when you touch the rule.

## 6. Motion

- **One curve.** `--spring` (`cubic-bezier(0.34, 1.45, 0.64, 1)`): quick, damped, a little overshoot. Use it for entrances, presses and state changes.
- **Durations.** `--motion-fast` 160ms (a press), `--motion-base` 300ms (a state change), `--motion-slow` 480ms (an entrance). Nothing else.
- **Ambient loops** are limited to two: the drifting clouds on the journey and the backpacker's bob. A new continuous loop needs a reason in the commit.
- **Reduced motion is a hard rule.** Every animation and transition stops or collapses under `prefers-reduced-motion: reduce`, and `scroll-behavior` returns to auto. Verified in the running app: with the preference set, no infinite animation runs on any screen.
- Motion never carries meaning alone. A thing that moved also says what it did, in words.

## 7. Icons, imagery

- Icons are inline SVG: 24 viewBox, `fill="none"`, `stroke="currentColor"`, **2px stroke**, round caps and joins, `aria-hidden="true"`, with a word beside them. 19px in the tab bar. An icon never stands alone.
- Photos carry their credit (the journey's photo credits disclosure).
- Illustration (the walking backpacker, the clouds, the path) is flat, warm, and uses the kind colors. It is the only place the app is allowed to be playful.

## 8. Anatomy: build screens from these

### 8.1 Screen

1. A **back link** kicker (`header > a`): amber-soft, label type, uppercase, 44px hit area. Text is "Back to <trip>".
2. The **screen title** `h1`: `--type-screen`, weight 850, the sans.
3. A **section chip strip** (`.section-strip`) on the Kit pages: pill chips, the current one selected.
4. Content in **cards**, `--space-4` apart.
5. The **tab bar** (Today, Plan, Kit, Trip) is present on every trip screen and is always last. Its current item is amber with an amber top rule.

### 8.2 Cards

- **Dark card** (`.card`): `--surface`, 1px hairline, `--radius-card`, `--card-pad`, `--shadow-card`. The default.
- **Paper card**: only the four named preservation scopes. Contains reading content that is also shared or printed.
- **Card head**: one anatomy for every family (`--card-head-pad`, `--card-head-radius`). The role tint and ink are the only differences: fixed leaf, booking violet, share coral, choice amber, review teal.
- A card holds one idea. If it needs a second primary action, it is two cards.

### 8.3 Buttons

| Role | Class | Look | Use |
| --- | --- | --- | --- |
| Primary | `.btn-primary` | filled `--action-fill`, cream words, weight 800, coral glow; hover `--action-fill-hover` | the single next step of a screen or card |
| Secondary | `.btn-secondary` | quiet outline pill | alternatives next to a primary |
| Tertiary | `.btn-quiet` (older `.btn-tertiary`) | bare text | low-stakes, row level |
| Danger | `.btn-drop`, `.btn-danger` | red text only at rest, no fill, no border; armed state fills `#b3261e` | destructive; first tap arms, second confirms |
| Confirm done | `.today-checks__complete` | filled `#0f766e` | the one named exception: completing a check is a review action |

Doors and rows: a card that only leads somewhere (the Kit hub) uses an outlined pill with an amber chevron, not a primary. A repeated row action (Discover's "Add to day") is an amber outline. The coral fill belongs to the one thing a screen is asking for. `tools/design-audit.mjs` prints the count of filled coral controls per route (`primaries`).

Rules: 44px minimum. Labels are verb first, sentence case, no punctuation ("Place this one", "Check the travel time", "Add companions"). One primary per surface. Anchors styled as buttons (`a.button`) get the same floor as `<button>`. Disabled is dimmed and keeps its label.

### 8.4 Selected state

One treatment for every pill-shaped selection (the Journey, List and Map toggle, the section chips): the bright amber fill `--amber-bright` with dark `#241a08` words, border to match (9.96 to 1). Unselected is the dark card with a hairline. The tab bar's selection (an amber top rule and amber label) is the second and last treatment. A selection that is neither is drift.

### 8.5 Badges and kind labels

A badge is a pill or a small chip with **a word and an icon where one exists** ("🔒 Fixed", "Idea", "Now"). Micro type, weight 700, tracked 0.09em, uppercase. Its color follows the kind table. Fixed is always leaf, with the lock. A badge states a fact; it is never a button.

### 8.6 Time pill

One pill everywhere a time appears on the journey or the Plan row: `--pill-bg` `#155e63`, cream words (6.18), tabular numerals. Not a per kind color.

### 8.7 Forms

Typed fields are `--radius-control` (12px), a 1px `--hairline-strong` border, 44px high at least, and `--type-field` (16px) so iOS does not zoom the page when one takes focus. A label is visible text above the field, never only a placeholder. A checkbox row is the whole row: label text plus control are one hit area, 44px or more. Errors state the problem and the fix in words, on the red-brown ground, never by border color alone.

Lead to check (not changed here): the field border is 2.12 to 1 against the dark card and 1.20 to 1 against the cream card (`#e3d5c0` on `#f7e9d0`), under the 3 to 1 that a control's boundary needs when the boundary is what identifies it. The label above each field carries the identification today. See the fix list.

### 8.8 Focus

3px violet outline, 2px offset, on every interactive element, following its shape. The outline color has at least 4.78 to 1 against all three dark grounds.

### 8.9 Empty, loading, offline

An empty state is one sentence that says what is missing and one primary action that fixes it, in a card. It is never blank and never a dashed box. The app is local first, so offline is a normal state: never show an error where the data is already on the device.

## 9. Voice of the interface

- Sentence case. Plain words. Verb first on buttons.
- Commas and periods. No dashes in new copy (a handful of older strings still use one).
- No exclamation marks, no emoji in running text, no "oops".
- Say the fact, then the consequence, then the action. "Travel time unknown. Check the travel time."
- Name the thing the way the traveler does: "Tasks", "Documents", "Essentials", not internal names.
- Never show a file path, a repo term or an internal id to the traveler.

## 10. Rulings made in this document

These settle contradictions in the code. The owner can overturn any of them; if you do, change the token and the test together.

- **R1. The primary action is coral, not teal.** The role comment said "the filled teal"; the code had already pinned `.btn-primary` to `#b73a28` and the two glows were already coral. `--btn-primary-bg` followed the stale teal token and put cream words on `#3cbfae` (1.88 to 1). It now reads `--action-fill`.
- **R2. One selected state for pills.** The amber toggle fill wins over the burnt orange chip.
- **R3. "Done" stays deep teal.** The single permitted second filled color, because it confirms rather than proposes.
- **R4. The type scale gains `--type-screen` (24) and `--type-callout` (22).** Both were already rendered as px literals.
- **R5. A scope sets color and restates role aliases.** See section 2.1.
- **R6. Danger and action share a text color (`#ff8a70`), so danger always has a word and the red-brown ground.** Left as is. Separating them needs a new danger hue, which is a design decision for the owner, not a fix.

## 11. Verifying your slice

1. `npx tsc --noEmit` and `npx vitest run`. `tests/design-language.test.ts` guards: the scope rule, dark grounds for text panels, the primary fill pair, the type tokens, the tap floor, the selected state, the focus ring.
2. Build and run the renderer audit (see the header of `tools/design-audit.mjs` for the three build commands):

```bash
STRICT=1 node tools/design-audit.mjs
```

   It exits 1 on any target under 44px or any horizontal overflow. Contrast and off-scale type are listed as leads. Today it reports zero targets under 44px on all 16 trip routes.
3. Look at your screen at phone width, at 200 percent text, and with reduced motion on. A change you have not looked at is not finished.
4. For any new color pair, compute it. For any new cream card, check the scope rule.

## 12. Failure catalog

Defects found in the running app that the unit tests did not catch. Each is a rule above.

| Defect | Cause | Rule |
| --- | --- | --- |
| Export share labels cream on cream, title unreadable | alias frozen at `:root`; inherited text color | 2.1 scope rule |
| Essentials health advice at 1.01 to 1 | light tint under cream ink | 2.1 tint rule |
| Home "Build a trip" and Vault "Unlock" at 1.88 to 1 | text-token fill under cream words | 2.3, R1 |
| Primary button turned green on hover | hover token from the old scheme | R1 |
| Pill chips became near-squares on keyboard focus | `border-radius` on `:focus-visible` | section 5 |
| 40+ targets under 44px | anchors had no floor; one-line text links | section 4 |
| Screen titles stayed 24px at 200 percent text | px size | section 3.2 |
| A due date at 2.61 to 1 | a literal teal instead of `--muted` | 2.2 |
| Every form field at 15px | body token used for fields; WebKit zooms the page under 16px | 8.7 |
| Evening Today: a cream alert with ghosted text | a new cream card under the shell's cream ink, not in a scope | 2.1 scope rule |
| Evening Today: a booking reference at 1.45 to 1 | fact rows written for the cream card, placed in a dark panel inside it | 2.1; a dark panel inside a cream card sets its own ink |
| Four to twelve filled coral buttons on one screen (Kit, Discover) | doors and repeated row actions styled as primaries | 8.3 one primary |
| A blank cream pill in the Documents header | an empty status span with a fill | empty chips draw nothing (`:empty`) |
| Idea clouds at 11px | micro type used for the content of a shape | 3.2: content is never micro |

## Thumb zone (audited Dec 7, 2026, phone 390 by 844)

Measured in the rendered app with the seeded trip: on Today the one filled primary ("Check the travel time") centres at y 774, and on the Itinerary tab ("Choose this plan") at y 746, both in the bottom third (below y 563). Sheets (`.sheet__panel`, capture sheet) rise from the bottom edge. The Wallet, Explore and Trip tabs carry "Plan or import with your AI" at the end of the page (about y 1399 before scrolling); it is reachable by scrolling but not on first screen, which is acceptable because it is not a first screen action. Rule going forward: a screen's one filled primary sits in the bottom third or in a bottom sheet, never in the top third.
