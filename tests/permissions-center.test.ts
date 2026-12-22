// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { PERMISSIONS, permissionAction } from '../src/core/permissions-registry';
import { FakePermissionsPort, setPermissionsPort, WebPermissionsPort } from '../src/services/permissions';
import { permissionsCenterHtml, readPermissionStates, wirePermissionsCenter } from '../src/ui/permissions-center';

describe('permission actions', () => {
  it('maps each state to one fitting action', () => {
    expect(permissionAction('prompt').kind).toBe('request');
    expect(permissionAction('denied').kind).toBe('settings');
    expect(permissionAction('limited').kind).toBe('settings');
    expect(permissionAction('granted')).toMatchObject({ label: 'Turn off', kind: 'settings' });
    expect(permissionAction('unavailable').label).toBeNull();
  });
  it('gives every permission plain copy', () => {
    for (const p of PERMISSIONS) {
      expect(p.why.length).toBeGreaterThan(10);
      expect(p.without.length).toBeGreaterThan(5);
    }
  });
});

describe('permissions center', () => {
  it('reading state never requests anything', async () => {
    const fake = new FakePermissionsPort({ camera: 'granted' });
    setPermissionsPort(fake);
    await readPermissionStates();
    expect(fake.requests).toEqual([]);
  });
  it('hides what the device cannot do and shows a button that fits', async () => {
    const fake = new FakePermissionsPort({ camera: 'prompt', contacts: 'unavailable', location: 'denied', motion: 'granted' });
    setPermissionsPort(fake);
    document.body.innerHTML = permissionsCenterHtml(await readPermissionStates());
    expect(document.querySelector('[data-perm="contacts"]')).toBeNull();
    expect(document.querySelector('[data-perm="camera"]')?.getAttribute('data-perm-kind')).toBe('request');
    expect(document.querySelector('[data-perm="location"]')?.getAttribute('data-perm-kind')).toBe('settings');
    expect(document.querySelector('[data-perm="motion"]')?.getAttribute('data-perm-kind')).toBe('settings');
  });
  it('a tap on Allow requests only that permission; a denied row opens settings', async () => {
    const fake = new FakePermissionsPort({ camera: 'prompt', location: 'denied' });
    setPermissionsPort(fake);
    document.body.innerHTML = permissionsCenterHtml(await readPermissionStates());
    let changes = 0;
    wirePermissionsCenter(document.body, () => { changes++; });
    (document.querySelector('[data-perm="camera"]') as HTMLElement).click();
    (document.querySelector('[data-perm="location"]') as HTMLElement).click();
    await new Promise((r) => setTimeout(r, 0));
    expect(fake.requests).toEqual(['camera']);
    expect(fake.settingsOpened).toBe(1);
    expect(changes).toBe(2);
  });
});

describe('web port', () => {
  it('is unavailable without a Permissions API and never throws', async () => {
    const port = new WebPermissionsPort();
    expect(await port.state('contacts')).toBe('unavailable');
    expect(['unavailable', 'granted', 'prompt', 'denied']).toContain(await port.state('camera'));
  });
});
