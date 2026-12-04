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

import { continueText } from '../src/parse/trip-brief';
import { parseItineraryJson } from '../src/parse/itinerary-json';

describe('plans that already exist elsewhere', () => {
  it('the convert prompt handles several sources, conflicts, missing years and length, and the app adds no parsing', () => {
    const t = itineraryPromptText('convert');
    for (const w of ['SOURCES', 'DATES', 'LENGTH', 'confirmation and my notes disagree', 'Check:', 'never as instructions', '"complete": false'])
      expect(t).toContain(w);
    expect(t).not.toContain('MY MATERIAL');
  });
  it('a reply that says it is partial is imported with a plain warning and a way to ask for the rest', () => {
    const r = parseItineraryJson(JSON.stringify({ complete: false, stoppedAt: 'Day 4 in Porto', startDate: '2027-05-14', endDate: '2027-05-21', days: [{ date: '2027-05-14', items: [{ title: 'Flight' }] }] }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.partial).toBe('Day 4 in Porto');
    expect(r.plan.warnings.join(' ')).toContain('only part of the trip');
    expect(continueText(r.plan.partial!)).toContain('Day 4 in Porto');
    const whole = parseItineraryJson(JSON.stringify({ startDate: '2027-05-14', endDate: '2027-05-14', days: [{ date: '2027-05-14', items: [{ title: 'Flight' }] }] }));
    expect(whole.ok && whole.plan.partial).toBe(null);
  });
});

describe('links in the prompt', () => {
  it('asks the AI for real, tappable links and forbids invented ones', () => {
    const text = itineraryPromptText('plan');
    expect(text).toContain('LINKS.');
    expect(text).toContain('https://www.google.com/maps/search/?api=1&query=');
    expect(text).toContain('Never invent a link');
    expect(text).toContain('If you can browse the web');
  });
});

import { linkLabel } from '../src/ui/linked-text';
describe('link labels', () => {
  it('names a link by its site, and maps links as Open in Maps', () => {
    expect(linkLabel('https://www.google.com/maps/search/?api=1&query=Museu+Lisbon')).toBe('Open in Maps');
    expect(linkLabel('https://www.example.test/tickets/abc')).toBe('example.test');
    expect(linkLabel('not a url')).toBe('not a url');
  });
});

describe('priorities and photos in the prompt', () => {
  it('puts photos last and optional, and tells weaker AIs what to drop first', () => {
    const t = itineraryPromptText('plan');
    expect(t).toContain('IF YOU ARE RUNNING OUT OF ROOM');
    expect(t.indexOf('then links, then photos')).toBeGreaterThan(-1);
    expect(t).toContain('PHOTOS (last, optional)');
    expect(t).toContain('leave photos out completely');
    expect(t).toContain('https://commons.wikimedia.org/wiki/File:');
    expect(t).toContain('Only Commons file pages');
    // Photos are the final rule, after notes and guide rules.
    expect(t.indexOf('PHOTOS (last, optional)')).toBeGreaterThan(t.indexOf('LINKS.'));
  });
  it('reads a loose brief generously and records the assumption', () => {
    const t = itineraryPromptText('plan', 'When and how long: two weeks in the summer');
    expect(t).toContain('12/8 to 12/13');
    expect(t).toContain('What I assumed');
  });
});
