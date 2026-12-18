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

// ======================================================================
// Defect 21 gates
// ======================================================================

describe('Defect 21: prompt and parser agree, and dropped fields warn', () => {
  // Helper: a minimal valid trip wrapper for test documents.
  const wrap = (extra: Record<string, unknown>) =>
    JSON.stringify({
      trip: { startDate: '2027-06-01', endDate: '2027-06-01' },
      days: [{ date: '2027-06-01', items: [] }],
      ...extra,
    });

  const wrapWithItem = (item: Record<string, unknown>) =>
    JSON.stringify({
      trip: { startDate: '2027-06-01', endDate: '2027-06-01' },
      days: [{ date: '2027-06-01', items: [item] }],
    });

  const wrapIdea = (idea: Record<string, unknown>) =>
    wrap({ ideas: [idea] });

  // ---------- Gate 1: round trip ----------
  describe('Gate 1: the prompt example round trips with no warnings', () => {
    const result = parseItineraryJson(ITINERARY_JSON_EXAMPLE);

    it('parses ok with no warnings', () => {
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.plan.warnings).toEqual([]);
    });

    it('every idea item with daypart, weather or energy keeps its value', () => {
      if (!result.ok) throw new Error('parse failed');
      // Sunset idea in day 1: daypart evening, weather dry, energy low
      const dayEntries = result.plan.days[0].entries;
      const sunset = dayEntries.find((e) => 'item' in e && e.item.title.startsWith('Sunset'));
      expect(sunset).toBeDefined();
      if (sunset && 'item' in sunset) {
        expect(sunset.item.daypart).toBe('evening');
        expect(sunset.item.weather).toBe('dry');
        expect(sunset.item.energy).toBe('low');
      }
      // Museu idea in day 1: weather rain, energy low
      const museu = dayEntries.find((e) => 'item' in e && e.item.title.startsWith('Museu'));
      expect(museu).toBeDefined();
      if (museu && 'item' in museu) {
        expect(museu.item.weather).toBe('rain');
        expect(museu.item.energy).toBe('low');
      }
      // Cooking class bench idea: daypart afternoon, weather any, energy low
      const cooking = result.plan.ideas.find((item) => item.title.startsWith('Cooking'));
      expect(cooking).toBeDefined();
      if (cooking) {
        expect(cooking.daypart).toBe('afternoon');
        expect(cooking.weather).toBe('any');
        expect(cooking.energy).toBe('low');
      }
    });

    it('every contact in the example appears with its fields intact', () => {
      if (!result.ok) throw new Error('parse failed');
      expect(result.plan.contacts).toHaveLength(1);
      expect(result.plan.contacts[0]).toEqual({
        name: 'Sample Contact',
        relationship: 'Sibling',
        phone: '+351 210 000 000',
        email: '',
      });
    });

    it('the parsed item count matches the source item count', () => {
      if (!result.ok) throw new Error('parse failed');
      // Day 1 items in the example: Flight, Check in, Airport transfer, Sintra (dropped), Sunset, Museu, Choice (2 options)
      // = 6 entries (4 items + 1 item (Sunset) + 1 item (Museu) counted as entries, plus 1 choice)
      // Actually: 5 items + 1 choice = 6 entries
      const dayEntries = result.plan.days[0].entries;
      // 5 plain items (Flight, Check in, Airport, Sintra, Sunset, Museu) + 1 choice = 7 entries
      expect(dayEntries).toHaveLength(7);
      // 1 bench idea
      expect(result.plan.ideas).toHaveLength(1);
    });
  });

  // ---------- Gate 2: misplaced daypart ----------
  describe('Gate 2: misplaced daypart is recovered with a warning', () => {
    const r = parseItineraryJson(
      wrapIdea({
        title: 'Evening stroll',
        daypart: 'evening',
        idea: { weather: 'dry', energy: 'low' },
      }),
    );

    it('parses ok', () => {
      expect(r.ok).toBe(true);
    });

    it('keeps the daypart value', () => {
      if (!r.ok) return;
      const idea = r.plan.ideas[0];
      expect(idea.daypart).toBe('evening');
    });

    it('warns about the placement', () => {
      if (!r.ok) return;
      const w = r.plan.warnings.find((w) => w.includes('daypart') && w.includes('inside "idea"'));
      expect(w).toBeDefined();
    });
  });

  // ---------- Gate 3: misplaced weather, energy and bestOn ----------
  describe('Gate 3: misplaced weather, energy and bestOn are recovered with warnings', () => {
    it('recovers misplaced weather', () => {
      const r = parseItineraryJson(
        wrapIdea({
          title: 'Rainy museum',
          weather: 'rain',
          idea: { energy: 'low' },
        }),
      );
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.plan.ideas[0].weather).toBe('rain');
      expect(r.plan.warnings.some((w) => w.includes('"weather"') && w.includes('inside "idea"'))).toBe(true);
    });

    it('recovers misplaced energy', () => {
      const r = parseItineraryJson(
        wrapIdea({
          title: 'Lazy afternoon',
          energy: 'high',
          idea: { weather: 'any' },
        }),
      );
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.plan.ideas[0].energy).toBe('high');
      expect(r.plan.warnings.some((w) => w.includes('"energy"') && w.includes('inside "idea"'))).toBe(true);
    });

    it('recovers misplaced bestOn', () => {
      const r = parseItineraryJson(
        wrapIdea({
          title: 'Weekend market',
          bestOn: 'Saturdays only',
          idea: { weather: 'dry', energy: 'low' },
        }),
      );
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.plan.ideas[0].bestOn).toBe('Saturdays only');
      expect(r.plan.warnings.some((w) => w.includes('"bestOn"') && w.includes('inside "idea"'))).toBe(true);
    });
  });

  // ---------- Gate 4: unlisted enum values ----------
  describe('Gate 4: unlisted enum values warn and leave the field empty', () => {
    it('rejects unlisted energy', () => {
      const r = parseItineraryJson(
        wrapIdea({
          title: 'Test idea',
          idea: { energy: 'medium', weather: 'dry' },
        }),
      );
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.plan.ideas[0].energy).toBeNull();
      const w = r.plan.warnings.find((w) => w.includes('"energy"') && w.includes('"medium"'));
      expect(w).toBeDefined();
      expect(w).toContain('low');
      expect(w).toContain('high');
      expect(w).toContain('any');
    });

    it('rejects unlisted weather', () => {
      const r = parseItineraryJson(
        wrapIdea({
          title: 'Test idea',
          idea: { weather: 'cloudy', energy: 'low' },
        }),
      );
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.plan.ideas[0].weather).toBeNull();
      const w = r.plan.warnings.find((w) => w.includes('"weather"') && w.includes('"cloudy"'));
      expect(w).toBeDefined();
      expect(w).toContain('rain');
      expect(w).toContain('dry');
      expect(w).toContain('any');
    });

    it('rejects unlisted daypart', () => {
      const r = parseItineraryJson(
        wrapIdea({
          title: 'Test idea',
          idea: { daypart: 'night', weather: 'any', energy: 'low' },
        }),
      );
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.plan.ideas[0].daypart).toBeNull();
      const w = r.plan.warnings.find((w) => w.includes('"daypart"') && w.includes('"night"'));
      expect(w).toBeDefined();
      expect(w).toContain('morning');
      expect(w).toContain('afternoon');
      expect(w).toContain('evening');
    });

    it('rejects unlisted flex', () => {
      const r = parseItineraryJson(
        wrapWithItem({
          title: 'Flexible thing',
          flex: 'maybe',
        }),
      );
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const item = r.plan.days[0].entries[0];
      expect('item' in item && item.item.timeFlex).toBeNull();
      const w = r.plan.warnings.find((w) => w.includes('"flex"') && w.includes('"maybe"'));
      expect(w).toBeDefined();
      expect(w).toContain('fixed');
      expect(w).toContain('movable');
      expect(w).toContain('loose');
    });

    it('rejects unlisted matters', () => {
      const r = parseItineraryJson(
        wrapWithItem({
          title: 'Critical thing',
          matters: 'critical',
        }),
      );
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const item = r.plan.days[0].entries[0];
      expect('item' in item && item.item.importance).toBeNull();
      const w = r.plan.warnings.find((w) => w.includes('"matters"') && w.includes('"critical"'));
      expect(w).toBeDefined();
      expect(w).toContain('must');
      expect(w).toContain('want');
      expect(w).toContain('nice');
    });
  });

  // ---------- Gate 5: accepted enum values round trip ----------
  describe('Gate 5: every accepted enum value survives the parse', () => {
    it('all daypart values survive', () => {
      for (const val of ['morning', 'afternoon', 'evening']) {
        const r = parseItineraryJson(wrapIdea({ title: 'Test', idea: { daypart: val, weather: 'any', energy: 'low' } }));
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.plan.ideas[0].daypart).toBe(val);
      }
    });

    it('all weather values survive', () => {
      for (const val of ['rain', 'dry', 'any']) {
        const r = parseItineraryJson(wrapIdea({ title: 'Test', idea: { weather: val, energy: 'low' } }));
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.plan.ideas[0].weather).toBe(val);
      }
    });

    it('all energy values survive', () => {
      for (const val of ['low', 'high', 'any']) {
        const r = parseItineraryJson(wrapIdea({ title: 'Test', idea: { energy: val, weather: 'any' } }));
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.plan.ideas[0].energy).toBe(val);
      }
    });

    it('all timeFlex values survive', () => {
      for (const val of ['fixed', 'movable', 'loose']) {
        const r = parseItineraryJson(wrapWithItem({ title: 'Test', flex: val }));
        expect(r.ok).toBe(true);
        if (r.ok) {
          const item = r.plan.days[0].entries[0];
          expect('item' in item && item.item.timeFlex).toBe(val);
        }
      }
    });

    it('all importance values survive', () => {
      for (const val of ['must', 'want', 'nice']) {
        const r = parseItineraryJson(wrapWithItem({ title: 'Test', matters: val }));
        expect(r.ok).toBe(true);
        if (r.ok) {
          const item = r.plan.days[0].entries[0];
          expect('item' in item && item.item.importance).toBe(val);
        }
      }
    });
  });

  // ---------- Gate 6: contact without a phone ----------
  describe('Gate 6: a contact without a phone is skipped with a named warning', () => {
    const r = parseItineraryJson(
      wrap({
        contacts: [
          { name: 'Alice Nomura', email: 'alice@example.com' },
          { name: 'Bob Ferreira', phone: '+351 210 111 111' },
        ],
      }),
    );

    it('keeps exactly one contact', () => {
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.plan.contacts).toHaveLength(1);
      expect(r.plan.contacts[0].name).toBe('Bob Ferreira');
    });

    it('warns with the dropped contact name and what to do', () => {
      if (!r.ok) return;
      const w = r.plan.warnings.find((w) => w.includes('Alice Nomura'));
      expect(w).toBeDefined();
      expect(w).toContain('phone number');
      expect(w).toContain('import again');
    });
  });

  // ---------- Gate 7: contact kept whole ----------
  describe('Gate 7: a contact with all four fields is kept whole', () => {
    const r = parseItineraryJson(
      wrap({
        contacts: [
          { name: 'Carlos Dias', phone: '+351 210 222 222', email: 'carlos@example.com', relationship: 'Friend' },
        ],
      }),
    );

    it('keeps all four fields', () => {
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.plan.contacts).toHaveLength(1);
      expect(r.plan.contacts[0]).toEqual({
        name: 'Carlos Dias',
        phone: '+351 210 222 222',
        email: 'carlos@example.com',
        relationship: 'Friend',
      });
    });
  });

  // ---------- Gate 8: booking kind ----------
  describe('Gate 8: a remapped booking kind warns, an exact kind does not', () => {
    it('warns for a remapped kind', () => {
      const r = parseItineraryJson(
        wrapWithItem({
          type: 'booking',
          title: 'Sample Car Rental',
          booking: { kind: 'rental-car', provider: 'Sample Cars' },
        }),
      );
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const item = r.plan.days[0].entries[0];
      expect('item' in item && item.item.booking?.subtype).toBe('transport');
      const w = r.plan.warnings.find((w) => w.includes('rental-car'));
      expect(w).toBeDefined();
      expect(w).toContain('transport');
    });

    it('does not warn for an exact kind', () => {
      const r = parseItineraryJson(
        wrapWithItem({
          type: 'booking',
          title: 'Sample Flight',
          booking: { kind: 'flight', provider: 'Sample Air' },
        }),
      );
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const bookingWarnings = r.plan.warnings.filter((w) => w.includes('booking kind'));
      expect(bookingWarnings).toHaveLength(0);
    });
  });
});

