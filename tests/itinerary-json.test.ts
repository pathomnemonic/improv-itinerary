// The unified itinerary import: messy AI replies in, a clean plan out,
// and the prompt's own example proven against the reader. Fictional data.
import { describe, expect, it } from 'vitest';
import {
  ITINERARY_JSON_EXAMPLE,
  extractJsonText,
  itineraryPromptText,
  looksLikeItineraryJson,
  looksLikeTruncatedJson,
  normalizeDate,
  normalizeTime,
  parseItineraryJson,
} from '../src/parse/itinerary-json';

describe('extracting JSON from a chatty reply', () => {
  it('finds a fenced block among prose', () => {
    const reply = 'Sure! Here is your plan:\n```json\n{"days": []}\n```\nHave a great trip!';
    expect(JSON.parse(extractJsonText(reply) as string)).toEqual({ days: [] });
  });
  it('repairs smart quotes, comments and trailing commas', () => {
    const reply = '{ “trip”: {"title": "A",}, // note\n "days": [ ], }'.replace('“trip”', '"trip"');
    const text = extractJsonText(reply.replace(/"trip"/, '“trip”'));
    expect(JSON.parse(text as string).trip.title).toBe('A');
  });
  it('ignores braces inside strings', () => {
    const t = extractJsonText('x {"a": "}{", "b": 1} y');
    expect(JSON.parse(t as string)).toEqual({ a: '}{', b: 1 });
  });
  it('returns null with no object', () => {
    expect(extractJsonText('no json here')).toBeNull();
  });
});

describe('field readers', () => {
  it('reads common date spellings and rejects invalid ones', () => {
    expect(normalizeDate('2027-5-4')).toBe('2027-05-04');
    expect(normalizeDate('14 May 2027')).toBe('2027-05-14');
    expect(normalizeDate('May 14th, 2027')).toBe('2027-05-14');
    expect(normalizeDate('2027-02-30')).toBeNull();
    expect(normalizeDate('soon')).toBeNull();
  });
  it('reads 24 hour, am pm and h forms', () => {
    expect(normalizeTime('09:30')).toBe(570);
    expect(normalizeTime('9:30 PM')).toBe(21 * 60 + 30);
    expect(normalizeTime('9pm')).toBe(21 * 60);
    expect(normalizeTime('18h30')).toBe(18 * 60 + 30);
    expect(normalizeTime('25:00')).toBeNull();
  });
});

describe('the prompt example is a valid import', () => {
  const result = parseItineraryJson(ITINERARY_JSON_EXAMPLE);
  it('parses with no warnings', () => {
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.warnings).toEqual([]);
    expect(result.plan.title).toBe('Lisbon long weekend');
    expect(result.plan.days).toHaveLength(1);
    expect(result.plan.ideas).toHaveLength(1);
  });
  it('keeps types, times, booking fields, cost and the choice', () => {
    if (!result.ok) throw new Error('parse failed');
    const entries = result.plan.days[0].entries;
    const named = (t: string) => entries.find((e) => 'item' in e && e.item.title.startsWith(t))!;
    const flight = named('Flight');
    const stay = named('Check in');
    const idea = named('Sunset');
    const choice = entries.find((e) => 'choice' in e)!;
    expect('item' in flight && flight.item.type).toBe('booking');
    expect('item' in flight && flight.item.startMin).toBe(8 * 60 + 40);
    expect('item' in flight && flight.item.booking?.flightNumber).toBe('ZZ 204');
    expect('item' in flight && flight.item.booking?.fromCode).toBe('KEF');
    expect('item' in stay && stay.item.costAmount).toBe(340);
    expect('item' in idea && idea.item.type).toBe('idea');
    expect('item' in idea && idea.item.weather).toBe('dry');
    expect('choice' in choice && choice.choice.options).toHaveLength(2);
  });
  it('is carried inside the prompt for both modes', () => {
    expect(itineraryPromptText('plan')).toContain(ITINERARY_JSON_EXAMPLE);
    expect(itineraryPromptText('convert')).toContain('Keep everything in it');
    expect(looksLikeItineraryJson(itineraryPromptText('plan'))).toBe(true);
  });
});

