// The trip brief: the basics a planner needs, filled in inside the app, so
// the traveler never has to hold an interview with their AI. The brief is
// folded into the prompt, which then tells the AI to build the trip at
// once and reply in the import format. Everything is optional: an empty
// field becomes "not stated" and the AI records an assumption instead of
// asking. Local draft only (device localStorage); never synced.

export interface TripBrief {
  where: string;
  when: string;
  who: string;
  passport: string;
  budget: string;
  pace: '' | 'slow' | 'balanced' | 'packed';
  loves: string;
  avoid: string;
  booked: string;
  extra: string;
}

export const EMPTY_BRIEF: TripBrief = { where: '', when: '', who: '', passport: '', budget: '', pace: '', loves: '', avoid: '', booked: '', extra: '' };

export const BRIEF_KEY = 'improv-itinerary.trip-brief';

const PACE_WORDS: Record<Exclude<TripBrief['pace'], ''>, string> = {
  slow: 'slow: one or two things a day, long breaks',
  balanced: 'balanced: a few things a day with room to wander',
  packed: 'packed: I want to see as much as possible',
};

export function briefHasContent(b: TripBrief): boolean {
  return Object.values(b).some((v) => v.trim() !== '');
}

/** The brief as plain lines the AI reads. Unstated fields say so. */
export function briefText(b: TripBrief): string {
  const v = (s: string): string => (s.trim() ? s.trim().replace(/\s+/g, ' ') : 'not stated');
  const lines = [
    'Where: ' + v(b.where),
    'When and how long: ' + v(b.when),
    'Who is going: ' + v(b.who),
    'Passport: ' + v(b.passport),
    'Budget: ' + v(b.budget),
    'Pace: ' + (b.pace ? PACE_WORDS[b.pace] : 'not stated'),
    'What I love: ' + v(b.loves),
    'What to avoid: ' + v(b.avoid),
  ];
  const booked = b.booked.trim();
  lines.push('Already booked (copy these exactly into the plan as bookings, do not change them):', booked ? booked : 'nothing yet');
  if (b.extra.trim()) lines.push('Anything else: ' + b.extra.trim());
  return lines.join('\n');
}

/** The message to send when the chat has wandered: ask for the file now. */
export const SEND_NOW_TEXT =
  'Please send the complete itinerary now as ONE JSON object in a single code block, in the exact format from the first message in this chat. No text before or after it. Include the days, the bench ideas, the decisions, the checks with deadlines, packing, and the guide notes.';

export function loadBrief(storage: Pick<Storage, 'getItem'> | null): TripBrief {
  try {
    const raw = storage?.getItem(BRIEF_KEY);
    if (!raw) return { ...EMPTY_BRIEF };
    const p = JSON.parse(raw) as Record<string, unknown>;
    const out: TripBrief = { ...EMPTY_BRIEF };
    for (const k of Object.keys(EMPTY_BRIEF) as (keyof TripBrief)[]) {
      const val = p[k];
      if (typeof val === 'string') (out[k] as string) = val.slice(0, 2000);
    }
    if (!['', 'slow', 'balanced', 'packed'].includes(out.pace)) out.pace = '';
    return out;
  } catch {
    return { ...EMPTY_BRIEF };
  }
}

export function saveBrief(storage: Pick<Storage, 'setItem'> | null, b: TripBrief): void {
  try {
    storage?.setItem(BRIEF_KEY, JSON.stringify(b));
  } catch {
    // A device that refuses storage just keeps no draft.
  }
}

/** The message that asks the AI for the rest when its first reply said it
 *  stopped part way (the import format's "complete": false). */
export function continueText(stoppedAt: string): string {
  return (
    'Please continue from ' + (stoppedAt || 'where you stopped') +
    ': send the rest of the itinerary in the same JSON format as ONE code block, with the same trip title and dates, containing only the days, ideas, checks and notes that were not in your first reply. No text before or after it.'
  );
}