// ======================================================================
// Defect 33 gates
// ======================================================================

// ---------- Item 4c: new prompt pins ----------
describe('Defect 33 prompt pins', () => {
  it('plan prompt contains all new rule names', () => {
    const p = itineraryPromptText('plan');
    expect(p).toContain('DELIVERY.');
    expect(p).toContain('TIMES.');
    expect(p).toContain('FLEX AND MATTERS.');
    expect(p).toContain('IDEA FIELD PLACEMENT.');
    expect(p).toContain('ENUM VALUES.');
    expect(p).toContain('CONTACTS.');
    expect(p).toContain('BEFORE YOU REPLY, run this check');
  });

  it('convert prompt contains all new rule names', () => {
    const p = itineraryPromptText('convert');
    expect(p).toContain('DELIVERY.');
    expect(p).toContain('TIMES.');
    expect(p).toContain('FLEX AND MATTERS.');
    expect(p).toContain('IDEA FIELD PLACEMENT.');
    expect(p).toContain('ENUM VALUES.');
    expect(p).toContain('CONTACTS.');
    expect(p).toContain('BEFORE YOU REPLY, run this check');
  });

  it('plan prompt contains self check defining phrases for items 1, 4 and 10', () => {
    const p = itineraryPromptText('plan');
    // Self check item 1: fixed item start
    expect(p).toContain('Every item with "flex": "fixed" has a "start"');
    // Self check item 4: enum lists including choice scope
    expect(p).toContain('Every choice "scope" is one of: "day", "evening", "block"');
    // Self check item 10: file containing only the JSON object
    expect(p).toContain('the file contains only the JSON object');
  });

  it('convert mode: CONVERT_RULES sit between THE REPLY and TIMES', () => {
    const p = itineraryPromptText('convert');
    const idxReply = p.indexOf('THE REPLY.');
    const idxSources = p.indexOf('SOURCES.');
    const idxTimes = p.indexOf('TIMES.');
    expect(idxSources).toBeGreaterThan(idxReply);
    expect(idxSources).toBeLessThan(idxTimes);
  });
});

