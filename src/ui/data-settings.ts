// Settings: "Your data". Two deliberate, two step erasures, in the app's
// own voice: erase everything on this device, and (when signed in and the
// build supports it) delete what this app keeps in the account. Neither
// can be undone, so each asks once more in plain words before acting.

import { attachHoldConfirm } from './hold-confirm';
import type { AccountDeletionOutcome } from '../services/auth';
import { browserWipeEnv, wipeDevice, type WipeEnv } from '../services/wipe-device';

export interface DataSettingsDeps {
  /** True when a signed in account can delete its server data. */
  canDeleteServerData: boolean;
  deleteServerData: () => Promise<AccountDeletionOutcome | void>;
  /** Backup and restore (services/backup.ts). Absent in tests that do not need them. */
  backup?: {
    create: () => Promise<{ json: string; filename: string; counts: { trips: number; records: number } }>;
    restore: (text: string) => Promise<{ ok: true; added: number; kept: number; trips: number } | { ok: false; reason: string }>;
    /** Hand the file to the person: a download on the web, the share sheet on a phone. */
    save: (filename: string, json: string) => Promise<void>;
  };
  /** Documents vault backup (services/vault-backup.ts): its own file, locked with a passphrase. */
  vaultBackup?: {
    create: (passphrase: string) => Promise<{ ok: true; json: string; filename: string; documents: number } | { ok: false; reason: string }>;
    restore: (text: string, passphrase: string) => Promise<{ ok: true; added: number; kept: number; skipped: number } | { ok: false; reason: string }>;
    save: (filename: string, json: string) => Promise<void>;
  };
  /** Injected for tests; the real environment by default. */
  env?: () => WipeEnv;
  /** After a wipe the app restarts from a clean slate. */
  restart?: () => void;
}

export const DATA_STRINGS = {
  heading: 'Your data',
  intro:
    'Your plans live on this device unless sync is on. Erase them any time.',
  eraseDevice: 'Erase everything on this device',
  eraseDeviceWarn:
    'This erases every trip, document, setting and saved file on this device. It cannot be undone. If sync is on, your account copy is not touched.',
  eraseServer: 'Delete my account',
  eraseServerWarn:
    'This deletes the trips and data this app keeps in your account, and removes you from trips shared with you. A trip you own with companions on it passes to one of them; a trip with no one else on it is deleted. If no other app of ours uses your sign in, the sign in is deleted too, and so is its link to this app if you used Sign in with Apple. If another app still uses it, the sign in stays for that app and only this app\'s data goes. It cannot be undone.',
  confirm: 'Yes, delete',
  cancel: 'Keep my data',
  done: 'Done. Everything on this device is erased.',
  serverDone: 'Your account and everything this app kept for it are deleted.',
  serverDoneShared: 'Your data in this app is deleted. Your sign in stays because another of our apps uses it.',
  serverDoneApple: 'Your data in this app is deleted. Your sign in was kept because its Apple link could not be removed from here. Try again on the iPhone you signed in with.',
  failed: 'That did not complete. Nothing more was changed. Try again.',
};

export const BACKUP_STRINGS = {
  heading: 'Back up your trips',
  intro:
    'Save your trips, expenses, packing and notes to one file you keep yourself. If your phone is lost or broken, restore it on a new one. Documents in the vault go in their own file below, locked with a passphrase.',
  save: 'Save a backup file',
  restore: 'Restore from a backup file',
  saved: (trips: number, records: number): string =>
    'Saved ' + records + (records === 1 ? ' record' : ' records') + ' from ' + trips + (trips === 1 ? ' trip' : ' trips') + '. Keep the file somewhere safe, like your email or a drive.',
  restored: (added: number, kept: number): string =>
    added === 0
      ? 'Nothing new to restore. Everything in that file is already here.'
      : 'Restored ' + added + (added === 1 ? ' record' : ' records') + (kept > 0 ? '. ' + kept + ' already here were left as they are.' : '.'),
  failed: 'That did not complete. Nothing was changed. Try again.',
  docsHeading: 'Back up your documents',
  docsIntro: 'Passports, tickets and anything else in the vault, in one file locked with a passphrase you choose. Nobody can open it without the passphrase, and it cannot be recovered if you forget it.',
  docsLabel: 'Passphrase (8 or more characters)',
  docsSave: 'Save documents file',
  docsRestore: 'Restore documents',
  docsSaved: (n: number): string => 'Saved ' + n + (n === 1 ? ' document' : ' documents') + '. Keep the file and the passphrase in different places.',
  docsRestored: (added: number, kept: number, skipped: number): string =>
    added === 0 && skipped === 0
      ? 'Nothing new to restore. Those documents are already here.'
      : 'Restored ' + added + (added === 1 ? ' document' : ' documents') + (kept > 0 ? '. ' + kept + ' already here were left as they are' : '') + (skipped > 0 ? '. ' + skipped + ' could not be restored' : '') + '.',
};

