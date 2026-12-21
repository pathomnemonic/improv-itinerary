// The permissions center: every thing the app can ask the phone for, with why, what happens
// without it, and one button that fits its state. Nothing is requested on open; a request only
// follows a tap on that row's own Allow button.
import { PERMISSIONS, permissionAction } from '../core/permissions-registry';
import type { PermissionName, PermissionState } from '../services/capabilities';
import { getPermissionsPort } from '../services/permissions';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export async function readPermissionStates(): Promise<Record<PermissionName, PermissionState>> {
  const port = getPermissionsPort();
  const out = {} as Record<PermissionName, PermissionState>;
  await Promise.all(PERMISSIONS.map(async (p) => { out[p.name] = await port.state(p.name); }));
  return out;
}

export function permissionsCenterHtml(states: Record<PermissionName, PermissionState>): string {
  const rows = PERMISSIONS.filter((p) => states[p.name] !== 'unavailable').map((p) => {
    const a = permissionAction(states[p.name]);
    const btn = a.label
      ? '<button type="button" class="perm__btn" data-perm="' + p.name + '" data-perm-kind="' + a.kind + '">' + esc(a.label) + '</button>'
      : '';
    return (
      '<li class="perm perm--' + states[p.name] + '"><div class="perm__text">' +
      '<span class="perm__label">' + esc(p.label) + '</span> <span class="perm__status">' + esc(a.status) + '</span>' +
      '<p class="muted perm__why">' + esc(p.why) + '</p>' +
      (states[p.name] === 'granted' ? '' : '<p class="muted perm__without">' + esc(p.without) + '</p>') +
      '</div>' + btn + '</li>'
    );
  });
  return (
    '<section class="card settings-card settings-card--perms"><h2>What the app can use</h2>' +
    '<p class="muted">Nothing is asked for until you tap Allow here or use the feature. You can say no to any of it.</p>' +
    '<ul class="perm-list">' + rows.join('') + '</ul></section>'
  );
}

export function wirePermissionsCenter(root: ParentNode, onChange: () => void): void {
  root.querySelectorAll<HTMLElement>('[data-perm]').forEach((b) =>
    b.addEventListener('click', () => {
      const name = b.dataset.perm as PermissionName;
      const port = getPermissionsPort();
      void (b.dataset.permKind === 'settings' ? port.openSettings() : port.request(name)).then(onChange);
    }),
  );
}
