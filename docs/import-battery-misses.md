# Import format battery: open fix items (Dec 7, 2026)

`tests/import-battery.test.ts` runs 28 fictional fixtures (`tests/fixtures/import-battery.ts`) through the on device import path (`parseTier1`, `emlToText`, `parseIcs`). Each fixture carries its expected parse. `KNOWN_MISSES` lists the ids below; the test fails if a listed one starts passing (remove it) or an unlisted one fails.

Fixed by the battery: a pasted text that begins with a `Subject:` line but has no blank line was read as a mail and lost its body (`looksLikeEml`); French, Spanish, Portuguese, German and Italian month spellings (`juin`, `juil`, `de`/`del` connectors); CJK dates (`2027年6月14日`); compact `14JUN27`; German, French, Italian and Spanish booking reference labels; free flow rail, ferry and bus bookings (station pair plus a date and time range, en, de, nl), Dutch and German booking labels, French and German month spellings in stay and train dates; German stay labels (Anreise, Abreise, Nächte); French and German "à/um HH:MM, arrivée/Ankunft HH:MM" time ranges.

No open misses: `KNOWN_MISSES` is empty and every fixture parses as expected. The last three closed Dec 7: CJK city names before an airport code, four digit clocks after Dep and Arr labels, and an unlabeled "Title at Venue" event ticket with doors and show times. The event fix also uncovered a real bug: the abbreviation `Jul` was not read as a month by the stay date reader (only `July`, `Juli`, `Julho`).

New fixtures that miss go back into this table.

Anything these miss still reaches tier 2 and 3 and lands in the review queue; none is applied silently.
