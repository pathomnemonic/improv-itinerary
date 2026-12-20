import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { BACKUP_STRINGS, dataSectionHtml } from '../src/ui/data-settings';

describe('documents backup in Settings', () => {
  const html = dataSectionHtml({ canDeleteServerData: false });
  it('offers a passphrase field, save and restore, with the honest warning', () => {
    expect(html).toContain('data-vbackup="pass"');
    expect(html).toContain('data-vbackup="save"');
    expect(html).toContain('data-vbackup="restore"');
    expect(html).toContain('cannot be recovered if you forget it');
  });
  it('keeps the password manager from offering other apps credentials', () => {
    expect(html).toContain('autocomplete="new-password"');
  });
  it('no longer tells the traveler documents cannot be backed up', () => {
    expect(BACKUP_STRINGS.intro).not.toContain('not in the file');
  });
  it('is wired to the real vault in the app', () => {
    const app = readFileSync('src/ui/app.ts', 'utf8');
    expect(app).toContain('createVaultBackup(this.vault');
    expect(app).toContain('restoreVaultBackup(this.vault');
  });
  it('states both results in plain words', () => {
    expect(BACKUP_STRINGS.docsSaved(2)).toContain('2 documents');
    expect(BACKUP_STRINGS.docsRestored(0, 3, 0)).toContain('already here');
  });
});
