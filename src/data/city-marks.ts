// City marks: one hand drawn stroke only SVG mark, one accent hue pair and one texture per city.
// Data work only. The app falls back to the existing trip tint (src/core/trip-tint.ts) when a city
// has no entry here, so a missing entry is never an error.
//
// Every mark is an original line drawing authored for this file. No mark is copied from a photo,
// a logo, a trademarked design, an existing icon set, or any other source. No text of any kind
// appears inside a mark. Notes say what the drawing shows and where the idea comes from.
//
// The spec author's checker script (tools/check-city-marks.mjs, from her branch) was run against
// these entries on Dec 21, 2026 and passed clean, so the entries count as landed.

import { cityKey } from '../core/trails';

export type CityTexture = 'tile' | 'waves' | 'grid' | 'brick' | 'dunes' | 'none';

export interface CityMark {
  /** The cityKey() of the city (src/core/trails.ts). */
  key: string;
  /** One hand drawn mark: a single SVG path in a 0 0 120 40 viewBox, stroke only, no fill, no text. */
  path: string;
  /** Two accents as hsl hues 0 to 359 (the light and dark tints are derived, not authored). */
  hues: readonly [number, number];
  texture: CityTexture;
  /** Where the mark's idea comes from, in a few words. Not shown; for review. */
  note: string;
}

