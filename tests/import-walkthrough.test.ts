import { describe, expect, it } from 'vitest';
import { importHubHtml } from '../src/ui/import-hub';

describe('import walkthrough markup', () => {
  it('new trips have three steps and start on the goal question', () => {
    const html = importHubHtml();
    expect(html).toContain('data-first-step="1"');
    expect(html.match(/data-step-dot="/g)).toHaveLength(3);
    expect(html).toMatch(/data-step="1">/);
    expect(html).toMatch(/data-step="2" hidden/);
    expect(html).toMatch(/data-step="3" hidden/);
  });
  it('add to trip skips the goal step', () => {
    const html = importHubHtml({ addToTrip: true });
    expect(html).toContain('data-first-step="2"');
    expect(html.match(/data-step-dot="/g)).toHaveLength(2);
    expect(html).not.toContain('data-step="1"');
  });
  it('keeps the paste box and review button in the last step', () => {
    const html = importHubHtml();
    const last = html.slice(html.indexOf('data-step="3"'));
    expect(last).toContain('id="doc-import-text"');
    expect(last).toContain('id="doc-import-review"');
  });
});