const S = DATA_STRINGS;

export function dataSectionHtml(deps: Pick<DataSettingsDeps, 'canDeleteServerData'>): string {
  const B = BACKUP_STRINGS;
  return (
    '<h2>' + B.heading + '</h2><p class="muted">' + B.intro + '</p>' +
    '<p class="backup-row"><button type="button" class="btn-secondary" data-backup="save">' + B.save + '</button> ' +
    '<button type="button" class="btn-secondary" data-backup="restore">' + B.restore + '</button>' +
    '<button type="button" class="btn-secondary" data-backup="nearby" hidden>Send to a nearby device</button>' +
    '<input type="file" accept="application/json,.json" data-backup="file" hidden></p>' +
    '<p class="backup-status muted" role="status"></p>' +
    '<h2>' + B.docsHeading + '</h2><p class="muted">' + B.docsIntro + '</p>' +
    '<p class="backup-row"><label class="backup-pass">' + B.docsLabel +
    '<input type="password" data-vbackup="pass" autocomplete="new-password" autocapitalize="off" spellcheck="false"></label></p>' +
    '<p class="backup-row"><button type="button" class="btn-secondary" data-vbackup="save">' + B.docsSave + '</button> ' +
    '<button type="button" class="btn-secondary" data-vbackup="restore">' + B.docsRestore + '</button>' +
    '<input type="file" accept="application/json,.json" data-vbackup="file" hidden></p>' +
    '<p class="vbackup-status muted" role="status"></p>' +
    '<h2>' + S.heading + '</h2><p class="muted">' + S.intro + '</p>' +
    '<div class="data-erase" data-erase="device"><button type="button" class="btn-secondary data-erase__start">' + S.eraseDevice + '</button></div>' +
    (deps.canDeleteServerData
      ? '<div class="data-erase" data-erase="server"><button type="button" class="btn-secondary data-erase__start">' + S.eraseServer + '</button></div>'
      : '') +
    '<p class="data-erase__status muted" role="status"></p>'
  );
}

