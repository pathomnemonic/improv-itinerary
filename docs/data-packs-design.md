# Data packs: delivery design

Settled Dec 20, 2026 by a two model panel consult (Claude Opus and GPT, replies saved in the fix round record at panel-packs/design-data-pack-delivery-reply.md; pack contents from the earlier consult at panel-packs/data-packs-panel-reply.md). This document states the owner's condition and ruling, the design the two models agree on, and the points they disagreed on. Section 6 records the design review read from the owner's Claude session "Code review and cleanup" on Dec 20, 2026: its verdict, its rulings on the open points, the conflicts and gaps it found, and the owner's ruling on bundled data. No build is commissioned until the gaps in section 6.4 are closed. No implementation has started.

## 1. The owner's condition

No country data ships inside the app. A traveler gets a country's data only when their trip actually goes to that country: the pack downloads for that country, and after the download it works fully offline. Nobody carries data for countries they never visit. The app itself ships only the reader, the download machinery, the pack schemas, and generic guidance that names no country.

## 2. The one exception (owner's ruling, Dec 20, 2026)

One exception, and only one: a small emergency numbers table for all countries is built into the app. It carries, per country, the local emergency number and one embassy phone number. It is about 15 KB in total. Its scope is fixed: life safety only. It never grows to cover any other kind of data, however small that data is. Both models proposed this exception independently, for one reason: the app already shows emergency numbers on the Lifeline screen, and under downloads only, a traveler who lands somewhere unexpected, or loses connection before a first download, would lose the one piece of data that matters most in a crisis.

## 3. The settled design

### What starts a download

A download is offered once a destination is confirmed. It is never a silent automatic fetch. The three trigger paths:

- **An import names a country.** The AI import resolves the trip's countries; when the traveler accepts the import, the app offers the packs for those countries, each with its size, with a download all choice and a later choice. A country the parser only guessed at is shown as a guess, and a country that is only a connection or transit point is marked as one, so the traveler can leave it out.
- **Trip creation.** A trip created by hand with a chosen destination country offers that country's pack the same way.
- **A country is added later.** Adding a leg in a new country to an existing trip offers that country's pack, scoped to the new country only. Removing a destination removes the trip's link to the pack, not the pack itself.
- **Manual pick.** A country packs screen (under Settings, and linked from trip screens) lists downloaded packs, packs linked to the traveler's trips, and the full country list, so a pack can be fetched for any reason, including a country the import missed.

A multi country trip offers all of its countries in one sheet, each downloaded independently: one country's failure never blocks another's. A country the traveler declines is not offered again on the same trip; it is offered again if a second trip goes there. There are no timed reminders about packs. A missing pack shows up as readiness state on the trip and as a trip health finding, while the traveler still has a connection to do something about it.

### Where packs live, and how versions work

Packs live on the app's existing Supabase backend as versioned files. A manifest tells the app what exists and what is current. The app checks the manifest when it has a connection, compares versions against the packs it holds, and learns about newer versions and corrections that way. Corrections are published as new versions, never by overwriting a published file, so a held pack is never changed under the traveler. Every downloaded file is checked against its recorded hash before it is installed, and installation is atomic: a failed or interrupted install never destroys the working copy already on the phone. Pack content is rendered as data, never as executable markup. Each record inside a pack carries its source and the date it was checked, and the app shows those dates where the distinction matters, because no server can push a correction to a phone with no connection.

### How packs are keyed

Two kinds of pack:

- **Country packs**, keyed by country: plugs and voltage, money norms, entry rules, medication legality, the embassy directory, and the other country facts listed in section 5.
- **Language packs**, keyed by language: traveler phrases, show cards, sign and menu decoding, and the script guide. A language pack is downloaded once and shared by every country that uses it.

Each country entry names the languages that belong with it and which one is primary. Downloading a multi language country offers its language packs with the primary one pre chosen; a language already on the phone is not downloaded again. Country specific wording differences ride in a small country overlay on top of the shared language pack, not in a copied pack. Shared language content is allowed because a confirmed destination needs it; it never becomes a reason to download facts about other countries where the language is spoken.

### Size and storage on the phone

Plan on roughly 0.5 to 2.5 MB downloaded per typical country across all of its packs, less for a small country, more for a country where the traveler takes several language packs. Installed packs live in the app's own persistent storage, never in a cache the system can clear, because the only offline copy must survive. The phone keeps a small index of what is installed, at what version, and which trips use it.