describe('forgiving reads and honest warnings', () => {
  it('derives trip dates from the days when the range is missing', () => {
    const r = parseItineraryJson(
      JSON.stringify({ days: [{ date: '2027-06-02', items: [{ title: 'A' }] }, { date: '2027-06-04', items: [] }] }),
    );
    expect(r.ok && r.plan.startDate).toBe('2027-06-02');
    expect(r.ok && r.plan.endDate).toBe('2027-06-04');
    expect(r.ok && r.plan.warnings.join(' ')).toContain('taken from the first and last');
  });
  it('keeps an entry whose time is unreadable, without the time', () => {
    const r = parseItineraryJson(
      JSON.stringify({ trip: { startDate: '2027-06-02', endDate: '2027-06-02' }, days: [{ date: '2027-06-02', items: [{ title: 'Lunch', start: 'noonish' }] }] }),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const e = r.plan.days[0].entries[0];
    expect('item' in e && e.item.startMin).toBeNull();
    expect(r.plan.warnings.join(' ')).toContain('noonish');
  });
  it('skips a dateless day and a titleless entry with a warning', () => {
    const r = parseItineraryJson(
      JSON.stringify({ trip: { startDate: '2027-06-02', endDate: '2027-06-03' }, days: [{ date: 'later', items: [] }, { date: '2027-06-02', items: [{ start: '10:00' }] }] }),
    );
    expect(r.ok && r.plan.warnings.length).toBe(2);
  });
  it('turns a one option choice into a plain entry', () => {
    const r = parseItineraryJson(
      JSON.stringify({ trip: { startDate: '2027-06-02', endDate: '2027-06-02' }, days: [{ date: '2027-06-02', items: [{ type: 'choice', options: [{ title: 'Only' }] }] }] }),
    );
    expect(r.ok && 'item' in r.plan.days[0].entries[0]).toBe(true);
  });
  it('accepts a plan nested under "itinerary" and name/time synonyms', () => {
    const r = parseItineraryJson(
      JSON.stringify({ itinerary: { trip: { name: 'N', from: '2027-06-02', to: '2027-06-02' }, days: [{ date: '2027-06-02', entries: [{ name: 'Walk', time: '10:00' }] }] } }),
    );
    expect(r.ok && r.plan.title).toBe('N');
    expect(r.ok && 'item' in r.plan.days[0].entries[0] && r.plan.days[0].entries[0].item.startMin).toBe(600);
  });
});

describe('failures come with a correction request', () => {
  it('no json', () => {
    const r = parseItineraryJson('just words');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.fixRequest).toContain('YYYY-MM-DD');
  });
  it('no dates at all', () => {
    const r = parseItineraryJson('{"days": []}');
    expect(r.ok).toBe(false);
  });
  it('broken json', () => {
    const r = parseItineraryJson('{"days": [');
    expect(r.ok).toBe(false);
  });
});

describe('the convert prompt asks for everything first', () => {
  it('tells the AI to ask the traveler for all their material before converting', () => {
    const t = itineraryPromptText('convert');
    expect(t).toContain('STEP 1');
    expect(t).toContain('do not convert anything yet');
    for (const w of ['notes', 'booking confirmation emails', 'flight', 'drafts', 'screenshots', 'done']) expect(t).toContain(w);
    expect(t.indexOf('STEP 1')).toBeLessThan(t.indexOf('STEP 2'));
    expect(t.indexOf('STEP 2')).toBeLessThan(t.indexOf('FORMAT RULES'));
  });
  it('does not change the plan prompt', () => {
    expect(itineraryPromptText('plan')).not.toContain('STEP 1');
  });
});

