// Interests: a light, honest read of what kind of idea a bench item is, from its own words. Pure.
// Items carry no category field (types.ts is the model truth), so this only looks at the title and
// notes with a short keyword list. An idea it cannot place is simply unplaced and ranks as before.
// The traveler's weights (Make it yours) nudge the order of otherwise equal ideas; they never hide one.

import type { InterestKey } from './prefs';
import type { Item } from './types';

const WORDS: Record<InterestKey, RegExp> = {
  food: /\b(restaurant|cafe|café|bakery|market|tapas|ramen|sushi|food|tasting|lunch|dinner|brunch|pizza|bistro|street food|dessert|gelato)\b/i,
  culture: /\b(museum|gallery|castle|palace|temple|shrine|cathedral|church|monastery|history|historic|ruins|theatre|theater|opera|exhibit|memorial)\b/i,
  outdoors: /\b(park|garden|beach|hike|trail|viewpoint|lookout|mountain|lake|river|walk|waterfall|cliff|island|botanical)\b/i,
  nightlife: /\b(bar|pub|club|nightlife|jazz|live music|rooftop|cocktail|karaoke)\b/i,
  shopping: /\b(shop|shopping|boutique|mall|souvenir|vintage|flea|bazaar)\b/i,
  quiet: /\b(spa|onsen|bath|library|tea house|teahouse|quiet|slow|reading|bookshop|bookstore)\b/i,
};

export function interestsOf(item: Pick<Item, 'title' | 'notes'>): InterestKey[] {
  const text = item.title + ' ' + item.notes;
  return (Object.keys(WORDS) as InterestKey[]).filter((k) => WORDS[k].test(text));
}

/** Zero when nothing is placed or every weight is 1. Positive pulls an idea up, negative pushes it down. */
export function interestBoost(item: Pick<Item, 'title' | 'notes'>, weights: Record<InterestKey, number>): number {
  return interestsOf(item).reduce((n, k) => n + (weights[k] - 1), 0);
}