export function wireDataSettings(root: ParentNode, deps: DataSettingsDeps): void {
  const bstatus = root.querySelector('.backup-status') as HTMLElement | null;
  const bsay = (t: string): void => {
    if (bstatus) bstatus.textContent = t;
  };
  const backup = deps.backup;
  const saveBtn = root.querySelector('[data-backup="save"]') as HTMLButtonElement | null;
  const restoreBtn = root.querySelector('[data-backup="restore"]') as HTMLButtonElement | null;
  const fileInput = root.querySelector('[data-backup="file"]') as HTMLInputElement | null;
  const nearbyBtn = root.querySelector('[data-backup="nearby"]') as HTMLButtonElement | null;
  const nav = (globalThis as { navigator?: Navigator }).navigator;
  const canNearby = (): boolean => {
    try {
      return !!nav?.canShare?.({ files: [new File(['{}'], 'x.json', { type: 'application/json' })] });
    } catch {
      return false;
    }
  };
  if (backup && nearbyBtn && canNearby()) {
    nearbyBtn.hidden = false;
    nearbyBtn.addEventListener('click', () => {
      void (async () => {
        try {
          const made = await backup.create();
          await nav!.share({ files: [new File([made.json], made.filename, { type: 'application/json' })], title: 'Trip backup' });
          bsay('Sent. Your phone chose where it went; everything in the file is yours to share.');
        } catch {
          bsay('Nothing was sent.');
        }
      })();
    });
  }
  if (backup) {
    saveBtn?.addEventListener('click', () => {
      void (async () => {
        try {
          const made = await backup.create();
          await backup.save(made.filename, made.json);
          bsay(BACKUP_STRINGS.saved(made.counts.trips, made.counts.records));
        } catch {
          bsay(BACKUP_STRINGS.failed);
        }
      })();
    });
    restoreBtn?.addEventListener('click', () => fileInput?.click());
    fileInput?.addEventListener('change', () => {
      void (async () => {
        const file = fileInput.files?.[0];
        if (!file) return;
        try {
          const r = await backup.restore(await file.text());
          bsay(r.ok ? BACKUP_STRINGS.restored(r.added, r.kept) : r.reason);
        } catch {
          bsay(BACKUP_STRINGS.failed);
        } finally {
          fileInput.value = '';
        }
      })();
    });
  } else {
    if (saveBtn) saveBtn.disabled = true;
    if (restoreBtn) restoreBtn.disabled = true;
  }
  wireVaultBackup(root, deps);
  const status = root.querySelector('.data-erase__status') as HTMLElement | null;
  const say = (t: string): void => {
    if (status) status.textContent = t;
  };
  root.querySelectorAll<HTMLElement>('.data-erase').forEach((box) => {
    const kind = box.dataset.erase === 'server' ? 'server' : 'device';
    const start = box.querySelector('.data-erase__start') as HTMLButtonElement | null;
    start?.addEventListener('click', () => {
      box.replaceChildren();
      const warn = document.createElement('p');
      warn.className = 'warn';
      warn.setAttribute('role', 'alert');
      warn.textContent = kind === 'device' ? S.eraseDeviceWarn : S.eraseServerWarn;
      const yes = document.createElement('button');
      yes.type = 'button';
      yes.className = 'btn-primary data-erase__confirm';
      yes.textContent = S.confirm;
      const no = document.createElement('button');
      no.type = 'button';
      no.className = 'btn-tertiary';
      no.textContent = S.cancel;
      const holdNote = document.createElement('p');
      holdNote.className = 'muted';
      holdNote.textContent = 'Press and hold the button to confirm. With a keyboard, press Enter.';
      box.append(warn, holdNote, yes, no);
      no.addEventListener('click', () => {
        box.replaceChildren();
        if (start) box.appendChild(start);
        say('');
      });
      const confirmNow = (): void => {
        yes.disabled = true;
        void (async () => {
          try {
            if (kind === 'device') {
              await wipeDevice((deps.env ?? browserWipeEnv)());
              say(S.done);
              (deps.restart ?? (() => globalThis.location?.reload()))();
            } else {
              const outcome = await deps.deleteServerData();
              say(outcome === 'kept-shared' ? S.serverDoneShared : outcome === 'kept-needs-apple' ? S.serverDoneApple : S.serverDone);
              box.replaceChildren();
            }
          } catch {
            yes.disabled = false;
            say(S.failed);
          }
        })();
      };
      attachHoldConfirm(yes, confirmNow);
    });
  });
}

function wireVaultBackup(root: ParentNode, deps: DataSettingsDeps): void {
  const vb = deps.vaultBackup;
  const B = BACKUP_STRINGS;
  const out = root.querySelector('.vbackup-status') as HTMLElement | null;
  const say = (t: string): void => {
    if (out) out.textContent = t;
  };
  const pass = root.querySelector('[data-vbackup="pass"]') as HTMLInputElement | null;
  const saveBtn = root.querySelector('[data-vbackup="save"]') as HTMLButtonElement | null;
  const restoreBtn = root.querySelector('[data-vbackup="restore"]') as HTMLButtonElement | null;
  const fileInput = root.querySelector('[data-vbackup="file"]') as HTMLInputElement | null;
  if (!vb) {
    if (saveBtn) saveBtn.disabled = true;
    if (restoreBtn) restoreBtn.disabled = true;
    return;
  }
  const needPass = (): string | null => {
    const v = pass?.value ?? '';
    if (v.length < 8) {
      say('Type a passphrase of at least 8 characters first.');
      pass?.focus();
      return null;
    }
    return v;
  };
  saveBtn?.addEventListener('click', () => {
    const v = needPass();
    if (v === null) return;
    void (async () => {
      try {
        say('Working on it. A big vault can take a moment.');
        const made = await vb.create(v);
        if (!made.ok) return say(made.reason);
        await vb.save(made.filename, made.json);
        say(B.docsSaved(made.documents));
      } catch {
        say(B.failed);
      }
    })();
  });
  restoreBtn?.addEventListener('click', () => {
    if (needPass() !== null) fileInput?.click();
  });
  fileInput?.addEventListener('change', () => {
    void (async () => {
      const file = fileInput.files?.[0];
      const v = pass?.value ?? '';
      if (!file) return;
      try {
        say('Working on it.');
        const r = await vb.restore(await file.text(), v);
        say(r.ok ? B.docsRestored(r.added, r.kept, r.skipped) : r.reason);
      } catch {
        say(B.failed);
      } finally {
        fileInput.value = '';
      }
    })();
  });
}
