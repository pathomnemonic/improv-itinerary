// The AI path first asks: already have a plan, or starting from scratch.
// Until answered, the brief form and the prompt buttons are hidden in the markup.
import { describe, expect, it } from 'vitest';
import { importHubHtml, intentShows } from '../src/ui/import-hub';

const tag = (html: string, needle: string): string => {
  const i = html.indexOf(needle);
  expect(i).toBeGreaterThan(-1);
  return html.slice(html.lastIndexOf('<', i), html.indexOf('>', i) + 1);
};

describe('import hub intent question', () => {
  const html = importHubHtml();
  it('offers the two choices and hides everything else at first', () => {
    expect(html).toContain('data-intent="convert"');
    expect(html).toContain('data-intent="plan"');
    expect(html).toContain('I already have a plan');
    expect(html).toContain('Start from scratch');
    for (const needle of ['class="import-hub__brief"', 'data-import-prompt="plan"', 'data-import-prompt="convert"', 'class="import-hub__prompts"']) {
      expect(tag(html, needle)).toContain('hidden');
    }
  });
  it('shows convert only for a plan, and the form only for scratch', () => {
    expect(intentShows('convert', 'convert')).toBe(true);
    expect(intentShows('plan', 'convert')).toBe(false);
    expect(intentShows('plan', 'plan')).toBe(true);
    expect(intentShows('convert', 'plan')).toBe(false);
    expect(intentShows('any', 'plan')).toBe(true);
    expect(intentShows('any', 'convert')).toBe(true);
  });
  it('adding to a trip asks nothing and nothing is hidden', () => {
    const add = importHubHtml({ addToTrip: true });
    expect(add).not.toContain('data-intent=');
    expect(tag(add, 'data-import-prompt="convert"')).not.toContain('hidden');
  });
});

// Defect 22 routing gate: the file input stands beside the paste box, not
// buried in a disclosure, and truncated pastes are caught before the
// document reader ever sees them.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const detailsDepthAt = (html: string, needle: string): number => {
  const i = html.indexOf(needle);
  expect(i).toBeGreaterThan(-1);
  const before = html.slice(0, i);
  return (before.match(/<details[\s>]/g) ?? []).length - (before.match(/<\/details>/g) ?? []).length;
};

describe('import hub file input and truncation routing (Defect 22)', () => {
  for (const [mode, html] of [
    ['new trip', importHubHtml()],
    ['add to trip', importHubHtml({ addToTrip: true })],
  ] as const) {
    it(`has exactly one file input and it is not inside a details element (${mode})`, () => {
      expect(html.split('id="doc-import-file"').length - 1).toBe(1);
      expect(detailsDepthAt(html, 'id="doc-import-file"')).toBe(0);
      expect(html).toContain('Open a file');
    });
  }
  it('checks for a cut off paste before routing to the document reader', () => {
    const hub = readFileSync(join(process.cwd(), 'src/ui/import-hub.ts'), 'utf8');
    const handler = hub.slice(hub.indexOf("querySelector('#doc-import-review')"));
    expect(handler.indexOf('looksLikeTruncatedJson(raw)')).toBeGreaterThan(-1);
    expect(handler.indexOf('looksLikeTruncatedJson(raw)')).toBeLessThan(handler.indexOf('deps.onOtherText(raw)'));
    expect(handler).toContain('The text looks like part of an itinerary file, but it was cut off');
  });
  it('both app import screens branch on the truncation check', () => {
    const app = readFileSync(join(process.cwd(), 'src/ui/app.ts'), 'utf8');
    expect(app.split('looksLikeTruncatedJson(text)').length - 1).toBe(2);
  });
});

// Defect 22 remainder: the "Add the rest" box checks for truncation before
// showing its generic message, carries wording that fits the rest box (not
// the review handler's file input wording), and does not send the traveler
// to the file input.
describe('plan-rest-add truncation routing (Defect 22 remainder)', () => {
  it('checks looksLikeTruncatedJson(rest) before parseItineraryJson(rest) and carries the rest box truncation wording', () => {
    const hub = readFileSync(join(process.cwd(), 'src/ui/import-hub.ts'), 'utf8');
    // Slice the handler: from the plan-rest-add listener to the next listener in the file.
    const start = hub.indexOf("data-action=\"plan-rest-add\"]");
    expect(start).toBeGreaterThan(-1);
    const afterStart = hub.indexOf('addEventListener', start);
    // Find the next addEventListener after this handler's body begins.
    const handlerBody = hub.slice(afterStart);
    const nextListener = handlerBody.indexOf('addEventListener', 'addEventListener'.length);
    const handler = handlerBody.slice(0, nextListener);

    // The handler must call looksLikeTruncatedJson(rest) before parseItineraryJson(rest).
    const truncIdx = handler.indexOf('looksLikeTruncatedJson(rest)');
    const parseIdx = handler.indexOf('parseItineraryJson(rest)');
    expect(truncIdx).toBeGreaterThan(-1);
    expect(parseIdx).toBeGreaterThan(-1);
    expect(truncIdx).toBeLessThan(parseIdx);

    // The handler must carry the rest box truncation wording about being cut off.
    expect(handler).toContain('but it was cut off');

    // The handler must NOT direct the traveler to the file input.
    expect(handler).not.toContain('Open a file');
  });
});
