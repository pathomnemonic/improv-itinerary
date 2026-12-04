import { describe, expect, it } from 'vitest';
import { ICON_NAMES, icon } from '../src/ui/icons';

describe('icon set', () => {
  it('has the names the chrome needs', () => {
    for (const n of ['today', 'plan', 'kit', 'trip', 'documents', 'essentials', 'eye', 'settings']) {
      expect(ICON_NAMES).toContain(n);
    }
  });

  it.each(ICON_NAMES)('%s renders well formed svg on the shared grid', (name) => {
    const svg = icon(name);
    expect(svg.startsWith('<svg ')).toBe(true);
    expect(svg.endsWith('</svg>')).toBe(true);
    expect(svg).toContain('viewBox="0 0 24 24"');
    expect(svg).toContain('stroke="currentColor"');
    expect(svg).toContain('stroke-width="1.8"');
    expect(svg).toContain('stroke-linecap="round"');
    expect(svg).toContain('stroke-linejoin="round"');
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).toMatch(/<(path|circle)\b/);
    // Tags balance and nothing is hardcoded in color.
    expect(svg).not.toMatch(/#[0-9a-f]{3,6}|rgb\(/i);
    // Every tag is either self closed or closed by name, with quoted attributes.
    const tags = svg.match(/<[^>]+>/g) ?? [];
    const stack: string[] = [];
    for (const t of tags) {
      const name = /^<\/?([a-z]+)/.exec(t)![1];
      if (t.startsWith('</')) expect(stack.pop()).toBe(name);
      else if (!t.endsWith('/>')) stack.push(name);
      expect((t.match(/"/g) ?? []).length % 2).toBe(0);
    }
    expect(stack).toEqual([]);
  });

  it('applies size and class only when asked', () => {
    expect(icon('plan')).not.toContain(' width="');
    expect(icon('plan', { size: 19 })).toContain('width="19" height="19"');
    expect(icon('plan', { className: 'x"><script' })).not.toContain('<script');
  });
});
