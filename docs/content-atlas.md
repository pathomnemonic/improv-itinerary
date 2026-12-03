# Content Atlas: raw content plan for a global product

Written Nov 28, 2026. This app is for any traveler, anywhere. Nothing in
this plan is scoped to one person's trip; the Southeast Asia fixture in
`src/data/` is development sample data, not a content target. This atlas
inventories every kind of raw content the product promises in UI-SPEC.md
consume, and for each: what it is, where the app uses it, the data shape,
launch vs later coverage, how it gets produced, and the quality gate
before it ships.

Two standing rules apply to every content type below:

- **Fictional or factual, never personal.** Generated sample data is
  fictional. Factual content (entry rules, emergency numbers, prices
  senses) is sourced and dated, never invented.
- **The model proposes, the record decides.** Per UI-SPEC.md, generated
  content never supplies a travel time, a duration the engine has not
  computed, or a requirement stated as current when its source is stale.

---

## 1. Survival phrase packs

**What.** Per country, the basic phrases a traveler needs offline:
greetings, thanks, directions, numbers, food needs, help and emergency.
Plus the Learn the trip feature draws its in context teaching phrases
from the same packs.

**Where used.** Essentials, the offline survival guide (quiet home, never
pushed); Tomorrow pack bundles the next country's key phrases; just in
time border cards surface "the phrases that matter" on entry.

**Data shape.** Exists today: `src/data/phrases.ts`.
`CountryPhrases { country, language, categories: Record<PhraseCategory,
Phrase[]> }`, `Phrase { en, local, romanized? }`, categories `greetings |
thanks | directions | numbers | food | help`. Lookup helpers
`phrasesFor(country)` and `phrasesForPlace(place)` already exist. Four
packs ship today (Thai, Khmer, Vietnamese, Hindi), roughly 29 entries
each. Extending the category set (transport, money, medical) is a type
change to `PhraseCategory` and must land as a model change, not by
stuffing entries into `help`.

**Launch language set, chosen by global traveler volume.** Ranked by
international arrivals and traveler flows, not by any one itinerary:

| Priority | Language | Why |
|---|---|---|
| Launch | Spanish | Most traveled language area after English: Spain plus Latin America |
| Launch | French | France is the most visited country on earth; also West Africa, Canada |
| Launch | Mandarin Chinese | Largest outbound traveler population; China, Taiwan, Singapore |
| Launch | Arabic (Modern Standard) | Middle East and North Africa; script plus romanization essential |
| Launch | Japanese | Top five destination; no shared script with English |
| Launch | Portuguese | Brazil plus Portugal, both high volume |
| Launch | Italian | Italy is a top three destination |
| Launch | German | Germany, Austria, Switzerland; large outbound population |
| Launch | Korean | Korea inbound and outbound both high |
| Launch | Hindi | India is a top growth destination; pack exists, needs review |
| Launch | Thai, Vietnamese | Existing packs; Southeast Asia is a top backpacker region |
| Launch | Indonesian | Bali alone justifies it |
| Launch | Turkish | Istanbul is a top three city destination |
| Later | Khmer (exists), Russian, Dutch, Greek, Polish, Malay, Burmese, Sinhala, Nepali, Swahili, Czech, Hungarian, Croatian, Ukrainian, Hebrew, Persian | Regional depth, added by demand |

**Entries per pack.** Target 50 per pack at launch quality: the current
six categories filled evenly (numbers complete 1 to 10, 20, 100, 1000;
help covering doctor, police, hospital, lost, and "call this number").
No pack ships below 40.

