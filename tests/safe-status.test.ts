import { describe, expect, it } from 'vitest';
import { safeStatusLine, safeStatusHtml } from '../src/ui/safe-status';

const now = '2027-05-15T10:00:00Z';

describe('safe status line', () => {
  it('never claims a sync that has not happened', () => {
    expect(safeStatusLine({ online: true, lastSyncISO: null, nowISO: now })).toBe(
      'Saved on this phone · Works offline',
    );
  });
  it('says how long ago the last sync was', () => {
    expect(safeStatusLine({ online: true, lastSyncISO: '2027-05-15T09:58:00Z', nowISO: now })).toContain('Synced 2 min ago');
    expect(safeStatusLine({ online: true, lastSyncISO: '2027-05-15T07:00:00Z', nowISO: now })).toContain('Synced 3 h ago');
  });
  it('is reassuring, not alarming, when offline', () => {
    const html = safeStatusHtml({ online: false, lastSyncISO: null, nowISO: now });
    expect(html).toContain('Works offline');
    expect(html).toContain('safe-status--offline');
  });
});