// ---------- Item 4d: completeness gates ----------
describe('Defect 33 completeness warnings', () => {
  // Helper
  const wrap = (extra: Record<string, unknown>) =>
    JSON.stringify({
      trip: { startDate: '2027-06-01', endDate: '2027-06-03' },
      days: [{ date: '2027-06-01', items: [] }],
      ...extra,
    });

  // Gate A: a file where every item lacks flex/matters, every idea has empty suggest, one booking has no start
  describe('Gate A: all three completeness warnings fire with correct counts', () => {
    const gateA = JSON.stringify({
      trip: { startDate: '2027-06-01', endDate: '2027-06-03' },
      days: [
        {
          date: '2027-06-01',
          items: [
            { title: 'Walk around', type: 'anchor' },
            { title: 'Museum visit', type: 'anchor' },
            { title: 'Hotel stay', type: 'booking', booking: { kind: 'hotel', provider: 'Sample Hotel' } },
          ],
        },
      ],
      ideas: [
        { title: 'Rainy park', idea: { weather: 'rain', energy: 'low' } },
        { title: 'Evening stroll', idea: { weather: 'dry', energy: 'low' } },
      ],
    });

    it('produces all three warnings with correct counts', () => {
      const r = parseItineraryJson(gateA);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      // flexMattersMissing: Walk (no flex, no matters), Museum (no flex, no matters), Hotel (no flex, no matters),
      // Rainy park (no flex, no matters), Evening stroll (no flex, no matters) = 5
      const fmWarning = r.plan.warnings.find((w) => w.includes('items have no flex or matters set'));
      expect(fmWarning).toBe('5 items have no flex or matters set. The app needs these to work out what to skip first if the day runs late. You can ask your AI to add flex and matters to every item, or set them yourself on each item.');

      // suggestMissing: Rainy park (empty suggest), Evening stroll (empty suggest) = 2
      const sugWarning = r.plan.warnings.find((w) => w.includes('bench ideas have no suggested days'));
      expect(sugWarning).toBe('2 bench ideas have no suggested days. The app needs a suggest list to know which days to offer each idea. You can ask your AI to add a suggest list to each idea.');

      // fixedNoStart: Hotel (type booking, startMin null, timeFlex null; booking counts as fixed by scan rule) = 1
      const fixedWarning = r.plan.warnings.find((w) => w.includes('fixed items have no start time'));
      expect(fixedWarning).toBe('1 fixed items have no start time. A fixed item (a booking, a ticketed entry, a timed reservation) needs a time so the app can place it on the day. You can ask your AI to add a time to each one.');
    });
  });

  // Gate B: a complete file produces none of the three; use the prompt example directly
  describe('Gate B: the prompt example produces no completeness warnings', () => {
    it('the new example has zero completeness warnings', () => {
      const r = parseItineraryJson(ITINERARY_JSON_EXAMPLE);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.plan.warnings).toEqual([]);
      // Specifically verify none of the three completeness messages appear
      expect(r.plan.warnings.some((w) => w.includes('items have no flex or matters set'))).toBe(false);
      expect(r.plan.warnings.some((w) => w.includes('bench ideas have no suggested days'))).toBe(false);
      expect(r.plan.warnings.some((w) => w.includes('fixed items have no start time'))).toBe(false);
    });
  });

  // Gate C: mixed file with partial counts, and a file missing only one class
  describe('Gate C: mixed file and single class warnings', () => {
    it('mixed file produces three warnings with correct partial counts', () => {
      const mixed = JSON.stringify({
        trip: { startDate: '2027-06-01', endDate: '2027-06-03' },
        days: [
          {
            date: '2027-06-01',
            items: [
              // Complete item: has flex and matters and start
              { title: 'Morning walk', type: 'anchor', start: '09:00', flex: 'movable', matters: 'want' },
              // Missing flex/matters
              { title: 'Lunch spot', type: 'anchor' },
              // A choice with one complete option and one missing flex/matters
              { type: 'choice', label: 'Dinner', scope: 'evening', options: [
                { title: 'Restaurant A', start: '19:00', flex: 'fixed', matters: 'want' },
                { title: 'Restaurant B', start: '19:30' },
              ] },
              // An in-day idea missing suggest
              { title: 'Quick detour', type: 'idea', flex: 'loose', matters: 'nice', idea: { weather: 'any', energy: 'low' } },
              // A booking with no start (fixed by default)
              { title: 'Train to city', type: 'booking', flex: 'fixed', matters: 'must', booking: { kind: 'transport', provider: 'Rail Co' } },
            ],
          },
        ],
        ideas: [
          // Complete bench idea
          { title: 'Museum tour', flex: 'loose', matters: 'nice', idea: { weather: 'rain', energy: 'low' }, suggest: [{ day: '2027-06-01', rank: 1 }] },
          // Bench idea missing suggest
          { title: 'Garden visit', flex: 'loose', matters: 'nice', idea: { weather: 'dry', energy: 'low' } },
        ],
      });

      const r = parseItineraryJson(mixed);
      expect(r.ok).toBe(true);
      if (!r.ok) return;

      // flexMattersMissing: Lunch spot (1) + Restaurant B (1) = 2
      const fmWarning = r.plan.warnings.find((w) => w.includes('items have no flex or matters set'));
      expect(fmWarning).toBe('2 items have no flex or matters set. The app needs these to work out what to skip first if the day runs late. You can ask your AI to add flex and matters to every item, or set them yourself on each item.');

      // suggestMissing: Quick detour (in-day idea, empty suggest, 1) + Garden visit (bench, empty suggest, 1) = 2
      const sugWarning = r.plan.warnings.find((w) => w.includes('bench ideas have no suggested days'));
      expect(sugWarning).toBe('2 bench ideas have no suggested days. The app needs a suggest list to know which days to offer each idea. You can ask your AI to add a suggest list to each idea.');

      // fixedNoStart: Train to city (booking, no start, timeFlex fixed) = 1
      const fixedWarning = r.plan.warnings.find((w) => w.includes('fixed items have no start time'));
      expect(fixedWarning).toBe('1 fixed items have no start time. A fixed item (a booking, a ticketed entry, a timed reservation) needs a time so the app can place it on the day. You can ask your AI to add a time to each one.');
    });

    it('a file missing only flex/matters produces only that warning', () => {
      const onlyFM = JSON.stringify({
        trip: { startDate: '2027-06-01', endDate: '2027-06-01' },
        days: [
          {
            date: '2027-06-01',
            items: [
              { title: 'Walk', type: 'anchor', start: '10:00' },
            ],
          },
        ],
      });
      const r = parseItineraryJson(onlyFM);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.plan.warnings.some((w) => w.includes('items have no flex or matters set'))).toBe(true);
      expect(r.plan.warnings.some((w) => w.includes('bench ideas have no suggested days'))).toBe(false);
      expect(r.plan.warnings.some((w) => w.includes('fixed items have no start time'))).toBe(false);
    });

    it('a file missing only suggest produces only that warning', () => {
      const onlySuggest = JSON.stringify({
        trip: { startDate: '2027-06-01', endDate: '2027-06-01' },
        days: [
          {
            date: '2027-06-01',
            items: [
              { title: 'Walk', type: 'anchor', start: '10:00', flex: 'movable', matters: 'want' },
            ],
          },
        ],
        ideas: [
          { title: 'Side trip', flex: 'loose', matters: 'nice', idea: { weather: 'any', energy: 'low' } },
        ],
      });
      const r = parseItineraryJson(onlySuggest);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.plan.warnings.some((w) => w.includes('items have no flex or matters set'))).toBe(false);
      expect(r.plan.warnings.some((w) => w.includes('bench ideas have no suggested days'))).toBe(true);
      expect(r.plan.warnings.some((w) => w.includes('fixed items have no start time'))).toBe(false);
    });

    it('a file missing only fixed start produces only that warning', () => {
      const onlyFixed = JSON.stringify({
        trip: { startDate: '2027-06-01', endDate: '2027-06-01' },
        days: [
          {
            date: '2027-06-01',
            items: [
              { title: 'Hotel check in', type: 'booking', flex: 'fixed', matters: 'must', booking: { kind: 'hotel', provider: 'Inn' } },
            ],
          },
        ],
      });
      const r = parseItineraryJson(onlyFixed);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.plan.warnings.some((w) => w.includes('items have no flex or matters set'))).toBe(false);
      expect(r.plan.warnings.some((w) => w.includes('bench ideas have no suggested days'))).toBe(false);
      expect(r.plan.warnings.some((w) => w.includes('fixed items have no start time'))).toBe(true);
    });
  });
});
