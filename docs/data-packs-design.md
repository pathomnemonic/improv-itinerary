# Data packs: delivery design

Settled Dec 20, 2026 by a two model panel consult (Claude Opus and GPT, replies saved in the fix round record at panel-packs/design-data-pack-delivery-reply.md; pack contents from the earlier consult at panel-packs/data-packs-panel-reply.md). This document states the owner's condition and ruling, the design the two models agree on, and the points they disagreed on, which stay open for the reviewing session. No build is commissioned until that review is done.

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

A multi country trip offers all of its countries in one sheet, each downloaded independently: one country's failure never blocks another's. A country the traveler declines is not offered again on the same trip; it is offered again if a second trip goes there. Before a trip starts, the app reminds the traveler about packs not yet downloaded while they still have a connection.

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

These are not settled. The reviewing session decides them.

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
