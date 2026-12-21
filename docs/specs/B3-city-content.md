# B3. City content shape

Data work only, no model field. Gives each city a mark, an accent pair and a texture so the app can change visibly when a trip crosses into a new city. I review every entry in the rendered app before it lands.

## File and shape
New `src/data/city-marks.ts`:

```ts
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
export const CITY_MARKS: readonly CityMark[] = [ /* ... */ ];
export function cityMarkFor(city: string): CityMark | null; // via cityKey, case and accent folded
```

## Which cities
Every city that appears in `src/data/airports.ts`, `src/data/gazetteer.ts` city entries and the fictional sample trips (`data/fixture*.ts`). Start with the 28 airport cities; the rest as time allows. A city with no entry returns `null` and the app falls back to the existing tint (`core/city-theme`), so a missing entry is never an error.

## Rules for each mark
- Original line drawings of the skyline or a landmark silhouette; no logos, no trademarked designs, no text, nothing copied from a photo. Keep under 600 characters of path data.
- The path must stay inside the viewBox and use only `M L C Q Z` (absolute), so it can be validated.
- Hues: the pair must give at least 4.5:1 contrast for the derived text colour on the derived tint in all five palettes (I provide a checker script, `tools/check-city-marks.mjs`, as part of my half; the entries do not land until it passes).
- Texture is one of the six names only. Pick by the city, not at random: tile (Lisbon, Porto, Seville), waves (coastal), grid (planned cities), brick (northern European), dunes (desert), none otherwise.

## Tests
`tests/city-marks.test.ts`: unique keys, every key resolves through `cityKey`, path charset and length, `cityMarkFor` accent and case folding, null for an unknown city, hues in range, texture in the list.
