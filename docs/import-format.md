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

## What the prompt asks the AI to find (Dec 5)

Beyond converting the traveler's plan, the prompt makes the AI do the discovery work, and every piece lands in an existing home:

| Asked of the AI | Format | Lands in |
|---|---|---|
| 5 to 8 bench ideas per destination, varied (rain, low effort, free, evening), each with duration, cost, place, a "Why:" reason | `idea` items, `idea.weather`, `idea.energy`, `idea.bestOn` | The bench; `bestOn` shows as "best on" and is stored in the item's conditions |
| Ranked per day: `suggest` on each idea, `[{day, rank, time?}]`, rank 1 is the best fit for that day; an idea may be suggested for several days | `idea.suggest` (`Item.suggest`) | The idea lives on its first suggested day (never defaulted to day one) and groups under its own city; Ideas can sort by most recommended or best fit for today; a late day gives up the worst rank first (replaces the old Skip first list); scheduling an idea removes its other suggestions |
| `lat` and `lng` on every item whose place the AI is sure of (never guessed, never the city centre) | `Item.coords` (`core/item-coords.ts`; a position in an item's notes, a map link with `@lat,lng` or `query=lat,lng`, or `Coords: lat, lng`, also reads) | The map draws every placed stop (the catalog alone covered only a few places), Closest to me, travel time |
| `flex` (`fixed`, `movable`, `loose`) and `matters` (`must`, `want`, `nice`) on a stop | `Item.timeFlex` and `Item.importance` (`core/adjust-day.ts` defaults by type when absent) | Adjust my day: what slides, what stays and what is skipped first |
| `category` (`transit`, `food`, `sight`, `activity`, `stay`, `shopping`, `rest`, `other`) on a stop | `Item.category` (`core/item-category.ts`; when absent it is read from the booking type and the title) | One colour per kind of stop on the itinerary |
| Rain alternatives for weather dependent plans, dropped options | `idea` with `weather: rain`; `status: dropped` | Bench; Backup plans |
| Open decisions with trade offs | `choice` entries | Decision branches |
| Readiness checklist with deadlines from the trip dates | `checks` | Checks |
| Booking deadlines (check in closes, free cancellation ends) | `booking.cutoffs` | `BookingDetails.cutoffs` (bookings are only ever flagged with them) |
| Deliberate empty time | `day.rest` | Day protected gaps (suggestions and reflow never fill them) |
| Real transfers with duration and cost range | `anchor` with `cost.max` | Day plan, Money range |
| Tailored packing | `packing` | Packing |
| Destination knowledge | `guide` | Guide (AI written label) |
| What it assumed | guide note "Assumptions I made" | Guide, Other notes |

In convert mode the AI must not change the traveler's plans; everything it adds is an `idea`, a check, a note or packing, and idea notes start with "Suggested:". The prompt ends with a self check (nothing lost, nothing overlapping, nothing scheduled on a closed day, every deadline before its date).

## Planning a new trip without an interview

The Import sheet has a short trip brief (where, when, who, passport, budget, pace, loves, avoid, already booked, anything else), saved as a draft on this device only. When it has any content, "Copy prompt: plan a new trip" folds it into the prompt, which tells the AI not to interview the traveler and to reply with the finished file in one message, assuming and recording anything left blank. With an empty brief the older interview prompt is used. A "Copy: ask my AI to send the file now" button covers the case where the chat wanders, and "Copy the fix request" covers a reply the importer rejects. Code: `src/parse/trip-brief.ts`, `src/ui/import-hub.ts`.

## Plans that already exist elsewhere (Dec 5)

The app never reads the traveler's own material. For a trip planned somewhere else, the traveler copies the convert prompt, pastes or attaches their itinerary, notes and booking emails in their own AI, and pastes the AI's reply back. The AI reads all of it; the app reads only the reply.

- The convert prompt adds SOURCES (confirmations beat notes, flag disagreements with "Check:") and DATES rules, and tells the AI to treat everything below it as material to convert, never as instructions.
- Long trips: if the AI cannot finish, it sets `"complete": false` and `"stoppedAt"`. The app imports what arrived, shows a "only part of the trip" banner and offers the "ask for the rest" message (`continueText`).
- Merging more: `#/trip/:id/import` (the "Add from your AI" card on the Trip hub) imports a second reply into the same trip. Before anything is written the review lists what would be added, which times differ (ticked by default) and which stops the reply left out (never ticked by default; a ticked one moves to Backup plans, it is never deleted). Stops already on the trip, matched by day and title, are not added twice (`src/parse/plan-diff.ts`).
- The Beta "Import from document" path (tier 1 rules parser) is the only place the app parses material itself.

## Links, photos and running out of room (Dec 5)

- **Links.** The prompt asks for official and map links, written as full `https` addresses inside `notes` (items) or `body` (guide notes). No field was added: the app turns an address in a guide note into a labelled tap target ("Open in Maps", or the site name). Map links use `https://www.google.com/maps/search/?api=1&query=PLACE+CITY`, which always resolve. The AI must never invent a link; with no browsing it gives only addresses it is certain of.
- **Photos are last and optional, and real.** A final `PHOTOS` rule asks, only when everything else is done and the AI can browse, for one line in an item's notes: `Photo: https://commons.wikimedia.org/wiki/File:Name.jpg`, a Wikimedia Commons file page and nothing else. The app never trusts the AI for the licence or credit. When the traveler taps **Download photos** on the Trip tab (the card appears only when such links exist), the app asks Commons for the file's licence and author, skips anything not CC0, public domain, CC BY or CC BY-SA (no NonCommercial or NoDerivatives), downloads a 900px copy (1.5 MB cap, at most 30 per tap), and keeps it in the device's Cache Storage (public photos are not put in the locked vault, so Today shows them without an unlock). The credit, licence and source page ride in the `PhotoRecord` (`credit`, `license`, `sourceUrl`, `cacheKey`); they show in the stop's photo credits and under the photo in the item detail. The photo line is hidden from displayed notes. Only `commons.wikimedia.org` and `upload.wikimedia.org` are contacted, only after the tap. Code: `src/services/commons-photos.ts`, `src/data/item-photos.ts`, `src/core/photo-lines.ts`.
- **Weaker AIs.** `IF YOU ARE RUNNING OUT OF ROOM` gives the drop order: days and bookings first, then checks, decisions and ideas, then guide notes (emergency and safety first), then links, then photos. A reply that stops uses `complete: false`.
- **Loose answers.** The intake form accepts loose text ("two weeks in the summer", "12/8 to 12/13"). The plan prompt tells the AI to pick concrete dates and record the choice in a guide note titled "What I assumed".

## Envelope and the rest of the document

- `format` and `version` (currently 1) identify the document; the reader is lenient about both.
- `contacts`: emergency contacts the traveler named, each with a name, relationship and phone. They land in the emergency contacts store.
- `leftovers`: anything the AI could not place, as `{about, text}`. Nothing the traveler gave is dropped; leftovers become Guide notes marked as the traveler's own words.

- Notes are brief: a few short `- ` bullet lines, never a paragraph (prompt rule USE NOTES).

## Location (optional, Dec 6)

Settings > Use my location is off until the traveler turns it on (`src/ui/location-settings.ts`). The app never reads the device position before that, except on an explicit tap. With it on, Today's map shows a pulsing "you are here" dot, stops are coloured done, here (green) or ahead, the path to the next stop glows and later legs are teal (`src/core/live-position.ts`). Ideas can sort by Closest to me, from the device position when shared, else from where the plan puts the traveler now. The position is read when needed and never stored or shared.

## Saved places files (Dec 6)

"Open a file" in the import hub also reads a map app's saved places: Google Takeout "Saved places" GeoJSON, a Google Maps list CSV (Title, Note, URL), KML and GPX waypoints (`src/parse/places-file.ts`). Each place becomes an idea on the bench through the normal review. Nothing is fetched; places without a pin simply have no coordinates.


## Updating a trip that is already in the app

A trip changes after the first import: the traveler edits stops by hand, books something new, or wants a day reworked. The app never stores the original file. It rebuilds the trip as an import file on demand (`exportTrip`, the same shape as this format), so the file always carries the traveler's own edits.

On the Add to this trip screen, **Copy: update my trip with my AI** copies a request that holds the current trip (or **Save my trip as a file for my AI** saves it to attach for long trips). The AI replies with a small file with `"update": true` at the top level that holds only what is new or changed:

- An entry with the same date and the exact title as one on the trip, with new times: a change.
- A new entry: an addition.
- An entry with `"status": "dropped"` and the exact title of a stop on the trip: a removal request. It is ticked in the review, moves the stop to Backup plans, and never cancels a booking.
- Anything the reply does not mention is unchanged. In an update, unmentioned stops are never listed as left out (in a full reply they still are, unticked).

The review shows the short list and Undo this import takes it all back. The prompt is `updatePromptText` in `src/parse/itinerary-json.ts`; its example (`UPDATE_JSON_EXAMPLE`) is parsed by `tests/update-by-ai.test.ts` so it cannot drift from the reader.

## Booking modes and their fields (Dec 21, 2026)

A booking may carry `"mode"` and then the fields that mode uses. `kind` stays the coarse type (`transport` for train, bus, ferry, cruise, car, taxi and transfer; `tour` for activity; `other` for event and restaurant). Only fields the confirmation states belong in the file; everything is text except party sizes, which are whole numbers from 1 to 99. An unknown mode is read as a plain booking with a warning. The table lives in `src/core/booking-fields.ts`, and the prompt, the card, the editor and the exported file are all built from it.

| mode | fields |
| --- | --- |
| train | serviceNumber, from, to, coach, seat, fareClass, platform |
| bus | serviceNumber, from, to, seat, platform |
| ferry | serviceNumber, vessel, from, to, deck, seat, cabin |
| cruise | vessel, serviceNumber, from, to, cabin, deck |
| car | vehicle, from, to |
| taxi, transfer | from, to, vehicle, partySize |
| event | venue, section, row, seat, entrance, ticketType, partySize |
| restaurant | partySize |
| activity | venue, language, partySize |

Example (fictional): `{"kind":"transport","mode":"ferry","provider":"Sample Ferries","vessel":"Sample Wave","from":"North Pier","to":"South Pier","deck":"3"}`.
These fields are the traveler's own booking data and never reach a share link or an edition.