### Removing a pack

Packs are removable per country, from the trip screen and from the country packs screen. Removing unlinks the pack from that trip; the files are deleted only when no other trip still uses them, and shared language packs stay while any saved country needs them. The removal screen states the space actually freed. Nothing is ever silently removed for a trip that is upcoming or under way.

### When a pack was never downloaded

The app says so plainly. The country screen shows an explicit not downloaded state: the pack has not been downloaded, a connection is needed to get it, and what the pack would have contained. There is no invented answer and nothing dressed up as loading. Lifeline in that state shows generic guidance only: use the phone's own emergency call screen, ask someone nearby to contact local services, and open any emergency information the traveler saved in the trip. On top of that generic guidance, the one built in table from section 2 still gives the local emergency number and the embassy phone.

### Build order

Slice 1 is the practical country facts pack, end to end: an accepted import or a created trip confirms a destination, the pack is offered, it downloads, verifies, and installs, the trip shows its offline readiness, the facts read from local storage in airplane mode, a published correction is discovered and applied, and the pack can be removed without touching the itinerary. Slice 1 runs on a few hand verified pilot countries. It deliberately leaves out every other pack type: no entry rules, no medication legality, no embassy directory, no language packs, no phrase audio, no delta updates (whole file replacement is enough at these sizes). The next slice after that is one shared phrase pack used by two countries, to prove language sharing, overlays, and removal that respects other trips.

## 4. Open points: where the models disagreed

These were not settled by the panel. The reviewing session ruled on them; its rulings are in section 6.2 and govern where they differ from the text above. This section stays as the record of what was open.

- **Manifest shape.** One model proposed a single global manifest file listing every country and language pack, fetched whole on launch (under 50 KB) and compared locally. The other proposed a manifest per pack, with release records and a channel pointer on the backend, and an update check that sends only the list of installed packs and gets answers only for those, objecting on principle to downloading a worldwide index to find one update. The second also separates navigation metadata (a country name index for the manual picker) from country content; the first folds names into the global manifest.
- **On device storage and search.** One model stores each pack as a plain JSON file as the source of truth and builds SQLite full text search tables from it, so phrases and sign vocabulary are searchable offline. The other stores installed content as app private files with a SQLite index for metadata, references, and active version pointers, and does not settle a search layer. Whether full text search ships, and what it indexes, is open.
- **Trigger mechanics.** Both agree a download follows a confirmed destination and never a guess or a border crossing. They differ on the last step: one puts an offer sheet in front of every download, each time, with declines remembered per trip; the other queues the download automatically once the destination is accepted, with WiFi only and pause settings as the consent mechanism. Section 3 states the agreed line (offered, not silent); the exact consent step is open.
- **Pack granularity.** One model makes one file per country and one per language. The other splits a country into sub packs (core facts, entry, medication rules, embassies) with separate versions and dependency lists, so a correction to one part does not reissue the rest. This interacts with the manifest question.
- **Update behaviour.** One model allows small updates to download silently on WiFi, with a badge otherwise, and a priority flag for critical corrections. The other has corrections follow the traveler's network settings, with safety corrections getting a prominent notice and an immediate attempt, and adds a withdrawn state: a release the publisher marks as do not rely on this version. Whether any update is ever silent, and whether withdrawal exists, is open.
- **Slice 1 scope.** One model's first slice ships complete country packs, including entry rules, medication legality, and embassy contacts, for five countries. The other holds the high stakes packs back and ships practical facts only, for two or three pilot countries. Section 3 follows the narrower slice; the reviewer should confirm that choice rather than inherit it.
- **Size estimates.** One model estimates about 150 KB for a typical country with its language, and 300 to 500 KB for a complex multi language country. The other budgets 0.5 to 2.5 MB downloaded and 2 to 8 MB installed per typical country. Section 3 plans on the larger figures. A representative corpus must be measured before any size is claimed in product copy.
- **Pre trip reminders.** One model proposes reminder cards at 7 days before, 2 days before, and the day of departure. The other relies on readiness states on the trip and says nothing about timed reminders. Open, and small.

## 5. What each pack contains

From the earlier packs consult, briefly. Both models' lists are merged here; the last three items were proposed by one model only and are marked.

