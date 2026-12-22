// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { glanceCardFor } from '../src/core/glance-card';
import { glanceCardHtml } from '../src/ui/glance-card';

describe('glance card markup', () => {
  it('draws the count, words and an accessible label', () => {
    const card = glanceCardFor(null, { nowMin: 0 });
    document.body.innerHTML = glanceCardHtml(card);
    expect(document.querySelector('.gcard--idle')).not.toBeNull();
    expect(document.querySelector('.gcard')?.getAttribute('aria-label')).toBe('No trip today');
  });
  it('escapes titles', () => {
    const html = glanceCardHtml({ tone: 'next', kicker: '<b>x</b>', headline: '<i>y</i>', count: { value: 5, unit: 'min', verb: 'to go' }, detail: '', progress: 0.5, oneLine: 'a' });
    expect(html).not.toContain('<b>x');
    expect(html).toContain('5 min to go');
  });
});
