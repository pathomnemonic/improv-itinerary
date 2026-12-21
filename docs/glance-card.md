# The glance card (swing A3)

One card, every surface. The model is `glanceCardFor` in `src/core/glance-card.ts`;
the web drawing is `src/ui/glance-card.ts` (seen at `#/glance`). Native surfaces
reimplement the drawing from this page and the model's words; they read the same
data they already read (`glance.json`, the watch plan).

## Anatomy

A ring with the count inside it, then three lines: kicker (trip and day, quiet),
the block (largest text), one line of detail. The ring and number are the first
thing seen; the block is second.

| Tone | When | Ring | Words |
| --- | --- | --- | --- |
| next | a block is ahead | amber, fills as it nears (3 hours of lead) | "40 min to go" or "to leave" when the leave moment is known; the start time |
| now | inside a block | leaf, drains with the block | "60 min left"; "Then <block> at <time>" |
| leave | the leave moment has come | the one loud card: full amber, dark ink | "Time to leave", block and start |
| done | nothing timed left | full leaf, quiet | "Nothing left today" |
| idle | no trip today, or upcoming | none | the plain status line |

Past two hours the unit is hours. Every tone has its word, so colour is never the only
signal. Sentence case, no exclamation marks.

## Per surface

- **Lock screen accessory, complication, inline:** `oneLine` only ("Tram 28 · in 40 min").
- **Small widget, watch face:** ring with count, block name.
- **Medium widget, Live Activity, Today:** the whole card.
- **Live Activity:** the native countdown timer replaces the number; tone and words unchanged.

Rules shared by all: no booking references, prices or addresses (the existing allowlists
and hide-titles choice apply); respect Reduce Motion; tabular figures.

## Fleet build list

Widgets, Live Activity and the watch faces draw this card; nothing about the data
contract changes. Device checks stay as in `docs/native/ecosystem-specs.md`.
