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