// Accent and case folding: cityKey (trails.ts) trims, lowercases and collapses whitespace but does
// NOT strip diacritics. This file stores keys with diacritics stripped so that an accented lookup
// ("Bogotá") and a plain one ("Bogota") both resolve. The fold function below applies cityKey then
// strips combining marks via NFD normalisation, matching the gazetteer's own fold function.
function foldKey(name: string): string {
  return cityKey(name)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export const CITY_MARKS: readonly CityMark[] = [
  // ---- GROUP A: 27 airport cities (required starting set) ----

  {
    key: 'lisbon',
    path: 'M2 38 L2 28 L8 22 L14 28 L14 18 L18 14 L22 18 L22 28 L28 24 L34 28 L34 20 L38 16 L42 20 L42 30 L48 32 L52 26 L56 30 L60 22 L64 18 L68 22 L72 30 L78 28 L82 24 L86 28 L90 32 L94 26 L98 30 L102 28 L106 24 L110 28 L114 32 L118 38',
    hues: [200, 32],
    texture: 'tile',
    note: 'Lisbon rooftops rising and falling on seven hills, with the characteristic uneven skyline of Alfama.',
  },
  {
    key: 'porto',
    path: 'M2 38 L2 30 L8 26 L14 30 L14 20 L18 16 L22 20 L28 22 L32 18 L36 22 L40 28 L44 24 L48 20 L52 16 L56 20 L60 26 L64 30 L68 28 Q76 8 84 28 L88 30 L92 26 L96 22 L100 26 L104 30 L108 34 L118 38',
    hues: [210, 25],
    texture: 'tile',
    note: 'Porto hillside descending to the river, with the arc of the Dom Luis I bridge in the middle.',
  },
  {
    key: 'london',
    path: 'M2 38 L2 32 L8 32 L8 10 L12 6 L16 10 L16 32 L22 32 L22 22 L26 22 L30 32 L36 32 L36 28 L40 28 L44 32 L50 32 L52 14 L54 10 L56 14 L58 32 L64 32 L64 24 L68 24 L72 32 L78 32 L82 20 L84 16 L86 20 L90 32 L96 32 L100 26 L104 32 L118 38',
    hues: [220, 0],
    texture: 'brick',
    note: 'London skyline with the tall tower of Big Ben on the left, blocky Parliament roofs, and the pointed Shard.',
  },
  {
    key: 'paris',
    path: 'M2 38 L2 32 L10 32 L14 28 L18 32 L24 32 L28 28 L32 32 L40 32 L44 28 L48 32 L52 32 L56 28 L60 4 L64 28 L68 32 L74 32 L78 26 L82 32 L88 32 L92 28 L96 24 L100 28 L104 32 L110 32 L114 28 L118 38',
    hues: [340, 220],
    texture: 'none',
    note: 'Paris roofline with flat Haussmann blocks and the Eiffel Tower as a sharp triangle rising from the centre.',
  },
  {
    key: 'amsterdam',
    path: 'M2 38 L2 30 L6 24 L10 30 L14 24 L18 30 L22 24 L26 30 L30 24 L34 30 L38 24 L42 30 L46 26 L50 30 L54 22 L58 30 L62 26 L66 30 L70 24 L74 30 L78 24 L82 30 L86 26 L90 30 L94 26 L98 30 L102 26 L106 30 L110 26 L114 30 L118 38',
    hues: [24, 210],
    texture: 'brick',
    note: 'Amsterdam row of narrow canal houses with stepped gable rooftops repeating along the waterfront.',
  },
  {
    key: 'frankfurt',
    path: 'M2 38 L2 32 L8 32 L12 24 L16 32 L22 32 L26 14 L30 10 L34 14 L38 32 L44 32 L48 20 L52 32 L58 32 L62 8 L66 32 L72 32 L76 18 L80 32 L86 32 L90 24 L94 32 L100 32 L104 28 L108 32 L118 38',
    hues: [210, 45],
    texture: 'none',
    note: 'Frankfurt banking towers of varying heights along the river, the tallest near the centre.',
  },
  {
    key: 'munich',
    path: 'M2 38 L2 32 L10 32 L14 28 L18 20 L20 14 L22 20 L26 28 L30 32 L38 32 L42 24 L44 18 L46 14 Q48 10 50 14 L52 18 L54 24 L58 32 L66 32 L70 26 L74 32 L80 32 L84 22 L86 18 L88 22 L92 32 L100 32 L104 28 L108 32 L118 38',
    hues: [200, 40],
    texture: 'brick',
    note: 'Munich skyline with the twin onion dome towers of the Frauenkirche and surrounding church spires.',
  },
  {
    key: 'rome',
    path: 'M2 38 L2 32 L8 32 L12 28 L16 24 L20 20 Q28 10 36 20 L40 24 L44 28 L48 32 L52 32 L56 20 L58 14 L60 10 L62 14 L64 20 L68 32 L74 32 L78 26 Q84 16 90 26 L94 32 L100 32 L104 28 L108 32 L118 38',
    hues: [30, 170],
    texture: 'none',
    note: 'Rome skyline with the curved arc of the Colosseum on the left, a dome in the centre and a smaller dome on the right.',
  },
  {
    key: 'barcelona',
    path: 'M2 38 L2 32 L8 32 L12 26 L14 20 L16 14 L18 8 L20 14 L22 20 L24 14 L26 8 L28 14 L30 20 L32 26 L36 32 L44 32 L48 28 L52 24 L56 28 L60 32 L66 32 L70 26 L74 32 L80 32 L84 28 L88 32 L94 32 L98 28 L102 32 L118 38',
    hues: [15, 220],
    texture: 'tile',
    note: 'Barcelona skyline with the multi pointed spires of the Sagrada Familia on the left and flat rooftops extending right.',
  },
  {
    key: 'madrid',
    path: 'M2 38 L2 32 L8 32 L12 26 L16 32 L22 32 L28 20 L32 32 L38 32 L42 28 L46 24 L48 20 L50 16 L52 20 L54 24 L58 28 L62 32 L68 32 L72 22 L76 32 L82 32 L86 26 L90 32 L96 32 L100 28 L104 32 L118 38',
    hues: [5, 220],
    texture: 'none',
    note: 'Madrid skyline with the domed Metropolis building and assorted rooftops along the Gran Via.',
  },
  {
    key: 'tokyo',
    path: 'M2 38 L2 32 L8 32 L12 26 L16 32 L20 32 L24 18 L28 32 L34 32 L38 6 L42 32 L48 32 L52 22 L56 32 L60 32 L64 10 L66 4 L68 10 L72 32 L78 32 L82 24 L86 32 L92 32 L96 16 L100 32 L106 32 L110 28 L118 38',
    hues: [350, 210],
    texture: 'grid',
    note: 'Tokyo skyline with towers of different heights and the Tokyo Tower as a narrow pointed shape in the centre right.',
  },
  {
    key: 'osaka',
    path: 'M2 38 L2 32 L8 32 L14 28 L18 24 Q22 14 26 10 Q30 14 34 24 L38 28 L42 32 L48 32 L52 22 L56 32 L62 32 L66 16 L70 32 L76 32 L80 26 L84 32 L90 32 L94 28 L98 32 L104 32 L108 28 L118 38',
    hues: [30, 260],
    texture: 'none',
    note: 'Osaka skyline with the curved roof of Osaka Castle on the left and modern towers rising to the right.',
  },
  {
    key: 'seoul',
    path: 'M2 38 L2 32 L8 32 L12 24 L16 20 Q20 12 24 8 Q28 12 32 20 L36 24 L40 32 L46 32 L50 18 L54 32 L60 32 L64 22 L68 32 L74 32 L78 14 L82 32 L88 32 L92 26 L96 32 L102 32 L106 28 L110 32 L118 38',
    hues: [340, 200],
    texture: 'none',
    note: 'Seoul skyline with the sweeping curved roof of a traditional gate on the left and tall modern towers to the right.',
  },
  {
    key: 'bangkok',
    path: 'M2 38 L2 32 L10 32 L14 26 L18 20 Q22 10 26 6 L28 10 L30 16 L32 10 L34 6 Q38 10 42 20 L46 26 L50 32 L56 32 L60 24 L62 18 L64 24 L68 32 L74 32 L78 20 L80 14 L82 20 L86 32 L92 32 L96 28 L100 32 L118 38',
    hues: [42, 280],
    texture: 'none',
    note: 'Bangkok skyline with multi tiered temple spires and a tall pointed prang in the centre.',
  },
  {
    key: 'singapore',
    path: 'M2 38 L2 32 L8 32 L12 20 L16 32 L22 32 L26 14 L30 32 L36 32 L40 10 L44 32 L50 32 L54 8 L58 32 L62 32 L66 24 Q72 20 78 24 L82 20 Q88 20 94 24 L98 32 L104 32 L108 28 L112 32 L118 38',
    hues: [160, 280],
    texture: 'grid',
    note: 'Singapore skyline with tall towers on the left and the three towers with a curved boat roof of Marina Bay Sands on the right.',
  },
  {
    key: 'new york',
    path: 'M2 38 L2 32 L8 32 L12 18 L16 32 L20 32 L24 10 L28 32 L32 32 L36 6 L38 2 L40 6 L44 32 L50 32 L54 14 L58 32 L62 32 L66 20 L70 32 L76 32 L80 16 L84 32 L90 32 L94 24 L98 32 L104 32 L108 28 L118 38',
    hues: [220, 10],
    texture: 'grid',
    note: 'New York skyline with tall skyscrapers of varying heights and a pointed spire at the tallest tower.',
  },
  {
    key: 'chicago',
    path: 'M2 38 L2 32 L8 32 L12 22 L16 32 L22 32 L26 8 L28 4 L30 8 L34 32 L40 32 L44 14 L48 32 L54 32 L58 10 L62 32 L68 32 L72 18 L76 32 L82 32 L86 24 L90 32 L96 32 L100 28 L104 32 L118 38',
    hues: [210, 15],
    texture: 'grid',
    note: 'Chicago skyline with the Willis Tower as the tallest block and surrounding towers along the lakefront.',
  },
  {
    key: 'istanbul',
    path: 'M2 38 L2 32 L10 32 L14 26 Q20 12 26 26 L30 32 L34 32 L38 10 L40 6 L42 10 L46 32 L52 32 L56 22 Q62 10 68 22 L72 32 L76 32 L80 14 L82 10 L84 14 L88 32 L94 32 L98 24 Q104 14 110 24 L114 32 L118 38',
    hues: [190, 10],
    texture: 'none',
    note: 'Istanbul skyline with rounded mosque domes and thin minarets alternating along the Golden Horn.',
  },
  {
    key: 'dubai',
    path: 'M2 38 L2 32 L14 32 L18 24 L22 32 L28 32 L32 16 L36 32 L42 32 L46 8 L50 32 L56 32 L60 2 L62 32 L66 32 L70 10 L74 32 L80 32 L84 20 L88 32 L94 32 L98 26 L102 32 L118 38',
    hues: [42, 200],
    texture: 'dunes',
    note: 'Dubai skyline with towers of increasing then decreasing height and the Burj Khalifa as the tallest narrow spire.',
  },
  {
    key: 'sydney',
    path: 'M2 38 L2 32 L10 32 L16 28 L20 32 L26 32 L30 20 L34 32 L40 32 L44 26 L46 20 L48 14 Q50 8 52 14 L54 20 L56 14 Q58 8 60 14 L62 20 L64 26 L68 32 Q78 24 88 32 L94 32 L98 28 L102 32 L118 38',
    hues: [200, 35],
    texture: 'waves',
    note: 'Sydney harbour skyline with the pointed sail shapes of the Opera House and the arc of the Harbour Bridge.',
  },
  {
    key: 'stockholm',
    path: 'M2 38 L2 32 L8 32 L12 28 L16 24 L20 20 L22 14 L24 8 L26 14 L28 20 L30 24 L34 28 L38 32 L44 32 L48 26 L52 32 L58 32 L62 24 L66 32 L72 32 L76 20 L78 16 L80 20 L84 32 L90 32 L94 28 L98 32 L118 38',
    hues: [210, 40],
    texture: 'brick',
    note: 'Stockholm skyline with the tall spire of the City Hall tower rising over island rooftops.',
  },
  {
    key: 'oslo',
    path: 'M2 38 L2 32 L8 32 L12 26 L16 20 L20 16 L24 20 L28 26 L32 32 L38 32 L42 24 L46 18 L50 24 L54 32 L60 32 L66 22 L70 16 L74 22 L78 32 L84 32 L88 28 L92 24 L96 28 L100 32 L118 38',
    hues: [210, 10],
    texture: 'brick',
    note: 'Oslo skyline with angular rooftops and a triangular Opera House shape at the waterfront.',
  },
  {
    key: 'copenhagen',
    path: 'M2 38 L2 32 L8 32 L12 26 L16 32 L22 32 L26 20 L28 14 L30 10 Q32 4 34 10 L36 14 L38 20 L42 32 L48 32 L52 24 L56 32 L62 32 L66 22 L68 18 L70 22 L74 32 L80 32 L84 28 L88 32 L94 32 L98 26 L102 32 L118 38',
    hues: [215, 5],
    texture: 'brick',
    note: 'Copenhagen skyline with the coiled spire of the old stock exchange tower and flat colourful Nyhavn rooftops.',
  },
  {
    key: 'dublin',
    path: 'M2 38 L2 32 L8 32 L12 28 L16 32 L22 32 L26 24 L28 18 L30 12 L32 18 L34 24 L38 32 L44 32 L48 28 L52 32 L58 32 L62 24 L66 32 L72 32 L76 26 L80 32 L86 32 L90 28 L94 32 L100 32 L104 28 L108 32 L118 38',
    hues: [150, 30],
    texture: 'brick',
    note: 'Dublin skyline with a church spire rising over Georgian rooftops of even height.',
  },
  {
    key: 'athens',
    path: 'M2 38 L2 34 L8 30 L14 26 L20 22 L28 18 L32 18 L34 14 L36 10 L38 14 L40 10 L42 14 L44 10 L46 14 L48 10 L50 14 L52 18 L56 18 L60 22 L66 26 L72 30 L78 34 L84 32 L88 28 L92 32 L98 32 L102 30 L106 32 L118 38',
    hues: [35, 210],
    texture: 'none',
    note: 'Athens skyline with the Acropolis hill rising in the centre, columns along the flat top of the Parthenon.',
  },
  {
    key: 'vienna',
    path: 'M2 38 L2 32 L8 32 L12 28 L16 24 L18 18 L20 12 L22 6 L24 12 L26 18 L28 24 L32 28 L36 32 L42 32 L46 24 Q50 16 54 24 L58 32 L64 32 L68 26 L72 32 L78 32 L82 22 L84 18 L86 22 L90 32 L96 32 L100 28 L104 32 L118 38',
    hues: [340, 170],
    texture: 'none',
    note: 'Vienna skyline with the sharp Gothic spire of St Stephen on the left and palace dome rooftops to the right.',
  },
  {
    key: 'zurich',
    path: 'M2 38 L2 32 L8 32 L12 26 L14 20 L16 14 L18 20 L20 26 L24 32 L30 32 L34 24 L36 18 L38 24 L42 32 L48 32 L52 28 L56 32 L62 32 L66 26 L70 32 L76 32 L80 20 L84 14 L88 20 L92 32 L98 32 L102 28 L106 32 L118 38',
    hues: [210, 345],
    texture: 'none',
    note: 'Zurich skyline with church spires and steeply pitched rooftops above the lakefront.',
  },

  // ---- GROUP B: sample trip cities not already in Group A ----

  {
    key: 'seville',
    path: 'M2 38 L2 32 L10 32 L14 26 Q18 14 22 26 L26 32 L32 32 L36 20 L38 14 L40 8 L42 14 L44 20 L48 32 L54 32 L58 24 Q62 16 66 24 L70 32 L76 32 L80 26 L84 32 L90 32 L94 28 L98 32 L118 38',
    hues: [30, 200],
    texture: 'tile',
    note: 'Seville skyline with a Moorish arch, the Giralda bell tower and a bullfight arena curve.',
  },
  {
    key: 'mexico city',
    path: 'M2 38 L2 32 L8 32 L14 24 L18 18 Q22 10 26 18 L30 24 L36 32 L42 32 L46 20 L50 32 L56 32 L60 14 L64 32 L70 32 L74 24 L78 32 L84 32 L88 26 L92 32 L98 32 L102 28 L106 32 L118 38',
    hues: [350, 180],
    texture: 'grid',
    note: 'Mexico City skyline with the curved dome of the Palacio de Bellas Artes and tall modern towers.',
  },
  {
    key: 'bogota',
    path: 'M2 38 L2 34 L6 30 L10 26 L14 22 L18 18 L24 14 L30 12 L36 14 L42 18 L48 32 L52 32 L56 20 L60 32 L66 32 L70 14 L74 32 L80 32 L84 24 L88 32 L94 32 L98 28 L102 32 L118 38',
    hues: [150, 30],
    texture: 'none',
    note: 'Bogota skyline with the Andes foothills rising behind the city and modern towers in the foreground.',
  },
  {
    key: 'kyoto',
    path: 'M2 38 L2 32 L10 32 L16 28 L20 24 L24 20 L26 16 L28 12 L30 8 L32 12 L34 16 L36 20 L40 24 L44 28 L50 32 L56 32 L60 26 L64 22 L68 26 L72 32 L78 32 L82 28 L86 24 L90 28 L94 32 L118 38',
    hues: [350, 160],
    texture: 'none',
    note: 'Kyoto skyline with the tiered roof of a pagoda rising from forested hills.',
  },
  {
    key: 'sintra',
    path: 'M2 38 L2 34 L8 30 L14 26 L20 22 L28 18 L34 14 L38 12 L42 10 L46 8 L50 12 L54 16 Q58 12 62 8 L64 12 L66 16 L68 20 L72 24 L78 28 L84 32 L90 34 L96 36 L118 38',
    hues: [140, 280],
    texture: 'none',
    note: 'Sintra skyline with a forested hillside and the round turrets of the Pena Palace at the top.',
  },
  {
    key: 'lima',
    path: 'M2 38 L2 32 L10 32 L14 26 L18 22 Q22 14 26 22 L30 26 L34 32 L40 32 L44 24 L46 18 L48 24 L52 32 L58 32 L62 20 L66 32 L72 32 L76 26 L80 32 L86 32 L90 28 L94 32 L118 38',
    hues: [40, 200],
    texture: 'none',
    note: 'Lima skyline with colonial church domes and a tall modern tower beside the coastal cliffs.',
  },
  {
    key: 'cusco',
    path: 'M2 38 L2 34 L6 30 L12 26 L18 22 L24 20 L28 18 L32 20 L36 18 L40 16 L44 18 L48 22 L52 20 L56 18 L60 20 L64 24 L68 28 L74 30 L80 32 L86 34 L92 36 L118 38',
    hues: [20, 180],
    texture: 'none',
    note: 'Cusco rooftops stepping down a hillside with low stone walls and a plaza church outlined at the crest.',
  },
  {
    key: 'arequipa',
    path: 'M2 38 L2 32 L10 32 L16 28 L20 24 Q28 10 36 24 L40 28 L44 32 L50 32 L54 26 L56 20 L58 26 L62 32 L68 32 L72 28 L76 32 L82 32 L86 28 L90 32 L96 34 L118 38',
    hues: [10, 190],
    texture: 'none',
    note: 'Arequipa skyline with the broad cone of El Misti volcano and the white stone arches of the colonial centre below.',
  },
  {
    key: 'puno',
    path: 'M2 38 L2 34 L8 32 L14 30 L20 28 L30 26 L40 26 L50 26 L60 26 L70 28 L80 30 L90 32 L96 34 L102 36 L108 36 L112 32 L114 28 L116 32 L118 38',
    hues: [200, 30],
    texture: 'waves',
    note: 'Puno skyline as a flat lakeshore horizon on Lake Titicaca with low hills in the distance.',
  },
  {
    key: 'la paz',
    path: 'M2 38 L2 32 L6 28 L10 22 L14 16 L18 10 L22 6 L28 4 L34 6 L40 10 L44 16 L48 22 L52 28 L56 32 L60 32 L66 26 L70 32 L76 32 L80 28 L84 32 L118 38',
    hues: [210, 25],
    texture: 'none',
    note: 'La Paz bowl shaped skyline descending from the high rim into the deep valley with peaks behind.',
  },
  {
    key: 'sucre',
    path: 'M2 38 L2 32 L10 32 L14 28 L18 24 L20 18 L22 24 L26 28 L30 32 L36 32 L40 24 L42 18 L44 24 L48 32 L54 32 L58 28 L62 32 L68 32 L72 26 L76 32 L82 32 L86 28 L90 32 L118 38',
    hues: [0, 170],
    texture: 'none',
    note: 'Sucre white city skyline with colonial church towers rising over flat white rooftops.',
  },
  {
    key: 'cuenca',
    path: 'M2 38 L2 32 L10 32 L14 24 Q18 12 22 8 Q26 12 30 24 L34 32 L40 32 L44 22 Q48 14 52 22 L56 32 L62 32 L66 26 L70 32 L76 32 L80 28 L84 32 L90 32 L94 28 L98 32 L118 38',
    hues: [10, 200],
    texture: 'tile',
    note: 'Cuenca skyline with the large blue domes of the New Cathedral and red tile rooftops.',
  },
  {
    key: 'quito',
    path: 'M2 38 L2 32 L8 32 L12 26 L16 20 L20 16 L24 12 L28 16 L32 20 L36 26 L40 32 L46 32 L52 22 L54 16 L56 22 L60 32 L66 32 L70 24 L74 32 L80 32 L84 28 L88 32 L118 38',
    hues: [170, 30],
    texture: 'none',
    note: 'Quito old town skyline along a ridge with a winged statue of the Virgin on the hill and church domes below.',
  },
  {
    key: 'guayaquil',
    path: 'M2 38 L2 32 L10 32 L16 28 L20 32 L26 32 L30 20 L34 32 L40 32 L44 14 L48 32 L54 32 L58 24 L62 32 L68 32 L72 28 L76 32 L82 32 L86 26 L90 32 L96 34 L118 38',
    hues: [200, 40],
    texture: 'waves',
    note: 'Guayaquil skyline along the Malecon riverfront with modern towers and the river below.',
  },
  {
    key: 'panama city',
    path: 'M2 38 L2 32 L8 32 L12 20 L16 32 L22 32 L26 10 L30 32 L36 32 L40 6 L44 32 L50 32 L54 14 L58 32 L64 32 L68 22 L72 32 L78 32 L82 28 L86 32 L92 32 L96 28 L100 32 L118 38',
    hues: [190, 35],
    texture: 'grid',
    note: 'Panama City modern skyline with many tall glass towers along the Pacific waterfront.',
  },
  {
    key: 'denver',
    path: 'M2 38 L2 34 L6 30 L10 26 L16 22 L22 18 L28 14 L36 12 L44 10 L52 12 L60 14 L66 18 L70 22 L72 24 L76 32 L80 32 L84 20 L88 32 L94 32 L98 28 L102 32 L118 38',
    hues: [210, 25],
    texture: 'grid',
    note: 'Denver skyline with the Rocky Mountain foothills behind and a few downtown towers in the foreground.',
  },
  {
    key: 'trujillo',
    path: 'M2 38 L2 32 L10 32 L14 28 L18 24 L20 18 L22 24 L26 28 L30 32 L36 32 L40 26 L44 32 L50 32 L54 28 L58 32 L64 32 L68 26 L72 32 L78 32 L82 28 L86 32 L118 38',
    hues: [35, 200],
    texture: 'none',
    note: 'Trujillo skyline with low colonial buildings and a church bell tower, desert plains around.',
  },
  {
    key: 'potosi',
    path: 'M2 38 L2 34 L8 30 L14 26 L20 20 L28 14 Q36 4 44 14 L50 20 L56 26 L62 30 L68 32 L72 28 L74 22 L76 28 L80 32 L86 32 L90 28 L94 32 L118 38',
    hues: [10, 200],
    texture: 'none',
    note: 'Potosi skyline with the conical peak of Cerro Rico behind the colonial town.',
  },

  // ---- GROUP C: additional gazetteer cities ----

  {
    key: 'faro',
    path: 'M2 38 L2 32 L10 32 L16 28 L20 24 L24 18 L28 24 L32 28 L38 32 L44 32 L48 26 L52 32 L58 32 L62 28 L66 32 L72 32 L80 32 L88 32 L96 30 L104 32 L118 38',
    hues: [35, 200],
    texture: 'waves',
    note: 'Faro old town rooftops with a church tower and the lagoon coast beyond.',
  },
  {
    key: 'coimbra',
    path: 'M2 38 L2 34 L8 30 L14 26 L20 22 L26 18 L30 14 L34 12 L38 14 L42 18 L46 22 L50 26 L56 30 L62 32 L68 32 L72 28 L76 32 L82 32 L86 28 L90 32 L118 38',
    hues: [220, 20],
    texture: 'tile',
    note: 'Coimbra university hilltop rising above the river, with the bell tower at the summit.',
  },
  {
    key: 'braga',
    path: 'M2 38 L2 32 L10 32 L14 28 L16 22 L18 16 L20 22 L22 28 L26 32 L32 32 L36 26 L38 20 L40 26 L44 32 L50 32 L54 28 L58 32 L64 32 L68 28 L72 32 L118 38',
    hues: [150, 30],
    texture: 'tile',
    note: 'Braga skyline with twin church bell towers and the stairway church of Bom Jesus on the hill.',
  },
  {
    key: 'valencia',
    path: 'M2 38 L2 32 L10 32 L14 24 L18 18 L20 12 L22 18 L26 24 L30 32 L36 32 L42 26 Q48 18 54 26 L58 32 L64 32 L68 28 L72 32 L78 32 L82 28 L86 32 L118 38',
    hues: [25, 215],
    texture: 'waves',
    note: 'Valencia skyline with the bell tower of the Cathedral and the curved shell roof of the City of Arts and Sciences.',
  },
  {
    key: 'granada',
    path: 'M2 38 L2 34 L8 30 L14 26 L20 22 L28 18 L32 16 L36 14 L40 16 L44 14 L48 16 L52 18 L56 22 L62 26 L68 30 L76 34 L84 32 L88 28 L92 32 L98 32 L102 28 L106 32 L118 38',
    hues: [10, 200],
    texture: 'tile',
    note: 'Granada skyline with the flat topped walls and towers of the Alhambra stretching along the hilltop.',
  },
  {
    key: 'malaga',
    path: 'M2 38 L2 32 L10 32 L14 28 L18 24 L22 20 L26 16 L30 20 L34 24 L38 28 L42 32 L48 32 L52 26 L56 32 L62 32 L68 28 L72 32 L78 32 L84 30 L90 32 L118 38',
    hues: [30, 210],
    texture: 'waves',
    note: 'Malaga skyline with the hilltop Alcazaba fortress and the port coast below.',
  },
  {
    key: 'bilbao',
    path: 'M2 38 L2 32 L10 32 L14 28 L20 24 Q28 14 36 10 Q44 14 52 24 L56 28 L60 32 L66 32 L70 26 L74 32 L80 32 L84 28 L88 32 L118 38',
    hues: [0, 200],
    texture: 'none',
    note: 'Bilbao skyline with the flowing curved surfaces of the Guggenheim Museum on the river.',
  },
  {
    key: 'berlin',
    path: 'M2 38 L2 32 L10 32 L14 28 L18 24 L22 20 L26 16 L28 12 L30 16 L32 20 L34 24 L36 20 L38 16 L40 12 L42 16 L44 20 L48 24 L52 28 L56 32 L60 32 L66 10 L68 6 L70 10 L74 32 L80 32 L84 26 L88 32 L94 32 L98 28 L102 32 L118 38',
    hues: [340, 170],
    texture: 'brick',
    note: 'Berlin skyline with the Brandenburg Gate columns in the centre and the TV Tower spire to the right.',
  },
  {
    key: 'hamburg',
    path: 'M2 38 L2 32 L10 32 L14 26 L16 20 L18 14 L20 20 L22 26 L26 32 L32 32 L36 28 L40 32 L44 32 L50 26 Q56 18 62 26 L66 32 L72 32 L76 28 L80 32 L86 32 L90 28 L94 32 L118 38',
    hues: [0, 210],
    texture: 'brick',
    note: 'Hamburg harbour skyline with the pointed church spire and the wave shaped Elbphilharmonie roof.',
  },
  {
    key: 'milan',
    path: 'M2 38 L2 32 L10 32 L16 28 L20 24 L24 20 L28 16 L32 12 L34 8 L36 4 L38 8 L40 12 L44 16 L48 20 L52 24 L56 28 L60 32 L66 32 L70 24 L74 32 L80 32 L84 28 L88 32 L118 38',
    hues: [340, 180],
    texture: 'none',
    note: 'Milan skyline with the spiky pointed pinnacles of the Duomo rising to its central spire.',
  },
  {
    key: 'florence',
    path: 'M2 38 L2 32 L10 32 L14 26 Q20 10 26 26 L30 32 L36 32 L40 20 L42 14 L44 20 L48 32 L54 32 L58 24 Q62 16 66 24 L70 32 L76 32 L80 28 L84 32 L118 38',
    hues: [20, 170],
    texture: 'tile',
    note: 'Florence skyline with the great dome of the Duomo and the tall narrow tower of the Palazzo Vecchio.',
  },
  {
    key: 'venice',
    path: 'M2 38 L2 34 L8 32 L14 30 L20 30 L26 30 L32 30 L36 26 L38 22 L40 16 L42 10 L44 16 L46 22 L48 26 L52 30 L58 30 L64 30 L70 30 L76 32 L82 34 L88 36 L118 38',
    hues: [200, 30],
    texture: 'waves',
    note: 'Venice low skyline across the lagoon with the tall Campanile bell tower rising from St Mark Square.',
  },
  {
    key: 'naples',
    path: 'M2 38 L2 34 L8 30 L16 26 L24 22 L32 18 Q40 8 48 18 L54 22 L60 26 L66 30 L72 32 L78 32 L82 28 L86 32 L92 32 L96 28 L100 32 L118 38',
    hues: [15, 200],
    texture: 'none',
    note: 'Naples bay skyline with Vesuvius as a broad cone behind the city and the sea in front.',
  },
  {
    key: 'prague',
    path: 'M2 38 L2 32 L10 32 L14 26 L16 20 L18 14 L20 20 L22 26 L26 32 L32 32 L36 24 Q40 14 44 24 L48 32 L52 32 L56 20 L58 14 L60 20 L64 32 L70 32 L74 28 L78 32 L84 32 L88 26 L92 32 L118 38',
    hues: [340, 170],
    texture: 'brick',
    note: 'Prague skyline with the spires of Tyn Church and the castle dome across the river.',
  },
  {
    key: 'budapest',
    path: 'M2 38 L2 32 L8 32 L12 26 Q18 12 24 26 L28 32 L34 32 L38 20 L40 14 L42 20 L46 32 L52 32 L56 24 Q60 16 64 24 L68 32 L74 32 L78 26 L82 32 L88 32 L92 28 L96 32 L118 38',
    hues: [10, 190],
    texture: 'none',
    note: 'Budapest skyline along the Danube with the dome of Parliament and the spires of Fisherman Bastion on the hill.',
  },
  {
    key: 'dubrovnik',
    path: 'M2 38 L2 34 L8 32 L14 30 L20 28 L26 26 L32 24 L38 22 L42 22 L46 20 L50 22 L54 22 L58 24 L62 26 L66 28 L70 30 L76 32 L82 34 L88 36 L118 38',
    hues: [20, 200],
    texture: 'tile',
    note: 'Dubrovnik old town walls tracing the gentle curve of the fortified city across the water.',
  },
  {
    key: 'marrakech',
    path: 'M2 38 L2 32 L10 32 L14 28 L18 24 L20 16 L22 8 L24 16 L26 24 L30 28 L34 32 L40 32 L44 26 L48 32 L54 32 L58 24 L60 18 L62 24 L66 32 L72 32 L76 28 L80 32 L118 38',
    hues: [20, 180],
    texture: 'dunes',
    note: 'Marrakech skyline with the tall minaret of the Koutoubia mosque and flat topped medina rooftops.',
  },
  {
    key: 'cairo',
    path: 'M2 38 L2 32 L10 32 L14 24 L20 14 L26 6 L32 14 L38 24 L42 32 L48 32 L54 10 L58 4 L62 10 L66 32 L72 32 L76 24 L78 18 L80 24 L84 32 L90 32 L94 28 L98 32 L118 38',
    hues: [40, 200],
    texture: 'dunes',
    note: 'Cairo skyline with pyramid triangles on the left and mosque minarets to the right.',
  },
  {
    key: 'cape town',
    path: 'M2 38 L2 34 L8 30 L14 26 L22 20 L30 14 L38 12 L46 12 L54 12 L62 14 L68 18 L74 22 L80 28 L84 32 L90 32 L94 28 L98 32 L118 38',
    hues: [200, 35],
    texture: 'waves',
    note: 'Cape Town skyline with the flat topped Table Mountain dominating the view and the coast below.',
  },
  {
    key: 'rio de janeiro',
    path: 'M2 38 L2 34 L8 30 L14 26 L18 22 L22 16 Q26 4 30 16 L34 22 L38 26 L42 30 L48 32 L54 28 L58 24 L62 20 L66 16 L70 20 L74 24 L78 28 L82 32 L88 32 L92 28 L96 32 L118 38',
    hues: [140, 40],
    texture: 'waves',
    note: 'Rio skyline with the pointed peak of Sugarloaf and a broad hill with outstretched arms silhouette.',
  },
  {
    key: 'buenos aires',
    path: 'M2 38 L2 32 L10 32 L14 26 L18 32 L24 32 L28 20 L32 32 L38 32 L42 24 L46 32 L52 32 L56 16 L60 32 L66 32 L70 22 L74 32 L80 32 L84 28 L88 32 L94 32 L98 28 L102 32 L118 38',
    hues: [200, 40],
    texture: 'grid',
    note: 'Buenos Aires flat grid skyline with the obelisk as the tallest spike in the centre.',
  },
  {
    key: 'santiago',
    path: 'M2 38 L2 34 L6 30 L10 26 L16 22 L22 18 L28 16 L34 14 L40 16 L46 18 L52 22 L56 26 L60 30 L64 32 L68 32 L72 22 L76 32 L82 32 L86 28 L90 32 L118 38',
    hues: [210, 15],
    texture: 'grid',
    note: 'Santiago skyline with the Andes cordillera behind and a few tall towers in the foreground.',
  },
  {
    key: 'havana',
    path: 'M2 38 L2 32 L10 32 L14 28 L18 24 Q22 14 26 24 L30 28 L34 32 L40 32 L44 26 L48 32 L54 32 L58 22 L62 32 L68 32 L72 28 L76 32 L82 32 L86 30 L90 32 L118 38',
    hues: [45, 190],
    texture: 'none',
    note: 'Havana skyline with the dome of the Capitolio and low colonial rooftops along the Malecon.',
  },
  {
    key: 'reykjavik',
    path: 'M2 38 L2 32 L10 32 L14 28 L18 24 L20 18 L22 12 L24 6 L26 12 L28 18 L30 24 L34 28 L38 32 L44 32 L48 28 L52 32 L58 32 L62 28 L66 32 L72 32 L76 28 L80 32 L118 38',
    hues: [210, 5],
    texture: 'none',
    note: 'Reykjavik skyline with the tall pointed Hallgrimskirkja church spire over low colourful rooftops.',
  },
  {
    key: 'hanoi',
    path: 'M2 38 L2 32 L10 32 L14 26 L18 22 L22 18 L26 22 L30 26 L34 32 L40 32 L46 26 L48 20 L50 14 L52 20 L54 26 L58 32 L64 32 L68 28 L72 32 L78 32 L82 28 L86 32 L118 38',
    hues: [45, 180],
    texture: 'none',
    note: 'Hanoi skyline with the tiered Turtle Tower on the lake and pagoda rooftops around it.',
  },
  {
    key: 'ho chi minh city',
    path: 'M2 38 L2 32 L10 32 L14 20 L18 32 L24 32 L28 12 L32 32 L38 32 L42 8 L46 32 L52 32 L56 16 L60 32 L66 32 L70 24 L74 32 L80 32 L84 28 L88 32 L118 38',
    hues: [160, 20],
    texture: 'grid',
    note: 'Ho Chi Minh City skyline with the tall Landmark 81 tower and surrounding modern buildings.',
  },
  {
    key: 'kuala lumpur',
    path: 'M2 38 L2 32 L10 32 L16 24 L20 32 L26 32 L32 10 L34 4 L36 10 L40 32 L46 32 L52 10 L54 4 L56 10 L60 32 L66 32 L70 18 L74 32 L80 32 L84 24 L88 32 L118 38',
    hues: [180, 320],
    texture: 'none',
    note: 'Kuala Lumpur skyline with the twin pointed Petronas Towers and the KL Tower beside them.',
  },
  {
    key: 'mumbai',
    path: 'M2 38 L2 32 L10 32 L14 26 Q20 14 26 26 L30 32 L36 32 L40 24 L44 20 L46 14 L48 20 L52 24 L56 32 L62 32 L66 28 L70 32 L76 32 L80 20 L84 32 L118 38',
    hues: [30, 210],
    texture: 'none',
    note: 'Mumbai skyline with the Gateway of India arch and a pointed Gothic tower beside modern high rises.',
  },
  {
    key: 'delhi',
    path: 'M2 38 L2 32 L10 32 L14 26 Q20 14 26 8 Q32 14 38 26 L42 32 L48 32 L52 24 L54 18 L56 24 L60 32 L66 32 L70 22 L72 16 L74 22 L78 32 L84 32 L88 28 L92 32 L118 38',
    hues: [20, 190],
    texture: 'none',
    note: 'Delhi skyline with the great dome and minarets of the Jama Masjid and the Red Fort walls beyond.',
  },
  {
    key: 'kathmandu',
    path: 'M2 38 L2 32 L10 32 L14 28 L18 24 L20 20 L22 16 L24 12 L26 8 L28 12 L30 16 L32 20 L34 16 L36 12 L38 16 L40 24 L44 28 L48 32 L54 32 L58 28 L62 32 L68 32 L72 28 L76 32 L118 38',
    hues: [340, 170],
    texture: 'none',
    note: 'Kathmandu skyline with the tiered rooftops of a Buddhist stupa with its tall spire.',
  },
  {
    key: 'jerusalem',
    path: 'M2 38 L2 32 L10 32 L14 28 L18 24 L22 20 L26 24 L30 28 L34 32 L40 32 L44 22 Q50 12 56 22 L60 32 L66 32 L70 24 L72 18 L74 24 L78 32 L84 32 L88 28 L92 32 L118 38',
    hues: [40, 200],
    texture: 'none',
    note: 'Jerusalem old city walls with the golden Dome of the Rock and a church steeple nearby.',
  },
  {
    key: 'tel aviv',
    path: 'M2 38 L2 32 L10 32 L14 20 L18 32 L24 32 L28 12 L32 32 L38 32 L42 18 L46 32 L52 32 L56 24 L60 32 L66 32 L70 28 L74 32 L80 32 L86 30 L90 32 L118 38',
    hues: [200, 35],
    texture: 'waves',
    note: 'Tel Aviv modern tower skyline along the Mediterranean beachfront.',
  },
  {
    key: 'nairobi',
    path: 'M2 38 L2 32 L10 32 L14 24 L18 32 L24 32 L28 14 L32 32 L38 32 L42 20 L46 32 L52 32 L56 10 L60 32 L66 32 L70 26 L74 32 L80 32 L84 28 L88 32 L118 38',
    hues: [140, 25],
    texture: 'none',
    note: 'Nairobi skyline with modern towers rising above the green parkland of the city.',
  },
  {
    key: 'johannesburg',
    path: 'M2 38 L2 32 L10 32 L14 20 L18 32 L24 32 L28 14 L32 32 L38 32 L42 10 L46 32 L52 32 L56 22 L60 32 L66 32 L70 26 L74 32 L80 32 L84 28 L88 32 L118 38',
    hues: [40, 200],
    texture: 'grid',
    note: 'Johannesburg skyline with tall office towers and mine headgear silhouettes on the horizon.',
  },
  {
    key: 'toronto',
    path: 'M2 38 L2 32 L10 32 L14 20 L18 32 L24 32 L28 12 L32 32 L36 32 L40 4 L42 10 Q43 14 44 18 L46 32 L52 32 L56 16 L60 32 L66 32 L70 22 L74 32 L80 32 L84 28 L88 32 L118 38',
    hues: [0, 210],
    texture: 'grid',
    note: 'Toronto skyline with the CN Tower as a narrow spike with a bulge and surrounding glass towers.',
  },
  {
    key: 'vancouver',
    path: 'M2 38 L2 34 L6 30 L10 26 L16 20 L22 16 L28 14 L36 12 L44 14 L50 16 L56 20 L60 26 L64 32 L68 32 L72 22 L76 32 L82 32 L86 26 L90 32 L96 32 L100 28 L104 32 L118 38',
    hues: [170, 345],
    texture: 'waves',
    note: 'Vancouver skyline with the North Shore mountains behind and glass towers on the harbour waterfront.',
  },
  {
    key: 'montreal',
    path: 'M2 38 L2 32 L10 32 L14 26 L18 20 Q22 10 26 20 L30 26 L34 32 L40 32 L44 22 L48 32 L54 32 L58 16 L62 32 L68 32 L72 26 L76 32 L82 32 L86 28 L90 32 L118 38',
    hues: [210, 10],
    texture: 'brick',
    note: 'Montreal skyline with the dome of the oratory on the mountain and downtown towers below.',
  },
  {
    key: 'san francisco',
    path: 'M2 38 L2 34 L6 30 L10 26 L14 22 L18 26 L22 30 L26 26 L30 22 L34 26 L38 30 L44 32 L50 32 L54 24 L56 20 L60 16 Q68 10 76 16 L80 20 L84 24 L88 32 L94 32 L98 28 L102 32 L118 38',
    hues: [10, 200],
    texture: 'waves',
    note: 'San Francisco hilly streets with the cables of the Golden Gate Bridge sweeping across the bay.',
  },
  {
    key: 'los angeles',
    path: 'M2 38 L2 34 L8 32 L14 32 L20 30 L26 32 L32 28 L36 32 L42 32 L46 24 L50 32 L56 32 L60 18 L64 32 L70 32 L74 24 L78 32 L84 32 L88 28 L92 32 L118 38',
    hues: [35, 210],
    texture: 'grid',
    note: 'Los Angeles low sprawl with a few downtown towers and palm tree silhouettes on the skyline.',
  },
  {
    key: 'miami',
    path: 'M2 38 L2 32 L10 32 L14 20 L18 32 L24 32 L28 14 L32 32 L38 32 L42 10 L46 32 L52 32 L56 18 L60 32 L66 32 L70 24 L74 32 L80 32 L86 30 L90 32 L118 38',
    hues: [180, 330],
    texture: 'waves',
    note: 'Miami waterfront skyline with colourful condo towers along the Biscayne Bay shoreline.',
  },
  {
    key: 'boston',
    path: 'M2 38 L2 32 L10 32 L14 26 L18 32 L24 32 L28 18 L32 32 L38 32 L42 10 L46 32 L52 32 L56 22 L60 32 L66 32 L70 26 L74 32 L80 32 L84 28 L88 32 L118 38',
    hues: [0, 210],
    texture: 'brick',
    note: 'Boston skyline with the Hancock tower slab and brownstone rooftops of Back Bay.',
  },
  {
    key: 'seattle',
    path: 'M2 38 L2 32 L10 32 L14 24 L18 32 L24 32 L28 6 L30 2 Q31 8 32 14 L34 32 L40 32 L44 16 L48 32 L54 32 L58 22 L62 32 L68 32 L72 28 L76 32 L82 32 L86 28 L90 32 L118 38',
    hues: [170, 345],
    texture: 'none',
    note: 'Seattle skyline with the Space Needle as a narrow tower with a saucer top and Mount Rainier behind.',
  },
  {
    key: 'washington',
    path: 'M2 38 L2 32 L10 32 L14 28 L18 24 Q24 14 30 24 L34 28 L38 32 L44 32 L48 32 L52 8 L56 32 L62 32 L66 26 Q72 18 78 26 L82 32 L88 32 L92 28 L96 32 L118 38',
    hues: [210, 345],
    texture: 'grid',
    note: 'Washington DC skyline with the Capitol dome and the tall narrow Washington Monument obelisk.',
  },
  {
    key: 'honolulu',
    path: 'M2 38 L2 34 L8 32 L14 30 L20 28 L26 24 L32 20 L38 16 L44 14 L50 16 L56 20 L62 26 L68 30 L74 32 L78 32 L84 20 L88 32 L94 32 L98 28 L102 32 L118 38',
    hues: [190, 30],
    texture: 'waves',
    note: 'Honolulu skyline with the ridge of Diamond Head crater and a few towers on Waikiki beach.',
  },
  {
    key: 'las vegas',
    path: 'M2 38 L2 32 L10 32 L14 20 L18 32 L24 32 L28 8 L32 32 L38 32 L42 14 L46 32 L52 32 L56 10 L60 32 L66 32 L70 22 L74 32 L80 32 L84 28 L88 32 L118 38',
    hues: [45, 280],
    texture: 'dunes',
    note: 'Las Vegas strip skyline with tall casino towers rising from the desert floor.',
  },
  {
    key: 'new orleans',
    path: 'M2 38 L2 32 L10 32 L14 28 L16 24 L18 20 L20 24 L22 28 L26 32 L32 32 L36 26 L40 32 L46 32 L50 28 L54 32 L60 32 L64 26 L68 32 L74 32 L78 28 L82 32 L118 38',
    hues: [280, 45],
    texture: 'none',
    note: 'New Orleans low skyline with French Quarter ironwork balcony rows and a church spire.',
  },
  {
    key: 'nashville',
    path: 'M2 38 L2 32 L10 32 L14 24 L18 32 L24 32 L28 16 L32 10 L36 16 L40 32 L46 32 L50 20 L54 32 L60 32 L64 26 L68 32 L74 32 L78 28 L82 32 L118 38',
    hues: [340, 180],
    texture: 'none',
    note: 'Nashville skyline with the pointed twin spires of the AT&T building (the Batman building shape) in the centre.',
  },
];

const BY_KEY = new Map<string, CityMark>();
for (const mark of CITY_MARKS) BY_KEY.set(mark.key, mark);

/** Look up the city mark for a city name. Case and accent folded. Returns null for unknown cities. */
export function cityMarkFor(city: string): CityMark | null {
  return BY_KEY.get(foldKey(city)) ?? null;
}
