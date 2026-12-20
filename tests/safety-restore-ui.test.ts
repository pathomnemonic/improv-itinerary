import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { safetyRestoreHtml } from '../src/ui/safety-restore';

const info = { json: '{}', createdISO: '2027-05-01T10:00:00Z', trips: 2, records: 9, slot: 'latest' as const };

describe('safety restore offer', () => {
  it('says what happened, what is found, and offers one clear action', () => {
    const html = safetyRestoreHtml(info);
    expect(html).toContain('Your trips are still here');
    expect(html).toContain('2 trips');
    expect(html).toContain('data-safety="restore"');
    expect(html).toContain('data-safety="skip"');
  });
  it('uses the singular for one trip', () => {
    expect(safetyRestoreHtml({ ...info, trips: 1 })).toContain('1 trip.');
  });
  it('is shown only for an empty database, and boot starts the copy and asks for persistent storage', () => {
    const app = readFileSync('src/ui/app.ts', 'utf8');
    expect(app).toMatch(/trips\.length === 0 && !this\.safetyCopyDeclined/);
    const main = readFileSync('src/main.ts', 'utf8');
    expect(main).toContain('startSafetyCopy(repo.rawStore(), window)');
    expect(main).toContain('navigator.storage?.persist?.()');
  });
});