**Script and romanization rules.** Local script is mandatory wherever
the local script is not Latin; romanization is mandatory wherever the
script is not Latin, in the romanization a traveler can pronounce from
English spelling (the current packs' style, e.g. `sa-wat-dee`), not a
scholarly transliteration. Latin script languages with diacritics that
change meaning (Vietnamese quốc ngữ) carry no romanization, matching the
current file's rule. Politeness: entries use the neutral polite form a
stranger can safely say to anyone; gendered variants, where the language
forces a choice, get both forms as separate entries.

**Production.** Panel generation for the draft, then review (below).
Existing four packs are drafts by this standard, not finished content:
they were written for development and carry known formality residuals.

**Quality gate.** No pack ships on panel output alone. Each pack passes
a native level review (the panel's strongest models in a dedicated
correction pass, briefed as native speakers, plus a standing rule that
any entry flagged by either model is held, not averaged). Automated
checks: entry count per category, romanization present iff script is
non Latin, no duplicate English glosses inside a category, every entry
parses against the `Phrase` type. Emergency category entries get a
second independent pass; a wrong emergency phrase is the worst failure
this content can have.

---

## 2. Place catalogs for the itinerary builder

**What.** Per city, the candidate sights and activities the builder
offers in step 2 ("What to see"): each with an estimated duration, an
ideal time of day, a popularity signal, and filter tags.

**Where used.** The itinerary builder only. Picks become ordinary
`Item`s (anchors and bench) in the trip model; the catalog itself is
reference data, never copied into a trip until picked.

**Data shape.** No type exists yet. Proposed, as a new file
`src/data/places.ts` (reference data ships as data, like phrases):

```ts
interface PlaceCandidate {
  id: string;
  city: string;
  country: string;
  name: string;
  gloss: string;            // one line, see section 8
  durationMin: number;      // typical visit, engine may adjust, content proposes
  idealTime: 'early' | 'morning' | 'midday' | 'afternoon' | 'sunset' | 'evening' | 'any';
  popularity: number;       // proxy score, see below
  tags: ('nature' | 'social' | 'food' | 'history' | 'rest')[];
  photoRef?: string;        // licensed photo, see section 8
}
```

The tag set is the spec's filter set verbatim. Popularity is a proxy
from public review volume and ratings (per the spec), stored as a single
score with its source noted in the catalog build record, never shown to
the traveler as a raw number.

**Coverage.** Launch: the 60 most visited cities worldwide (roughly:
the top cities of Western and Southern Europe, East and Southeast Asia,
North America, plus Istanbul, Dubai, Sydney, Rio de Janeiro, Cape Town,
Marrakech, Cairo, Mumbai, Delhi). 25 to 40 candidates per city, about
1,800 candidates total. Later: 200 cities, long tail by demand, and
smaller places along popular routes (day trip towns near a covered
city).

**Production.** Panel generation per city against a fixed brief (the
city's genuinely most visited and most valued sights, not a top ten blog
list), cross checked between the two models: a candidate only enters
the catalog if both models name it or one names it and it verifies
against a public listing source. Durations and ideal times are content
proposals; per the spec's split of labor they are starting values the
assembly engine and the traveler can override.

**Quality gate.** Per city: candidate count in range, every candidate
has duration, ideal time, at least one tag, and a gloss; no candidate
that is permanently closed (checked at generation time and re checked
on catalog refresh); popularity scores from one consistent method per
catalog version, never mixed vintages. A city does not ship with fewer
than 20 verified candidates.

---

## 3. Dish to venue data

**What.** Per country, the dishes worth seeking out; per dish, well
reviewed venues known for that specific dish, located so the builder
can place a dish as a meal stop along the route the trip already takes.

**Where used.** Builder step 3 ("What to eat") and the meal stops it
places; Learn the trip teaches how to order the picked dish; Trip
Wrapped counts "dishes tried of the ones picked".

**Data shape.** No type exists yet. Proposed, `src/data/dishes.ts`:

```ts
interface Dish {
  id: string;
  country: string;
  name: string;          // local name plus common English name
  gloss: string;         // what it is, one line
  venues: DishVenue[];   // may be empty in early stages, see staging
}
interface DishVenue {
  placeName: string;
  city: string;
  area: string;          // neighborhood level is enough for routing
  note: string;          // why this venue for this dish
}
```

**Staging, because this is the weakest data link** (the spec says so
plainly). Stage 1, launch: dishes only, 8 to 12 signature dishes per
country for the top 30 food travel countries, no venues; the builder
places the dish as a meal stop near the day's cluster and the gloss
says what to look for. Stage 2: venues for the top 10 food cities
(Tokyo, Bangkok, Mexico City, Istanbul, Rome, Paris, Hanoi, Osaka,
Lima, Barcelona), 3 to 5 venues per dish. Stage 3: venues expand by
demand. A dish never claims a venue the data does not hold; an empty
`venues` array renders as "ask locally", never as a generated guess.

**Production.** Dishes: panel generation, two model agreement as with
places. Venues: curated from public review sources at generation time,
each venue's "known for this dish" claim needs a source a human could
recheck; no venue enters on model memory alone.

**Quality gate.** Dish list per country reviewed for the obvious misses
(a country list without its defining dishes fails). Venue entries carry
their check date; venues are re verified on the same refresh cadence
as the place catalog, and a venue that cannot be re verified drops to
dish only rather than lingering.

---

## 4. Entry and border requirement content

**What.** Per country: visa rules by traveler nationality class, arrival
forms, eVisa and visa on arrival mechanics, entry windows (a form that
opens a set number of days before arrival), cash and photo requirements,
exit rules. This is the content behind entry cards and the readiness
checklist.

**Where used.** Essentials entry cards (one per country, with window
state); the readiness generator, which turns rules plus a real
itinerary into specific `Check`s with deadlines; just in time border
cards the day before entry and on arrival.

**Data shape.** No type exists yet; `Check` exists in
`src/core/types.ts` and is what the generator emits. Proposed rule
record, `src/data/entry-rules.ts`:

```ts
interface EntryRule {
  country: string;             // ISO country name as used in Trip.destinations
  appliesTo: string;           // nationality class, e.g. 'US passport'
  requirement: 'visa-free' | 'evisa' | 'visa-on-arrival' | 'visa-required' | 'arrival-form';
  summary: string;             // one line for the entry card
  detail: string;              // the mechanics: where, how, what to carry
  windowOpensDaysBefore?: number;  // arrival form windows, e.g. 3 or 7
  feeNote?: string;            // amount and currency, or 'exact cash' style note
  sourceUrl: string;           // the OFFICIAL government or immigration page
  verifiedAt: string;          // ISO date the rule was checked against the source
}
```

One rule set per (country, major nationality class). Launch classes:
US, UK, EU Schengen, Indian, Australian, Canadian passports, the
classes covering the large majority of the app's likely users; the
record structure does not hardcode the class list.

**Coverage.** Launch: 40 countries, the top destinations by
international arrivals, every country in the launch place catalog's
regions at minimum. Later: 100 plus countries, nationality classes
added by demand.

**Freshness and sourcing policy. This content goes stale; the policy
is part of the data, not a hope.**

- Every rule carries `sourceUrl` (official source only: government,
  immigration, or the official eVisa portal; never a blog, an agency,
  or a news article) and `verifiedAt`.
- A rule older than 90 days is **stale**: the entry card still shows,
  but labeled with its check date and worded as guidance ("checked
  March 2026; confirm before you fly"), never as settled fact.
- A rule older than 180 days is **expired**: the readiness generator
  emits a "confirm entry requirements" check instead of the specific
  rule based check. The generator never builds a deadline on an
  expired rule.
- Refresh is a scheduled panel plus source pass over the official
  pages, oldest rules first; a refresh that cannot reach the official
  source leaves `verifiedAt` untouched (no silent date bumps).
- Rule changes are data changes with a diff review; a changed window
  or fee is exactly the class of edit that gets a second reader.

**Production.** Panel drafting against the official source page for
each country (the source is in the brief, not the model's memory),
then the freshness fields are set from the actual check date.

**Quality gate.** No rule ships without `sourceUrl` and `verifiedAt`;
an automated lint over the data file enforces both, plus window values
present exactly when the requirement is an arrival form. Spot rule:
any rule whose summary and detail disagree fails review.

---

## 5. City safety, scam, and emergency notes

**What.** Per city: the specific scams and safety notes for that city
(the temple scam note, the market bargaining note), plus per country
emergency numbers, and the toolkit facts (money, plugs, data, time
zones). Per the spec, the note lives on the place category and the
city, written once, reused everywhere it applies.

**Where used.** Essentials (emergency numbers with tap to call,
embassies and hospitals, safety and scam notes per city, toolkit);
just in time place triggers (opening a temple item in that city
surfaces its scam note inside the expansion); city notes pin to the
top of the first day in that city.

**Data shape.** No type exists yet. Proposed, `src/data/city-notes.ts`:

```ts
interface CityNote {
  city: string;
  country: string;
  category: 'temple' | 'market' | 'transport' | 'nightlife' | 'general';
  note: string;            // two or three sentences, concrete, no fearmongering
  verifiedAt: string;      // ISO date
}
interface CountryEssentials {
  country: string;
  emergency: { police: string; ambulance: string; fire: string; touristPolice?: string };
  currency: string;        // name, code, cash vs card sense
  plugs: string;           // plug types and voltage
  dataNote: string;        // eSIM and SIM sense
  verifiedAt: string;
}
```

Emergency numbers are facts, sourced from official or embassy pages,
and carry `verifiedAt` under the same staleness labeling as section 4.

**Coverage.** Launch: every city in the launch place catalog gets at
least a `general` note plus the category notes its sights imply (a
city with temple sights gets a temple note); every launch country
gets a `CountryEssentials` record. Later: category depth per city
grows with the catalog.

**Production.** Panel generation per city, briefed to be specific
(named places, named mechanics of the scam) or not ship: a generic
"beware of pickpockets" note fails the brief everywhere on earth.

**Quality gate.** Specificity check (the note must name something a
generic template could not), tone check (practical, never alarmist),
emergency numbers verified against a second source at generation
time. Notes carry `verifiedAt` and follow the section 4 staleness
labels.

---

## 6. Bundled fallback illustration library

**What.** The app's own cheerful cartoon illustrations, shipped in the
app, shown when a place photo cannot be pulled (generic item, no
listing, offline), and reused as album gap fillers. Matched to the
item by kind and by the words in its title. Labeled as illustration by
style alone; never pretends to be a photograph.

**Where used.** Item expansions (behind the photo), journey stop
cards, album gaps.

**Data shape.** Exists in embryo: `src/ui/expansion.ts` defines
`FallbackArtKey` (currently `sunrise | temple | market | waterfall |
train | food | beach | mountain | generic`) and `fallbackArtKey(item)`
matching whole title words via `ART_WORDS`, with scenes drawn as
inline SVG in one consistent style (400 by 225, fixed bright colors,
no text). The library grows by adding keys, word lists, and scenes;
the matching mechanism does not change.

**Subjects needed.** Four families:

- **By item kind and booking subtype (10):** flight, stay, tour,
  transport (generic), event ticket, appointment, booking generic,
  anchor generic, bench Idea, rest/do nothing (a protected gap still
  deserves art).
- **By transport (12):** train and night train, bus, ferry, boat,
  tuk tuk, motorbike, bicycle, taxi, metro, cable car, walking,
  airport.
- **By activity (about 40):** sunrise, sunset, temple, church,
  mosque, shrine, palace, museum, market, bazaar, cooking class,
  massage and spa, circus and theatre, music venue, bar and
  nightlife, cafe, bakery, street food, fine dining, shopping,
  viewpoint, hike, cave, waterfall, river, lake, garden, park, zoo
  and animals, cooking, class and workshop, sports match, festival,
  beach, island, snorkeling, diving, surfing, ski, desert, hot
  spring, bath house, library, coworking, interview and call.
- **By landscape and weather (about 15):** mountain, volcano,
  jungle, rice terraces, snow, rain, storm clearing, city skyline,
  old town, village, harbor, bridge, lighthouse, farmland, night
  sky.

**Count estimate.** Launch: about 60 scenes (the 9 existing keys
counted in), covering every kind, every transport, and the top 30
activities. Later: 200 plus, the spec's "hundreds more categories over
time", added by watching which titles fall through to `generic` in
real trips (a fallthrough report is the commissioning list).

**Art direction.** One world: flat shapes, bright fixed palette per
scene family, no text inside the art, no people rendered as anything
but the app's simple traveler figure where a figure is needed, the
little backpacker motif reusable as a cameo. Scenes must read at
card size and at album page size.

**Production.** Commissioned as SVG scene definitions in the existing
code format (panel generated drafts, human art pass before ship; a
scene that does not match the house style is redrawn, not shipped
close enough).

**Quality gate.** Style consistency review per batch (same palette
logic, same line weight), the matcher test suite extended per key
(title words map to the right scene, including the tricky pairs:
sunset goes to sunset not sunrise, night train to train), and a
coverage report: percentage of a realistic title corpus that avoids
`generic`, target 90 percent at launch.

---

## 7. Fictional sample trips for first run

**What.** One complete, tappable sample trip per major world region,
loaded at first run so a new user sees a real day view, swap decks,
expansions, checks, and an album shape before importing anything.

**Hard rule.** Fictional data only, always: invented traveler, invented
booking references in the scrubbed test formats, real cit
...[truncated 13571 chars]