# The voice

One narrator speaks for the whole app: the traveler, a calm companion walking next to you. Heads up cards, moment cards, toasts, the undo bar and in page notes all use the same figure (`mascotFigure` in `src/ui/mascot.ts`) and the same rules (`src/core/voice.ts`, checked by `tests/voice.test.ts`).

## Point of view

- Plain, specific and present tense: say what and where. The words carry the whole message; the pose only carries tone, and is always `aria-hidden`.
- A changed plan is not a failure and never the traveler's fault. No blame ("you forgot"), no alarm words (error, failed, invalid, oops), no shouting, no exclamation marks except to celebrate a win.
- Offer the next small step when there is one. Say nothing when there is nothing to say.

## One pose language

| Kind of thing said | Pose |
|---|---|
| plain information (copied, saved) | ready |
| heads up, change, problem (an overlap, a swap, an undo) | pivot (calm, palm up, wry) |
| a win (all packed, day one) | cheer |
| waiting (a connection, a booking window) | waiting |
| the day is over | finished |
| late at night or a tired day | tired |

Use `showToast({ message, kind })`, `headsUpCard`, `momentCard` and `showUndoBar`; each picks its pose through `poseForVoice`. `voiceLint(text, kind)` is the rule check; the tests run it over every toast message and the plan checkers' sentences (`plan-lint`, `date-guard`, `jet-lag`, `meal-gaps`, `what-if`). A new surface that speaks should take its pose from `poseForVoice` and add its strings to that scan.