- **Practical country facts.** Plug types, voltage and frequency, adapter versus converter, SIM and eSIM practicalities, typical WiFi availability, driving side of the road.
- **Money norms.** Currency name, symbol and denominations, cash versus card expectations, tipping by context (restaurant, taxi, porter, guide), bargaining norms, common money scams, ATM guidance.
- **Entry and documents.** Visa on arrival availability by passport nationality, documents immigration typically asks for, customs allowances and prohibited items, overstay penalties. Presented as guidance with conditions and check dates, never as a personal clearance.
- **Medication and health.** Common medications that are controlled or banned in the country, whether a prescription or doctor's letter is required, required and recommended vaccinations, rabies post exposure basics, tap water safety, altitude thresholds. Framed as known restrictions, never as cleared to carry.
- **Phrases and show cards** (language pack). A curated set of short phrases by situation (transport, food, medical, police, numbers), each in local script with a pronunciation guide, plus large pre composed cards meant to be shown to another person, including cards that ask the other person to write or point to an answer.
- **Sign and menu decoding** (language pack). A recognition vocabulary for the words on signs, tickets, doors and labels (departures, exit, cash only, occupied, push, pull), plus a script decoder card for non Latin scripts.
- **Embassy and consulate directory.** Addresses, phone numbers and after hours numbers for the traveler's own country's missions, what an embassy can and cannot do, and the nearest mission when the country has none.
- **Cultural norms, etiquette and law.** Dress codes for religious sites, greeting norms, photography restrictions, alcohol and drug laws, legal status and safety notes for LGBTQ travelers, religious observances that change opening hours.
- **Numbers, dates, addresses and units.** Local digits and number words, decimal and thousands separators, date and time formats, address order, floor numbering, unit conversions, clothing and shoe size charts.
- **Holidays and business hours.** Public holidays for the current and next year, which days form the local weekend, typical hours for banks, post offices and shops, and the events where everything closes.
- **Time zones and calling codes.** Offsets and daylight saving rules, country dialing codes, and how to place a local versus an international call from inside the country.
- **Transit and arrival notes** (one model only). How arrival and local transit actually work in a place: where tickets are bought, what must be validated, what a first ride looks like.
- **Disruption playbooks** (one model only). Offline step by step guidance for when a plan breaks: missed connection, lost passport, cancelled leg, no working phone.
- **Food and dietary communication** (one model only). Allergy and dietary cards held to a higher checking standard than ordinary phrases, plus common dish and ingredient vocabulary.

Both models also agreed on what never becomes a pack: restaurant and hotel listings, transit schedules and fares, live safety or crime data, maps and points of interest databases, exchange rates, and visa application procedures. All of those go stale faster than a downloaded pack can be corrected, or need a connection by their nature.

## 6. Design review (Dec 20, 2026)

Read from the owner's Claude session "Code review and cleanup" on Dec 20, 2026.

### 6.1 Verdict

The design is sound and buildable on, with one blocking conflict, several gaps, and the rulings below. No implementation has started.

### 6.2 Rulings on the open points

- **Manifest.** One global manifest. It is small, and it is answered with ETag and 304 handling, so the server learns nothing about what the traveler holds. A per pack check that sends the installed list would itself leak the itinerary, so that shape is rejected. Manifest entries carry `files: [{part, version, hash, size}]` from day one, so a country can split into sub packs later without a breaking change.
- **Storage.** Plain JSON. No SQLite full text search. A pack is 0.5 to 2.5 MB, so an in memory index at load is fast enough; the web build would need wasm FTS5 otherwise. Keep a small installed index record in the existing repo. Revisit only on measured need.
- **Trigger.** One offer sheet per confirmed destination set, a single Download all button, size shown per country, declines remembered, WiFi only by default, and no automatic queueing of first downloads.
- **Updates.** Manifest checks are silent. Updates to packs already held run on WiFi by default, with a visible Updated line. A safety correction gets a prominent notice and an immediate attempt. The withdrawn state is in the schema from the start.
- **Granularity.** One file per country and one per language in slice 1.
- **Slice 1 scope.** Confirmed narrow: practical facts only, two or three hand verified pilot countries.
- **Sizes.** Plan on the larger estimates. No size figure goes in product copy until a representative corpus is measured.
- **Reminders.** None timed. Missing packs surface as readiness state and as a trip health finding.

### 6.3 Conflicts and required design changes

