import { describe, expect, it } from 'vitest';
import { adjustSheetHtml, adjustChooseHtml } from '../src/ui/adjust-day';
import type { Day } from '../src/core/types';

const DAY: Day = { id: 'd1', tripId: 't1', date: '2027-05-15', title: '', note: '' };

describe('G-B2: adjust surface renders inside the sheet host', () => {
  it('adjustSheetHtml wraps content in the sheet host with the overlay contract', () => {
    const inner = adjustChooseHtml(DAY, [], 600, 0);
    const html = adjustSheetHtml(inner);
    expect(html).toContain('class="sheet adjust-sheet"');
    expect(html).toContain('id="adjust-sheet"');
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('sheet__panel');
    expect(html).toContain('sheet__handle');
    expect(html).toContain('sheet__scrim');
    // The inner content is inside the sheet panel
    expect(html).toContain('adjust-panel');
    expect(html).toContain('What happened?');
  });

  it('the sheet host function exists as an export', () => {
    expect(typeof adjustSheetHtml).toBe('function');
  });
});
