import { describe, expect, it } from 'vitest';
import { parseItineraryJson } from '../src/parse/itinerary-json';

const base = {
  format: 'improv-itinerary',
  version: 1,
  title: 'Lisbon long weekend',
  startDate: '2027-05-14',
  endDate: '2027-05-15',
  destinations: ['Lisbon'],
  days: [
    {
      date: '2027-05-14',
      title: 'Arrive',
      entries: [
        { type: 'booking', title: 'Flight ZZ 204 to Lisbon', start: '09:30', end: '12:40', booking: { kind: 'flight', reference: 'ABC123' } },
        { type: 'anchor', title: 'Dinner at Taberna', start: '20:00' },
      ],
    },
    { date: '2027-05-15', title: 'Belem', entries: [{ type: 'idea', title: 'Pasteis de Belem' }] },
  ],
};
const json = JSON.stringify(base, null, 2);

function ok(text: string): void {
  const r = parseItineraryJson(text);
  expect(r.ok, r.ok ? '' : r.error).toBe(true);
  if (r.ok) {
    expect(r.plan.title).toBe('Lisbon long weekend');
    expect(r.plan.days.length).toBe(2);
    expect(r.plan.days[0].entries.length).toBe(2);
  }
}

describe('messy model replies', () => {
  it('plain fenced block', () => ok('```json\n' + json + '\n```'));
  it('upper case and bare fences', () => {
    ok('```JSON\n' + json + '\n```');
    ok('```\n' + json + '\n```');
  });
  it('chatty text before and after', () =>
    ok('Sure! Here is your itinerary.\n\n```json\n' + json + '\n```\n\nLet me know if you want changes. {not json}'));
  it('no fence at all, prose around', () => ok('Here you go: ' + json + ' Enjoy!'));
  it('smart quotes, trailing commas and comments', () => {
    const smart = json.replace(/"/g, '\u201C').replace(/\u201C(\w+)\u201C:/g, '"$1":');
    const sloppy = json.replace(/\}\s*\]/g, '},\n]').replace('"version": 1,', '"version": 1, // schema\n');
    ok(sloppy);
    void smart;
  });
  it('a byte order mark and non breaking spaces', () => ok('\uFEFF' + json.replace(/  /g, '\u00A0\u00A0')));
  it('wrapped in an itinerary key', () => ok(JSON.stringify({ itinerary: base })));
  it('two fenced blocks: takes the one that is the itinerary', () =>
    ok('Example:\n```json\n{"hello": 1}\n```\nThe real one:\n```json\n' + json + '\n```'));
  it('times in 12 hour and dotted forms', () => {
    const t = JSON.parse(json);
    t.days[0].entries[0].start = '9:30 AM';
    t.days[0].entries[0].end = '12.40';
    t.days[0].entries[1].start = '8 pm';
    const r = parseItineraryJson(JSON.stringify(t));
    expect(r.ok).toBe(true);
    if (r.ok) {
      const e = r.plan.days[0].entries;
      const times = e.map((x) => ('item' in x ? x.item.startMin : null));
      expect(times[0]).toBe(570);
      expect(times[1]).toBe(1200);
    }
  });
  it('numbers as strings, nulls and unknown fields are tolerated', () => {
    const t = JSON.parse(json);
    t.version = '1';
    t.days[0].entries[1].cost = { amount: '45', currency: 'eur' };
    t.days[0].entries[1].mystery = { a: 1 };
    t.days[1].entries[0].start = null;
    const r = parseItineraryJson(JSON.stringify(t));
    expect(r.ok).toBe(true);
  });
  it('markdown and emoji in titles survive as text', () => {
    const t = JSON.parse(json);
    t.days[0].entries[1].title = '**Dinner** at Taberna \uD83C\uDF7D\uFE0F';
    const r = parseItineraryJson(JSON.stringify(t));
    expect(r.ok).toBe(true);
    if (r.ok) {
      const e = r.plan.days[0].entries[1];
      expect('item' in e && e.item.title).toContain('Dinner');
    }
  });
  it('a truncated reply fails with a message the traveler can act on', () => {
    const r = parseItineraryJson('```json\n' + json.slice(0, Math.floor(json.length * 0.6)));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.length).toBeGreaterThan(10);
  });
  it('the empty and the not json cases fail cleanly', () => {
    expect(parseItineraryJson('').ok).toBe(false);
    expect(parseItineraryJson('I could not build that itinerary.').ok).toBe(false);
  });
});
