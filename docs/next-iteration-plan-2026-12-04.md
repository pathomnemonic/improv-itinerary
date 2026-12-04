# Next iteration plan: who builds what

Written Dec 4, 2026 by the review agent, after the design language, the major fixes list and the watch companion. It splits the remaining work between me (work that needs taste, rendered verification, or judgment on a trust risk) and the fleet (work that is mechanical, well specified, or testable without looking at pixels). It is an opinion from what I have seen of the code and of how past slices went, not a measurement of the other agents.

## What the history says about how work fails here

- **Tests prove the stylesheet, not the screen.** 5,160 tests pass, and the app still shipped cream text on cream cards, health advice at 1.01 to 1 contrast, and two competing primary buttons. Every one of those was found by rendering the app. Slices that are judged by reading CSS pass review and look wrong.
- **Sizes and docs drift.** `src/ui/app.ts` is about 11,400 lines and `src/style.css` about 13,100. Several docs (CLAUDE.md, the build state lists) had fallen behind the code. A fleet iteration that trusts a stale doc builds the wrong thing.
- **Confident claims outrun evidence.** One suspected data collision (fixture ids syncing across accounts) was written up as a risk and turned out false on reading the code. Content claims (country source lines) were wrong for 25 countries. The fleet is good at producing plausible output; it is weaker at checking it against the running thing.
- **Mechanical work goes well.** Parsers, cores, sanitizers, calculators, and ratcheted migrations are built and well tested. This is where the fleet should keep working.

## What I take (needs taste, eyes, or judgment)

1. **The Today screen rebuild.** This is the product. The four direction D components are mounted but the old phase 1 list still sits under them. A beautiful, intuitive Today is a design problem checked by screenshots at phone size, in dark, at 200% text, with a tired thumb. I will rebuild it as one slice against `docs/design-language.md`, using `tools/design-audit.mjs` and screenshots as the gate, not unit tests.
2. **Trust critical content.** Emergency numbers, health advice, phrase packs, visa and safety lines. A wrong number on a wrist or a wrong rule at a border is the worst failure this app can have. I will review this content with sources, once the owner settles the wording item in the major fixes list (item 1). The fleet may add countries only with a cited source and a test for it.
3. **First impressions.** Onboarding, the empty state, the first trip creation, and the paste a confirmation flow. These decide whether anyone stays. They need design judgment and real taps.
4. **The rendered design gate in CI** (major fixes item 2), because the fleet's work is only as good as the check that grades it. I will build the audit into the workflow first so every later slice, mine or theirs, is measured on pixels.

## What the fleet keeps (mechanical, specified, testable)

1. **Schema and sync.** Settle the schema shape per `docs/decisions/0001-schema-shape.md`, add the train and event fields to BookingDetails in `src/core/types.ts` (one deliberate model change, tests updated), then wire leg 2 sync. Test with the memory store and a fake remote. Do not apply anything to the live Supabase project without the owner.
2. **Token migration with ratchets** (major fixes item 3): move literal font sizes, radii and spacing to tokens, with a test that the count of literals only goes down.
3. **Split `app.ts` and `style.css`** (items 4 and 5), behaviour preserving, one feature module per commit, with the audit run before and after to prove nothing moved.
4. **The watch bridge and native watch app** per `docs/watch-companion.md` section 7. The native parts need Xcode and a device.
5. **Parser breadth.** More confirmation formats (trains, events, rail passes) with fictional fixtures. Tier 1 rules first; the cloud tier stays last.
6. **Store submission steps** and Codemagic, including the on device verification list (major fixes item 7), recorded as results, not as claims.
7. **Spec only features** that are cores first: disruption reflow, the readiness checklist, just in time surfacing. Each lands as a pure module with tests. Their screens wait for the Today rebuild so they inherit it.

## Rules for the fleet while I work

- Do not edit the Today view, `src/ui/app.ts` render paths for Today, or the cream and teal scope rules in `src/style.css` while the rebuild is open. Add new features as modules with one import and one mount.
- A UI slice is not done until `tools/design-audit.mjs` is clean for tap targets and overflow, and the commit says what was looked at in the rendered app.
- Do not claim a device behaviour works from a simulator or a unit test. Say what was run.
- Sample data stays fictional. Run `scripts/scan-personal.sh` before any push, and read what it flags instead of silencing it.

## Open items only the owner can settle

Essentials source wording; whether to rewrite CLAUDE.md's stale state sections; danger versus action color; the personal data denylist for the scan (see below); the push gate.

## A finding about the personal data scan

