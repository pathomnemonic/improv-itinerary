// Cards on Today the traveler chose to hide. Device local, reversible from
// Settings. Only optional cards can be hidden; the plan itself never is.
export const HIDEABLE: Record<string, string> = {
  'today-heads-up': 'Heads up',
  'today-jit': 'Reminders for now',
  'today-weather-swap': 'Weather swaps',
  'today-collab': 'Group activity',
  'today-recap': 'Day recap',
  'today-pack': 'Pack for tomorrow',
  'today-tonight': 'Tonight',
  'today-lifeline': 'Lock screen picture',
  'today-compass': 'Point me to my stay',
};

const KEY = 'improv-itinerary.hidden-cards';

export function hiddenCards(): string[] {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x in HIDEABLE) : [];
  } catch {
    return [];
  }
}

function save(list: string[]): void {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(list));
  } catch {
    // Kept for this session only.
  }
}

export function hideCard(id: string): void {
  if (!(id in HIDEABLE)) return;
  const list = hiddenCards();
  if (!list.includes(id)) save([...list, id]);
}

export function showCard(id: string): void {
  save(hiddenCards().filter((x) => x !== id));
}

export function showAllCards(): void {
  save([]);
}

// The order the optional Today cards appear in. Device local; an empty list means the built in order.
const ORDER_KEY = 'improv-itinerary.card-order';

/** Every optional card id, the traveler's order first, any card they never placed after it in the built in order. */
export function cardOrder(): string[] {
  let saved: string[] = [];
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(ORDER_KEY) ?? '[]');
    if (Array.isArray(v)) saved = v.filter((x): x is string => typeof x === 'string' && x in HIDEABLE);
  } catch {
    saved = [];
  }
  const seen = new Set(saved);
  return [...saved, ...Object.keys(HIDEABLE).filter((id) => !seen.has(id))];
}

export function hasCustomOrder(): boolean {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(ORDER_KEY) ?? '[]');
    return Array.isArray(v) && v.length > 0;
  } catch {
    return false;
  }
}

export function moveCard(id: string, dir: -1 | 1): void {
  const list = cardOrder();
  const at = list.indexOf(id);
  const to = at + dir;
  if (at < 0 || to < 0 || to >= list.length) return;
  [list[at], list[to]] = [list[to], list[at]];
  try {
    globalThis.localStorage?.setItem(ORDER_KEY, JSON.stringify(list));
  } catch {
    // Kept for this session only.
  }
}

export function resetCardOrder(): void {
  try {
    globalThis.localStorage?.removeItem(ORDER_KEY);
  } catch {
    // Nothing stored.
  }
}
