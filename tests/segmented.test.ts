import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { segmentedGroupHtml } from '../src/ui/segmented';

describe('shared segmented control', () => {
  it('renders a labelled radiogroup with the chosen option checked', () => {
    const html = segmentedGroupHtml('x', 'Split', 'custom', [['equal', 'Equally'], ['custom', 'By amounts']]);
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('aria-labelledby="x-label"');
    expect(html).toMatch(/data-seg="custom" aria-checked="true" tabindex="0"/);
    expect(html).toMatch(/data-seg="equal" aria-checked="false" tabindex="-1"/);
  });
  it('replaces the Split and Invite as selects', () => {
    const app = readFileSync('src/ui/app.ts', 'utf8') + readFileSync('src/ui/money-view.ts', 'utf8');
    const collab = readFileSync('src/ui/collab-panel.ts', 'utf8');
    expect(app).toContain("segmentedGroupHtml('exp-mode'");
    expect(app).not.toContain('<select id="exp-mode"');
    expect(collab).toContain('data-collab-invite-role');
    expect(collab).not.toContain('<select data-collab-invite-role');
  });
});
