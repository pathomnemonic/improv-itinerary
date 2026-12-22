// Builder catalog: candidate sights and signature dishes the itinerary
// builder offers. Reference data only; nothing here is copied into a trip
// until the traveler picks it. Durations are honest typical visits, and
// popularity is a 1 to 5 proxy from public review volume and ratings.
// Glosses are one plain line each, at most 140 characters.
//
// Coordinates (lat/lng on each candidate) come from OpenStreetMap data
// via the Nominatim search service, looked up per candidate by name
// plus city plus country in November 2026 and accepted only when the
// result landed within 100 km of the city's own Nominatim centroid;
// 371 of 372 candidates resolved. The one null (a pasta making class)
// is an activity with no fixed venue. Route and neighborhood picks are
// pinned to a real point on the route or in the neighborhood (a
// terminus, a departure pier, the district itself), never invented.

import { PLACE_HOURS } from './place-hours';
import { countryKey } from './phrases';

export type IdealTimeOfDay = 'morning' | 'afternoon' | 'evening' | 'any';
export type PlaceTag = 'nature' | 'social' | 'food' | 'history' | 'rest';

export interface PlaceCandidate {
  id: string;
  city: string;
  country: string;
  name: string;
  // A shorter form of the name for tight labels (the journey's
  // thought clouds): an honest shortening of the real name, the way
  // the place itself is commonly shortened, never an invented
  // nickname. Absent when the name is already short.
  shortName?: string;
  // Extra needles that identify this place in a traveler's own
  // words for an item (a "Pastel de nata stop in Belém" IS the
  // Pastéis de Belém bakery), used when matching bench items to
  // catalog places for their short names.
  match?: string[];
  gloss: string; // at most 140 characters, plain words
  estimatedDurationMin: number;
  idealTimeOfDay: IdealTimeOfDay;
  popularity: number; // 1 to 5, from public review volume as a proxy
  tags: PlaceTag[];
  indoor: boolean;
  // Coordinates from OpenStreetMap data, looked up per candidate with
  // the Nominatim search service (name plus city plus country) and
  // accepted only when the result landed within 100 km of the city's
  // own Nominatim centroid. Null when the lookup found nothing
  // unambiguous; the builder places those by priority order alone and
  // charges them no travel time, rather than inventing a position.
  lat: number | null;
  lng: number | null;
  // Opening hours from OpenStreetMap, present only where the
  // enrichment (tools/enrich-place-hours.mjs) matched this candidate
  // to an OSM element that carries an opening_hours tag; the raw tag
  // value, evaluated locally at render time. Absent for most places,
  // and every surface treats the absence as nothing at all: no row,
  // no placeholder. Never filled from anywhere but that element's
  // own tag.
  openingHours?: string;
  // The OSM element openingHours came from, as type/id (for example
  // "way/24341353"), recorded beside the hours so no hours exist in
  // the app without their source. Present exactly when openingHours
  // is.
  osmRef?: string;
}

// What a dish typically costs, judged against local prices for a
// typical serving in the record's own city: 'low' is cheap by that
// city's standards, 'mid' is ordinary, and 'high' is a splurge there.
// The band is relative to the city's own prices, never to the
// traveler's home currency.
export type PriceBand = 'low' | 'mid' | 'high';

export interface DishSeed {
  country: string;
  city: string;
  dish: string;
  dishLocalName: string;
  venueArchetype: string; // the kind of place to look for, not a named venue
  orderThis: string;
  priceBand: PriceBand;
  localTest: string; // how a local judges whether it is the real thing
}

