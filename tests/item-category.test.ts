import { describe, expect, it } from 'vitest';
import { categoryOf, normalizeCategory, ITEM_CATEGORIES } from '../src/core/item-category';
import { parseItineraryJson, itineraryPromptText } from '../src/parse/itinerary-json';
import { readFileSync } from 'node:fs';

const it0 = (o: object): any => ({ kind: 'anchor', title: 'x', booking: null, ...o });

describe('item category', () => {
  it('an explicit label wins', () => {
    expect(categoryOf(it0({ category: 'food', title: 'Metro to the museum' }))).toBe('food');
  });
  it('is derived from booking subtype and words when unlabelled', () => {
    expect(categoryOf(it0({ kind: 'booking', booking: { subtype: 'flight' } }))).toBe('transit');
    expect(categoryOf(it0({ kind: 'booking', booking: { subtype: 'hotel' } }))).toBe('stay');
    expect(categoryOf(it0({ title: 'Dinner at a ramen counter' }))).toBe('food');
    expect(categoryOf(it0({ title: 'Metro to the old town' }))).toBe('transit');
    expect(categoryOf(it0({ title: 'Senso-ji temple' }))).toBe('sight');
    expect(categoryOf(it0({ title: 'Mystery' }))).toBe('other');
  });
  it('reads AI synonyms and ignores nonsense', () => {
    expect(normalizeCategory('Restaurant')).toBe('food');
    expect(normalizeCategory('Transport')).toBe('transit');
    expect(normalizeCategory('Sightseeing')).toBe('sight');
    expect(normalizeCategory('banana')).toBeNull();
    expect(normalizeCategory(3)).toBeNull();
  });
  it('the import carries the label through and the prompt asks for it', () => {
    const json = JSON.stringify({ format: 'improv-itinerary', title: 'T', startDate: '2027-01-02', endDate: '2027-01-02', days: [{ date: '2027-01-02', entries: [{ type: 'anchor', title: 'Lunch', start: '12:00', category: 'food' }] }] });
    const r = parseItineraryJson(json);
    expect(r.ok).toBe(true);
    if (r.ok) expect((r.plan.days[0].entries[0] as any).item.category).toBe('food');
    expect(itineraryPromptText('convert')).toContain('"category"');
  });
  it('every category has a colour token and a stripe rule', () => {
    const css = readFileSync('src/style.css', 'utf8');
    for (const c of ITEM_CATEGORIES) {
      expect(css).toContain('--cat-' + c + ':');
      expect(css).toContain('li.plan-row[data-cat="' + c + '"]');
    }
  });
});
