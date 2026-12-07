// A time-aware hello for the top of Today ("Good morning, Lisbon"). Pure: the caller hands in the
// minute of the day in the trip's own zone, so the greeting matches where the traveler is, not
// where the phone was bought. The city is optional; without one the greeting stands alone.

export type DayPart = 'early' | 'morning' | 'afternoon' | 'evening' | 'night';

export function dayPartFor(minuteOfDay: number): DayPart {
  const m = ((Math.floor(minuteOfDay) % 1440) + 1440) % 1440;
  if (m < 300) return 'night';
  if (m < 420) return 'early';
  if (m < 720) return 'morning';
  if (m < 1020) return 'afternoon';
  if (m < 1290) return 'evening';
  return 'night';
}

const WORDS: Record<DayPart, string> = {
  early: 'Early start',
  morning: 'Good morning',
  afternoon: 'Good afternoon',
  evening: 'Good evening',
  night: 'Late night',
};

export function greetingFor(minuteOfDay: number, city: string | null): string {
  const base = WORDS[dayPartFor(minuteOfDay)];
  const place = city?.trim();
  return place ? base + ', ' + place : base;
}
