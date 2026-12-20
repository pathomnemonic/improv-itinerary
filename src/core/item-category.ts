// What kind of thing a stop is, for colour and icon: getting somewhere, eating, seeing a
// sight, doing an activity, a stay, shopping, or rest. The traveler's own AI labels it in
// the import ("category"); when it did not, a stop is read from its booking subtype and
// its own words. Never stored by guesswork: only an explicit label is saved, the rest is
// derived each time, so a better guess later fixes old trips too.

import type { Item, ItemCategory } from './types';

export const ITEM_CATEGORIES: readonly ItemCategory[] = ['transit', 'food', 'sight', 'activity', 'stay', 'shopping', 'rest', 'other'];

export const CATEGORY_LABEL: Record<ItemCategory, string> = {
  transit: 'Getting there',
  food: 'Food and drink',
  sight: 'Sights',
  activity: 'Things to do',
  stay: 'Stay',
  shopping: 'Shopping',
  rest: 'Rest',
  other: 'Other',
};

const ALIASES: Record<string, ItemCategory> = {
  transit: 'transit', transport: 'transit', transfer: 'transit', travel: 'transit', flight: 'transit', train: 'transit', ride: 'transit', getting: 'transit',
  food: 'food', meal: 'food', restaurant: 'food', dining: 'food', eat: 'food', drink: 'food', cafe: 'food', bar: 'food',
  sight: 'sight', sights: 'sight', sightseeing: 'sight', landmark: 'sight', museum: 'sight', culture: 'sight', attraction: 'sight', viewpoint: 'sight',
  activity: 'activity', activities: 'activity', tour: 'activity', experience: 'activity', adventure: 'activity', outdoor: 'activity', outdoors: 'activity', nightlife: 'activity',
  stay: 'stay', lodging: 'stay', hotel: 'stay', accommodation: 'stay', checkin: 'stay',
  shopping: 'shopping', shop: 'shopping', market: 'shopping',
  rest: 'rest', relax: 'rest', downtime: 'rest', free: 'rest', buffer: 'rest',
  other: 'other',
};

/** A label as an AI or a person might write it, read to one of the categories, or null. */
export function normalizeCategory(raw: unknown): ItemCategory | null {
  if (typeof raw !== 'string') return null;
  const k = raw.trim().toLowerCase().replace(/[^a-z]/g, '');
  return ALIASES[k] ?? null;
}

const WORDS: [ItemCategory, RegExp][] = [
  ['transit', /\b(flight|airport|train|metro|subway|bus|ferry|taxi|transfer|shuttle|drive to|ride|depart|arrive|check.?in at the airport)\b/i],
  ['stay', /\b(hotel|hostel|check.?in|check.?out|airbnb|ryokan|guesthouse|accommodation)\b/i],
  ['food', /\b(breakfast|brunch|lunch|dinner|supper|cafe|coffee|restaurant|bar\b|izakaya|street food|food|tasting|bakery|ramen|pizza|drinks)\b/i],
  ['shopping', /\b(shop|shopping|market|souvenir|mall|boutique)\b/i],
  ['rest', /\b(nap|rest|downtime|free time|siesta|recover)\b/i],
  ['sight', /\b(museum|temple|shrine|palace|castle|cathedral|church|monument|gallery|viewpoint|tower|old town|square|ruins|garden|park)\b/i],
  ['activity', /\b(tour|hike|class|workshop|cruise|show|concert|kayak|ride|snorkel|spa|onsen|dive|bike)\b/i],
];

export function categoryOf(item: Pick<Item, 'category' | 'kind' | 'title' | 'booking'>): ItemCategory {
  if (item.category) return item.category;
  const sub = item.booking?.subtype;
  if (sub === 'flight' || sub === 'transport') return 'transit';
  if (sub === 'hotel') return 'stay';
  if (sub === 'tour') return 'activity';
  for (const [cat, re] of WORDS) if (re.test(item.title)) return cat;
  return 'other';
}
