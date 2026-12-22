// D5: context adaptive layout. Today reads four situations and says which one it chose and
// why; the traveler can always override. Pure rules, no storage. "Walking" needs a motion
// signal the caller may not have, so it is only chosen when told the traveler is moving.

export type TodayMode = 'walking' | 'waiting' | 'evening' | 'planning';

export interface ModeInput {
  isToday: boolean;
  nowMin: number;
  /** Minutes until the next timed stop starts, null when none. */
  nextInMin: number | null;
  /** A stop is under way right now. */
  inStop: boolean;
  /** Device reports steady movement (optional signal). */
  moving?: boolean;
}

export interface ModeChoice { mode: TodayMode; why: string }

export const EVENING_FROM_MIN = 18 * 60;

export function chooseMode(i: ModeInput): ModeChoice {
  if (!i.isToday) return { mode: 'planning', why: 'You are looking at another day.' };
  if (i.moving) return { mode: 'walking', why: 'You are on the move, so only the next step shows.' };
  if (i.inStop) {
    return i.nowMin >= EVENING_FROM_MIN
      ? { mode: 'evening', why: 'It is evening and you are settled at a stop.' }
      : { mode: 'waiting', why: 'You are at a stop, so the rest of the day stays folded.' };
  }
  if (i.nextInMin !== null && i.nextInMin <= 45) {
    return { mode: 'waiting', why: 'Your next stop is within 45 minutes.' };
  }
  if (i.nowMin >= EVENING_FROM_MIN) return { mode: 'evening', why: 'It is evening, so the day winds down.' };
  return { mode: 'planning', why: 'Nothing is pressing, so the whole day is open.' };
}

export const MODE_LABEL: Record<TodayMode, string> = {
  walking: 'Walking',
  waiting: 'At a stop',
  evening: 'Evening',
  planning: 'Planning',
};

/** The order a tap on Change cycles through. */
export function nextMode(m: TodayMode): TodayMode {
  const order: TodayMode[] = ['walking', 'waiting', 'evening', 'planning'];
  return order[(order.indexOf(m) + 1) % order.length];
}

/** Planning and evening open the whole day; walking and waiting keep it folded. */
export function modeFoldsDay(m: TodayMode): boolean {
  return m === 'walking' || m === 'waiting';
}
