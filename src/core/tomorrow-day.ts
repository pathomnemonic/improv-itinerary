// One meaning of "tomorrow" for the offline contract and the evening readiness section (ruling
// R53-1). Tomorrow is the next CALENDAR day: the stored day dated the day after today, or none.
// On a trip with a gap (July 1, July 3) the day after July 1 is July 2, which is not a trip day,
// so neither surface prepares July 3 under tomorrow's name. The one allowed exception is stated
// here and used by readiness only: before the trip has begun, the first day is what to prepare for.
import type { Day } from './types';
import { addDays } from './time';

/** `days` are the trip's days in date order. `today` is the stored day matched as today, if any. */
export function calendarTomorrow(days: readonly Day[], today: Day | null, todayKey: string): Day | null {
  const target = addDays(today ? today.date : todayKey, 1);
  return days.find((d) => d.date === target) ?? null;
}

/** Before the trip begins: the first day, which is what the evening section prepares for. Otherwise null. */
export function firstDayWhenBeforeTrip(days: readonly Day[], todayKey: string): Day | null {
  return days.length > 0 && todayKey < days[0].date ? days[0] : null;
}
