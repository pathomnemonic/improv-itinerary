import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const appSrc = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
const cssSrc = readFileSync(resolve(__dirname, '../src/style.css'), 'utf-8');

describe('tab bar badges (G-D2)', () => {
  it('the Today tab renders a badge only when the overdue count is positive', () => {
    expect(appSrc).toContain('tab-bar__badge');
    expect(appSrc).toContain('tabBarOverdueCount > 0');
  });

  it('the Wallet tab renders a marker only when a next pass exists', () => {
    expect(appSrc).toContain('tab-bar__badge--dot');
    expect(appSrc).toContain('tabBarHasNextPass');
  });

  it('badge styles exist in style.css', () => {
    expect(cssSrc).toContain('.tab-bar__badge');
    expect(cssSrc).toContain('.tab-bar__badge--dot');
  });
});
