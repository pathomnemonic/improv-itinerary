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
