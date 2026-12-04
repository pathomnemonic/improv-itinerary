# Itinerary import format (v1)

One JSON document carries a whole trip. The app gives travelers a prompt (Import a trip > Copy prompt) to paste into the AI they already use; the AI's reply is pasted back and read exactly. Source: `src/parse/itinerary-json.ts` (reader, prompt, example), `src/parse/apply-plan.ts` (writer), `src/ui/import-hub.ts` (sheet).

- Types: `booking` (reserved or paid), `anchor` (fixed plan), `idea` (optional, goes on the bench with weather and energy conditions), `choice` (a decision between 2 or more options, becomes a decision branch).
- Reading is lenient about the wrapper (prose, code fences, smart quotes, comments, trailing commas, a plan nested under `itinerary`, common field synonyms) and honest about content: an unreadable date or time is never guessed, the entry is kept without it and a warning is shown on the review screen.
- Only a missing date range with no dated days stops the import; the app then offers a ready made correction request to paste back into the AI.
- Other inputs route by shape: the app's older booking blocks and itinerary documents (Google Doc exports, markdown, HTML text from artifacts) go through the document reader; a pasted confirmation goes through the tier 1 parser.
- The prompt's worked example is parsed by the test suite, so the prompt cannot drift from the reader.
- Not yet: importing into an existing trip from the UI (`applyImportPlan` already supports it), .docx files, cloud fallback for free text with no dates.

## Destination knowledge (guide sections)

The prompt asks the AI to fill the Guide for every country and city in the trip from its own knowledge, even when the traveler never mentioned it: `emergency` (numbers), `safety` (crimes and scams), `health`, `money`, `connectivity`, `getting-around`, `customs`, `practical` (plugs, holidays), `arrival` (entry rules). Each note carries `place`. Imported notes are stored with `source: "ai"` and the Guide labels them "Written by your AI" until the traveler edits them. The app's own Essentials data remains the offline baseline; these notes extend it for places it does not cover.
