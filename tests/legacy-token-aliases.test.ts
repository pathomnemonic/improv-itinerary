import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Names the stylesheet used without declaring (whole tree audit, Dec 22).
// Each is declared once in :root as an alias of a design token.
const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
const ALIASES: Record<string, string> = {
  '--type-small': 'var(--type-caption)',
  '--line': 'var(--hairline)',
  '--border': 'var(--hairline)',
  '--surface-1': 'var(--surface)',
  '--accent': 'var(--leaf-strong)',
  '--radius': 'var(--radius-control)',
  '--radius-md': 'var(--radius-control)',
  '--radius-lg': 'var(--radius-card)',
};

describe('legacy token names resolve', () => {
  for (const [name, value] of Object.entries(ALIASES)) {
    it(name + ' is declared as ' + value, () => {
      expect(css).toContain('  ' + name + ': ' + value + ';');
    });
  }
});