On Dec 4 the scanner run on the working tree prints SCAN FAILED, but CLAUDE.md says the tree passes. It flags email shaped strings in `src/dev/ondevice-cases.ts` (invented senders and passengers that read as fictional), the app's own forward address in `src/ui/startup.ts`, and `TEST...` references in fixtures and `src/parse/ai-prompt.ts`. The denylist tier did not run here (the file is not in this environment), so a clean pass cannot be shown from here. Someone with the denylist must run it before any push and confirm these hits are fictional. Either the scanner's email rule needs an allowlist for known fictional domains, or CLAUDE.md's claim needs correcting.

## Progress log, Dec 4, 2026 (after the owner said to go ahead)

Done by the review agent, each looked at in the rendered app and pushed:

- CI rendered-design gate (tap targets and overflow at 100 and 200 percent text, plus the evening Today); `tools/design-audit.mjs` takes `CLOCK` and reports filled coral primaries per route.
- Today: the header is the hero card with a progress fill under the Now stop; recap, tomorrow pack and tonight fold behind one row (open from 6 PM); the shell and journey washes are rounded; decisions are an amber hairline panel; idea clouds at caption scale; the stuck day heading is two rows.
- Evening Today defects found only by running the audit at 7:30 PM: the just-in-time alert had ghosted text, plan B facts were dark ink on a dark panel, expansion labels were 3.3 to 1. All fixed; the evening audit now runs in CI.
- Home: trips straight on the ground, one filled guided button, two quiet paths side by side, deeper cover scrim.
- First run: a full screen welcome with a drawn motif per slide and the action at the thumb.
- Kit hub doors and Discover row actions are no longer primaries; the Documents lock screen is centered with a lock glyph and the empty status pill is gone.
- Delegated and merged: the watch bridge (`src/services/watch-bridge.ts`, sign out clear wired), and a test proving the train and event booking fields round trip and never reach share or export. `CLAUDE.md` now records the settled schema shape and the standing UI priority.

Decided not to do, with reasons:

- **A photo hero on the Today day header.** The code records that the photo hero is out by a binding owner decision (Nov 28, 2026). The "journey hero photo source" gap in the old spec list is therefore not a gap to fill. Do not add it.
- **Path curvature and the walking backpacker animation.** The journey path is built from flow layout; a curved path needs per stop geometry measured after layout, which is a large change to a mounted component with many tests, for a decorative gain. If the owner wants it, build it as its own slice with an SVG path measured from the rendered stops, and run the rendered audit before and after.

Still open for the fleet (unchanged from above, plus):

- Check every route in the evening, at night, before the trip and after it with `CLOCK`; the evening run found three real defects that the morning run could not. Add the other clocks to CI once they are clean.
- The Trip tab shows two filled primaries (Add companion, Create a share link) and long empty-state paragraphs; give it the same quiet treatment.
- Today still shows three filled coral controls at 9:20 (the header action and one per swap deck). One per deck is the deck's own primary; decide whether to demote the second deck.
- Build the plan in the app shell for the watch bridge (zone, hide titles, real leave by, help card), then the native watch app.

## Progress, Dec 4 (palettes and bold layer)

- Color schemes are an app setting (Settings > Appearance, `src/ui/theme-settings.ts`): Match my phone (default; Sand by day, Lagoon at night), Lagoon, Sand (light), Midnight (true black), Forest, Dusk. Palettes are token override blocks at the end of `src/style.css`; teal and cream literals became tokens first (`--ink-shell`, `--on-deep`, `--teal-top`, `--warn-ground`, `--health-ground`, `--amber-text`). The audit takes `THEME=`; CI audits every palette.
- Default decision: follow the phone. A travel app is read in glare and in the dark; a fixed dark default fails the first, a fixed light one the second.
- Bold layer: floating island tab bar, hero Now card, segmented day switch, rounder cards, Kit as a launcher grid, readiness meter with proven items folded.
- Open: light-theme pass on the cream preservation cards (they stay cream in Sand), the Trip tab (companions form leads), Home cover height, a no-flash boot (set `data-theme` from an inline script in index.html).

## Progress, Dec 4 (second pass)

- Import hub (docs/import-format.md): one JSON format for whole trips, prompts to give the traveler's own AI (plan, convert), tolerant reader, importer, review screen. Not yet: import into an existing trip from the UI, .docx, cloud fallback for undated free text.
- Map mode is a full screen map with the day in a three stop bottom sheet (`src/ui/sheet-drag.ts`). Map tiles could not be judged in the offline harness.
- Screen transitions (View Transitions API, reduced motion respected). Trip tint, skeleton, empty and offline states, one icon set (subagent, merged). Ticket wallet: stack of passes and full screen pass (subagent, merged); real device checks for Wake Lock and PDF embedding on Android remain.
- Not done: a custom typeface and icon family beyond the icon module, native Live Activities, widgets and watch app (need native work), onboarding that builds the first trip, shared element transitions for the stop to detail view.
