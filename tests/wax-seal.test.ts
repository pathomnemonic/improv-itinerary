import { describe, expect, it } from 'vitest';
import { waxSealHtml } from '../src/ui/wax-seal';

describe('wax seal', () => {
  it('is decoration: hidden from assistive tech, no text', () => {
    const html = waxSealHtml();
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toMatch(/<text|<title/);
  });
});