describe('chores become checks, not itinerary entries', () => {
  const base = { format: 'improv-itinerary', version: 1, title: 'T', startDate: '2027-05-14', endDate: '2027-05-15' };
  it('moves an untimed, placeless chore from a day to the checklist, keeping its notes', () => {
    const r = parseItineraryJson(
      JSON.stringify({
        ...base,
        days: [
          {
            date: '2027-05-14',
            items: [
              { title: 'Final pack to the cabin limit', notes: 'Weigh the bag.' },
              { title: 'Castle visit', start: '10:00', place: 'Sample Castle' },
              { title: 'Wander the old town' },
            ],
          },
        ],
      }),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.checks).toEqual([
      { title: 'Final pack to the cabin limit', deadline: '2027-05-14', date: '2027-05-14', notes: 'Weigh the bag.' },
    ]);
    expect(r.plan.days[0].entries).toHaveLength(2);
  });
});

describe('looksLikeTruncatedJson', () => {
  it('returns true for a mid-document fragment of an itinerary', () => {
    // A fragment starting from the middle of a day, with itinerary keys but unbalanced braces
    const fragment = '  "type": "anchor",\n  "title": "Airport to Alfama by metro and tram",\n  "start": "13:00",\n  "durationMin": 60,\n  "cost": { "amount": 2, "max": 4, "currency": "EUR" },\n  "notes": "Metro to Baixa, then tram 28 or a short walk."\n},\n{\n  "type": "idea",\n  "title": "Sunset at Miradouro",\n  "daypart": "evening",\n  "durationMin": 60\n}\n]\n}\n]\n}';
    // Pad to > 200 chars
    const padded = fragment + ' '.repeat(Math.max(0, 201 - fragment.length));
    expect(looksLikeTruncatedJson(padded)).toBe(true);
  });

  it('returns true for a tail-truncated itinerary (beginning intact, end cut off)', () => {
    const tail = '{\n  "format": "improv-itinerary",\n  "version": 1,\n  "trip": { "title": "Test trip", "startDate": "2027-06-01", "endDate": "2027-06-03" },\n  "days": [\n    { "date": "2027-06-01", "title": "Day one", "items": [\n      { "type": "anchor", "title": "Walk around town", "start": "10:00"';
    expect(looksLikeTruncatedJson(tail)).toBe(true);
  });

  it('returns false for a complete valid itinerary JSON', () => {
    const complete = JSON.stringify({
      format: 'improv-itinerary',
      version: 1,
      trip: { title: 'Test', startDate: '2027-06-01', endDate: '2027-06-02' },
      days: [{ date: '2027-06-01', title: 'Day 1', items: [{ type: 'anchor', title: 'Walk' }] }],
    });
    expect(looksLikeTruncatedJson(complete)).toBe(false);
  });

  it('returns false for random non-JSON text', () => {
    expect(looksLikeTruncatedJson('This is just a plain paragraph of text about travel plans and nothing else at all, really quite long though to get past the minimum character count for the heuristic to even consider it.'
      + ' More filler text to exceed two hundred characters easily without any JSON content.')).toBe(false);
  });

  it('returns false for a fragment under 200 characters', () => {
    expect(looksLikeTruncatedJson('{ "title": "Short" }')).toBe(false);
  });

  it('returns false for a complete non-itinerary JSON object', () => {
    const obj = JSON.stringify({ name: 'hello', value: 42, nested: { a: 1 }, list: [1, 2, 3], extra: 'padding to exceed two hundred characters easily so the length check passes without any itinerary keys present at all in this object' });
    expect(looksLikeTruncatedJson(obj)).toBe(false);
  });

  it('returns false for a truncated non-itinerary JSON (no itinerary keys)', () => {
    const nonItin = '{ "name": "hello", "value": 42, "nested": { "a": 1, "b": "some long string to pad this out well past two hundred characters so the length gate does not reject it before the key check runs on it completely';
    expect(looksLikeTruncatedJson(nonItin)).toBe(false);
  });

  it('ignores braces inside string values when counting depth', () => {
    // A complete itinerary whose string values contain braces: depth should be 0
    const withBraces = JSON.stringify({
      format: 'improv-itinerary',
      version: 1,
      trip: { title: 'Test {with} braces', startDate: '2027-06-01', endDate: '2027-06-02' },
      days: [{ date: '2027-06-01', title: 'Day {1}', items: [{ type: 'anchor', title: 'Walk }{ around' }] }],
    });
    expect(looksLikeTruncatedJson(withBraces)).toBe(false);
  });
});
