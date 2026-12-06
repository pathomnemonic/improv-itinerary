import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ITINERARY_JSON_EXAMPLE, itineraryPromptText, parseItineraryJson } from '../src/parse/itinerary-json';
import { TOUR_STEPS } from '../src/ui/sample-tour';

const read = (p: string): string => readFileSync(p, 'utf8');

// Guards the surfaces a partial upgrade tends to forget. See
// docs/surface-checklist.md for the full list.
describe('surface sync', () => {
  it('the prompt example reads cleanly through the importer', () => {
    const r = parseItineraryJson(ITINERARY_JSON_EXAMPLE);
    expect(r.ok).toBe(true);
  });

  it('every top level key of the prompt example is explained in the prompt and the import docs', () => {
    const top = Object.keys(JSON.parse(ITINERARY_JSON_EXAMPLE));
    const prompt = itineraryPromptText('plan');
    const docs = read('docs/import-format.md');
    for (const key of top) {
      expect(prompt, 'prompt mentions ' + key).toContain(key);
      expect(docs, 'docs mention ' + key).toContain(key);
    }
  });

  it('the tour introduces every tab of the tab bar', () => {
    const titles = TOUR_STEPS.map((s) => s.title);
    for (const tab of ['Itinerary', 'Wallet', 'Explore']) expect(titles).toContain(tab);
  });

  it('the checklist names files that exist', () => {
    const doc = read('docs/surface-checklist.md');
    const files = Array.from(doc.matchAll(/`((?:src|docs)\/[^`]+?\.(?:ts|md))`/g)).map((m) => m[1]);
    expect(files.length).toBeGreaterThan(8);
    for (const f of files) expect(() => read(f), f).not.toThrow();
  });
});
