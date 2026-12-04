import { describe, expect, it } from 'vitest';
import { EMPTY_BRIEF, SEND_NOW_TEXT, briefHasContent, briefText, loadBrief, saveBrief, BRIEF_KEY } from '../src/parse/trip-brief';
import { itineraryPromptText, ITINERARY_JSON_EXAMPLE } from '../src/parse/itinerary-json';

describe('trip brief', () => {
  it('is empty until something is typed', () => {
    expect(briefHasContent(EMPTY_BRIEF)).toBe(false);
    expect(briefHasContent({ ...EMPTY_BRIEF, where: ' ' })).toBe(false);
    expect(briefHasContent({ ...EMPTY_BRIEF, where: 'Lisbon' })).toBe(true);
  });
  it('says "not stated" for blanks and keeps booked text verbatim', () => {
    const t = briefText({ ...EMPTY_BRIEF, where: 'Lisbon', pace: 'slow', booked: 'Flight ZZ 204, ref ABC123' });
    expect(t).toContain('Where: Lisbon');
    expect(t).toContain('Passport: not stated');
    expect(t).toContain('Pace: slow');
    expect(t).toContain('Flight ZZ 204, ref ABC123');
    expect(briefText(EMPTY_BRIEF)).toContain('nothing yet');
  });
  it('folds into the plan prompt: no interview, brief and format both present', () => {
    const t = itineraryPromptText('plan', briefText({ ...EMPTY_BRIEF, where: 'Lisbon' }));
    expect(t).toContain('Do NOT interview me');
    expect(t).toContain('TRIP BRIEF');
    expect(t).toContain('Where: Lisbon');
    expect(t).toContain(ITINERARY_JSON_EXAMPLE);
    expect(t).not.toContain('up to six short questions');
    // Without a brief the interview version stays.
    expect(itineraryPromptText('plan')).toContain('up to six short questions');
    // Convert mode ignores a brief.
    expect(itineraryPromptText('convert', 'x')).not.toContain('TRIP BRIEF');
  });
  it('the send-now nudge asks for the file only', () => {
    expect(SEND_NOW_TEXT).toContain('ONE JSON object');
    expect(SEND_NOW_TEXT).toContain('No text before or after');
  });
  it('round trips through storage and survives junk', () => {
    const m = new Map<string, string>();
    const st = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    saveBrief(st, { ...EMPTY_BRIEF, where: 'Porto', pace: 'packed' });
    expect(loadBrief(st).where).toBe('Porto');
    expect(loadBrief(st).pace).toBe('packed');
    m.set(BRIEF_KEY, '{"where": 5, "pace": "zoom"}');
    expect(loadBrief(st)).toEqual(EMPTY_BRIEF);
    m.set(BRIEF_KEY, 'not json');
    expect(loadBrief(st)).toEqual(EMPTY_BRIEF);
    expect(loadBrief(null)).toEqual(EMPTY_BRIEF);
  });
});