- **Bundled country data already in the app (the blocking conflict).** The app already bundles about 436 KB of country data: Essentials for 25 countries, phrases for 22, money and customs for 30, plus entry rules, embassies, dishes, airports, readiness rules, and the places catalog. That bundled content feeds arrival mode, Lifeline, the Tomorrow pack, phrase of the day, packing, passport watch, and city readiness. Migration rule: bundled content stays until a pack for that country is published, verified, and downloadable; each topic then moves out in its own slice. **Owner ruling, Dec 20, 2026:** the bundled data stays in the app for his Dec 27, 2026 trip and for the store build before it. Each country's data moves out only once that country's pack is published, verified, and downloadable, topic by topic in its own slice, exactly as the migration rule above states. One part of that bundled content is excepted from the migration rule: the places catalog stays bundled permanently under the owner ruling in section 6.5 and never moves into the per country downloads.
- **The emergency table changes Lifeline's rule.** Today Lifeline shows no emergency block when a day's country has no Essentials entry. The built in table replaces that rule, so its tests and its lock screen image change with it. The embassy phone is the traveler's own country's mission, keyed by passport country as well as destination.
- **No country field on a trip.** A trip has no country field and none should be added. Countries derive from destinations and places through the shared gazetteer. Pack to trip linkage lives in the device local pack index (trip ID to country codes), never in types.ts, and is never synced or shared.
- **Pack storage sits behind capabilities.** Pack storage sits behind capabilities.ts: app files on native, IndexedDB on web, which must request persistent storage as services/vault.ts already does. Packs stay out of trip exports and out of the safety copy. The index must be rebuildable by scanning what is installed.
- **Sync and accounts.** Sync being off must not block pack downloads, and packs need no account. Packs are public unauthenticated files on their own network path, with their own consent switch.

### 6.4 Gaps that would block a build, to close before commissioning

- **Download privacy, stated in this design.** No identifiers, no auth headers, immutable files on a CDN, and nothing that reveals installed packs to the server.
- **Schema and authenticity.** The manifest and pack schema fields (version, hash, size, minAppVersion, withdrawn, severity, parts list), plus authenticity: a signature or a pinned hash chain, since hashes served from the same host prove integrity, not authenticity.
- **The offer flow's home.** Reuse the import review queue and the city readiness surface. Pack missing becomes a trip health finding, not a new reminder system.
- **Content authority.** Who writes and checks facts, and how each record carries its source and checked date. Existing Essentials content is a source, not a verification.
- **Version and format compatibility.** How the app behaves across pack versions and format changes.
- **Language overlay precedence.** What wins when two held countries conflict on a shared language overlay.
- **Slice 1 acceptance tests.** Airplane mode reads, hash mismatch install failure, interrupted install recovery, and a correction round trip.

### 6.5 Places catalog: stays bundled (owner ruling)

**Owner ruling, Dec 20, 2026:** the places catalog in src (places.ts, about 150 KB, country keyed, ranked into the bench) stays bundled in the app as a named exception, alongside the emergency numbers table. It does not join the per country downloads, and the migration rule in section 6.3 does not apply to it. It stays bundled permanently, unless the owner rules otherwise.


## 7. Owner's rulings of Dec 21, 2026 and slice 1 build record

The gaps listed in section 6.4 were closed by the owner's rulings of Dec 21, 2026, stated in the build commission for slice 1 (Part 1 section 2 of the data packs slice 1 bundle). Slice 1 is built to those rulings. Where Part 1 and this document disagree, Part 1 governs. The rulings:

(a) Downloads happen only on an explicit tap, never in the background.
(b) Packs are signed (ECDSA P-256 with SHA-256). A tampered pack is rejected.
(c) Each topic inside a pack names its source.
(d) An installed pack's data wins over the bundled data for its country.
(e) The download offer appears only in trip setup, for the country that trip visits.
(f) Slice 1 must pass the acceptance tests in the build commission's section 11.

Slice 1 scope: practical country facts only (plugs, connectivity, driving, money). Two pilot countries: Portugal and Japan. No entry rules, no medication legality, no embassy directory, no language packs, no delta updates, no Settings country packs browser, no timed reminders.

Slice 1 files: src/core/data-pack.ts, src/services/data-packs.ts, src/ui/data-pack-offer.ts, packs/portugal.json, packs/japan.json, packs/manifest.json, tools/build-pack-manifest.mjs, tests/data-packs.test.ts.
