# Import format battery: open fix items (Dec 7, 2026)

`tests/import-battery.test.ts` runs 28 fictional fixtures (`tests/fixtures/import-battery.ts`) through the on device import path (`parseTier1`, `emlToText`, `parseIcs`). Each fixture carries its expected parse. `KNOWN_MISSES` lists the ids below; the test fails if a listed one starts passing (remove it) or an unlisted one fails.

Fixed by the battery: a pasted text that begins with a `Subject:` line but has no blank line was read as a mail and lost its body (`looksLikeEml`); French, Spanish, Portuguese, German and Italian month spellings (`juin`, `juil`, `de`/`del` connectors); CJK dates (`2027年6月14日`); compact `14JUN27`; German, French, Italian and Spanish booking reference labels; free flow rail bookings (station pair plus a date and time range, en, de, nl), Dutch and German booking labels, French and German month spellings in stay and train dates; German stay labels (Anreise, Abreise, Nächte); French and German "à/um HH:MM, arrivée/Ankunft HH:MM" time ranges.

| Fixture | Miss | Fix item |
|---|---|---|
| air-ja | "NH112 東京(HND) → 大阪(ITM)" | accept CJK city names before an airport code in parentheses |
| air-pdf-columns | `14JUN27 0645 1005` column row | compact date plus bare four digit times |
| ferry-en, bus-en | free flow ferry and bus text (no Depart/Arrive labels) | the same station pair plus time range reader the rail path now has, for ferry and bus operators |
| event-ticket | venue and event lines without labels | Venue/Doors/Event heading pattern |

Anything these miss still reaches tier 2 and 3 and lands in the review queue; none is applied silently.
