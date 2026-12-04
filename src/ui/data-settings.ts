// Settings: "Your data". Two deliberate, two step erasures, in the app's
// own voice: erase everything on this device, and (when signed in and the
// build supports it) delete what this app keeps in the account. Neither
// can be undone, so each asks once more in plain words before acting.

import { browserWipeEnv, wipeDevice, type WipeEnv } from '../services/wipe-device';

export interface DataSettingsDeps {
  /** True when a signed in account can delete its server data. */
  canDeleteServerData: boolean;
  deleteServerData: () => Promise<void>;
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
  eraseServer: 'Delete my synced data',
  eraseServerWarn:
    'This deletes the data this app keeps in your account. A trip you own that has companions passes to one of them instead of being deleted for them; a trip with no one else on it is deleted. You are removed from trips shared with you. Your sign in itself stays; the privacy page says how to have the account removed too. It cannot be undone.',
  confirm: 'Yes, delete',
  cancel: 'Keep my data',
  done: 'Done. Everything on this device is erased.',
  serverDone: 'Your synced data is deleted.',
  failed: 'That did not complete. Nothing more was changed. Try again.',
};

const S = DATA_STRINGS;

export function dataSectionHtml(deps: Pick<DataSettingsDeps, 'canDeleteServerData'>): string {
  return (
    '<h2>' + S.heading + '</h2><p class="muted">' + S.intro + '</p>' +
    '<div class="data-erase" data-erase="device"><button type="button" class="btn-secondary data-erase__start">' + S.eraseDevice + '</button></div>' +
    (deps.canDeleteServerData
      ? '<div class="data-erase" data-erase="server"><button type="button" class="btn-secondary data-erase__start">' + S.eraseServer + '</button></div>'
      : '') +
    '<p class="data-erase__status muted" role="status"></p>'
  );
}

export function wireDataSettings(root: ParentNode, deps: DataSettingsDeps): void {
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
      box.append(warn, yes, no);
      no.addEventListener('click', () => {
        box.replaceChildren();
        if (start) box.appendChild(start);
        say('');
      });
      yes.addEventListener('click', () => {
        yes.disabled = true;
        void (async () => {
          try {
            if (kind === 'device') {
              await wipeDevice((deps.env ?? browserWipeEnv)());
              say(S.done);
              (deps.restart ?? (() => globalThis.location?.reload()))();
            } else {
              await deps.deleteServerData();
              say(S.serverDone);
              box.replaceChildren();
            }
          } catch {
            yes.disabled = false;
            say(S.failed);
          }
        })();
      });
    });
  });
}