export const PLACE_CANDIDATES: PlaceCandidate[] = [
  // ---- Lisbon, Portugal ----
  { id: 'lis-belem-tower', city: 'Lisbon', country: 'Portugal', name: 'Belém Tower', gloss: 'A small stone fortress on the river, built when Portuguese ships were setting out to cross the oceans.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 38.691586, lng: -9.215929 },
  { id: 'lis-jeronimos', city: 'Lisbon', country: 'Portugal', name: 'Jerónimos Monastery', gloss: 'A vast carved stone monastery in Belém, with a quiet cloister and the tomb of Vasco da Gama.', estimatedDurationMin: 90, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: true, lat: 38.697753, lng: -9.205591 },
  { id: 'lis-pasteis-belem', city: 'Lisbon', country: 'Portugal', name: 'Pastéis de Belém bakery', shortName: 'Pastéis de Belém', match: ['pastel de nata', 'pastéis', 'pasteis'], gloss: 'The original custard tart bakery, serving warm tarts from the oven since 1837.', estimatedDurationMin: 30, idealTimeOfDay: 'morning', popularity: 5, tags: ['food'], indoor: true, lat: 38.697480, lng: -9.203320 },
  { id: 'lis-tram-28', city: 'Lisbon', country: 'Portugal', name: 'Tram 28 ride', gloss: 'The famous yellow tram that rattles through the old quarters, up hills too steep for buses.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 4, tags: ['social'], indoor: true, lat: 38.717500, lng: -9.135793 },
  { id: 'lis-alfama-se', city: 'Lisbon', country: 'Portugal', name: 'Alfama lanes and Lisbon Cathedral', shortName: 'Lisbon Cathedral', gloss: 'The oldest quarter of the city: laundry strung over lanes, and the plain stone cathedral at its heart.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 4, tags: ['history'], indoor: false, lat: 38.709818, lng: -9.132800 },
  { id: 'lis-sao-jorge', city: 'Lisbon', country: 'Portugal', name: 'São Jorge Castle', gloss: 'The hilltop castle above Alfama, with peacocks on the walls and the whole city below.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['history'], indoor: false, lat: 38.713926, lng: -9.133483 },
  { id: 'lis-tile-museum', city: 'Lisbon', country: 'Portugal', name: 'National Tile Museum', gloss: 'Five centuries of Portuguese tiles in a gilded convent, including a tile panorama of old Lisbon.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history'], indoor: true, lat: 38.724724, lng: -9.113914 },
  { id: 'lis-oceanario', city: 'Lisbon', country: 'Portugal', name: 'Oceanário de Lisboa', shortName: 'Oceanário', gloss: 'One of Europe’s best aquariums, built around a single huge ocean tank with sharks and rays.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['nature'], indoor: true, lat: 38.763520, lng: -9.093716 },
  { id: 'lis-lx-factory', city: 'Lisbon', country: 'Portugal', name: 'LX Factory', gloss: 'An old factory village under the bridge, now bookshops, street art, cafés and small stores.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 3, tags: ['social', 'food'], indoor: false, lat: 38.702600, lng: -9.178662 },
  { id: 'lis-time-out', city: 'Lisbon', country: 'Portugal', name: 'Time Out Market', gloss: 'A big food hall where many of the city’s best kitchens serve small plates under one roof.', estimatedDurationMin: 90, idealTimeOfDay: 'evening', popularity: 4, tags: ['food', 'social'], indoor: true, lat: 38.707093, lng: -9.145897 },
  { id: 'lis-fado', city: 'Lisbon', country: 'Portugal', name: 'Fado night in Alfama', gloss: 'An evening of fado, Portugal’s mournful guitar songs, in a small candlelit Alfama tavern.', estimatedDurationMin: 120, idealTimeOfDay: 'evening', popularity: 5, tags: ['social'], indoor: true, lat: 38.711770, lng: -9.128380 },
  { id: 'lis-miradouro-monte', city: 'Lisbon', country: 'Portugal', name: 'Miradouro da Senhora do Monte', shortName: 'Senhora do Monte', gloss: 'The highest viewpoint in the city, a quiet terrace facing the castle and the sunset.', estimatedDurationMin: 45, idealTimeOfDay: 'evening', popularity: 4, tags: ['nature', 'rest'], indoor: false, lat: 38.719078, lng: -9.132911 },

  // ---- Kyoto, Japan ----
  { id: 'kyo-fushimi-inari', city: 'Kyoto', country: 'Japan', name: 'Fushimi Inari Shrine', gloss: 'Thousands of red gates climbing a wooded mountain, quietest in the early morning.', estimatedDurationMin: 120, idealTimeOfDay: 'morning', popularity: 5, tags: ['nature', 'history'], indoor: false, lat: 34.967255, lng: 135.773773 },
  { id: 'kyo-kinkakuji', city: 'Kyoto', country: 'Japan', name: 'Kinkaku-ji (Golden Pavilion)', gloss: 'A gold leaf temple reflected in a still pond, the postcard view of Kyoto.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 35.039529, lng: 135.729537 },
  { id: 'kyo-arashiyama', city: 'Kyoto', country: 'Japan', name: 'Arashiyama Bamboo Grove', gloss: 'A path through towering bamboo that creaks and sways above your head.', estimatedDurationMin: 90, idealTimeOfDay: 'morning', popularity: 5, tags: ['nature'], indoor: false, lat: 35.016742, lng: 135.671148 },
  { id: 'kyo-philosophers-path', city: 'Kyoto', country: 'Japan', name: 'Philosopher’s Path', gloss: 'A slow canal side walk between small temples and coffee shops in the northern hills.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 4, tags: ['nature', 'rest'], indoor: false, lat: 35.024989, lng: 135.796365 },
  { id: 'kyo-ryoanji', city: 'Kyoto', country: 'Japan', name: 'Ryōan-ji rock garden', gloss: 'The most famous Zen rock garden in Japan: fifteen stones in raked white gravel.', estimatedDurationMin: 45, idealTimeOfDay: 'morning', popularity: 4, tags: ['rest', 'history'], indoor: false, lat: 35.033463, lng: 135.718088 },
  { id: 'kyo-kiyomizu', city: 'Kyoto', country: 'Japan', name: 'Kiyomizu-dera', gloss: 'A great wooden stage on stilts above the city, reached by lanes of snack and craft shops.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['history'], indoor: false, lat: 34.994303, lng: 135.784439 },
  { id: 'kyo-nishiki', city: 'Kyoto', country: 'Japan', name: 'Nishiki Market', gloss: 'A covered food street five blocks long, where Kyoto’s cooks shop and everyone grazes.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['food'], indoor: true, lat: 35.005024, lng: 135.765570 },
  { id: 'kyo-nanzenji', city: 'Kyoto', country: 'Japan', name: 'Nanzen-ji', gloss: 'A grand Zen temple with a brick aqueduct running through its grounds and gardens to sit in.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history', 'rest'], indoor: false, lat: 35.011525, lng: 135.792721 },
  { id: 'kyo-tea-ceremony', city: 'Kyoto', country: 'Japan', name: 'Tea ceremony in Gion', gloss: 'A small, formal tea gathering in a Gion townhouse, whisked matcha and a sweet included.', estimatedDurationMin: 60, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['social', 'rest'], indoor: true, lat: 35.004690, lng: 135.778403 },
  { id: 'kyo-national-museum', city: 'Kyoto', country: 'Japan', name: 'Kyoto National Museum', gloss: 'A calm museum of Japanese art and temple treasures, rarely crowded.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 3, tags: ['history'], indoor: true, lat: 34.989896, lng: 135.772861 },
  { id: 'kyo-gion-walk', city: 'Kyoto', country: 'Japan', name: 'Gion evening walk', gloss: 'Lantern lit wooden lanes at dusk, when geisha and maiko hurry to their evening appointments.', estimatedDurationMin: 90, idealTimeOfDay: 'evening', popularity: 5, tags: ['social', 'history'], indoor: false, lat: 35.004690, lng: 135.778403 },
  { id: 'kyo-pontocho', city: 'Kyoto', country: 'Japan', name: 'Pontocho Alley', gloss: 'A narrow lantern lit alley of small restaurants along the river, made for a slow dinner.', estimatedDurationMin: 90, idealTimeOfDay: 'evening', popularity: 4, tags: ['food', 'social'], indoor: false, lat: 35.005980, lng: 135.771088 },

  // ---- Mexico City, Mexico ----
  { id: 'mex-anthropology', city: 'Mexico City', country: 'Mexico', name: 'Museo Nacional de Antropología', gloss: 'Mexico’s great museum of its ancient cultures, home of the Aztec Sun Stone.', estimatedDurationMin: 180, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: true, lat: 19.426152, lng: -99.186652 },
  { id: 'mex-zocalo', city: 'Mexico City', country: 'Mexico', name: 'Zócalo and Metropolitan Cathedral', gloss: 'The vast main square of the city, with the cathedral built from the stones of the Aztec temples.', estimatedDurationMin: 90, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 19.432647, lng: -99.133199 },
  { id: 'mex-teotihuacan', city: 'Mexico City', country: 'Mexico', name: 'Teotihuacán pyramids', gloss: 'A half day out of the city to climb between the Pyramids of the Sun and the Moon.', estimatedDurationMin: 300, idealTimeOfDay: 'morning', popularity: 5, tags: ['history', 'nature'], indoor: false, lat: 19.690265, lng: -98.876728 },
  { id: 'mex-roma-cafes', city: 'Mexico City', country: 'Mexico', name: 'Roma Norte café stroll', gloss: 'Tree lined streets of cafés, bookshops and old mansions, the city at its most relaxed.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 4, tags: ['rest', 'social'], indoor: false, lat: 19.416770, lng: -99.156931 },
  { id: 'mex-chapultepec-castle', city: 'Mexico City', country: 'Mexico', name: 'Chapultepec Castle', gloss: 'A castle on a hill in the great park, once an emperor’s home, now a museum with city views.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history'], indoor: false, lat: 19.420463, lng: -99.182087 },
  { id: 'mex-templo-mayor', city: 'Mexico City', country: 'Mexico', name: 'Templo Mayor Museum', gloss: 'The excavated main temple of the Aztec capital, beside the cathedral that replaced it.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history'], indoor: true, lat: 19.434909, lng: -99.130273 },
  { id: 'mex-frida-kahlo', city: 'Mexico City', country: 'Mexico', name: 'Frida Kahlo Museum (Casa Azul)', gloss: 'The bright blue house where Frida Kahlo lived and worked, kept much as she left it.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['history'], indoor: true, lat: 19.355141, lng: -99.162356 },
  { id: 'mex-coyoacan', city: 'Mexico City', country: 'Mexico', name: 'Coyoacán center and market', gloss: 'A village inside the city: a lively market, a garden square, and churros stands on the corners.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['food', 'social'], indoor: false, lat: 19.349861, lng: -99.161975 },
  { id: 'mex-xochimilco', city: 'Mexico City', country: 'Mexico', name: 'Xochimilco trajinera boats', gloss: 'Floating gardens and bright boats with music and food sellers drifting alongside.', estimatedDurationMin: 180, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['social', 'nature'], indoor: false, lat: 19.263361, lng: -99.104738 },
  { id: 'mex-san-juan-market', city: 'Mexico City', country: 'Mexico', name: 'Mercado de San Juan', gloss: 'The chefs’ market: exotic meats, cheeses and prepared food stalls for the adventurous.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['food'], indoor: true, lat: 19.429952, lng: -99.144506 },
  { id: 'mex-bellas-artes', city: 'Mexico City', country: 'Mexico', name: 'Palacio de Bellas Artes', gloss: 'A marble palace of murals and concerts, lit up beautifully after dark.', estimatedDurationMin: 60, idealTimeOfDay: 'evening', popularity: 4, tags: ['history'], indoor: true, lat: 19.435501, lng: -99.141259 },
  { id: 'mex-lucha-libre', city: 'Mexico City', country: 'Mexico', name: 'Lucha libre at Arena México', gloss: 'Mexican wrestling: masked heroes, flying leaps, and a crowd that treats it as theatre.', estimatedDurationMin: 150, idealTimeOfDay: 'evening', popularity: 4, tags: ['social'], indoor: true, lat: 19.424614, lng: -99.152001 },

  // ---- Bangkok, Thailand ----
  { id: 'bkk-grand-palace', city: 'Bangkok', country: 'Thailand', name: 'Grand Palace', gloss: 'The royal palace complex and the Temple of the Emerald Buddha, gold and glitter everywhere.', estimatedDurationMin: 150, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 13.749351, lng: 100.491864 },
  { id: 'bkk-wat-pho', city: 'Bangkok', country: 'Thailand', name: 'Wat Pho', gloss: 'Home of the giant Reclining Buddha and Thailand’s most respected massage school.', estimatedDurationMin: 90, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 13.746346, lng: 100.492738 },
  { id: 'bkk-chatuchak', city: 'Bangkok', country: 'Thailand', name: 'Chatuchak Weekend Market', gloss: 'One of the largest markets on earth: thousands of stalls, best tackled early on a weekend.', estimatedDurationMin: 180, idealTimeOfDay: 'morning', popularity: 5, tags: ['food', 'social'], indoor: false, lat: 13.800265, lng: 100.551123 },
  { id: 'bkk-lumphini', city: 'Bangkok', country: 'Thailand', name: 'Lumphini Park', gloss: 'The city’s green lung: lakes, monitor lizards, and morning tai chi on the lawns.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 4, tags: ['nature', 'rest'], indoor: false, lat: 13.730600, lng: 100.541538 },
  { id: 'bkk-wat-arun', city: 'Bangkok', country: 'Thailand', name: 'Wat Arun', gloss: 'The Temple of Dawn across the river, its porcelain covered spire steep and climbable.', estimatedDurationMin: 60, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['history'], indoor: false, lat: 13.743898, lng: 100.488514 },
  { id: 'bkk-river-ferry', city: 'Bangkok', country: 'Thailand', name: 'Chao Phraya river ferry', gloss: 'The local express boat up the river, the cheapest and most scenic ride in the city.', estimatedDurationMin: 60, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['social'], indoor: false, lat: 13.718373, lng: 100.512566 },
  { id: 'bkk-jim-thompson', city: 'Bangkok', country: 'Thailand', name: 'Jim Thompson House', gloss: 'A teak house and garden museum about the American who revived Thai silk.', estimatedDurationMin: 60, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history'], indoor: true, lat: 13.749227, lng: 100.528281 },
  { id: 'bkk-wat-pho-massage', city: 'Bangkok', country: 'Thailand', name: 'Thai massage at the Wat Pho school', gloss: 'A proper traditional massage where Thai massage is taught, inside the temple grounds.', estimatedDurationMin: 60, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['rest'], indoor: true, lat: 13.746346, lng: 100.492738 },
  { id: 'bkk-national-museum', city: 'Bangkok', country: 'Thailand', name: 'Bangkok National Museum', gloss: 'The largest museum in Southeast Asia, the place to make sense of Thai art and history.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 3, tags: ['history'], indoor: true, lat: 13.758177, lng: 100.491482 },
  { id: 'bkk-yaowarat', city: 'Bangkok', country: 'Thailand', name: 'Chinatown (Yaowarat) street food', gloss: 'Neon lit lanes of wok smoke and dessert stalls, the best evening eating in the city.', estimatedDurationMin: 120, idealTimeOfDay: 'evening', popularity: 5, tags: ['food'], indoor: false, lat: 13.744404, lng: 100.503870 },
  { id: 'bkk-khao-san', city: 'Bangkok', country: 'Thailand', name: 'Khao San Road evening', gloss: 'The famous backpacker street at night: bars, street food, and people from everywhere.', estimatedDurationMin: 90, idealTimeOfDay: 'evening', popularity: 4, tags: ['social'], indoor: false, lat: 13.758905, lng: 100.497275 },
  { id: 'bkk-mahanakhon', city: 'Bangkok', country: 'Thailand', name: 'MahaNakhon SkyWalk at sunset', gloss: 'A glass floor observation deck on the tallest building in Thailand, best at golden hour.', estimatedDurationMin: 60, idealTimeOfDay: 'evening', popularity: 4, tags: ['rest', 'social'], indoor: false, lat: 13.723150, lng: 100.528081 },

  // ---- Paris, France ----
  { id: 'par-eiffel', city: 'Paris', country: 'France', name: 'Eiffel Tower', gloss: 'The iron tower itself, best first thing before the queues, with the Champ de Mars below.', estimatedDurationMin: 150, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 48.858260, lng: 2.294501 },
  { id: 'par-louvre', city: 'Paris', country: 'France', name: 'Louvre Museum', gloss: 'The largest art museum in the world; pick a few wings or lose the whole day happily.', estimatedDurationMin: 240, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: true, lat: 48.861147, lng: 2.338028 },
  { id: 'par-notre-dame', city: 'Paris', country: 'France', name: 'Notre-Dame and Île de la Cité', gloss: 'The great cathedral on its island, reopened after the fire, with the old city around it.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 48.854705, lng: 2.347485 },
  { id: 'par-sainte-chapelle', city: 'Paris', country: 'France', name: 'Sainte-Chapelle', gloss: 'A small chapel whose walls are almost entirely medieval stained glass, glowing on sunny mornings.', estimatedDurationMin: 45, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: true, lat: 48.855393, lng: 2.344994 },
  { id: 'par-flea-market', city: 'Paris', country: 'France', name: 'Marché aux Puces flea market', gloss: 'The vast Saint Ouen flea market: antiques, vintage clothes and whole streets of stalls.', estimatedDurationMin: 120, idealTimeOfDay: 'morning', popularity: 3, tags: ['social'], indoor: false, lat: 48.897530, lng: 2.344313 },
  { id: 'par-orsay', city: 'Paris', country: 'France', name: 'Musée d’Orsay', gloss: 'The Impressionists in a grand old railway station, Monet and Van Gogh under a huge clock.', estimatedDurationMin: 180, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['history'], indoor: true, lat: 48.859918, lng: 2.326585 },
  { id: 'par-montmartre', city: 'Paris', country: 'France', name: 'Montmartre and Sacré-Cœur', gloss: 'The artists’ hill village: white basilica, portrait painters, and views over the rooftops.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['history', 'social'], indoor: false, lat: 48.886806, lng: 2.343015 },
  { id: 'par-luxembourg', city: 'Paris', country: 'France', name: 'Luxembourg Gardens', gloss: 'Paris at rest: fountains, puppet shows, and chairs angled toward the afternoon sun.', estimatedDurationMin: 60, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['nature', 'rest'], indoor: false, lat: 48.848641, lng: 2.335199 },
  { id: 'par-marais-food', city: 'Paris', country: 'France', name: 'Le Marais food walk', gloss: 'Falafel queues, Jewish bakeries, and old mansions in the city’s best grazing quarter.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['food'], indoor: false, lat: 48.863207, lng: 2.366364 },
  { id: 'par-catacombs', city: 'Paris', country: 'France', name: 'Catacombs of Paris', gloss: 'Tunnels under the city lined with the bones of six million Parisians, orderly and strange.', estimatedDurationMin: 60, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history'], indoor: true, lat: 48.833744, lng: 2.332292 },
  { id: 'par-seine-cruise', city: 'Paris', country: 'France', name: 'Seine evening cruise', gloss: 'An hour on the river at dusk as the bridges and the tower light up.', estimatedDurationMin: 60, idealTimeOfDay: 'evening', popularity: 4, tags: ['social', 'rest'], indoor: false, lat: 48.863978, lng: 2.305826 },
  { id: 'par-arc-triomphe', city: 'Paris', country: 'France', name: 'Arc de Triomphe at dusk', gloss: 'Climb the arch at the top of the Champs Élysées as the avenues switch on their lights.', estimatedDurationMin: 60, idealTimeOfDay: 'evening', popularity: 4, tags: ['history'], indoor: false, lat: 48.873779, lng: 2.295037 },

  // ---- Rome, Italy ----
  { id: 'rom-colosseum', city: 'Rome', country: 'Italy', name: 'Colosseum', gloss: 'The great amphitheatre of ancient Rome, still the symbol of the city after two thousand years.', estimatedDurationMin: 120, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 41.890942, lng: 12.491903 },
  { id: 'rom-forum', city: 'Rome', country: 'Italy', name: 'Roman Forum and Palatine Hill', gloss: 'The ruined center of the ancient city, temples and arches along the Sacred Way.', estimatedDurationMin: 150, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 41.889306, lng: 12.487109 },
  { id: 'rom-vatican-museums', city: 'Rome', country: 'Italy', name: 'Vatican Museums and Sistine Chapel', gloss: 'Kilometers of art ending at Michelangelo’s ceiling; book the first entry of the day.', estimatedDurationMin: 240, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: true, lat: 41.904961, lng: 12.454662 },
  { id: 'rom-campo-market', city: 'Rome', country: 'Italy', name: 'Campo de’ Fiori market', gloss: 'Rome’s morning market square: flowers, produce, and cafés filling with locals.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 4, tags: ['food'], indoor: false, lat: 41.895577, lng: 12.472159 },
  { id: 'rom-st-peters', city: 'Rome', country: 'Italy', name: 'St Peter’s Basilica', gloss: 'The largest church in the world, with Michelangelo’s dome and Pietà inside.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['history'], indoor: true, lat: 41.9021569, lng: 12.4537105 },
  { id: 'rom-pantheon', city: 'Rome', country: 'Italy', name: 'Pantheon', gloss: 'A Roman temple turned church, its open eyed dome still the widest of its kind.', estimatedDurationMin: 30, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['history'], indoor: true, lat: 41.898616, lng: 12.476833 },
  { id: 'rom-borghese', city: 'Rome', country: 'Italy', name: 'Borghese Gallery', gloss: 'Bernini sculptures and Caravaggio paintings in a villa in the park, booked in small groups.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history'], indoor: true, lat: 41.914249, lng: 12.492186 },
  { id: 'rom-castel-santangelo', city: 'Rome', country: 'Italy', name: 'Castel Sant’Angelo', gloss: 'A emperor’s tomb turned fortress on the river, with a rooftop view to St Peter’s.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history'], indoor: false, lat: 41.903118, lng: 12.466343 },
  { id: 'rom-appian-way', city: 'Rome', country: 'Italy', name: 'Appian Way and catacombs', gloss: 'The ancient road out of Rome: pine trees, aqueduct views, and early Christian catacombs.', estimatedDurationMin: 180, idealTimeOfDay: 'afternoon', popularity: 3, tags: ['nature', 'history'], indoor: false, lat: 41.858901, lng: 12.510753 },
  { id: 'rom-trastevere', city: 'Rome', country: 'Italy', name: 'Trastevere evening stroll', gloss: 'Ivy covered lanes and small piazzas across the river, where Rome goes out to eat.', estimatedDurationMin: 90, idealTimeOfDay: 'evening', popularity: 5, tags: ['social', 'food'], indoor: false, lat: 41.891159, lng: 12.466846 },
  { id: 'rom-trevi-steps', city: 'Rome', country: 'Italy', name: 'Trevi Fountain and Spanish Steps', gloss: 'The great fountain and the famous steps, best after dark when the day crowds thin out.', estimatedDurationMin: 60, idealTimeOfDay: 'evening', popularity: 5, tags: ['history'], indoor: false, lat: 41.906073, lng: 12.482977 },
  { id: 'rom-pasta-class', city: 'Rome', country: 'Italy', name: 'Pasta making class', gloss: 'An evening rolling fresh fettuccine and ravioli with a Roman cook, then eating all of it.', estimatedDurationMin: 150, idealTimeOfDay: 'evening', popularity: 4, tags: ['food', 'social'], indoor: true, lat: null, lng: null },

  // ---- Tokyo, Japan ----
  { id: 'tok-meiji-jingu', city: 'Tokyo', country: 'Japan', name: 'Meiji Jingu', gloss: 'Shinto shrine to Emperor Meiji set in a forest of about 100,000 trees beside Harajuku.', estimatedDurationMin: 75, idealTimeOfDay: 'morning', popularity: 5, tags: ['history', 'nature'], indoor: false, lat: 35.674842, lng: 139.699627 },
  { id: 'tok-senso-ji-temple', city: 'Tokyo', country: 'Japan', name: 'Senso-ji Temple', gloss: 'Tokyo’s oldest Buddhist temple in Asakusa, approached through the Nakamise shopping street.', estimatedDurationMin: 90, idealTimeOfDay: 'morning', popularity: 5, tags: ['history', 'social'], indoor: false, lat: 35.713403, lng: 139.795526 },
  { id: 'tok-tsukiji-outer-market', city: 'Tokyo', country: 'Japan', name: 'Tsukiji Outer Market', gloss: 'Streets of stalls selling seafood, tamagoyaki, knives and snacks beside the former wholesale market site.', estimatedDurationMin: 90, idealTimeOfDay: 'morning', popularity: 5, tags: ['food', 'social'], indoor: false, lat: 35.665388, lng: 139.770473 },
  { id: 'tok-imperial-palace-east-gardens', city: 'Tokyo', country: 'Japan', name: 'Imperial Palace East Gardens', gloss: 'Free public gardens on the grounds of Edo Castle’s inner citadel, with surviving stone walls and moats.', estimatedDurationMin: 75, idealTimeOfDay: 'morning', popularity: 4, tags: ['history', 'nature'], indoor: false, lat: 35.686701, lng: 139.757396 },
  { id: 'tok-ueno-park', city: 'Tokyo', country: 'Japan', name: 'Ueno Park', gloss: 'Public park with museums, a zoo, Shinobazu Pond and small temples and shrines.', estimatedDurationMin: 90, idealTimeOfDay: 'morning', popularity: 4, tags: ['nature', 'rest'], indoor: false, lat: 35.715291, lng: 139.773828 },
  { id: 'tok-akihabara', city: 'Tokyo', country: 'Japan', name: 'Akihabara', gloss: 'Electronics and anime district with multi-floor arcades, figure shops and maid cafes.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['social'], indoor: false, lat: 35.701893, lng: 139.774368 },
  { id: 'tok-shinjuku-gyoen-national-garden', city: 'Tokyo', country: 'Japan', name: 'Shinjuku Gyoen National Garden', gloss: 'Large park combining French, English and Japanese garden styles, with over 1,000 cherry trees.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['nature', 'rest'], indoor: false, lat: 35.685072, lng: 139.709547 },
  { id: 'tok-takeshita-street', city: 'Tokyo', country: 'Japan', name: 'Takeshita Street', gloss: 'Pedestrian street in Harajuku lined with youth fashion shops, crepe stands and themed cafes.', estimatedDurationMin: 60, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['social', 'food'], indoor: false, lat: 35.671161, lng: 139.704955 },
  { id: 'tok-tokyo-national-museum', city: 'Tokyo', country: 'Japan', name: 'Tokyo National Museum', gloss: 'Japan’s oldest museum in Ueno Park, holding samurai armor, ceramics, scrolls and national treasures.', estimatedDurationMin: 150, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history'], indoor: true, lat: 35.719045, lng: 139.775968 },
  { id: 'tok-shibuya-crossing', city: 'Tokyo', country: 'Japan', name: 'Shibuya Crossing', gloss: 'Scramble intersection where crowds cross from every direction at each signal change.', estimatedDurationMin: 30, idealTimeOfDay: 'evening', popularity: 5, tags: ['social'], indoor: false, lat: 35.659495, lng: 139.700498 },
  { id: 'tok-shibuya-sky', city: 'Tokyo', country: 'Japan', name: 'Shibuya Sky', gloss: 'Open-air rooftop observation deck about 229 m up on Shibuya Scramble Square, overlooking the crossing.', estimatedDurationMin: 60, idealTimeOfDay: 'evening', popularity: 5, tags: ['social'], indoor: false, lat: 35.658286, lng: 139.702262 },
  { id: 'tok-tokyo-skytree', city: 'Tokyo', country: 'Japan', name: 'Tokyo Skytree', gloss: '634 m broadcast tower with observation decks at 350 m and 450 m above Sumida.', estimatedDurationMin: 90, idealTimeOfDay: 'evening', popularity: 5, tags: ['social'], indoor: true, lat: 35.710054, lng: 139.810714 },
  { id: 'tok-golden-gai', city: 'Tokyo', country: 'Japan', name: 'Golden Gai', gloss: 'Cluster of about 200 tiny bars, many seating under ten people, packed into six Shinjuku alleys.', estimatedDurationMin: 120, idealTimeOfDay: 'evening', popularity: 4, tags: ['social'], indoor: true, lat: 35.693990, lng: 139.704700 },
  { id: 'tok-omoide-yokocho', city: 'Tokyo', country: 'Japan', name: 'Omoide Yokocho', gloss: 'Narrow alleys of tiny yakitori and izakaya counters next to Shinjuku Station’s west exit.', estimatedDurationMin: 90, idealTimeOfDay: 'evening', popularity: 4, tags: ['food', 'social'], indoor: false, lat: 35.693069, lng: 139.699502 },
  { id: 'tok-teamlab-planets', city: 'Tokyo', country: 'Japan', name: 'teamLab Planets', gloss: 'Digital art museum in Toyosu where visitors walk barefoot through water-filled and mirrored rooms.', estimatedDurationMin: 90, idealTimeOfDay: 'any', popularity: 5, tags: ['social'], indoor: true, lat: 35.649380, lng: 139.789728 },

  // ---- London, United Kingdom ----
  { id: 'lon-borough-market', city: 'London', country: 'United Kingdom', name: 'Borough Market', gloss: 'Food market near London Bridge with produce stalls, bakeries and street food counters.', estimatedDurationMin: 90, idealTimeOfDay: 'morning', popularity: 5, tags: ['food', 'social'], indoor: false, lat: 51.505581, lng: -0.090198 },
  { id: 'lon-british-museum', city: 'London', country: 'United Kingdom', name: 'British Museum', gloss: 'Free national museum holding the Rosetta Stone, Parthenon sculptures and Egyptian mummies.', estimatedDurationMin: 180, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: true, lat: 51.519312, lng: -0.126705 },
  { id: 'lon-changing-of-the-guard-at', city: 'London', country: 'United Kingdom', name: 'Changing of the Guard at Buckingham Palace', gloss: 'Guard handover ceremony with a military band in front of the monarch’s London residence.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 5, tags: ['history', 'social'], indoor: false, lat: 51.500835, lng: -0.143005 },
  { id: 'lon-natural-history-museum', city: 'London', country: 'United Kingdom', name: 'Natural History Museum', gloss: 'Free South Kensington museum with dinosaur skeletons, a blue whale skeleton and mineral galleries.', estimatedDurationMin: 150, idealTimeOfDay: 'morning', popularity: 5, tags: ['nature', 'history'], indoor: true, lat: 51.496511, lng: -0.176002 },
  { id: 'lon-tower-of-london', city: 'London', country: 'United Kingdom', name: 'Tower of London', gloss: 'Medieval fortress on the Thames that houses the Crown Jewels, with tours led by Yeoman Warders.', estimatedDurationMin: 180, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 51.508217, lng: -0.076188 },
  { id: 'lon-westminster-abbey', city: 'London', country: 'United Kingdom', name: 'Westminster Abbey', gloss: 'Gothic church used for coronations since 1066, containing royal tombs and Poets’ Corner.', estimatedDurationMin: 120, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: true, lat: 51.499399, lng: -0.127391 },
  { id: 'lon-st-paul-s-cathedral', city: 'London', country: 'United Kingdom', name: 'St Paul’s Cathedral', gloss: 'Christopher Wren’s domed cathedral with stairs up to the Whispering Gallery and outdoor galleries.', estimatedDurationMin: 120, idealTimeOfDay: 'morning', popularity: 4, tags: ['history'], indoor: true, lat: 51.513787, lng: -0.098451 },
  { id: 'lon-national-gallery', city: 'London', country: 'United Kingdom', name: 'National Gallery', gloss: 'Free collection of European paintings from the 13th to 19th centuries on Trafalgar Square.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['history'], indoor: true, lat: 51.508881, lng: -0.128383 },
  { id: 'lon-tate-modern', city: 'London', country: 'United Kingdom', name: 'Tate Modern', gloss: 'Free modern and contemporary art museum in a former power station on the South Bank.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['history'], indoor: true, lat: 51.507429, lng: -0.099342 },
  { id: 'lon-camden-market', city: 'London', country: 'United Kingdom', name: 'Camden Market', gloss: 'Market complex beside Regent’s Canal with street food stalls, vintage clothing and crafts.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['food', 'social'], indoor: false, lat: 51.542378, lng: -0.147195 },
  { id: 'lon-hyde-park', city: 'London', country: 'United Kingdom', name: 'Hyde Park', gloss: '142-hectare royal park with the Serpentine lake, Speakers’ Corner and the Diana Memorial Fountain.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['nature', 'rest'], indoor: false, lat: 51.507489, lng: -0.162207 },
  { id: 'lon-victoria-and-albert-museum', city: 'London', country: 'United Kingdom', name: 'Victoria and Albert Museum', gloss: 'Free museum of decorative arts and design covering fashion, sculpture, ceramics and furniture.', estimatedDurationMin: 150, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history'], indoor: true, lat: 51.496884, lng: -0.171637 },
  { id: 'lon-west-end-theatre-show', city: 'London', country: 'United Kingdom', name: 'West End theatre show', gloss: 'Evening musical or play in the theatre district around Covent Garden and Leicester Square.', estimatedDurationMin: 180, idealTimeOfDay: 'evening', popularity: 5, tags: ['social'], indoor: true, lat: 51.510179, lng: -0.134442 },
  { id: 'lon-houses-of-parliament-and-big', city: 'London', country: 'United Kingdom', name: 'Houses of Parliament and Big Ben', gloss: 'Exterior views of the Palace of Westminster and Elizabeth Tower from Parliament Square and Westminster Bridge.', estimatedDurationMin: 30, idealTimeOfDay: 'any', popularity: 5, tags: ['history'], indoor: false, lat: 51.500704, lng: -0.124572 },
  { id: 'lon-london-eye', city: 'London', country: 'United Kingdom', name: 'London Eye', gloss: '135 m observation wheel on the South Bank; one rotation in an enclosed capsule takes about 30 minutes.', estimatedDurationMin: 60, idealTimeOfDay: 'any', popularity: 5, tags: ['social'], indoor: true, lat: 51.502827, lng: -0.117412 },

  // ---- New York City, United States ----
  { id: 'nyc-9-11-memorial-and-museum', city: 'New York City', country: 'United States', name: '9/11 Memorial & Museum', gloss: 'Reflecting pools on the original World Trade Center tower footprints and an underground museum.', estimatedDurationMin: 150, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: true, lat: 40.711453, lng: -74.012670 },
  { id: 'nyc-american-museum-of-natural', city: 'New York City', country: 'United States', name: 'American Museum of Natural History', gloss: 'Museum with dinosaur fossil halls, a full-size blue whale model and the Hayden Planetarium.', estimatedDurationMin: 180, idealTimeOfDay: 'morning', popularity: 5, tags: ['nature', 'history'], indoor: true, lat: 40.781101, lng: -73.974236 },
  { id: 'nyc-brooklyn-bridge-walk', city: 'New York City', country: 'United States', name: 'Brooklyn Bridge walk', gloss: 'Walk across the 1883 suspension bridge on its elevated promenade between Lower Manhattan and DUMBO.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 40.705750, lng: -73.996276 },
  { id: 'nyc-central-park', city: 'New York City', country: 'United States', name: 'Central Park', gloss: '843-acre Manhattan park with lakes, the Ramble woodland, Bethesda Terrace and Strawberry Fields.', estimatedDurationMin: 120, idealTimeOfDay: 'morning', popularity: 5, tags: ['nature', 'rest'], indoor: false, lat: 40.782773, lng: -73.965363 },
  { id: 'nyc-metropolitan-museum-of-art', city: 'New York City', country: 'United States', name: 'Metropolitan Museum of Art', gloss: 'Fifth Avenue museum spanning 5,000 years of art, including an Egyptian temple and arms and armor halls.', estimatedDurationMin: 180, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: true, lat: 40.779440, lng: -73.963382 },
  { id: 'nyc-statue-of-liberty-and-ellis', city: 'New York City', country: 'United States', name: 'Statue of Liberty and Ellis Island', gloss: 'Ferry trip to the copper statue on Liberty Island and the former immigration station museum.', estimatedDurationMin: 270, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 40.698594, lng: -74.042013 },
  { id: 'nyc-museum-of-modern-art-moma', city: 'New York City', country: 'United States', name: 'Museum of Modern Art (MoMA)', gloss: 'Midtown museum of modern art with works by van Gogh, Picasso, Matisse and Warhol.', estimatedDurationMin: 150, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['history'], indoor: true, lat: 40.761612, lng: -73.977499 },
  { id: 'nyc-the-high-line', city: 'New York City', country: 'United States', name: 'The High Line', gloss: 'Elevated park with planted walkways built on a former freight rail line on Manhattan’s West Side.', estimatedDurationMin: 75, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['nature', 'rest'], indoor: false, lat: 40.747704, lng: -74.004891 },
  { id: 'nyc-chelsea-market', city: 'New York City', country: 'United States', name: 'Chelsea Market', gloss: 'Food hall in a former Nabisco factory with vendors selling tacos, seafood, noodles and baked goods.', estimatedDurationMin: 60, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['food'], indoor: true, lat: 40.742051, lng: -74.004897 },
  { id: 'nyc-katz-s-delicatessen', city: 'New York City', country: 'United States', name: 'Katz’s Delicatessen', gloss: 'Lower East Side deli open since 1888, serving hand-carved pastrami sandwiches.', estimatedDurationMin: 60, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['food', 'history'], indoor: true, lat: 40.722343, lng: -73.987353 },
  { id: 'nyc-broadway-show', city: 'New York City', country: 'United States', name: 'Broadway show', gloss: 'Musical or play at one of the 41 Broadway theaters, mostly clustered around Times Square.', estimatedDurationMin: 180, idealTimeOfDay: 'evening', popularity: 5, tags: ['social'], indoor: true, lat: 40.764444, lng: -73.985747 },
  { id: 'nyc-empire-state-building', city: 'New York City', country: 'United States', name: 'Empire State Building', gloss: '1931 Art Deco skyscraper with observation decks on the 86th and 102nd floors.', estimatedDurationMin: 90, idealTimeOfDay: 'evening', popularity: 5, tags: ['history', 'social'], indoor: true, lat: 40.748442, lng: -73.985659 },
  { id: 'nyc-times-square', city: 'New York City', country: 'United States', name: 'Times Square', gloss: 'Midtown intersection lined with large digital billboards and Broadway theater entrances.', estimatedDurationMin: 45, idealTimeOfDay: 'evening', popularity: 5, tags: ['social'], indoor: false, lat: 40.757010, lng: -73.985972 },
  { id: 'nyc-top-of-the-rock', city: 'New York City', country: 'United States', name: 'Top of the Rock', gloss: 'Observation decks atop 30 Rockefeller Plaza facing the Empire State Building and Central Park.', estimatedDurationMin: 75, idealTimeOfDay: 'evening', popularity: 4, tags: ['social'], indoor: false, lat: 40.759034, lng: -73.979395 },
  { id: 'nyc-grand-central-terminal', city: 'New York City', country: 'United States', name: 'Grand Central Terminal', gloss: '1913 Beaux-Arts rail terminal whose Main Concourse has a painted constellation ceiling.', estimatedDurationMin: 30, idealTimeOfDay: 'any', popularity: 4, tags: ['history'], indoor: true, lat: 40.752694, lng: -73.977253 },

  // ---- Barcelona, Spain ----
  { id: 'bcn-la-boqueria-market', city: 'Barcelona', country: 'Spain', name: 'La Boqueria Market', gloss: 'Covered market off La Rambla with produce, cured ham and seafood counters that serve tapas.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 5, tags: ['food'], indoor: true, lat: 41.381736, lng: 2.171552 },
  { id: 'bcn-la-rambla', city: 'Barcelona', country: 'Spain', name: 'La Rambla', gloss: 'Tree-lined pedestrian boulevard running from Plaça de Catalunya down to the old port.', estimatedDurationMin: 45, idealTimeOfDay: 'morning', popularity: 5, tags: ['social'], indoor: false, lat: 41.382705, lng: 2.171817 },
  { id: 'bcn-park-guell', city: 'Barcelona', country: 'Spain', name: 'Park Güell', gloss: 'Hillside park by Gaudí with mosaic-covered terraces and city views; the core zone needs a timed ticket.', estimatedDurationMin: 90, idealTimeOfDay: 'morning', popularity: 5, tags: ['history', 'nature'], indoor: false, lat: 41.414235, lng: 2.152458 },
  { id: 'bcn-sagrada-familia', city: 'Barcelona', country: 'Spain', name: 'Sagrada Família', gloss: 'Gaudí’s basilica, under construction since 1882, with tree-like columns and stained-glass light inside.', estimatedDurationMin: 90, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: true, lat: 41.403505, lng: 2.174428 },
  { id: 'bcn-gothic-quarter', city: 'Barcelona', country: 'Spain', name: 'Gothic Quarter', gloss: 'Medieval lanes around Barcelona Cathedral with Roman wall remains and small plazas.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['history'], indoor: false, lat: 41.383840, lng: 2.174512 },
  { id: 'bcn-barceloneta-beach', city: 'Barcelona', country: 'Spain', name: 'Barceloneta Beach', gloss: 'City beach beside the former fishermen’s quarter, with a seaside promenade and seafood restaurants.', estimatedDurationMin: 150, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['nature', 'rest'], indoor: false, lat: 41.379328, lng: 2.192971 },
  { id: 'bcn-montjuic-castle', city: 'Barcelona', country: 'Spain', name: 'Montjuïc Castle', gloss: 'Hilltop 17th-century fortress overlooking the port, reachable by the Montjuïc cable car.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history', 'nature'], indoor: false, lat: 41.363376, lng: 2.166144 },
  { id: 'bcn-museu-picasso', city: 'Barcelona', country: 'Spain', name: 'Museu Picasso', gloss: 'Museum in connected medieval palaces in El Born, focused on Picasso’s early and formative work.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history'], indoor: true, lat: 41.385104, lng: 2.181201 },
  { id: 'bcn-bunkers-del-carmel', city: 'Barcelona', country: 'Spain', name: 'Bunkers del Carmel', gloss: 'Former Civil War anti-aircraft battery on Turó de la Rovira with 360-degree city views.', estimatedDurationMin: 75, idealTimeOfDay: 'evening', popularity: 4, tags: ['nature', 'history'], indoor: false, lat: 41.419392, lng: 2.161697 },
  { id: 'bcn-magic-fountain-of-montjuic', city: 'Barcelona', country: 'Spain', name: 'Magic Fountain of Montjuïc', gloss: 'Large fountain below the Palau Nacional that runs evening light and music shows on scheduled nights.', estimatedDurationMin: 45, idealTimeOfDay: 'evening', popularity: 4, tags: ['social'], indoor: false, lat: 41.371156, lng: 2.151739 },
  { id: 'bcn-tablao-flamenco-cordobes', city: 'Barcelona', country: 'Spain', name: 'Tablao Flamenco Cordobés', gloss: 'Flamenco venue on La Rambla presenting live dance, guitar and singing shows, with optional dinner.', estimatedDurationMin: 90, idealTimeOfDay: 'evening', popularity: 4, tags: ['social'], indoor: true, lat: 41.379138, lng: 2.174656 },
  { id: 'bcn-casa-batllo', city: 'Barcelona', country: 'Spain', name: 'Casa Batlló', gloss: 'Gaudí-remodeled townhouse on Passeig de Gràcia with a bone-like facade and a scaled, curved roof.', estimatedDurationMin: 75, idealTimeOfDay: 'any', popularity: 5, tags: ['history'], indoor: true, lat: 41.391545, lng: 2.164696 },
  { id: 'bcn-casa-mila-la-pedrera', city: 'Barcelona', country: 'Spain', name: 'Casa Milà (La Pedrera)', gloss: 'Gaudí apartment building with an undulating stone facade and a rooftop of sculpted chimneys.', estimatedDurationMin: 75, idealTimeOfDay: 'any', popularity: 5, tags: ['history'], indoor: true, lat: 41.395400, lng: 2.161762 },
  { id: 'bcn-palau-de-la-musica-catalana', city: 'Barcelona', country: 'Spain', name: 'Palau de la Música Catalana', gloss: 'Modernista concert hall with a stained-glass skylight, visited by guided tour or for a concert.', estimatedDurationMin: 60, idealTimeOfDay: 'any', popularity: 4, tags: ['history'], indoor: true, lat: 41.387584, lng: 2.175232 },
  { id: 'bcn-santa-maria-del-mar', city: 'Barcelona', country: 'Spain', name: 'Santa Maria del Mar', gloss: '14th-century Catalan Gothic basilica in El Born with slender columns and a rooftop tour.', estimatedDurationMin: 45, idealTimeOfDay: 'any', popularity: 4, tags: ['history'], indoor: true, lat: 41.383780, lng: 2.182006 },

  // ---- Istanbul, Türkiye ----
  { id: 'ist-blue-mosque-sultan-ahmed', city: 'Istanbul', country: 'Türkiye', name: 'Blue Mosque (Sultan Ahmed Mosque)', gloss: '17th-century mosque with six minarets and an interior lined with blue Iznik tiles.', estimatedDurationMin: 45, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: true, lat: 41.005384, lng: 28.976853 },
  { id: 'ist-hagia-sophia', city: 'Istanbul', country: 'Türkiye', name: 'Hagia Sophia', gloss: '6th-century Byzantine domed building, now a mosque, open to visitors outside prayer times.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: true, lat: 41.008505, lng: 28.980011 },
  { id: 'ist-spice-bazaar', city: 'Istanbul', country: 'Türkiye', name: 'Spice Bazaar', gloss: '17th-century covered market in Eminönü selling spices, Turkish delight, tea and dried fruit.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 5, tags: ['food', 'social'], indoor: true, lat: 41.016479, lng: 28.970538 },
  { id: 'ist-topkap-palace', city: 'Istanbul', country: 'Türkiye', name: 'Topkapı Palace', gloss: 'Ottoman sultans’ palace on Seraglio Point with courtyards, the Harem and the imperial treasury.', estimatedDurationMin: 180, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 41.012980, lng: 28.984066 },
  { id: 'ist-dolmabahce-palace', city: 'Istanbul', country: 'Türkiye', name: 'Dolmabahçe Palace', gloss: '19th-century Ottoman palace on the Bosphorus with European-style halls and crystal chandeliers.', estimatedDurationMin: 120, idealTimeOfDay: 'morning', popularity: 4, tags: ['history'], indoor: true, lat: 41.038961, lng: 28.999773 },
  { id: 'ist-kariye-mosque-chora', city: 'Istanbul', country: 'Türkiye', name: 'Kariye Mosque (Chora)', gloss: 'Former Byzantine church with 14th-century mosaics and frescoes, reopened as a mosque in 2024.', estimatedDurationMin: 45, idealTimeOfDay: 'morning', popularity: 4, tags: ['history'], indoor: true, lat: 41.031214, lng: 28.938955 },
  { id: 'ist-bosphorus-cruise', city: 'Istanbul', country: 'Türkiye', name: 'Bosphorus cruise', gloss: 'Boat trip along the strait between Europe and Asia, passing palaces, fortresses and waterfront mansions.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['nature', 'rest'], indoor: false, lat: 41.034895, lng: 28.993703 },
  { id: 'ist-grand-bazaar', city: 'Istanbul', country: 'Türkiye', name: 'Grand Bazaar', gloss: 'Covered market of roughly 4,000 shops selling carpets, lamps, jewelry, leather and ceramics.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['social', 'history'], indoor: true, lat: 41.010954, lng: 28.968022 },
  { id: 'ist-kadkoy-ferry-and-market', city: 'Istanbul', country: 'Türkiye', name: 'Kadıköy ferry and market', gloss: 'Public ferry to the Asian side, then a walk through Kadıköy’s market streets of fish, meze and sweets.', estimatedDurationMin: 180, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['food', 'social'], indoor: false, lat: 40.9912955, lng: 29.0245631 },
  { id: 'ist-suleymaniye-mosque', city: 'Istanbul', country: 'Türkiye', name: 'Süleymaniye Mosque', gloss: 'Mimar Sinan’s 16th-century mosque on a hill above the Golden Horn, with a terrace overlooking the city.', estimatedDurationMin: 60, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history'], indoor: true, lat: 41.016229, lng: 28.963955 },
  { id: 'ist-cemberlitas-hamam', city: 'Istanbul', country: 'Türkiye', name: 'Çemberlitaş Hamamı', gloss: 'Turkish bath designed by Mimar Sinan in 1584, offering traditional scrub and foam treatments.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['rest', 'history'], indoor: true, lat: 41.008542, lng: 28.971624 },
  { id: 'ist-galata-tower', city: 'Istanbul', country: 'Türkiye', name: 'Galata Tower', gloss: 'Medieval Genoese stone tower in Beyoğlu with a 360-degree viewing balcony.', estimatedDurationMin: 60, idealTimeOfDay: 'evening', popularity: 5, tags: ['history'], indoor: false, lat: 41.025641, lng: 28.974213 },
  { id: 'ist-ortakoy', city: 'Istanbul', country: 'Türkiye', name: 'Ortaköy', gloss: 'Waterfront neighborhood with a baroque mosque beneath the Bosphorus Bridge and kumpir potato stalls.', estimatedDurationMin: 90, idealTimeOfDay: 'evening', popularity: 4, tags: ['food', 'social'], indoor: false, lat: 41.054627, lng: 29.028190 },
  { id: 'ist-istiklal-avenue', city: 'Istanbul', country: 'Türkiye', name: 'İstiklal Avenue', gloss: 'Pedestrian street from Taksim Square to Tünel with shops, cafes and a restored nostalgic tram.', estimatedDurationMin: 90, idealTimeOfDay: 'evening', popularity: 4, tags: ['social', 'food'], indoor: false, lat: 41.033861, lng: 28.978167 },
  { id: 'ist-basilica-cistern', city: 'Istanbul', country: 'Türkiye', name: 'Basilica Cistern', gloss: '6th-century underground reservoir with 336 columns, including two resting on carved Medusa heads.', estimatedDurationMin: 45, idealTimeOfDay: 'any', popularity: 5, tags: ['history'], indoor: true, lat: 41.008479, lng: 28.978383 },

  // ---- Sydney, Australia ----
  { id: 'syd-blue-mountains-day-trip', city: 'Sydney', country: 'Australia', name: 'Blue Mountains day trip', gloss: 'Day trip about two hours west to sandstone cliffs, eucalyptus valleys and the Three Sisters formation.', estimatedDurationMin: 600, idealTimeOfDay: 'morning', popularity: 5, tags: ['nature'], indoor: false, lat: -33.714040, lng: 150.311601 },
  { id: 'syd-bondi-beach', city: 'Sydney', country: 'Australia', name: 'Bondi Beach', gloss: 'Surf beach in the eastern suburbs with the Bondi Icebergs ocean pool at its southern end.', estimatedDurationMin: 180, idealTimeOfDay: 'morning', popularity: 5, tags: ['nature', 'rest'], indoor: false, lat: -33.890698, lng: 151.272412 },
  { id: 'syd-bondi-to-coogee-coastal-walk', city: 'Sydney', country: 'Australia', name: 'Bondi to Coogee Coastal Walk', gloss: '6 km cliff-top path linking Bondi, Tamarama, Bronte and Clovelly beaches with Coogee.', estimatedDurationMin: 150, idealTimeOfDay: 'morning', popularity: 5, tags: ['nature'], indoor: false, lat: -33.890698, lng: 151.272412 },
  { id: 'syd-royal-botanic-garden-sydney', city: 'Sydney', country: 'Australia', name: 'Royal Botanic Garden Sydney', gloss: 'Free harbourside garden beside the Opera House, extending to the Mrs Macquarie’s Chair lookout.', estimatedDurationMin: 90, idealTimeOfDay: 'morning', popularity: 5, tags: ['nature', 'rest'], indoor: false, lat: -33.862769, lng: 151.215711 },
  { id: 'syd-taronga-zoo', city: 'Sydney', country: 'Australia', name: 'Taronga Zoo', gloss: 'Harbourside hillside zoo with koalas, kangaroos and platypus, reached by ferry from Circular Quay.', estimatedDurationMin: 240, idealTimeOfDay: 'morning', popularity: 5, tags: ['nature'], indoor: false, lat: -33.843832, lng: 151.241375 },
  { id: 'syd-sydney-fish-market', city: 'Sydney', country: 'Australia', name: 'Sydney Fish Market', gloss: 'Working seafood market in Pyrmont with stalls selling oysters, sashimi and cooked fish to eat on site.', estimatedDurationMin: 75, idealTimeOfDay: 'morning', popularity: 4, tags: ['food'], indoor: true, lat: -33.874380, lng: 151.190668 },
  { id: 'syd-manly-ferry-and-manly-beach', city: 'Sydney', country: 'Australia', name: 'Manly Ferry and Manly Beach', gloss: '30-minute public ferry from Circular Quay past harbour headlands to the beach suburb of Manly.', estimatedDurationMin: 180, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['nature', 'rest'], indoor: false, lat: -33.797742, lng: 151.288940 },
  { id: 'syd-art-gallery-of-new-south-wales', city: 'Sydney', country: 'Australia', name: 'Art Gallery of New South Wales', gloss: 'Free gallery in the Domain with Australian, Aboriginal and Torres Strait Islander, and international art.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history'], indoor: true, lat: -33.868607, lng: 151.217418 },
  { id: 'syd-the-rocks', city: 'Sydney', country: 'Australia', name: 'The Rocks', gloss: 'Sydney’s oldest neighborhood of sandstone buildings and historic pubs, with a weekend market.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history', 'food', 'social'], indoor: false, lat: -33.859992, lng: 151.208322 },
  { id: 'syd-watsons-bay', city: 'Sydney', country: 'Australia', name: 'Watsons Bay', gloss: 'Harbour village reached by ferry, with fish and chips and the cliff-top lookout at The Gap.', estimatedDurationMin: 150, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['nature', 'food'], indoor: false, lat: -33.843274, lng: 151.282574 },
  { id: 'syd-sydney-opera-house', city: 'Sydney', country: 'Australia', name: 'Sydney Opera House', gloss: 'Performing arts center with sail-shaped roof shells, visited by guided tour or for a performance.', estimatedDurationMin: 60, idealTimeOfDay: 'any', popularity: 5, tags: ['history', 'social'], indoor: true, lat: -33.857198, lng: 151.215123 },
  { id: 'syd-australian-museum', city: 'Sydney', country: 'Australia', name: 'Australian Museum', gloss: 'Australia’s oldest museum, covering natural history, dinosaurs and First Nations cultures.', estimatedDurationMin: 120, idealTimeOfDay: 'any', popularity: 4, tags: ['nature', 'history'], indoor: true, lat: -33.874349, lng: 151.213256 },
  { id: 'syd-bridgeclimb-sydney', city: 'Sydney', country: 'Australia', name: 'BridgeClimb Sydney', gloss: 'Guided climb in harness over the arches of the 1932 Sydney Harbour Bridge to its 134 m summit.', estimatedDurationMin: 210, idealTimeOfDay: 'any', popularity: 4, tags: ['nature', 'history'], indoor: false, lat: -33.857356, lng: 151.207814 },
  { id: 'syd-queen-victoria-building', city: 'Sydney', country: 'Australia', name: 'Queen Victoria Building', gloss: '1898 Romanesque Revival shopping arcade with stained glass, mosaic floors and a central dome.', estimatedDurationMin: 45, idealTimeOfDay: 'any', popularity: 4, tags: ['history'], indoor: true, lat: -33.871435, lng: 151.206669 },
  { id: 'syd-sea-life-sydney-aquarium', city: 'Sydney', country: 'Australia', name: 'SEA LIFE Sydney Aquarium', gloss: 'Darling Harbour aquarium with shark tunnels, dugongs and a Great Barrier Reef exhibit.', estimatedDurationMin: 120, idealTimeOfDay: 'any', popularity: 4, tags: ['nature'], indoor: true, lat: -33.869606, lng: 151.201910 },

  // ---- Cape Town, South Africa ----
  { id: 'cpt-boulders-beach', city: 'Cape Town', country: 'South Africa', name: 'Boulders Beach', gloss: 'Simon’s Town beach with a colony of endangered African penguins viewed from boardwalks.', estimatedDurationMin: 90, idealTimeOfDay: 'morning', popularity: 5, tags: ['nature'], indoor: false, lat: -34.198072, lng: 18.452360 },
  { id: 'cpt-cape-point-and-cape-of-good', city: 'Cape Town', country: 'South Africa', name: 'Cape Point and Cape of Good Hope', gloss: 'Rocky headlands in Table Mountain National Park with a lighthouse, sea cliffs and baboons.', estimatedDurationMin: 240, idealTimeOfDay: 'morning', popularity: 5, tags: ['nature'], indoor: false, lat: -34.358110, lng: 18.471930 },
  { id: 'cpt-kirstenbosch-national', city: 'Cape Town', country: 'South Africa', name: 'Kirstenbosch National Botanical Garden', gloss: 'Garden of native South African plants on Table Mountain’s slopes, with the Boomslang canopy walkway.', estimatedDurationMin: 150, idealTimeOfDay: 'morning', popularity: 5, tags: ['nature', 'rest'], indoor: false, lat: -33.985611, lng: 18.430142 },
  { id: 'cpt-robben-island', city: 'Cape Town', country: 'South Africa', name: 'Robben Island', gloss: 'Ferry and guided tour of the former prison where Nelson Mandela was held for 18 years.', estimatedDurationMin: 240, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: -33.805300, lng: 18.368883 },
  { id: 'cpt-table-mountain-aerial-cableway', city: 'Cape Town', country: 'South Africa', name: 'Table Mountain Aerial Cableway', gloss: 'Rotating cable car to the flat 1,085 m summit, with walking paths and views over the city and coast.', estimatedDurationMin: 180, idealTimeOfDay: 'morning', popularity: 5, tags: ['nature'], indoor: false, lat: -33.946109, lng: 18.400645 },
  { id: 'cpt-bo-kaap', city: 'Cape Town', country: 'South Africa', name: 'Bo-Kaap', gloss: 'Hillside neighborhood of brightly painted houses and Cape Malay heritage, with a small museum.', estimatedDurationMin: 75, idealTimeOfDay: 'morning', popularity: 4, tags: ['history', 'food'], indoor: false, lat: -33.921094, lng: 18.414100 },
  { id: 'cpt-district-six-museum', city: 'Cape Town', country: 'South Africa', name: 'District Six Museum', gloss: 'Museum documenting the forced removal of more than 60,000 residents under apartheid.', estimatedDurationMin: 75, idealTimeOfDay: 'morning', popularity: 4, tags: ['history'], indoor: true, lat: -33.927816, lng: 18.423752 },
  { id: 'cpt-v-and-a-waterfront', city: 'Cape Town', country: 'South Africa', name: 'V&A Waterfront', gloss: 'Working harbour area with shops, restaurants, a food market and harbour boat trips.', estimatedDurationMin: 180, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['social', 'food'], indoor: false, lat: -33.906002, lng: 18.419526 },
  { id: 'cpt-camps-bay-beach', city: 'Cape Town', country: 'South Africa', name: 'Camps Bay Beach', gloss: 'Beach below the Twelve Apostles mountain range, lined with cafes and palm trees along Victoria Road.', estimatedDurationMin: 150, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['nature', 'rest'], indoor: false, lat: -33.950909, lng: 18.377722 },
  { id: 'cpt-chapman-s-peak-drive', city: 'Cape Town', country: 'South Africa', name: 'Chapman’s Peak Drive', gloss: '9 km toll road cut into cliffs between Hout Bay and Noordhoek, with ocean lookout points.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['nature'], indoor: false, lat: -34.057000, lng: 18.365845 },
  { id: 'cpt-groot-constantia', city: 'Cape Town', country: 'South Africa', name: 'Groot Constantia', gloss: 'South Africa’s oldest wine estate, founded in 1685, offering tastings, cellar tours and a manor museum.', estimatedDurationMin: 150, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['food', 'history'], indoor: false, lat: -34.030377, lng: 18.417646 },
  { id: 'cpt-lion-s-head-hike', city: 'Cape Town', country: 'South Africa', name: 'Lion’s Head hike', gloss: 'Steep trail with chains and ladders near the top, leading to 360-degree views; popular at sunset.', estimatedDurationMin: 180, idealTimeOfDay: 'evening', popularity: 5, tags: ['nature'], indoor: false, lat: -33.935039, lng: 18.389142 },
  { id: 'cpt-signal-hill', city: 'Cape Town', country: 'South Africa', name: 'Signal Hill', gloss: 'Drivable hill beside Lion’s Head with sunset views over the city, harbour and Atlantic coast.', estimatedDurationMin: 60, idealTimeOfDay: 'evening', popularity: 4, tags: ['nature', 'rest'], indoor: false, lat: -33.917003, lng: 18.403914 },
  { id: 'cpt-two-oceans-aquarium', city: 'Cape Town', country: 'South Africa', name: 'Two Oceans Aquarium', gloss: 'Waterfront aquarium with a kelp forest, rescued sea turtles and a predator exhibit with sharks.', estimatedDurationMin: 120, idealTimeOfDay: 'any', popularity: 4, tags: ['nature'], indoor: true, lat: -33.908028, lng: 18.417479 },
  { id: 'cpt-zeitz-mocaa', city: 'Cape Town', country: 'South Africa', name: 'Zeitz MOCAA', gloss: 'Museum of contemporary African art inside a converted 1920s grain silo at the Waterfront.', estimatedDurationMin: 120, idealTimeOfDay: 'any', popularity: 4, tags: ['history'], indoor: true, lat: -33.908398, lng: 18.423001 },

  // ---- Rio de Janeiro, Brazil ----
  { id: 'rio-christ-the-redeemer', city: 'Rio de Janeiro', country: 'Brazil', name: 'Christ the Redeemer', gloss: '30 m Art Deco statue on Corcovado mountain, reached by cog train or official vans.', estimatedDurationMin: 150, idealTimeOfDay: 'morning', popularity: 5, tags: ['history', 'nature'], indoor: false, lat: -22.951917, lng: -43.210459 },
  { id: 'rio-escadaria-selaron', city: 'Rio de Janeiro', country: 'Brazil', name: 'Escadaria Selarón', gloss: '215 steps between Lapa and Santa Teresa covered in tiles collected by artist Jorge Selarón.', estimatedDurationMin: 30, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: -22.915445, lng: -43.179455 },
  { id: 'rio-hang-gliding-from-pedra-bonita', city: 'Rio de Janeiro', country: 'Brazil', name: 'Hang gliding from Pedra Bonita', gloss: 'Tandem hang-glider flight launching from a forest ramp and landing on São Conrado beach.', estimatedDurationMin: 120, idealTimeOfDay: 'morning', popularity: 4, tags: ['nature'], indoor: false, lat: -22.989182, lng: -43.284091 },
  { id: 'rio-jardim-botanico', city: 'Rio de Janeiro', country: 'Brazil', name: 'Jardim Botânico', gloss: 'Botanical garden founded in 1808 with an avenue of imperial palms, orchid house and lakes.', estimatedDurationMin: 120, idealTimeOfDay: 'morning', popularity: 4, tags: ['nature', 'rest'], indoor: false, lat: -22.963636, lng: -43.223346 },
  { id: 'rio-tijuca-national-park', city: 'Rio de Janeiro', country: 'Brazil', name: 'Tijuca National Park', gloss: 'Replanted urban rainforest with hiking trails, waterfalls and viewpoints such as Vista Chinesa.', estimatedDurationMin: 240, idealTimeOfDay: 'morning', popularity: 4, tags: ['nature'], indoor: false, lat: -22.960648, lng: -43.250593 },
  { id: 'rio-copacabana-beach', city: 'Rio de Janeiro', country: 'Brazil', name: 'Copacabana Beach', gloss: '4 km beach backed by Roberto Burle Marx’s wave-patterned promenade and beach kiosks.', estimatedDurationMin: 180, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['nature', 'rest', 'social'], indoor: false, lat: -22.975700, lng: -43.186616 },
  { id: 'rio-ipanema-beach', city: 'Rio de Janeiro', country: 'Brazil', name: 'Ipanema Beach', gloss: 'Beach divided by numbered lifeguard posts, facing the Dois Irmãos peaks at its western end.', estimatedDurationMin: 180, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['nature', 'rest', 'social'], indoor: false, lat: -22.987311, lng: -43.202126 },
  { id: 'rio-confeitaria-colombo', city: 'Rio de Janeiro', country: 'Brazil', name: 'Confeitaria Colombo', gloss: 'Downtown café opened in 1894, with Belle Époque mirrors, stained glass and pastry counters.', estimatedDurationMin: 60, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['food', 'history'], indoor: true, lat: -22.905170, lng: -43.178744 },
  { id: 'rio-santa-teresa', city: 'Rio de Janeiro', country: 'Brazil', name: 'Santa Teresa', gloss: 'Hilltop neighborhood of 19th-century houses, artist studios and the historic yellow bonde tram.', estimatedDurationMin: 150, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history', 'food'], indoor: false, lat: -22.921554, lng: -43.186027 },
  { id: 'rio-sugarloaf-mountain', city: 'Rio de Janeiro', country: 'Brazil', name: 'Sugarloaf Mountain', gloss: 'Two-stage cable car to a 396 m granite peak at the entrance to Guanabara Bay.', estimatedDurationMin: 150, idealTimeOfDay: 'evening', popularity: 5, tags: ['nature'], indoor: false, lat: -22.949489, lng: -43.156157 },
  { id: 'rio-arpoador-sunset', city: 'Rio de Janeiro', country: 'Brazil', name: 'Arpoador sunset', gloss: 'Rocky point between Ipanema and Copacabana where crowds gather and applaud the sunset.', estimatedDurationMin: 60, idealTimeOfDay: 'evening', popularity: 4, tags: ['nature', 'social'], indoor: false, lat: -22.988977, lng: -43.192113 },
  { id: 'rio-lapa-arches-and-samba-bars', city: 'Rio de Janeiro', country: 'Brazil', name: 'Lapa Arches and samba bars', gloss: '18th-century aqueduct in Lapa surrounded by bars and clubs with live samba and street parties.', estimatedDurationMin: 180, idealTimeOfDay: 'evening', popularity: 4, tags: ['social', 'history'], indoor: false, lat: -22.913034, lng: -43.179956 },
  { id: 'rio-maracana-stadium', city: 'Rio de Janeiro', country: 'Brazil', name: 'Maracanã Stadium', gloss: 'Football stadium that hosted two World Cup finals, visited by tour or for a match.', estimatedDurationMin: 90, idealTimeOfDay: 'any', popularity: 4, tags: ['history', 'social'], indoor: false, lat: -22.912162, lng: -43.231186 },
  { id: 'rio-museu-do-amanha', city: 'Rio de Janeiro', country: 'Brazil', name: 'Museu do Amanhã', gloss: 'Science museum by Santiago Calatrava on Praça Mauá, with exhibits on climate, cosmos and sustainability.', estimatedDurationMin: 120, idealTimeOfDay: 'any', popularity: 4, tags: ['nature'], indoor: true, lat: -22.894068, lng: -43.179404 },
  { id: 'rio-real-gabinete-portugues-de', city: 'Rio de Janeiro', country: 'Brazil', name: 'Real Gabinete Português de Leitura', gloss: '19th-century reading room with carved wooden shelves holding about 350,000 volumes.', estimatedDurationMin: 30, idealTimeOfDay: 'any', popularity: 4, tags: ['history'], indoor: true, lat: -22.905369, lng: -43.182209 },

  // ---- Marrakech, Morocco ----
  { id: 'mar-bahia-palace', city: 'Marrakech', country: 'Morocco', name: 'Bahia Palace', gloss: '19th-century palace with painted cedar ceilings, zellige tilework and planted courtyards.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 31.621633, lng: -7.981938 },
  { id: 'mar-jardin-majorelle', city: 'Marrakech', country: 'Morocco', name: 'Jardin Majorelle', gloss: 'Garden of cacti and bamboo around a cobalt-blue villa, restored by Yves Saint Laurent and Pierre Bergé.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 5, tags: ['nature', 'rest'], indoor: false, lat: 31.641475, lng: -8.002908 },
  { id: 'mar-medina-souks', city: 'Marrakech', country: 'Morocco', name: 'Medina souks', gloss: 'Covered lanes north of Jemaa el-Fnaa selling leather, lanterns, spices, rugs and textiles.', estimatedDurationMin: 150, idealTimeOfDay: 'morning', popularity: 5, tags: ['social'], indoor: false, lat: 31.627786, lng: -7.983394 },
  { id: 'mar-ben-youssef-madrasa', city: 'Marrakech', country: 'Morocco', name: 'Ben Youssef Madrasa', gloss: '16th-century Islamic college with a tiled courtyard, carved cedar and student cells.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 4, tags: ['history'], indoor: false, lat: 31.631984, lng: -7.986036 },
  { id: 'mar-el-badi-palace', city: 'Marrakech', country: 'Morocco', name: 'El Badi Palace', gloss: 'Ruins of a 16th-century palace with sunken gardens, a large pool and storks nesting on the walls.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 4, tags: ['history'], indoor: false, lat: 31.618179, lng: -7.986486 },
  { id: 'mar-la-maison-arabe-cooking-class', city: 'Marrakech', country: 'Morocco', name: 'La Maison Arabe cooking class', gloss: 'Hands-on workshop cooking tagine and Moroccan salads, followed by eating the meal.', estimatedDurationMin: 240, idealTimeOfDay: 'morning', popularity: 4, tags: ['food', 'social'], indoor: true, lat: 31.630574, lng: -7.996126 },
  { id: 'mar-musee-yves-saint-laurent', city: 'Marrakech', country: 'Morocco', name: 'Musée Yves Saint Laurent', gloss: 'Museum near Jardin Majorelle showing rotating selections of Saint Laurent’s garments and sketches.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 4, tags: ['history'], indoor: true, lat: 31.642543, lng: -8.003419 },
  { id: 'mar-ourika-valley-day-trip', city: 'Marrakech', country: 'Morocco', name: 'Ourika Valley day trip', gloss: 'Day trip into the High Atlas to Berber villages and the Setti Fatma waterfalls.', estimatedDurationMin: 540, idealTimeOfDay: 'morning', popularity: 4, tags: ['nature'], indoor: false, lat: 31.378027, lng: -7.804832 },
  { id: 'mar-saadian-tombs', city: 'Marrakech', country: 'Morocco', name: 'Saadian Tombs', gloss: '16th-century royal burial site with a marble-columned mausoleum and carved stucco.', estimatedDurationMin: 45, idealTimeOfDay: 'morning', popularity: 4, tags: ['history'], indoor: false, lat: 31.617259, lng: -7.988555 },
  { id: 'mar-mellah-and-lazama-synagogue', city: 'Marrakech', country: 'Morocco', name: 'Mellah and Lazama Synagogue', gloss: 'Historic Jewish quarter with a restored 15th-century synagogue and a nearby Jewish cemetery.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 3, tags: ['history'], indoor: false, lat: 31.621019, lng: -7.984236 },
  { id: 'mar-agafay-desert', city: 'Marrakech', country: 'Morocco', name: 'Agafay Desert', gloss: 'Stony desert about 40 km south of the city, visited for camel rides, quad bikes and dinner camps.', estimatedDurationMin: 300, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['nature'], indoor: false, lat: 31.437368, lng: -8.143586 },
  { id: 'mar-le-jardin-secret', city: 'Marrakech', country: 'Morocco', name: 'Le Jardin Secret', gloss: 'Restored riad complex in the medina with an Islamic garden, an exotic garden and a viewing tower.', estimatedDurationMin: 60, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['nature', 'rest'], indoor: false, lat: 31.630875, lng: -7.990053 },
  { id: 'mar-les-bains-de-marrakech', city: 'Marrakech', country: 'Morocco', name: 'Les Bains de Marrakech', gloss: 'Spa near the Kasbah offering hammam steam, black-soap scrub and massage treatments.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['rest'], indoor: true, lat: 31.617286, lng: -7.990510 },
  { id: 'mar-jemaa-el-fnaa', city: 'Marrakech', country: 'Morocco', name: 'Jemaa el-Fnaa', gloss: 'Main medina square that fills at dusk with grill stalls, musicians, storytellers and juice carts.', estimatedDurationMin: 120, idealTimeOfDay: 'evening', popularity: 5, tags: ['food', 'social'], indoor: false, lat: 31.625781, lng: -7.988904 },
  { id: 'mar-koutoubia-mosque', city: 'Marrakech', country: 'Morocco', name: 'Koutoubia Mosque', gloss: '12th-century mosque with a 77 m minaret; non-Muslims view it from outside and the adjacent gardens.', estimatedDurationMin: 30, idealTimeOfDay: 'any', popularity: 5, tags: ['history'], indoor: false, lat: 31.623751, lng: -7.993358 },

  // ---- Reykjavik, Iceland ----
  { id: 'rey-golden-circle-day-tour', city: 'Reykjavik', country: 'Iceland', name: 'Golden Circle day tour', gloss: 'Loop to Þingvellir National Park, the Geysir geothermal area and Gullfoss waterfall.', estimatedDurationMin: 480, idealTimeOfDay: 'morning', popularity: 5, tags: ['nature', 'history'], indoor: false, lat: 64.259100, lng: -21.121254 },
  { id: 'rey-whale-watching-from-the-old', city: 'Reykjavik', country: 'Iceland', name: 'Whale watching from the Old Harbour', gloss: 'Boat trip into Faxaflói Bay to look for minke whales, humpbacks, dolphins and puffins in summer.', estimatedDurationMin: 180, idealTimeOfDay: 'morning', popularity: 4, tags: ['nature'], indoor: false, lat: 64.151669, lng: -21.942103 },
  { id: 'rey-laugavegur', city: 'Reykjavik', country: 'Iceland', name: 'Laugavegur', gloss: 'Main downtown shopping street with wool shops, cafes, bakeries and bars.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['social', 'food'], indoor: false, lat: 64.142670, lng: -21.906160 },
  { id: 'rey-northern-lights-tour', city: 'Reykjavik', country: 'Iceland', name: 'Northern lights tour', gloss: 'Night trip away from city lights to look for the aurora; runs September to April and depends on weather.', estimatedDurationMin: 240, idealTimeOfDay: 'evening', popularity: 5, tags: ['nature'], indoor: false, lat: 64.156384, lng: -21.944686 },
  { id: 'rey-sky-lagoon', city: 'Reykjavik', country: 'Iceland', name: 'Sky Lagoon', gloss: 'Oceanside geothermal lagoon in Kópavogur with an infinity edge and a seven-step sauna and cold-plunge ritual.', estimatedDurationMin: 150, idealTimeOfDay: 'evening', popularity: 5, tags: ['rest'], indoor: false, lat: 64.116465, lng: -21.946435 },
  { id: 'rey-sun-voyager-solfar', city: 'Reykjavik', country: 'Iceland', name: 'Sun Voyager (Sólfar)', gloss: 'Steel sculpture resembling a ship’s skeleton on the seafront path, facing Mount Esja.', estimatedDurationMin: 15, idealTimeOfDay: 'evening', popularity: 5, tags: ['history'], indoor: false, lat: 64.147607, lng: -21.922262 },
  { id: 'rey-blue-lagoon', city: 'Reykjavik', country: 'Iceland', name: 'Blue Lagoon', gloss: 'Geothermal spa in a lava field near Grindavík, about 45 minutes from the city, with milky-blue water.', estimatedDurationMin: 240, idealTimeOfDay: 'any', popularity: 5, tags: ['rest', 'nature'], indoor: false, lat: 63.880049, lng: -22.449354 },
  { id: 'rey-hallgrimskirkja', city: 'Reykjavik', country: 'Iceland', name: 'Hallgrímskirkja', gloss: 'Concrete Lutheran church with a 74.5 m tower; an elevator leads to a city viewing platform.', estimatedDurationMin: 45, idealTimeOfDay: 'any', popularity: 5, tags: ['history'], indoor: true, lat: 64.141795, lng: -21.926710 },
  { id: 'rey-harpa-concert-hall', city: 'Reykjavik', country: 'Iceland', name: 'Harpa Concert Hall', gloss: 'Harbourside concert hall with a geometric glass facade designed with artist Olafur Eliasson.', estimatedDurationMin: 45, idealTimeOfDay: 'any', popularity: 5, tags: ['social'], indoor: true, lat: 64.150433, lng: -21.932854 },
  { id: 'rey-bjarins-beztu-pylsur', city: 'Reykjavik', country: 'Iceland', name: 'Bæjarins Beztu Pylsur', gloss: 'Hot dog stand operating since 1937, serving lamb-based hot dogs with crispy and raw onions.', estimatedDurationMin: 15, idealTimeOfDay: 'any', popularity: 4, tags: ['food'], indoor: false, lat: 64.147586, lng: -21.937784 },
  { id: 'rey-flyover-iceland', city: 'Reykjavik', country: 'Iceland', name: 'FlyOver Iceland', gloss: 'Flight-simulation ride with moving seats in front of a spherical screen showing Icelandic landscapes.', estimatedDurationMin: 60, idealTimeOfDay: 'any', popularity: 4, tags: ['nature'], indoor: true, lat: 64.147838, lng: -21.936053 },
  { id: 'rey-laugardalslaug', city: 'Reykjavik', country: 'Iceland', name: 'Laugardalslaug', gloss: 'The city’s largest public geothermal pool, with hot tubs, a steam bath and waterslides.', estimatedDurationMin: 90, idealTimeOfDay: 'any', popularity: 4, tags: ['rest', 'social'], indoor: false, lat: 64.146144, lng: -21.879913 },
  { id: 'rey-national-museum-of-iceland', city: 'Reykjavik', country: 'Iceland', name: 'National Museum of Iceland', gloss: 'Museum tracing Icelandic history from Viking-era settlement to the present day.', estimatedDurationMin: 120, idealTimeOfDay: 'any', popularity: 4, tags: ['history'], indoor: true, lat: 64.141954, lng: -21.948163 },
  { id: 'rey-perlan', city: 'Reykjavik', country: 'Iceland', name: 'Perlan', gloss: 'Nature museum built on hot-water tanks, with a man-made ice cave, planetarium and observation deck.', estimatedDurationMin: 120, idealTimeOfDay: 'any', popularity: 4, tags: ['nature'], indoor: true, lat: 64.129246, lng: -21.919028 },
  { id: 'rey-tjornin', city: 'Reykjavik', country: 'Iceland', name: 'Tjörnin', gloss: 'Downtown pond beside City Hall where ducks, swans and geese gather.', estimatedDurationMin: 30, idealTimeOfDay: 'any', popularity: 3, tags: ['nature', 'rest'], indoor: false, lat: 64.144522, lng: -21.942337 },

  // ---- Singapore, Singapore ----
  { id: 'sin-merlion-park', city: 'Singapore', country: 'Singapore', name: 'Merlion Park', gloss: 'See Singapore’s half-lion, half-fish statue beside Marina Bay.', estimatedDurationMin: 30, idealTimeOfDay: 'morning', popularity: 5, tags: ['social'], indoor: false, lat: 1.285685, lng: 103.854159 },
  { id: 'sin-singapore-botanic-gardens', city: 'Singapore', country: 'Singapore', name: 'Singapore Botanic Gardens', gloss: 'Explore tropical gardens, lakes, and shaded paths at a UNESCO World Heritage site.', estimatedDurationMin: 150, idealTimeOfDay: 'morning', popularity: 5, tags: ['nature', 'rest', 'history'], indoor: false, lat: 1.314632, lng: 103.815615 },
  { id: 'sin-singapore-zoo', city: 'Singapore', country: 'Singapore', name: 'Singapore Zoo', gloss: 'See animals in landscaped habitats and follow walking routes through a tropical zoo.', estimatedDurationMin: 240, idealTimeOfDay: 'morning', popularity: 5, tags: ['nature'], indoor: false, lat: 1.403708, lng: 103.794037 },
  { id: 'sin-fort-canning-park', city: 'Singapore', country: 'Singapore', name: 'Fort Canning Park', gloss: 'Walk a hilltop park with archaeological remains, historical gardens, and shaded paths.', estimatedDurationMin: 75, idealTimeOfDay: 'morning', popularity: 4, tags: ['nature', 'history'], indoor: false, lat: 1.294016, lng: 103.846008 },
  { id: 'sin-little-india', city: 'Singapore', country: 'Singapore', name: 'Little India', gloss: 'District of spice shops, Tekka Centre’s food stalls and the Sri Veeramakaliamman Hindu temple.', estimatedDurationMin: 120, idealTimeOfDay: 'morning', popularity: 4, tags: ['food', 'history', 'social'], indoor: false, lat: 1.306836, lng: 103.849275 },
  { id: 'sin-gardens-by-the-bay', city: 'Singapore', country: 'Singapore', name: 'Gardens by the Bay', gloss: 'Walk through waterfront gardens and the Supertree Grove, with optional visits to the conservatories.', estimatedDurationMin: 180, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['nature', 'rest'], indoor: false, lat: 1.281149, lng: 103.864960 },
  { id: 'sin-kampong-glam', city: 'Singapore', country: 'Singapore', name: 'Kampong Glam', gloss: 'Historic Malay-Arab quarter around the gold-domed Sultan Mosque, with Haji Lane’s boutiques and cafes.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history', 'social', 'food'], indoor: false, lat: 1.302263, lng: 103.859691 },
  { id: 'sin-maxwell-food-centre', city: 'Singapore', country: 'Singapore', name: 'Maxwell Food Centre', gloss: 'Sample hawker dishes such as chicken rice at a covered food centre in Chinatown.', estimatedDurationMin: 60, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['food', 'social'], indoor: false, lat: 1.280383, lng: 103.844713 },
  { id: 'sin-national-gallery-singapore', city: 'Singapore', country: 'Singapore', name: 'National Gallery Singapore', gloss: 'Explore Southeast Asian art inside the former City Hall and Supreme Court buildings.', estimatedDurationMin: 150, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history'], indoor: true, lat: 1.290256, lng: 103.851471 },
  { id: 'sin-marina-bay-sands-skypark', city: 'Singapore', country: 'Singapore', name: 'Marina Bay Sands SkyPark Observation Deck', gloss: 'View Marina Bay and the city skyline from an observation deck above the hotel towers.', estimatedDurationMin: 60, idealTimeOfDay: 'evening', popularity: 5, tags: ['social', 'rest'], indoor: false, lat: 1.283697, lng: 103.860723 },
  { id: 'sin-night-safari', city: 'Singapore', country: 'Singapore', name: 'Night Safari', gloss: 'Ride a tram and walk designated trails to observe animals after dark.', estimatedDurationMin: 180, idealTimeOfDay: 'evening', popularity: 5, tags: ['nature'], indoor: false, lat: 1.401353, lng: 103.789002 },
  { id: 'sin-clarke-quay-and-singapore', city: 'Singapore', country: 'Singapore', name: 'Clarke Quay and Singapore River Cruise', gloss: 'Riverside warehouses converted into bars and restaurants; bumboat cruises depart from the quay.', estimatedDurationMin: 120, idealTimeOfDay: 'evening', popularity: 4, tags: ['social', 'food', 'history'], indoor: false, lat: 1.282217, lng: 103.856853 },
  { id: 'sin-buddha-tooth-relic-temple-and', city: 'Singapore', country: 'Singapore', name: 'Buddha Tooth Relic Temple and Museum', gloss: 'Shophouse streets around a Tang-style temple that holds a relic said to be a tooth of the Buddha.', estimatedDurationMin: 120, idealTimeOfDay: 'any', popularity: 5, tags: ['history', 'social'], indoor: false, lat: 1.2815093, lng: 103.8441892 },
  { id: 'sin-jewel-changi-airport', city: 'Singapore', country: 'Singapore', name: 'Jewel Changi Airport', gloss: 'See the Rain Vortex waterfall and indoor forest beneath the airport complex’s glass roof.', estimatedDurationMin: 90, idealTimeOfDay: 'any', popularity: 5, tags: ['nature', 'food'], indoor: true, lat: 1.360224, lng: 103.989675 },
  { id: 'sin-universal-studios-singapore', city: 'Singapore', country: 'Singapore', name: 'Universal Studios Singapore', gloss: 'Theme park on Sentosa Island with film-themed rides, shows and roller coasters.', estimatedDurationMin: 480, idealTimeOfDay: 'any', popularity: 5, tags: ['social'], indoor: false, lat: 1.254201, lng: 103.822667 },

  // ---- Hong Kong ----
  { id: 'hkg-hong-kong-disneyland', city: 'Hong Kong', country: 'Hong Kong', name: 'Hong Kong Disneyland', gloss: 'Spend a day on themed rides and at live shows in Disney’s Lantau Island park.', estimatedDurationMin: 480, idealTimeOfDay: 'morning', popularity: 5, tags: ['social'], indoor: false, lat: 22.313070, lng: 114.040985 },
  { id: 'hkg-ocean-park-hong-kong', city: 'Hong Kong', country: 'Hong Kong', name: 'Ocean Park Hong Kong', gloss: 'Visit marine exhibits, animal habitats, and amusement rides across a hillside park.', estimatedDurationMin: 420, idealTimeOfDay: 'morning', popularity: 5, tags: ['nature', 'social'], indoor: false, lat: 22.234767, lng: 114.170817 },
  { id: 'hkg-tian-tan-buddha-and-po-lin', city: 'Hong Kong', country: 'Hong Kong', name: 'Tian Tan Buddha and Po Lin Monastery', gloss: '34 m bronze seated Buddha on Lantau Island, reached by the Ngong Ping 360 cable car or bus.', estimatedDurationMin: 240, idealTimeOfDay: 'morning', popularity: 5, tags: ['history', 'nature'], indoor: false, lat: 22.255258, lng: 113.907557 },
  { id: 'hkg-chi-lin-nunnery-and-nan-lian', city: 'Hong Kong', country: 'Hong Kong', name: 'Chi Lin Nunnery and Nan Lian Garden', gloss: 'Follow paths through a landscaped garden with ponds, timber structures, and clipped trees.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 4, tags: ['nature', 'rest', 'history'], indoor: false, lat: 22.339355, lng: 114.204853 },
  { id: 'hkg-dragon-s-back-trail', city: 'Hong Kong', country: 'Hong Kong', name: 'Dragon’s Back Trail', gloss: 'Ridge hike of about 8.5 km above Shek O with sea views, ending at Big Wave Bay beach.', estimatedDurationMin: 210, idealTimeOfDay: 'morning', popularity: 4, tags: ['nature'], indoor: false, lat: 22.235218, lng: 114.241083 },
  { id: 'hkg-man-mo-temple', city: 'Hong Kong', country: 'Hong Kong', name: 'Man Mo Temple', gloss: 'Visit a nineteenth-century temple dedicated to the gods of literature and war.', estimatedDurationMin: 30, idealTimeOfDay: 'morning', popularity: 4, tags: ['history'], indoor: true, lat: 22.283871, lng: 114.150158 },
  { id: 'hkg-tim-ho-wan', city: 'Hong Kong', country: 'Hong Kong', name: 'Tim Ho Wan', gloss: 'Dim sum chain that held a Michelin star at low prices, known for baked barbecue pork buns.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 4, tags: ['food'], indoor: true, lat: 22.329030, lng: 114.166340 },
  { id: 'hkg-wong-tai-sin-temple', city: 'Hong Kong', country: 'Hong Kong', name: 'Wong Tai Sin Temple', gloss: 'Explore temple courtyards associated with Taoist worship and fortune-telling traditions.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 4, tags: ['history'], indoor: false, lat: 22.342818, lng: 114.193551 },
  { id: 'hkg-m', city: 'Hong Kong', country: 'Hong Kong', name: 'M+', gloss: 'West Kowloon museum of 20th and 21st century visual culture, design and architecture.', estimatedDurationMin: 150, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history'], indoor: true, lat: 22.300998, lng: 114.159140 },
  { id: 'hkg-tai-kwun', city: 'Hong Kong', country: 'Hong Kong', name: 'Tai Kwun', gloss: 'Explore a former police station and prison complex now housing heritage displays and art exhibitions.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history', 'social'], indoor: false, lat: 22.281156, lng: 114.154009 },
  { id: 'hkg-tsim-sha-tsui-promenade-and', city: 'Hong Kong', country: 'Hong Kong', name: 'Tsim Sha Tsui Promenade and Avenue of Stars', gloss: 'Walk the waterfront for views of Hong Kong Island and the Avenue of Stars.', estimatedDurationMin: 60, idealTimeOfDay: 'evening', popularity: 5, tags: ['social', 'rest'], indoor: false, lat: 22.294147, lng: 114.175789 },
  { id: 'hkg-victoria-peak-and-the-peak', city: 'Hong Kong', country: 'Hong Kong', name: 'Victoria Peak and the Peak Tram', gloss: 'Funicular running since 1888 up to a lookout over Victoria Harbour and the skyline.', estimatedDurationMin: 150, idealTimeOfDay: 'evening', popularity: 5, tags: ['nature', 'rest'], indoor: false, lat: 22.276039, lng: 114.145457 },
  { id: 'hkg-lan-kwai-fong', city: 'Hong Kong', country: 'Hong Kong', name: 'Lan Kwai Fong', gloss: 'Sloping Central district of bars and clubs that fills with crowds on weekend nights.', estimatedDurationMin: 120, idealTimeOfDay: 'evening', popularity: 4, tags: ['social'], indoor: false, lat: 22.280839, lng: 114.155381 },
  { id: 'hkg-temple-street-night-market', city: 'Hong Kong', country: 'Hong Kong', name: 'Temple Street Night Market', gloss: 'Browse evening stalls and eat at nearby street-side restaurants in Jordan.', estimatedDurationMin: 90, idealTimeOfDay: 'evening', popularity: 4, tags: ['food', 'social'], indoor: false, lat: 22.306397, lng: 114.169965 },
  { id: 'hkg-star-ferry', city: 'Hong Kong', country: 'Hong Kong', name: 'Star Ferry', gloss: 'Low-cost green-and-white ferry crossing Victoria Harbour between Tsim Sha Tsui and Central.', estimatedDurationMin: 30, idealTimeOfDay: 'any', popularity: 5, tags: ['history', 'rest'], indoor: false, lat: 22.286628, lng: 114.160359 },

  // ---- Seoul, South Korea ----
  { id: 'sel-bukchon-hanok-village', city: 'Seoul', country: 'South Korea', name: 'Bukchon Hanok Village', gloss: 'Walk permitted lanes among traditional Korean houses in a residential neighborhood.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 37.582392, lng: 126.985865 },
  { id: 'sel-changdeokgung-palace-and', city: 'Seoul', country: 'South Korea', name: 'Changdeokgung Palace and Secret Garden', gloss: 'Visit a Joseon palace and its landscaped rear garden on the applicable visitor routes.', estimatedDurationMin: 150, idealTimeOfDay: 'morning', popularity: 5, tags: ['history', 'nature'], indoor: false, lat: 37.582387, lng: 126.991701 },
  { id: 'sel-gyeongbokgung-palace', city: 'Seoul', country: 'South Korea', name: 'Gyeongbokgung Palace', gloss: 'Explore royal courtyards, gates, and halls of a Joseon-era palace.', estimatedDurationMin: 150, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 37.579754, lng: 126.976682 },
  { id: 'sel-dmz-day-tour', city: 'Seoul', country: 'South Korea', name: 'DMZ Day Tour', gloss: 'Guided trip to Imjingak, an infiltration tunnel and an observatory facing North Korea; passport required.', estimatedDurationMin: 480, idealTimeOfDay: 'morning', popularity: 4, tags: ['history'], indoor: false, lat: 37.892299, lng: 126.744001 },
  { id: 'sel-dongdaemun-design-plaza', city: 'Seoul', country: 'South Korea', name: 'Dongdaemun Design Plaza', gloss: 'Explore a curved architectural complex with design exhibitions and public plazas.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['social'], indoor: false, lat: 37.567069, lng: 127.009899 },
  { id: 'sel-gwangjang-market', city: 'Seoul', country: 'South Korea', name: 'Gwangjang Market', gloss: 'Eat dishes such as mung bean pancakes and browse stalls in a covered traditional market.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['food', 'social'], indoor: true, lat: 37.569783, lng: 127.000655 },
  { id: 'sel-national-museum-of-korea', city: 'Seoul', country: 'South Korea', name: 'National Museum of Korea', gloss: 'See Korean archaeological objects, sculpture, ceramics, and paintings.', estimatedDurationMin: 180, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['history'], indoor: true, lat: 37.523953, lng: 126.980320 },
  { id: 'sel-insadong', city: 'Seoul', country: 'South Korea', name: 'Insadong', gloss: 'Explore shops selling crafts, tea, and calligraphy supplies along a historic shopping street.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history', 'food', 'social'], indoor: false, lat: 37.574371, lng: 126.985972 },
  { id: 'sel-war-memorial-of-korea', city: 'Seoul', country: 'South Korea', name: 'War Memorial of Korea', gloss: 'Free museum on Korean military history with extensive Korean War galleries and outdoor aircraft.', estimatedDurationMin: 180, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history'], indoor: true, lat: 37.535972, lng: 126.977292 },
  { id: 'sel-cheonggyecheon-stream', city: 'Seoul', country: 'South Korea', name: 'Cheonggyecheon Stream', gloss: 'Walk beside a restored stream running through central Seoul.', estimatedDurationMin: 60, idealTimeOfDay: 'evening', popularity: 5, tags: ['nature', 'rest'], indoor: false, lat: 37.572287, lng: 127.036728 },
  { id: 'sel-myeongdong', city: 'Seoul', country: 'South Korea', name: 'Myeongdong', gloss: 'Browse cosmetics shops and sample street food in a central shopping district.', estimatedDurationMin: 120, idealTimeOfDay: 'evening', popularity: 5, tags: ['food', 'social'], indoor: false, lat: 37.560898, lng: 126.986376 },
  { id: 'sel-n-seoul-tower-and-namsan', city: 'Seoul', country: 'South Korea', name: 'N Seoul Tower and Namsan', gloss: 'Tower atop Namsan mountain, reached by cable car or trail, with a city-wide observation deck.', estimatedDurationMin: 120, idealTimeOfDay: 'evening', popularity: 5, tags: ['nature', 'rest', 'social'], indoor: false, lat: 37.5512692, lng: 126.9882959 },
  { id: 'sel-yeouido-hangang-park', city: 'Seoul', country: 'South Korea', name: 'Yeouido Hangang Park', gloss: 'Walk riverside paths and picnic on lawns beside the Han River.', estimatedDurationMin: 90, idealTimeOfDay: 'evening', popularity: 5, tags: ['nature', 'rest', 'social'], indoor: false, lat: 37.525673, lng: 126.936059 },
  { id: 'sel-hongdae', city: 'Seoul', country: 'South Korea', name: 'Hongdae', gloss: 'University district of street performers, indie music venues, bars and late-night Korean barbecue.', estimatedDurationMin: 180, idealTimeOfDay: 'evening', popularity: 4, tags: ['social', 'food'], indoor: false, lat: 37.557920, lng: 126.926135 },
  { id: 'sel-lotte-world-tower-seoul-sky', city: 'Seoul', country: 'South Korea', name: 'Lotte World Tower Seoul Sky', gloss: 'Look across Seoul from observation floors near the top of Lotte World Tower.', estimatedDurationMin: 90, idealTimeOfDay: 'evening', popularity: 4, tags: ['social', 'rest'], indoor: true, lat: 37.512554, lng: 127.102679 },

  // ---- Mumbai, India ----
  { id: 'bom-chhatrapati-shivaji-maharaj', city: 'Mumbai', country: 'India', name: 'Chhatrapati Shivaji Maharaj Terminus', gloss: 'View the Gothic Revival station exterior and accessible public areas of an active railway terminal.', estimatedDurationMin: 45, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 18.939856, lng: 72.835519 },
  { id: 'bom-elephanta-caves', city: 'Mumbai', country: 'India', name: 'Elephanta Caves', gloss: 'Explore rock-cut temple caves on an island reached by ferry from the Gateway of India.', estimatedDurationMin: 300, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 18.962297, lng: 72.931899 },
  { id: 'bom-gateway-of-india', city: 'Mumbai', country: 'India', name: 'Gateway of India', gloss: 'See the waterfront ceremonial arch built during British colonial rule.', estimatedDurationMin: 45, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 18.921966, lng: 72.834566 },
  { id: 'bom-haji-ali-dargah', city: 'Mumbai', country: 'India', name: 'Haji Ali Dargah', gloss: 'Follow a tidal causeway to a mosque and Sufi shrine off the coast of Worli.', estimatedDurationMin: 75, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 18.982823, lng: 72.808993 },
  { id: 'bom-shree-siddhivinayak-temple', city: 'Mumbai', country: 'India', name: 'Shree Siddhivinayak Temple', gloss: 'Visit a Hindu temple dedicated to Ganesha, allowing time for security and worship queues.', estimatedDurationMin: 90, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: true, lat: 19.016877, lng: 72.830400 },
  { id: 'bom-crawford-market', city: 'Mumbai', country: 'India', name: 'Crawford Market', gloss: 'Browse produce, spices, and household goods in and around a nineteenth-century market building.', estimatedDurationMin: 75, idealTimeOfDay: 'morning', popularity: 4, tags: ['food', 'history', 'social'], indoor: false, lat: 18.947350, lng: 72.834511 },
  { id: 'bom-mahalaxmi-dhobi-ghat', city: 'Mumbai', country: 'India', name: 'Mahalaxmi Dhobi Ghat', gloss: 'Observe the open-air laundry from the public viewing area near Mahalaxmi station.', estimatedDurationMin: 20, idealTimeOfDay: 'morning', popularity: 4, tags: ['history'], indoor: false, lat: 18.982685, lng: 72.825253 },
  { id: 'bom-sanjay-gandhi-national-park', city: 'Mumbai', country: 'India', name: 'Sanjay Gandhi National Park and Kanheri Caves', gloss: 'Forest park within city limits containing over 100 Buddhist caves carved from basalt.', estimatedDurationMin: 240, idealTimeOfDay: 'morning', popularity: 4, tags: ['nature', 'history'], indoor: false, lat: 19.224225, lng: 72.884696 },
  { id: 'bom-chhatrapati-shivaji-maharaj-2', city: 'Mumbai', country: 'India', name: 'Chhatrapati Shivaji Maharaj Vastu Sangrahalaya', gloss: 'See collections of Indian art, archaeological objects, and natural history in a heritage museum.', estimatedDurationMin: 150, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history'], indoor: true, lat: 18.926927, lng: 72.832650 },
  { id: 'bom-colaba-causeway', city: 'Mumbai', country: 'India', name: 'Colaba Causeway', gloss: 'Browse roadside stalls and shops selling clothes, jewelry, and souvenirs.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['social', 'food'], indoor: false, lat: 18.919378, lng: 72.829436 },
  { id: 'bom-kala-ghoda-arts-precinct', city: 'Mumbai', country: 'India', name: 'Kala Ghoda Arts Precinct', gloss: 'Area of colonial buildings with the Jehangir Art Gallery, small galleries and cafes.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 3, tags: ['history', 'social'], indoor: false, lat: 18.926927, lng: 72.832650 },
  { id: 'bom-mani-bhavan-gandhi-museum', city: 'Mumbai', country: 'India', name: 'Mani Bhavan Gandhi Museum', gloss: 'Explore photographs, documents, and rooms associated with Gandhi’s stays in Mumbai.', estimatedDurationMin: 60, idealTimeOfDay: 'afternoon', popularity: 3, tags: ['history'], indoor: true, lat: 18.959890, lng: 72.811498 },
  { id: 'bom-girgaon-chowpatty', city: 'Mumbai', country: 'India', name: 'Girgaon Chowpatty', gloss: 'Walk a city beach and try snacks from nearby vendors at sunset.', estimatedDurationMin: 75, idealTimeOfDay: 'evening', popularity: 5, tags: ['food', 'social', 'rest'], indoor: false, lat: 18.952365, lng: 72.821914 },
  { id: 'bom-marine-drive', city: 'Mumbai', country: 'India', name: 'Marine Drive', gloss: 'Walk the seafront promenade along Back Bay and watch the shoreline lights after sunset.', estimatedDurationMin: 75, idealTimeOfDay: 'evening', popularity: 5, tags: ['rest', 'social'], indoor: false, lat: 18.929604, lng: 72.821760 },
  { id: 'bom-juhu-beach', city: 'Mumbai', country: 'India', name: 'Juhu Beach', gloss: 'Wide city beach in the western suburbs lined with stalls selling pav bhaji and bhel puri.', estimatedDurationMin: 90, idealTimeOfDay: 'evening', popularity: 4, tags: ['food', 'social', 'rest'], indoor: false, lat: 19.102652, lng: 72.824679 },

  // ---- Cairo, Egypt ----
  { id: 'cai-citadel-of-saladin-and', city: 'Cairo', country: 'Egypt', name: 'Citadel of Saladin and Muhammad Ali Mosque', gloss: 'Explore a hilltop fortress complex containing mosques, museums, and city viewpoints.', estimatedDurationMin: 150, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 30.029070, lng: 31.259828 },
  { id: 'cai-egyptian-museum-in-tahrir', city: 'Cairo', country: 'Egypt', name: 'Egyptian Museum in Tahrir Square', gloss: 'See ancient Egyptian sculptures, coffins, and archaeological objects in the historic Tahrir museum.', estimatedDurationMin: 180, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: true, lat: 30.047966, lng: 31.233609 },
  { id: 'cai-grand-egyptian-museum', city: 'Cairo', country: 'Egypt', name: 'Grand Egyptian Museum', gloss: 'Explore galleries of ancient Egyptian objects in a museum near the Giza pyramids.', estimatedDurationMin: 240, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: true, lat: 29.994575, lng: 31.119074 },
  { id: 'cai-pyramids-of-giza-and-the', city: 'Cairo', country: 'Egypt', name: 'Pyramids of Giza and the Great Sphinx', gloss: 'Explore the plateau containing the pyramids of Khufu, Khafre, and Menkaure and the Great Sphinx.', estimatedDurationMin: 240, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 29.965227, lng: 31.114255 },
  { id: 'cai-coptic-cairo', city: 'Cairo', country: 'Egypt', name: 'Coptic Cairo', gloss: 'Walled quarter with the Hanging Church, the Ben Ezra Synagogue and the Coptic Museum.', estimatedDurationMin: 150, idealTimeOfDay: 'morning', popularity: 4, tags: ['history'], indoor: false, lat: 30.006466, lng: 31.231844 },
  { id: 'cai-mosque-of-ibn-tulun', city: 'Cairo', country: 'Egypt', name: 'Mosque of Ibn Tulun', gloss: 'Explore a ninth-century mosque with a broad courtyard and arcaded prayer spaces.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 4, tags: ['history'], indoor: false, lat: 30.028714, lng: 31.250247 },
  { id: 'cai-mosque-madrasa-of-sultan', city: 'Cairo', country: 'Egypt', name: 'Mosque-Madrasa of Sultan Hassan', gloss: '14th-century Mamluk mosque and school with a vast open courtyard, next to the Al-Rifai Mosque.', estimatedDurationMin: 75, idealTimeOfDay: 'morning', popularity: 4, tags: ['history'], indoor: true, lat: 30.032409, lng: 31.256236 },
  { id: 'cai-saqqara-necropolis', city: 'Cairo', country: 'Egypt', name: 'Saqqara Necropolis', gloss: 'Visit the Step Pyramid complex and accessible tombs in an ancient burial ground south of Cairo.', estimatedDurationMin: 180, idealTimeOfDay: 'morning', popularity: 4, tags: ['history'], indoor: false, lat: 29.850335, lng: 31.228284 },
  { id: 'cai-national-museum-of-egyptian', city: 'Cairo', country: 'Egypt', name: 'National Museum of Egyptian Civilization', gloss: 'Explore Egypt’s cultural history and the Royal Mummies Hall in Fustat.', estimatedDurationMin: 150, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['history'], indoor: true, lat: 30.007606, lng: 31.248363 },
  { id: 'cai-al-muizz-street', city: 'Cairo', country: 'Egypt', name: 'Al-Muizz Street', gloss: 'Walk a historic street lined with medieval mosques, mausoleums, and merchant buildings.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history', 'social'], indoor: false, lat: 30.049309, lng: 31.261169 },
  { id: 'cai-al-azhar-park', city: 'Cairo', country: 'Egypt', name: 'Al-Azhar Park', gloss: 'Walk landscaped gardens and terraces overlooking historic Cairo.', estimatedDurationMin: 90, idealTimeOfDay: 'evening', popularity: 5, tags: ['nature', 'rest'], indoor: false, lat: 30.040100, lng: 31.264080 },
  { id: 'cai-cairo-tower', city: 'Cairo', country: 'Egypt', name: 'Cairo Tower', gloss: 'Look across the Nile and central Cairo from the tower’s observation area.', estimatedDurationMin: 60, idealTimeOfDay: 'evening', popularity: 5, tags: ['social'], indoor: false, lat: 30.046014, lng: 31.224313 },
  { id: 'cai-khan-el-khalili', city: 'Cairo', country: 'Egypt', name: 'Khan el-Khalili', gloss: 'Bazaar dating to the 14th century, with El Fishawy coffeehouse among its lanes.', estimatedDurationMin: 150, idealTimeOfDay: 'evening', popularity: 5, tags: ['social', 'food', 'history'], indoor: false, lat: 30.048938, lng: 31.261338 },
  { id: 'cai-felucca-ride-on-the-nile', city: 'Cairo', country: 'Egypt', name: 'Felucca Ride on the Nile', gloss: 'Hour-long sail on a traditional wooden boat, hired at docks near Garden City or Zamalek.', estimatedDurationMin: 60, idealTimeOfDay: 'evening', popularity: 4, tags: ['rest', 'nature', 'social'], indoor: false, lat: 30.034819, lng: 31.231500 },
  { id: 'cai-koshary-abou-tarek', city: 'Cairo', country: 'Egypt', name: 'Koshary Abou Tarek', gloss: 'Multi-floor downtown restaurant serving koshary, a dish of rice, lentils, pasta and spiced tomato sauce.', estimatedDurationMin: 45, idealTimeOfDay: 'any', popularity: 4, tags: ['food'], indoor: true, lat: 30.050252, lng: 31.237731 },

  // ---- Athens, Greece ----
  { id: 'ath-acropolis-of-athens', city: 'Athens', country: 'Greece', name: 'Acropolis of Athens', gloss: 'Hilltop citadel with the 5th-century BC Parthenon and Erechtheion; arrive at opening to avoid heat.', estimatedDurationMin: 150, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 37.971689, lng: 23.726320 },
  { id: 'ath-ancient-agora-of-athens', city: 'Athens', country: 'Greece', name: 'Ancient Agora of Athens', gloss: 'Walk the ancient civic center and visit the Temple of Hephaestus and the Stoa of Attalos museum.', estimatedDurationMin: 120, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 37.974710, lng: 23.722493 },
  { id: 'ath-panathenaic-stadium', city: 'Athens', country: 'Greece', name: 'Panathenaic Stadium', gloss: 'Explore the marble stadium that hosted events at the first modern Olympic Games.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 37.968436, lng: 23.740945 },
  { id: 'ath-temple-of-olympian-zeus', city: 'Athens', country: 'Greece', name: 'Temple of Olympian Zeus', gloss: 'View surviving columns and archaeological remains of a large ancient sanctuary.', estimatedDurationMin: 45, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 37.969437, lng: 23.733096 },
  { id: 'ath-varvakios-central-market', city: 'Athens', country: 'Greece', name: 'Varvakios Central Market', gloss: 'Browse food stalls and surrounding shops selling meat, fish, spices, and produce.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 4, tags: ['food', 'social'], indoor: true, lat: 37.980373, lng: 23.727624 },
  { id: 'ath-acropolis-museum', city: 'Athens', country: 'Greece', name: 'Acropolis Museum', gloss: 'See sculpture and archaeological finds from the Acropolis in galleries beneath the hill.', estimatedDurationMin: 150, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['history'], indoor: true, lat: 37.968533, lng: 23.728471 },
  { id: 'ath-monastiraki-square-and-flea', city: 'Athens', country: 'Greece', name: 'Monastiraki Square and Flea Market', gloss: 'Browse market streets selling antiques, clothes, and souvenirs around a central square.', estimatedDurationMin: 75, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['social', 'history', 'food'], indoor: false, lat: 37.9763614, lng: 23.7259471 },
  { id: 'ath-national-archaeological-museum', city: 'Athens', country: 'Greece', name: 'National Archaeological Museum', gloss: 'Explore ancient Greek sculpture, pottery, metalwork, and finds from prehistoric cultures.', estimatedDurationMin: 180, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['history'], indoor: true, lat: 37.989012, lng: 23.732958 },
  { id: 'ath-national-garden', city: 'Athens', country: 'Greece', name: 'National Garden', gloss: 'Walk shaded paths past planted beds, ponds, and trees beside the Greek Parliament.', estimatedDurationMin: 60, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['nature', 'rest'], indoor: false, lat: 37.973582, lng: 23.737793 },
  { id: 'ath-cape-sounion-and-temple-of', city: 'Athens', country: 'Greece', name: 'Cape Sounion and Temple of Poseidon', gloss: 'Clifftop temple about 70 km south of Athens, visited on a half-day trip timed for sunset.', estimatedDurationMin: 300, idealTimeOfDay: 'evening', popularity: 4, tags: ['history', 'nature'], indoor: false, lat: 37.650107, lng: 24.026282 },
  { id: 'ath-mount-lycabettus', city: 'Athens', country: 'Greece', name: 'Mount Lycabettus', gloss: 'Reach a hilltop viewpoint by foot or funicular for views over Athens.', estimatedDurationMin: 90, idealTimeOfDay: 'evening', popularity: 4, tags: ['nature', 'rest'], indoor: false, lat: 37.980316, lng: 23.744006 },
  { id: 'ath-philopappos-hill', city: 'Athens', country: 'Greece', name: 'Philopappos Hill', gloss: 'Follow hillside paths past a Roman monument to viewpoints facing the Acropolis.', estimatedDurationMin: 90, idealTimeOfDay: 'evening', popularity: 4, tags: ['nature', 'history', 'rest'], indoor: false, lat: 37.967564, lng: 23.722125 },
  { id: 'ath-psyrri', city: 'Athens', country: 'Greece', name: 'Psyrri', gloss: 'Explore a central neighborhood with street art, tavernas, cafes, and bars.', estimatedDurationMin: 120, idealTimeOfDay: 'evening', popularity: 4, tags: ['food', 'social'], indoor: false, lat: 37.978421, lng: 23.724942 },
  { id: 'ath-plaka-and-anafiotika', city: 'Athens', country: 'Greece', name: 'Plaka and Anafiotika', gloss: 'Old neighborhood of tavernas and stepped lanes, with whitewashed Anafiotika houses under the Acropolis.', estimatedDurationMin: 120, idealTimeOfDay: 'any', popularity: 5, tags: ['social', 'history', 'food'], indoor: false, lat: 37.972407, lng: 23.728133 },
  { id: 'ath-changing-of-the-guard-at', city: 'Athens', country: 'Greece', name: 'Changing of the Guard at Syntagma Square', gloss: 'Watch the Evzones perform the guard change at the Tomb of the Unknown Soldier.', estimatedDurationMin: 30, idealTimeOfDay: 'any', popularity: 4, tags: ['history'], indoor: false, lat: 37.975516, lng: 23.734950 },

  // ---- Amsterdam, Netherlands ----
  { id: 'ams-artis-amsterdam-royal-zoo', city: 'Amsterdam', country: 'Netherlands', name: 'ARTIS Amsterdam Royal Zoo', gloss: 'Walk a historic zoo with animal habitats, gardens, and an aquarium building.', estimatedDurationMin: 210, idealTimeOfDay: 'morning', popularity: 5, tags: ['nature'], indoor: false, lat: 52.366238, lng: 4.916546 },
  { id: 'ams-rijksmuseum', city: 'Amsterdam', country: 'Netherlands', name: 'Rijksmuseum', gloss: 'See Dutch paintings, decorative arts, and historical objects, including works by Rembrandt and Vermeer.', estimatedDurationMin: 180, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: true, lat: 52.359843, lng: 4.885040 },
  { id: 'ams-van-gogh-museum', city: 'Amsterdam', country: 'Netherlands', name: 'Van Gogh Museum', gloss: 'Explore paintings, drawings, and letters documenting Vincent van Gogh’s life and work.', estimatedDurationMin: 120, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: true, lat: 52.358367, lng: 4.881090 },
  { id: 'ams-zaanse-schans', city: 'Amsterdam', country: 'Netherlands', name: 'Zaanse Schans', gloss: 'Riverside village of working windmills and green wooden houses, about 20 minutes north by train.', estimatedDurationMin: 240, idealTimeOfDay: 'morning', popularity: 5, tags: ['history', 'nature'], indoor: false, lat: 52.475053, lng: 4.817976 },
  { id: 'ams-heineken-experience', city: 'Amsterdam', country: 'Netherlands', name: 'Heineken Experience', gloss: 'Explore interactive brewing exhibits in a former brewery, with beer tasting for eligible visitors.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['food', 'history', 'social'], indoor: true, lat: 52.357840, lng: 4.891784 },
  { id: 'ams-nemo-science-museum', city: 'Amsterdam', country: 'Netherlands', name: 'NEMO Science Museum', gloss: 'Try hands-on exhibits about science, technology, and the human body.', estimatedDurationMin: 150, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['social'], indoor: true, lat: 52.373853, lng: 4.912111 },
  { id: 'ams-vondelpark', city: 'Amsterdam', country: 'Netherlands', name: 'Vondelpark', gloss: 'Walk or cycle through a city park with lawns, ponds, and cafes.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['nature', 'rest'], indoor: false, lat: 52.357197, lng: 4.864119 },
  { id: 'ams-albert-cuyp-market', city: 'Amsterdam', country: 'Netherlands', name: 'Albert Cuyp Market', gloss: 'Browse street stalls selling produce, clothes, and Dutch snacks in De Pijp.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['food', 'social'], indoor: false, lat: 52.355233, lng: 4.891779 },
  { id: 'ams-jordaan', city: 'Amsterdam', country: 'Netherlands', name: 'Jordaan', gloss: 'Canal-side neighborhood of narrow streets, independent shops, brown cafes and courtyard almshouses.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['social', 'food', 'history'], indoor: false, lat: 52.375416, lng: 4.881096 },
  { id: 'ams-rembrandt-house-museum', city: 'Amsterdam', country: 'Netherlands', name: 'Rembrandt House Museum', gloss: 'Visit the reconstructed rooms and studio of the house where Rembrandt lived and worked.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history'], indoor: true, lat: 52.369369, lng: 4.901250 },
  { id: 'ams-a-dam-lookout', city: 'Amsterdam', country: 'Netherlands', name: 'A’DAM Lookout', gloss: 'Rooftop deck across the IJ with a swing over the edge, reached by free ferry from Centraal.', estimatedDurationMin: 75, idealTimeOfDay: 'evening', popularity: 4, tags: ['social'], indoor: false, lat: 52.383856, lng: 4.902103 },
  { id: 'ams-foodhallen', city: 'Amsterdam', country: 'Netherlands', name: 'Foodhallen', gloss: 'Choose dishes from food stalls inside a converted tram depot.', estimatedDurationMin: 75, idealTimeOfDay: 'evening', popularity: 4, tags: ['food', 'social'], indoor: true, lat: 52.366948, lng: 4.868200 },
  { id: 'ams-amsterdam-canal-cruise', city: 'Amsterdam', country: 'Netherlands', name: 'Amsterdam Canal Cruise', gloss: 'Boat tour through the UNESCO-listed 17th-century canal ring, in open or covered boats.', estimatedDurationMin: 75, idealTimeOfDay: 'any', popularity: 5, tags: ['rest', 'history'], indoor: false, lat: 52.376110, lng: 4.898054 },
  { id: 'ams-anne-frank-house', city: 'Amsterdam', country: 'Netherlands', name: 'Anne Frank House', gloss: 'Visit the former hiding place and exhibitions about Anne Frank and the persecution of Jewish people.', estimatedDurationMin: 90, idealTimeOfDay: 'any', popularity: 5, tags: ['history'], indoor: true, lat: 52.375156, lng: 4.884081 },
  { id: 'ams-dam-square-and-royal-palace', city: 'Amsterdam', country: 'Netherlands', name: 'Dam Square and Royal Palace', gloss: 'See the Royal Palace, Nieuwe Kerk, and National Monument around Amsterdam’s central square.', estimatedDurationMin: 30, idealTimeOfDay: 'any', popularity: 5, tags: ['history', 'social'], indoor: false, lat: 52.373145, lng: 4.891336 },

  // ---- Berlin, Germany ----
  { id: 'ber-berlin-wall-memorial', city: 'Berlin', country: 'Germany', name: 'Berlin Wall Memorial', gloss: 'Explore preserved border structures and exhibits about the Wall along Bernauer Strasse.', estimatedDurationMin: 90, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 52.537513, lng: 13.394675 },
  { id: 'ber-memorial-to-the-murdered-jews', city: 'Berlin', country: 'Germany', name: 'Memorial to the Murdered Jews of Europe', gloss: 'Walk the field of concrete stelae and visit the underground information center when open.', estimatedDurationMin: 75, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 52.513873, lng: 13.378735 },
  { id: 'ber-museum-island-and-the-neues', city: 'Berlin', country: 'Germany', name: 'Museum Island and the Neues Museum', gloss: 'Five museums on the Spree, including the Neues Museum with the Nefertiti bust; Pergamon is under renovation.', estimatedDurationMin: 240, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: true, lat: 52.520033, lng: 13.397816 },
  { id: 'ber-sanssouci-palace-potsdam', city: 'Berlin', country: 'Germany', name: 'Sanssouci Palace, Potsdam', gloss: 'Frederick the Great’s summer palace and terraced vineyard park, about 40 minutes from Berlin by train.', estimatedDurationMin: 300, idealTimeOfDay: 'morning', popularity: 4, tags: ['history', 'nature'], indoor: false, lat: 52.404347, lng: 13.039297 },
  { id: 'ber-berlin-cathedral', city: 'Berlin', country: 'Germany', name: 'Berlin Cathedral', gloss: 'Explore the cathedral’s interior and climb to its dome walkway for city views.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['history'], indoor: true, lat: 52.519082, lng: 13.401094 },
  { id: 'ber-east-side-gallery', city: 'Berlin', country: 'Germany', name: 'East Side Gallery', gloss: 'Walk beside a preserved stretch of the Berlin Wall painted with large murals.', estimatedDurationMin: 60, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['history'], indoor: false, lat: 52.504454, lng: 13.440839 },
  { id: 'ber-topography-of-terror', city: 'Berlin', country: 'Germany', name: 'Topography of Terror', gloss: 'Explore documentation of Nazi persecution at the former headquarters of the Gestapo and SS.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['history'], indoor: true, lat: 52.506214, lng: 13.384155 },
  { id: 'ber-charlottenburg-palace', city: 'Berlin', country: 'Germany', name: 'Charlottenburg Palace', gloss: 'Tour royal apartments and walk the gardens of a former Prussian residence.', estimatedDurationMin: 150, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history', 'nature'], indoor: false, lat: 52.520642, lng: 13.292710 },
  { id: 'ber-tempelhofer-feld', city: 'Berlin', country: 'Germany', name: 'Tempelhofer Feld', gloss: 'Walk, cycle, or picnic on the runways and grasslands of a former airport.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['rest', 'social', 'history'], indoor: false, lat: 52.474419, lng: 13.402601 },
  { id: 'ber-tiergarten', city: 'Berlin', country: 'Germany', name: 'Tiergarten', gloss: 'Walk wooded paths and lawns in a large central park crossed by canals and monuments.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['nature', 'rest'], indoor: false, lat: 52.509778, lng: 13.357260 },
  { id: 'ber-berlin-tv-tower', city: 'Berlin', country: 'Germany', name: 'Berlin TV Tower', gloss: 'Look across Berlin from the enclosed observation floor above Alexanderplatz.', estimatedDurationMin: 60, idealTimeOfDay: 'evening', popularity: 5, tags: ['social', 'history'], indoor: true, lat: 52.520828, lng: 13.409421 },
  { id: 'ber-reichstag-dome', city: 'Berlin', country: 'Germany', name: 'Reichstag Dome', gloss: 'Follow a ramp through the parliament building’s glass dome with views across central Berlin.', estimatedDurationMin: 75, idealTimeOfDay: 'evening', popularity: 5, tags: ['history'], indoor: true, lat: 52.518593, lng: 13.376106 },
  { id: 'ber-markthalle-neun', city: 'Berlin', country: 'Germany', name: 'Markthalle Neun', gloss: '19th-century Kreuzberg market hall known for its Street Food Thursday evenings.', estimatedDurationMin: 90, idealTimeOfDay: 'evening', popularity: 4, tags: ['food', 'social'], indoor: true, lat: 52.502166, lng: 13.431489 },
  { id: 'ber-brandenburg-gate', city: 'Berlin', country: 'Germany', name: 'Brandenburg Gate', gloss: 'See the neoclassical city gate that became a symbol of German reunification.', estimatedDurationMin: 30, idealTimeOfDay: 'any', popularity: 5, tags: ['history'], indoor: false, lat: 52.516270, lng: 13.377703 },
  { id: 'ber-checkpoint-charlie', city: 'Berlin', country: 'Germany', name: 'Checkpoint Charlie', gloss: 'See the replica checkpoint booth and outdoor historical displays at a former Cold War border crossing.', estimatedDurationMin: 30, idealTimeOfDay: 'any', popularity: 5, tags: ['history'], indoor: false, lat: 52.507432, lng: 13.390381 },

  // ---- San Francisco, United States ----
  { id: 'sfo-alcatraz-island', city: 'San Francisco', country: 'United States', name: 'Alcatraz Island', gloss: 'Take a ferry to the former federal prison and explore the cellhouse with an audio tour.', estimatedDurationMin: 180, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: 37.826721, lng: -122.422759 },
  { id: 'sfo-california-academy-of-sciences', city: 'San Francisco', country: 'United States', name: 'California Academy of Sciences', gloss: 'Explore a natural history museum with an aquarium, rainforest enclosure, and planetarium.', estimatedDurationMin: 210, idealTimeOfDay: 'morning', popularity: 5, tags: ['nature'], indoor: true, lat: 37.769824, lng: -122.466097 },
  { id: 'sfo-ferry-building-marketplace', city: 'San Francisco', country: 'United States', name: 'Ferry Building Marketplace', gloss: '1898 ferry terminal turned food hall; a farmers market runs outside on Tuesday, Thursday and Saturday.', estimatedDurationMin: 90, idealTimeOfDay: 'morning', popularity: 5, tags: ['food', 'social', 'history'], indoor: true, lat: 37.795549, lng: -122.393475 },
  { id: 'sfo-golden-gate-bridge', city: 'San Francisco', country: 'United States', name: 'Golden Gate Bridge', gloss: '1937 suspension bridge with a pedestrian walkway of about 2.7 km across the Golden Gate strait.', estimatedDurationMin: 120, idealTimeOfDay: 'morning', popularity: 5, tags: ['nature', 'history'], indoor: false, lat: 37.816650, lng: -122.478252 },
  { id: 'sfo-lombard-street', city: 'San Francisco', country: 'United States', name: 'Lombard Street', gloss: 'View the landscaped switchbacks on the one-block crooked section of Lombard Street.', estimatedDurationMin: 30, idealTimeOfDay: 'morning', popularity: 5, tags: ['social'], indoor: false, lat: 37.802111, lng: -122.418804 },
  { id: 'sfo-muir-woods-national-monument', city: 'San Francisco', country: 'United States', name: 'Muir Woods National Monument', gloss: 'Old-growth coast redwood forest north of the Golden Gate; parking or shuttle reservations are required.', estimatedDurationMin: 180, idealTimeOfDay: 'morning', popularity: 5, tags: ['nature'], indoor: false, lat: 37.896391, lng: -122.580218 },
  { id: 'sfo-japanese-tea-garden', city: 'San Francisco', country: 'United States', name: 'Japanese Tea Garden', gloss: 'Walk garden paths among ponds, stone lanterns, bridges, and Japanese-style plantings.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 4, tags: ['nature', 'rest'], indoor: false, lat: 37.770293, lng: -122.470124 },
  { id: 'sfo-chinatown', city: 'San Francisco', country: 'United States', name: 'Chinatown', gloss: 'One of the oldest Chinatowns in North America, centered on Grant Avenue and the Dragon Gate.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['history', 'food', 'social'], indoor: false, lat: 37.794301, lng: -122.406376 },
  { id: 'sfo-exploratorium', city: 'San Francisco', country: 'United States', name: 'Exploratorium', gloss: 'Try hands-on exhibits about perception, physics, biology, and other areas of science.', estimatedDurationMin: 180, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['social'], indoor: true, lat: 37.800898, lng: -122.398526 },
  { id: 'sfo-fisherman-s-wharf-and-pier-39', city: 'San Francisco', country: 'United States', name: 'Fisherman’s Wharf and Pier 39', gloss: 'Waterfront strip with sea lions on the Pier 39 docks, clam chowder in sourdough and souvenir shops.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['social', 'food', 'nature'], indoor: false, lat: 37.809846, lng: -122.410349 },
  { id: 'sfo-painted-ladies-at-alamo-square', city: 'San Francisco', country: 'United States', name: 'Painted Ladies at Alamo Square', gloss: 'View a row of Victorian houses from a hillside park with the downtown skyline behind them.', estimatedDurationMin: 45, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['history', 'rest'], indoor: false, lat: 37.776224, lng: -122.432786 },
  { id: 'sfo-mission-district', city: 'San Francisco', country: 'United States', name: 'Mission District', gloss: 'Neighborhood of mural-lined alleys like Balmy and Clarion, taquerias and Dolores Park.', estimatedDurationMin: 150, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['food', 'social', 'history'], indoor: false, lat: 37.768905, lng: -122.419534 },
  { id: 'sfo-san-francisco-museum-of', city: 'San Francisco', country: 'United States', name: 'San Francisco Museum of Modern Art (SFMOMA)', gloss: 'Seven-floor modern and contemporary art museum with a large photography collection.', estimatedDurationMin: 180, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history'], indoor: true, lat: 37.785915, lng: -122.400736 },
  { id: 'sfo-cable-cars', city: 'San Francisco', country: 'United States', name: 'Cable Cars', gloss: 'Manually operated cable cars; the Powell-Hyde line climbs Nob and Russian hills with bay views.', estimatedDurationMin: 45, idealTimeOfDay: 'any', popularity: 5, tags: ['history', 'social'], indoor: false, lat: 37.790316, lng: -122.422024 },
  { id: 'sfo-golden-gate-park', city: 'San Francisco', country: 'United States', name: 'Golden Gate Park', gloss: 'Park of about 4 km by 0.8 km with gardens, lakes, museums and the Japanese Tea Garden.', estimatedDurationMin: 180, idealTimeOfDay: 'any', popularity: 5, tags: ['nature', 'rest'], indoor: false, lat: 37.769368, lng: -122.482184 },

  // ---- Buenos Aires, Argentina ----
  { id: 'bue-la-boca-and-caminito', city: 'Buenos Aires', country: 'Argentina', name: 'La Boca and Caminito', gloss: 'Port district with painted tin houses and street tango along the pedestrian Caminito street.', estimatedDurationMin: 90, idealTimeOfDay: 'morning', popularity: 5, tags: ['social', 'history'], indoor: false, lat: -34.639359, lng: -58.362569 },
  { id: 'bue-recoleta-cemetery', city: 'Buenos Aires', country: 'Argentina', name: 'Recoleta Cemetery', gloss: 'Cemetery of ornate family mausoleums, including the Duarte family tomb where Eva Perón lies.', estimatedDurationMin: 90, idealTimeOfDay: 'morning', popularity: 5, tags: ['history'], indoor: false, lat: -34.587657, lng: -58.393595 },
  { id: 'bue-feria-de-san-telmo', city: 'Buenos Aires', country: 'Argentina', name: 'Feria de San Telmo', gloss: 'Sunday antiques and crafts fair stretching along Defensa Street, with street tango and musicians.', estimatedDurationMin: 150, idealTimeOfDay: 'morning', popularity: 4, tags: ['social', 'history'], indoor: false, lat: -34.621401, lng: -58.373750 },
  { id: 'bue-plaza-de-mayo-and-casa-rosada', city: 'Buenos Aires', country: 'Argentina', name: 'Plaza de Mayo and Casa Rosada', gloss: 'Main political square, facing the pink presidential palace and the Metropolitan Cathedral.', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 4, tags: ['history'], indoor: false, lat: -34.608069, lng: -58.370276 },
  { id: 'bue-tigre-and-parana-delta', city: 'Buenos Aires', country: 'Argentina', name: 'Tigre and Paraná Delta', gloss: 'River town about an hour by train from Retiro, with boat trips through the delta’s channels.', estimatedDurationMin: 360, idealTimeOfDay: 'morning', popularity: 4, tags: ['nature', 'rest'], indoor: false, lat: -34.161211, lng: -58.616343 },
  { id: 'bue-teatro-colon', city: 'Buenos Aires', country: 'Argentina', name: 'Teatro Colón', gloss: 'Opera house opened in 1908, with guided tours of its auditorium and reception rooms.', estimatedDurationMin: 60, idealTimeOfDay: 'afternoon', popularity: 5, tags: ['history'], indoor: true, lat: -34.601086, lng: -58.383187 },
  { id: 'bue-bosques-de-palermo-and-el', city: 'Buenos Aires', country: 'Argentina', name: 'Bosques de Palermo and El Rosedal', gloss: 'Large park of lakes and trees, with a rose garden holding thousands of rose bushes.', estimatedDurationMin: 90, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['nature', 'rest'], indoor: false, lat: -34.570952, lng: -58.417238 },
  { id: 'bue-cafe-tortoni', city: 'Buenos Aires', country: 'Argentina', name: 'Café Tortoni', gloss: 'Cafe on Avenida de Mayo open since 1858, serving coffee, medialunas and churros with chocolate.', estimatedDurationMin: 60, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['food', 'history'], indoor: true, lat: -34.608693, lng: -58.378143 },
  { id: 'bue-malba', city: 'Buenos Aires', country: 'Argentina', name: 'MALBA', gloss: 'Museum of Latin American art from the 20th century onward, with works by Kahlo, Rivera and Berni.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history'], indoor: true, lat: -34.576882, lng: -58.403392 },
  { id: 'bue-museo-nacional-de-bellas-artes', city: 'Buenos Aires', country: 'Argentina', name: 'Museo Nacional de Bellas Artes', gloss: 'National fine arts museum with European and Argentine painting and sculpture.', estimatedDurationMin: 120, idealTimeOfDay: 'afternoon', popularity: 4, tags: ['history'], indoor: true, lat: -34.583915, lng: -58.392915 },
  { id: 'bue-don-julio', city: 'Buenos Aires', country: 'Argentina', name: 'Don Julio', gloss: 'Palermo parrilla serving Argentine beef grilled over embers alongside an extensive wine list.', estimatedDurationMin: 120, idealTimeOfDay: 'evening', popularity: 5, tags: ['food'], indoor: true, lat: -34.586292, lng: -58.424277 },
  { id: 'bue-cafe-de-los-angelitos-tango', city: 'Buenos Aires', country: 'Argentina', name: 'Café de los Angelitos Tango Dinner Show', gloss: 'Historic cafe offering dinner followed by a staged tango performance with dancers and live musicians.', estimatedDurationMin: 180, idealTimeOfDay: 'evening', popularity: 4, tags: ['social', 'food'], indoor: true, lat: -34.609616, lng: -58.396155 },
  { id: 'bue-puerto-madero', city: 'Buenos Aires', country: 'Argentina', name: 'Puerto Madero', gloss: 'Redeveloped docks with brick warehouse restaurants and Calatrava’s Puente de la Mujer footbridge.', estimatedDurationMin: 90, idealTimeOfDay: 'evening', popularity: 4, tags: ['social', 'food'], indoor: false, lat: -34.610376, lng: -58.362207 },
  { id: 'bue-el-ateneo-grand-splendid', city: 'Buenos Aires', country: 'Argentina', name: 'El Ateneo Grand Splendid', gloss: 'Bookshop inside a 1919 theatre, with a cafe on the former stage.', estimatedDurationMin: 45, idealTimeOfDay: 'any', popularity: 5, tags: ['rest', 'history'], indoor: true, lat: -34.595983, lng: -58.394262 },
  { id: 'bue-palacio-barolo', city: 'Buenos Aires', country: 'Argentina', name: 'Palacio Barolo', gloss: '1923 office building whose layout references Dante’s Divine Comedy; guided tours reach its lighthouse.', estimatedDurationMin: 75, idealTimeOfDay: 'any', popularity: 4, tags: ['history'], indoor: true, lat: -34.609662, lng: -58.385728 },
];

// Hours overlay: the generated PLACE_HOURS records (src/data/
// place-hours.ts) are applied onto the candidates they belong to, so
// every consumer of the catalog sees one shape. A candidate with no
// record keeps both fields absent, exactly as before the enrichment
// existed.
for (const candidate of PLACE_CANDIDATES) {
  const record = PLACE_HOURS[candidate.id];
  if (record) {
    candidate.openingHours = record.openingHours;
    candidate.osmRef = record.osm;
  }
}

export function candidatesForCity(city: string): PlaceCandidate[] {
  return PLACE_CANDIDATES.filter((c) => c.city === city);
}

// Accent and case folding for title matching: a bench item's title
// and a catalog name meet in the middle ("Pastéis" ~ "pasteis").
//
// The fold is script aware. Ordinary Latin diacritics are stripped,
// so "café" and "cafe" meet. But in Vietnamese the combining marks
// ARE the letters' identity: tone marks and the horn, breve, and
// circumflex vowel marks distinguish one word from another, and
// stripping them folds different place names ("Phở", "Phố") into
// one string, which then passes exact match gates downstream. So a
// string carrying Vietnamese mark patterns keeps its marks (in
// canonical decomposed form, so two writings of the same name still
// meet), and only mark free folding applies to the rest. The
// patterns that mark a string as Vietnamese: a horn (U+031B), breve
// (U+0306), hook above (U+0309), or dot below (U+0323) mark; two or
// more marks stacked on one base letter (a vowel mark plus a tone
// mark); or a circumflex vowel mark alongside any other mark.
// A lone tone mark on one vowel ("café", "Bánh") is not distinctive
// enough to read as Vietnamese and still folds away, as before.
const VIETNAMESE_MARKS = new Set(['\u031b', '\u0306', '\u0309', '\u0323']);
const CIRCUMFLEX_MARK = '\u0302';

function keepsMarks(decomposed: string): boolean {
  let marksOnBase = 0;
  let totalMarks = 0;
  let hasCircumflex = false;
  for (const ch of decomposed) {
    if (/\p{M}/u.test(ch)) {
      marksOnBase += 1;
      totalMarks += 1;
      if (VIETNAMESE_MARKS.has(ch)) return true;
      if (marksOnBase >= 2) return true;
      if (ch === CIRCUMFLEX_MARK) hasCircumflex = true;
    } else {
      marksOnBase = 0;
    }
  }
  return hasCircumflex && totalMarks >= 2;
}

export function foldForMatch(s: string): string {
  const decomposed = s.normalize('NFD');
  if (keepsMarks(decomposed)) return decomposed.toLowerCase().trim();
  return decomposed.replace(/\p{M}/gu, '').toLowerCase().trim();
}

/** The short name of the catalog place a bench item's title names,
 *  or null when no catalog place with a short name matches. A title
 *  matches by containing the place's full name, its short name, or
 *  one of its own words needles (a pastel de nata stop is the
 *  Pastéis de Belém bakery); a very short title never reverse
 *  matches a long name. Only the cloud label uses the short name;
 *  the item keeps its full title everywhere else. */
export function shortNameForTitle(
  title: string,
  city: string | null | undefined,
): string | null {
  if (!city) return null;
  const t = foldForMatch(title);
  if (t === '') return null;
  for (const candidate of candidatesForCity(city)) {
    if (!candidate.shortName) continue;
    const needles = [
      candidate.name,
      candidate.shortName,
      ...(candidate.match ?? []),
    ];
    for (const needle of needles) {
      const n = foldForMatch(needle);
      if (n === '') continue;
      if (t.includes(n)) return candidate.shortName;
      if (t.length >= 10 && n.includes(t)) return candidate.shortName;
    }
  }
  return null;
}

// Words that carry no identifying power on their own: a needle made
// only of these is a generic phrase ("The Rocks", "National
// Gallery"), not a name, so it may only ever match a title exactly,
// never by containment inside a longer sentence ("Climbing the rocks
// at the beach" is not Sydney's The Rocks).
const GENERIC_NEEDLE_WORDS = new Set([
  'the', 'a', 'an', 'national', 'gallery', 'museum', 'market', 'park',
  'beach', 'temple', 'palace', 'tower', 'bridge', 'garden', 'gardens',
  'rocks', 'rock', 'cathedral', 'square', 'street', 'island', 'castle',
  'hall', 'center', 'centre',
]);

function isGenericNeedle(n: string): boolean {
  const words = n.split(/[^a-z0-9]+/).filter((w) => w.length > 0);
  return words.length > 0 && words.every((w) => GENERIC_NEEDLE_WORDS.has(w));
}

// True when `n` occurs in `t` at a word boundary (neither neighbour
// is a letter or digit), so "wat pho" matches inside "the Wat Pho
// school" but a needle never matches mid word.
function containsAtWordBoundary(t: string, n: string): boolean {
  let from = 0;
  for (;;) {
    const i = t.indexOf(n, from);
    if (i < 0) return false;
    const before = i === 0 ? '' : t.charAt(i - 1);
    const after = i + n.length >= t.length ? '' : t.charAt(i + n.length);
    if (!/[\p{L}\p{N}]/u.test(before) && !/[\p{L}\p{N}]/u.test(after)) return true;
    from = i + 1;
  }
}

/** The catalog candidate a title names, or null when none matches.
 *  Scoped to `city` when the caller knows the day's city (the place
 *  view does): only that city's candidates are considered, so a
 *  "National Gallery" title can never resolve across cities. A title
 *  matches by equaling or containing (at a word boundary) the
 *  candidate's full name, its short name, or one of its own words
 *  needles (accent and case folded). All matches are collected and
 *  the best wins: exact matches first, then the longest needle, so
 *  "Thai massage at the Wat Pho school" resolves to the massage
 *  school, not to the Wat Pho temple it contains. Two needle kinds
 *  are constrained: a single word `match` needle ("pasteis") never
 *  matches by containment, only exactly, and a needle made only of
 *  generic words ("The Rocks", "National Gallery") likewise matches
 *  only exactly. There is deliberately no reverse branch: a title
 *  that is merely a fragment of a candidate name resolves to
 *  nothing rather than to a guessed place. Used to seed an item's
 *  gloss from its catalog place and to carry the catalog gloss and
 *  popularity into the place view. */
/** How a title matched its catalog candidate: the candidate itself,
 *  whether the match was exact (the folded title equals the folded
 *  needle), and the folded length of the needle that matched.
 *  Consumers that put catalog facts in front of a traveler (the
 *  place view's popularity and hours) read the strength here rather
 *  than trusting any match at all. */
export interface TitleMatch {
  candidate: PlaceCandidate;
  exact: boolean;
  needleLength: number;
}

/** The catalog match a title names, with its strength, or null when
 *  none matches. The matching rules are candidateForTitle's; this is
 *  the same search with the winning needle's shape kept. */
export function matchForTitle(
  title: string,
  city?: string | null,
): TitleMatch | null {
  const t = foldForMatch(title);
  if (t === '') return null;
  const pool = city ? candidatesForCity(city) : PLACE_CANDIDATES;
  let best: { candidate: PlaceCandidate; exact: boolean; length: number } | null = null;
  for (const candidate of pool) {
    const needles: Array<{ text: string; fromMatch: boolean }> = [
      { text: candidate.name, fromMatch: false },
      ...(candidate.shortName ? [{ text: candidate.shortName, fromMatch: false }] : []),
      ...(candidate.match ?? []).map((m) => ({ text: m, fromMatch: true })),
    ];
    for (const needle of needles) {
      const n = foldForMatch(needle.text);
      const exact = t === n;
      // The length gate guards partial and fuzzy matching only: an
      // exact title hit resolves however short the name is, so a
      // candidate like Hong Kong's M+ (folded length 2) can still
      // be named exactly (slice 19b record, GPT P8).
      if (!exact && (n === '' || n.length < 4)) continue;
      if (!exact) {
        // Constrained needles: generic phrases and single word
        // match needles identify a place only when the title is
        // exactly that phrase or word.
        if (isGenericNeedle(n)) continue;
        if (needle.fromMatch && !n.includes(' ')) continue;
        if (!containsAtWordBoundary(t, n)) continue;
      }
      const better =
        best === null ||
        (exact && !best.exact) ||
        (exact === best.exact && n.length > best.length);
      if (better) best = { candidate, exact, length: n.length };
    }
  }
  return best
    ? { candidate: best.candidate, exact: best.exact, needleLength: best.length }
    : null;
}

export function candidateForTitle(
  title: string,
  city?: string | null,
): PlaceCandidate | null {
  return matchForTitle(title, city)?.candidate ?? null;
}

export const DISH_SEEDS: DishSeed[] = [
  // ---- Portugal (Lisbon) ----
  { country: 'Portugal', city: 'Lisbon', dish: 'Custard tarts', dishLocalName: 'Pastéis de nata', venueArchetype: 'A century old custard tart bakery in Belém', orderThis: 'Two warm tarts with cinnamon and powdered sugar, plus a coffee', priceBand: 'low', localTest: 'Tarts come out of the oven in batches and are eaten warm, never reheated' },
  { country: 'Portugal', city: 'Lisbon', dish: 'Shredded cod with eggs and potatoes', dishLocalName: 'Bacalhau à Brás', venueArchetype: 'A family run tasca in Alfama', orderThis: 'The house bacalhau à Brás with a small green salad', priceBand: 'mid', localTest: 'Cod, matchstick potatoes and egg folded together, black olives on top' },
  { country: 'Portugal', city: 'Lisbon', dish: 'Grilled sardines', dishLocalName: 'Sardinhas assadas', venueArchetype: 'A street grill restaurant in Alfama', orderThis: 'A plate of grilled sardines with boiled potatoes and peppers', priceBand: 'low', localTest: 'Skin charred and crisp, fish served whole on a slice of bread' },
  { country: 'Portugal', city: 'Lisbon', dish: 'Pork sandwich', dishLocalName: 'Bifana', venueArchetype: 'A standing counter snack bar in Baixa', orderThis: 'A bifana with mustard, eaten standing at the counter', priceBand: 'low', localTest: 'Pork sliced thin and simmered in garlic and white wine, in a crusty roll' },
  { country: 'Portugal', city: 'Lisbon', dish: 'Seafood rice', dishLocalName: 'Arroz de marisco', venueArchetype: 'A seafood restaurant near Cais do Sodré', orderThis: 'Arroz de marisco for two, served in the pot', priceBand: 'high', localTest: 'Broth rich and a little soupy, shellfish cooked in the rice, not on top' },
  { country: 'Portugal', city: 'Lisbon', dish: 'Sour cherry liqueur', dishLocalName: 'Ginjinha', venueArchetype: 'A tiny standing cherry liqueur bar in Rossio', orderThis: 'A ginjinha “com elas”, with the cherries', priceBand: 'low', localTest: 'Served in a small glass at a counter with no seats, drunk in two sips' },

  // ---- Japan (Kyoto) ----
  { country: 'Japan', city: 'Kyoto', dish: 'Tofu hot pot', dishLocalName: 'Yudofu', venueArchetype: 'A tofu restaurant near Nanzen-ji temple', orderThis: 'The yudofu set course with seasonal side dishes', priceBand: 'mid', localTest: 'Tofu simmered in clear kelp broth and eaten with ponzu and scallion' },
  { country: 'Japan', city: 'Kyoto', dish: 'Formal multi course dinner', dishLocalName: 'Kaiseki', venueArchetype: 'A small counter kaiseki restaurant in Gion', orderThis: 'The chef’s seasonal course menu', priceBand: 'high', localTest: 'Many small courses arrive one at a time, each built on what is in season' },
  { country: 'Japan', city: 'Kyoto', dish: 'Green tea sweets', dishLocalName: 'Matcha sweets', venueArchetype: 'A tea house on the lanes below Kiyomizu-dera', orderThis: 'Warabi mochi with matcha, or a matcha parfait', priceBand: 'low', localTest: 'Matcha tastes of real whisked tea, bitter first and sweet after' },
  { country: 'Japan', city: 'Kyoto', dish: 'Ramen', dishLocalName: 'Ramen', venueArchetype: 'A ticket machine ramen shop near Kyoto Station', orderThis: 'The house ramen with extra noodles if you are hungry', priceBand: 'low', localTest: 'You buy a meal ticket from the machine before you sit down' },
  { country: 'Japan', city: 'Kyoto', dish: 'Kyoto home cooking plates', dishLocalName: 'Obanzai', venueArchetype: 'A home style cooking counter by Nishiki Market', orderThis: 'A set of small obanzai plates with rice and miso soup', priceBand: 'mid', localTest: 'Simmered vegetables and grilled fish in small plates, nothing flashy' },
  { country: 'Japan', city: 'Kyoto', dish: 'Buckwheat noodles', dishLocalName: 'Soba', venueArchetype: 'A hand made soba shop in Arashiyama', orderThis: 'Cold soba on a bamboo tray with dipping sauce', priceBand: 'mid', localTest: 'Noodles served cold and firm, with hot soba water to finish the sauce' },

  // ---- Mexico (Mexico City) ----
  { country: 'Mexico', city: 'Mexico City', dish: 'Spit roasted pork tacos', dishLocalName: 'Tacos al pastor', venueArchetype: 'A busy taquería with a vertical trompo spit in Centro', orderThis: 'Five tacos al pastor with everything', priceBand: 'low', localTest: 'Pork shaved straight off the spit onto small corn tortillas, with pineapple' },
  { country: 'Mexico', city: 'Mexico City', dish: 'Stuffed chile in walnut sauce', dishLocalName: 'Chiles en nogada', venueArchetype: 'A traditional fonda in Coyoacán', orderThis: 'Chile en nogada with rice, in season', priceBand: 'mid', localTest: 'Walnut sauce poured over at the table, pomegranate seeds and parsley on top' },
  { country: 'Mexico', city: 'Mexico City', dish: 'Hominy soup', dishLocalName: 'Pozole', venueArchetype: 'A pozole house in Roma Norte', orderThis: 'A large pozole blanco with all the garnishes', priceBand: 'low', localTest: 'Radish, lettuce, oregano and chile come on the side to add yourself' },
  { country: 'Mexico', city: 'Mexico City', dish: 'Steamed corn cakes', dishLocalName: 'Tamales', venueArchetype: 'A morning street cart near a market entrance', orderThis: 'A tamal verde and a cup of atole', priceBand: 'low', localTest: 'Sold from a big steamer on the street, eaten on the spot in the morning' },
  { country: 'Mexico', city: 'Mexico City', dish: 'Chicken in dark mole', dishLocalName: 'Mole poblano', venueArchetype: 'A long running traditional restaurant in Centro Histórico', orderThis: 'Mole poblano with chicken, rice and warm tortillas', priceBand: 'mid', localTest: 'Sauce dark, smooth and only slightly sweet, sesame seeds on top' },
  { country: 'Mexico', city: 'Mexico City', dish: 'Street corn cup', dishLocalName: 'Esquites', venueArchetype: 'An evening street cart in the Coyoacán square', orderThis: 'Esquites with lime, chile, cheese and mayo', priceBand: 'low', localTest: 'Corn cut off the cob into a cup of its own hot broth' },

  // ---- Thailand (Bangkok) ----
  { country: 'Thailand', city: 'Bangkok', dish: 'Stir fried rice noodles', dishLocalName: 'Pad Thai', venueArchetype: 'A famous wok stall in the old town near Wat Pho', orderThis: 'Pad Thai with prawns, wrapped in egg if they offer it', priceBand: 'low', localTest: 'Cooked to order in a big wok, tamarind sour, chive and peanut on the side' },
  { country: 'Thailand', city: 'Bangkok', dish: 'Hot and sour prawn soup', dishLocalName: 'Tom yum goong', venueArchetype: 'A riverside restaurant in Banglamphu', orderThis: 'Tom yum goong with steamed rice', priceBand: 'mid', localTest: 'Broth fragrant with lemongrass and galangal, big river prawns, real heat' },
  { country: 'Thailand', city: 'Bangkok', dish: 'Green papaya salad', dishLocalName: 'Som tam', venueArchetype: 'An Isan restaurant near Chatuchak market', orderThis: 'Som tam Thai, and say exactly how many chillies', priceBand: 'low', localTest: 'Pounded in a big mortar in front of you, crunchy and fiery' },
  { country: 'Thailand', city: 'Bangkok', dish: 'Mango sticky rice', dishLocalName: 'Khao niao mamuang', venueArchetype: 'A dessert stall in Chinatown', orderThis: 'Mango sticky rice with extra coconut cream', priceBand: 'low', localTest: 'Coconut milk poured over warm sticky rice and fully ripe mango' },
  { country: 'Thailand', city: 'Bangkok', dish: 'Boat noodles', dishLocalName: 'Kuay teow reua', venueArchetype: 'A boat noodle shop by Victory Monument', orderThis: 'Two small bowls of boat noodles with pork', priceBand: 'low', localTest: 'Small dark rich bowls; locals order several at a time' },
  { country: 'Thailand', city: 'Bangkok', dish: 'Massaman curry', dishLocalName: 'Gaeng massaman', venueArchetype: 'A southern Thai curry house in Silom', orderThis: 'Massaman curry with chicken and roti', priceBand: 'mid', localTest: 'Thick curry with peanuts and whole warm spices, gently sweet' },

  // ---- France (Paris) ----
  { country: 'France', city: 'Paris', dish: 'Grilled ham and cheese sandwich', dishLocalName: 'Croque monsieur', venueArchetype: 'A corner café in Le Marais', orderThis: 'A croque monsieur with a small green salad and a coffee', priceBand: 'mid', localTest: 'Béchamel on top, grilled until the edges of the cheese crisp' },
  { country: 'France', city: 'Paris', dish: 'Duck confit', dishLocalName: 'Confit de canard', venueArchetype: 'A small bistro in Saint Germain', orderThis: 'Duck confit with garlicky potatoes', priceBand: 'high', localTest: 'Skin shatteringly crisp, potatoes cooked in the duck fat' },
  { country: 'France', city: 'Paris', dish: 'Onion soup', dishLocalName: 'Soupe à l’oignon', venueArchetype: 'A traditional brasserie near Les Halles', orderThis: 'Onion soup gratinée, with a glass of house white', priceBand: 'mid', localTest: 'A Gruyère crust thick enough to crack with the spoon' },
  { country: 'France', city: 'Paris', dish: 'Crêpe', dishLocalName: 'Crêpe', venueArchetype: 'A crêpe stand near Montparnasse station', orderThis: 'A buckwheat galette complète, then a butter and sugar crêpe', priceBand: 'low', localTest: 'Galette edges lacy and crisp, folded square around the filling' },
  { country: 'France', city: 'Paris', dish: 'Beef braised in red wine', dishLocalName: 'Bœuf bourguignon', venueArchetype: 'A classic bistro in the Latin Quarter', orderThis: 'Bœuf bourguignon with buttered noodles', priceBand: 'high', localTest: 'Beef gives way with a fork, sauce glossy from wine, not flour' },
  { country: 'France', city: 'Paris', dish: 'Macarons', dishLocalName: 'Macarons', venueArchetype: 'A famous pâtisserie on Rue Bonaparte', orderThis: 'A box of six, pistachio and salted caramel first', priceBand: 'mid', localTest: 'Shell crisp outside and chewy inside, filling that tastes of the nut' },

  // ---- Italy (Rome) ----
  { country: 'Italy', city: 'Rome', dish: 'Pasta with cheese and black pepper', dishLocalName: 'Cacio e pepe', venueArchetype: 'A trattoria in Trastevere', orderThis: 'Tonarelli cacio e pepe, and a carafe of house white', priceBand: 'mid', localTest: 'Sauce is only pecorino and pasta water, glossy and clinging, never creamy' },
  { country: 'Italy', city: 'Rome', dish: 'Pasta with cured pork and egg', dishLocalName: 'Carbonara', venueArchetype: 'A family trattoria near Campo de’ Fiori', orderThis: 'Rigatoni alla carbonara', priceBand: 'mid', localTest: 'Guanciale and egg yolk only; cream in it means the wrong kitchen' },
  { country: 'Italy', city: 'Rome', dish: 'Pizza by the slice', dishLocalName: 'Pizza al taglio', venueArchetype: 'A by the slice pizza counter near Termini', orderThis: 'A strip of pizza rossa and one with potatoes, cut to the size you point at', priceBand: 'low', localTest: 'Sold by weight and cut with scissors, base crisp and airy' },
  { country: 'Italy', city: 'Rome', dish: 'Fried rice balls', dishLocalName: 'Supplì', venueArchetype: 'A rosticceria in Testaccio', orderThis: 'Two supplì classici, eaten hot', priceBand: 'low', localTest: 'Mozzarella pulls into a long string when you break it open' },
  { country: 'Italy', city: 'Rome', dish: 'Veal with prosciutto and sage', dishLocalName: 'Saltimbocca alla romana', venueArchetype: 'A traditional osteria in the old Jewish Ghetto', orderThis: 'Saltimbocca with a side of chicory', priceBand: 'high', localTest: 'Veal thin, sage leaf pinned under prosciutto, sauce of white wine' },
  { country: 'Italy', city: 'Rome', dish: 'Gelato', dishLocalName: 'Gelato', venueArchetype: 'An artisanal gelateria near the Pantheon', orderThis: 'A small cup with stracciatella and pistachio', priceBand: 'low', localTest: 'Kept flat in covered metal tins, not piled in bright mounds' },
];

export function dishesForCountry(country: string): DishSeed[] {
  // Pass 3, slice 28: this used raw string equality while the
  // dishes.ts function of the same name folds through countryKey,
  // so the two disagreed on 'Türkiye' (the seeds store 'Turkey').
  // Both now resolve a country name the same way.
  const wanted = countryKey(country);
  return DISH_SEEDS.filter((d) => countryKey(d.country) === wanted);
}
