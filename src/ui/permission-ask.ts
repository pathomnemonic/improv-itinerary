// The value-first sheet shown before a system prompt. Plain words, two buttons, Escape means Not now.
import { PERMISSIONS } from '../core/permissions-registry';
import { askInContext, type AskOutcome } from '../core/permission-ask';
import type { PermissionName } from '../services/capabilities';
import { getPermissionsPort } from '../services/permissions';

function deviceStore(): { get(k: string): string | null; set(k: string, v: string): void } {
  return {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* not remembered */ } },
  };
}

export function confirmValueSheet(name: PermissionName): Promise<boolean> {
  const info = PERMISSIONS.find((p) => p.name === name);
  if (!info || typeof document === 'undefined') return Promise.resolve(true);
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'perm-ask';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', info.label);
    const sheet = document.createElement('div');
    sheet.className = 'perm-ask__sheet';
    const h = document.createElement('h2');
    h.textContent = info.why;
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = 'If you say no: ' + info.without[0]!.toLowerCase() + info.without.slice(1);
    const yes = document.createElement('button');
    yes.type = 'button';
    yes.textContent = 'Allow ' + info.label.toLowerCase();
    const no = document.createElement('button');
    no.type = 'button';
    no.className = 'perm-ask__no';
    no.textContent = 'Not now';
    const done = (v: boolean): void => { document.removeEventListener('keydown', onKey); overlay.remove(); resolve(v); };
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') done(false); };
    yes.addEventListener('click', () => done(true));
    no.addEventListener('click', () => done(false));
    overlay.addEventListener('click', (e) => { if (e.target === overlay) done(false); });
    document.addEventListener('keydown', onKey);
    sheet.append(h, p, yes, no);
    overlay.append(sheet);
    document.body.append(overlay);
    yes.focus();
  });
}

/** What every feature calls: value first, then the system prompt, never nagging. */
export function askPermission(name: PermissionName): Promise<AskOutcome> {
  return askInContext(name, { port: getPermissionsPort(), confirmValue: confirmValueSheet, store: deviceStore() });
}
