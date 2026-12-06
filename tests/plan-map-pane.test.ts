import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/style.css', 'utf8');
const app = readFileSync('src/ui/app.ts', 'utf8');

describe('desktop planner pane', () => {
  it('is hidden by default and only shown from 1100px up', () => {
    expect(app).toContain('id="plan-map-pane" aria-label="Map of the day" hidden');
    expect(app).toContain("matchMedia('(min-width: 1100px)')");
    expect(css).toMatch(/\.plan-map-pane \{ display: none; \}/);
    expect(css).toMatch(/@media \(min-width: 1100px\) \{\s*\.plan-split \{/);
  });
  it('the list stays one column beside the map', () => {
    expect(css).toContain('.plan-split > .plan-days { grid-template-columns: 1fr; }');
  });
  it('the map is torn down with the view', () => {
    expect(app).toMatch(/this\.mounts\.push\(\{\s*destroy: \(\) => \{\s*seq\+\+;\s*handle\?\.destroy\(\);/);
  });
});
