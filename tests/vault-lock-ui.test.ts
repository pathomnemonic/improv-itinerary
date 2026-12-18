import { beforeAll, describe, expect, it } from 'vitest';
import { EngineVaultService, type StoredBlob, type VaultDocument, type VaultEngine } from '../src/services/vault';
import { LockingVaultService, type BiometricGate, type BiometricStatus, type UnlockResult } from '../src/services/vault-lock';
import { mount as mountVault, VAULT_STRINGS } from '../src/ui/vault';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

beforeAll(() => {
  installFakeDocument();
});

class MemoryVaultEngine implements VaultEngine {
  entries = new Map<string, { doc: VaultDocument; data: StoredBlob }>();
  async put(doc: VaultDocument, data: StoredBlob): Promise<void> {
    this.entries.set(doc.id, { doc: { ...doc }, data: { bytes: data.bytes.slice(0), type: data.type } });
  }
  async get(id: string): Promise<{ doc: VaultDocument; data: StoredBlob } | null> {
    const e = this.entries.get(id);
    return e ? { doc: { ...e.doc }, data: { ...e.data } } : null;
  }
  async listByTrip(tripId: string): Promise<VaultDocument[]> {
    return [...this.entries.values()].filter((e) => e.doc.tripId === tripId).map((e) => ({ ...e.doc }));
  }
  async remove(id: string): Promise<void> {
    this.entries.delete(id);
  }
}

class FakeGate implements BiometricGate {
  private _status: BiometricStatus;
  constructor(private available: boolean, status?: BiometricStatus) {
    this._status = status ?? (available
      ? { state: 'available', biometryType: 'fingerprintAuthentication', reason: '', code: '' }
      : { state: 'no_hardware', biometryType: 'none', reason: '', code: '' });
  }
  async isAvailable(): Promise<boolean> {
    return this.available;
  }
  async biometricStatus(): Promise<BiometricStatus> {
    return this._status;
  }
  async unlock(): Promise<UnlockResult> {
    return { method: this.available ? 'biometric' : 'none' };
  }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

async function lockedView(available: boolean, status?: BiometricStatus) {
  const service = new EngineVaultService({ engine: new MemoryVaultEngine(), storage: undefined });
  const vault = new LockingVaultService(service, { gate: new FakeGate(available, status) });
  const container = new FakeElement('div');
  const view = mountVault(container as unknown as HTMLElement, vault, 'trip_1', { createdBy: 'u' });
  await tick();
  await tick();
  return { container, view, vault };
}

function byClass(container: FakeElement, tag: string, cls: string): FakeElement[] {
  return findAll(container, tag).filter((n) => n.className.split(/\s+/).includes(cls));
}

describe('vault view lock screen', () => {
  it('renders the lock screen while locked, with the biometric label', async () => {
    const { container, view } = await lockedView(true);
    expect(container.textContent).toContain('Documents are locked');
    const unlock = byClass(container, 'button', 'vault-unlock');
    expect(unlock).toHaveLength(1);
    expect(unlock[0].textContent).toBe('Unlock with biometrics');
    expect(container.textContent).not.toContain('does not have a fingerprint');
    expect(container.textContent).not.toContain('could not be checked');
    expect(container.textContent).not.toContain('could not run');
    view.destroy();
  });

  it('shows the no_hardware message only when the device truly has no biometric sensor', async () => {
    const { container, view } = await lockedView(false, {
      state: 'no_hardware',
      biometryType: 'none',
      reason: 'No biometric hardware.',
      code: 'biometryNotAvailable',
    });
    const unlock = byClass(container, 'button', 'vault-unlock');
    expect(unlock[0].textContent).toBe('Unlock');
    expect(container.textContent).toContain(VAULT_STRINGS.unlockNoHardware);
    view.destroy();
  });

  it('shows the not_enrolled message when hardware exists but nothing is enrolled', async () => {
    const { container, view } = await lockedView(false, {
      state: 'not_enrolled',
      biometryType: 'fingerprintAuthentication',
      reason: 'No fingerprints enrolled.',
      code: 'biometryNotEnrolled',
    });
    expect(container.textContent).toContain(VAULT_STRINGS.unlockNotEnrolled);
    view.destroy();
  });

  it('shows the locked_out message after too many attempts', async () => {
    const { container, view } = await lockedView(false, {
      state: 'locked_out',
      biometryType: 'faceAuthentication',
      reason: 'Too many attempts.',
      code: 'biometryLockedOut',
    });
    expect(container.textContent).toContain(VAULT_STRINGS.unlockLockedOut);
    view.destroy();
  });

  it('shows the bridge_error message when the check threw', async () => {
    const { container, view } = await lockedView(false, {
      state: 'bridge_error',
      biometryType: 'none',
      reason: 'Capacitor bridge not ready.',
      code: 'bridgeException',
    });
    expect(container.textContent).toContain(VAULT_STRINGS.unlockBridgeError);
    // Must NOT contain the old definitive claim.
    expect(container.textContent).not.toContain('not available on this device');
    view.destroy();
  });

  it('shows the inconclusive unavailable message for an unknown code', async () => {
    const { container, view } = await lockedView(false, {
      state: 'unavailable',
      biometryType: 'fingerprintAuthentication',
      reason: 'Something unexpected.',
      code: 'unknownPluginCode',
    });
    expect(container.textContent).toContain(VAULT_STRINGS.unlockUnavailable);
    // Defect 14 gate: the unavailable sentence "Biometric unlock is not
    // available on this device." must NEVER render when the plugin result
    // carries a reason other than no hardware.
    expect(container.textContent).not.toContain('not available on this device');
    expect(container.textContent).not.toContain('does not have a fingerprint');
    view.destroy();
  });

  // DEFECT 14 GATE TEST: the unavailable sentence never renders when
  // the plugin result carries a reason other than no hardware.
  it('the definitive no hardware sentence never renders for non-no_hardware states', async () => {
    const nonDefinitiveStates: BiometricStatus[] = [
      { state: 'not_enrolled', biometryType: 'fingerprintAuthentication', reason: 'None enrolled.', code: 'biometryNotEnrolled' },
      { state: 'locked_out', biometryType: 'faceAuthentication', reason: 'Locked out.', code: 'biometryLockedOut' },
      { state: 'unavailable', biometryType: 'none', reason: 'Unknown.', code: '' },
      { state: 'bridge_error', biometryType: 'none', reason: 'Bridge dead.', code: 'bridgeException' },
    ];
    for (const status of nonDefinitiveStates) {
      const { container, view } = await lockedView(false, status);
      // The old string was "Biometric unlock is not available on this device."
      // and the no_hardware string is "This device does not have a fingerprint
      // reader or face scanner." Neither must appear for these states.
      expect(container.textContent).not.toContain('not available on this device');
      expect(container.textContent).not.toContain(VAULT_STRINGS.unlockNoHardware);
      view.destroy();
    }
  });

  it('unlock shows the documents view with a Lock button, and Lock returns to the lock screen', async () => {
    const { container, view } = await lockedView(true);
    const lockScreen = () => byClass(container, 'div', 'vault-locked')[0];
    expect(lockScreen().hidden).toBe(false);
    byClass(container, 'button', 'vault-unlock')[0].dispatch('click', {});
    await tick();
    await tick();
    expect(lockScreen().hidden).toBe(true);
    expect(container.textContent).toContain('No documents yet.');
    const lock = byClass(container, 'button', 'vault-lock');
    expect(lock).toHaveLength(1);
    expect(lock[0].hidden).toBe(false);

    lock[0].dispatch('click', {});
    await tick();
    expect(lockScreen().hidden).toBe(false);
    view.destroy();
  });

  it('entering the locked state clears the error element', async () => {
    const { container, view, vault } = await lockedView(true);
    // Unlock first so we can interact with the unlocked view.
    byClass(container, 'button', 'vault-unlock')[0].dispatch('click', {});
    await tick();
    await tick();

    // Manually set an error visible – simulate a failed operation that
    // left an error message (e.g. a partial attach failure naming files).
    const errorEl = byClass(container, 'p', 'vault-error')[0];
    expect(errorEl).toBeDefined();
    // The error should start hidden in the unlocked state.
    expect(errorEl.hidden).toBe(true);

    // Force an error to appear: we can't easily trigger attachFiles
    // through the fake DOM, so we directly verify via the lock cycle.
    // Set the error element to a visible state with document names.
    errorEl.textContent = 'Saved 1 of 2 documents. Could not save: secret-doc.pdf';
    errorEl.hidden = false;
    expect(errorEl.hidden).toBe(false);
    expect(errorEl.textContent).toContain('secret-doc.pdf');

    // Now lock the vault – this must clear the error.
    const lockBtn = byClass(container, 'button', 'vault-lock');
    lockBtn[0].dispatch('click', {});
    await tick();

    // The lock screen should be showing and the error must be gone.
    const lockScreenEl = byClass(container, 'div', 'vault-locked')[0];
    expect(lockScreenEl.hidden).toBe(false);
    expect(errorEl.hidden).toBe(true);
    expect(errorEl.textContent).toBe('');
    // The overall container text must not leak the document name.
    expect(container.textContent).not.toContain('secret-doc.pdf');
    view.destroy();
  });
});

describe('vault view attach while locked (fix/vault-attach-lock-reporting)', () => {
  it('an attach attempted after the lock lands reports the lock, not a per file failure', async () => {
    const { container, view, vault } = await lockedView(true);
    // Unlock so the view is in its working state.
    byClass(container, 'button', 'vault-unlock')[0].dispatch('click', {});
    await tick();
    await tick();
    // The lock lands mid session, then an attach is attempted.
    vault.lock();
    const input = findAll(container, 'input')[0] as FakeElement & { files: File[] };
    input.files = [new File(['x'], 'boarding-pass.pdf', { type: 'application/pdf' })];
    input.dispatch('change', {});
    await tick();
    await tick();
    await tick();
    await tick();
    // The lock screen is what the user sees: no generic attach failure
    // line naming the file as unsaved.
    const lockScreenEl = byClass(container, 'div', 'vault-locked')[0];
    expect(lockScreenEl.hidden).toBe(false);
    const errorEl = byClass(container, 'p', 'vault-error')[0];
    expect(errorEl.hidden).toBe(true);
    expect(container.textContent).not.toContain('Could not save');
    view.destroy();
  });
});

describe('vault view open download name (fix/vault-open-download-name)', () => {
  it('the open anchor carries the document name as its download attribute', async () => {
    const service = new EngineVaultService({ engine: new MemoryVaultEngine(), storage: undefined });
    const doc = await service.attach(new Blob(['pass-bytes'], { type: 'application/pdf' }), {
      tripId: 'trip_1',
      name: 'boarding-pass.pdf',
      createdBy: 'u',
    });
    expect(doc.name).toBe('boarding-pass.pdf');
    // Capture anchors the view creates, and give them a click().
    const anchors: FakeElement[] = [];
    const fakeDoc = (globalThis as { document: { createElement: (tag: string) => FakeElement } }).document;
    const originalCreate = fakeDoc.createElement;
    fakeDoc.createElement = (tag: string) => {
      const node = originalCreate(tag);
      if (tag === 'a') {
        (node as FakeElement & { click: () => void }).click = () => undefined;
        anchors.push(node);
      }
      return node;
    };
    const urlApi = URL as unknown as { createObjectURL?: unknown; revokeObjectURL?: unknown };
    if (typeof urlApi.createObjectURL !== 'function') urlApi.createObjectURL = () => 'blob:fake';
    if (typeof urlApi.revokeObjectURL !== 'function') urlApi.revokeObjectURL = () => undefined;
    try {
      const container = new FakeElement('div');
      const view = mountVault(container as unknown as HTMLElement, service, 'trip_1', { createdBy: 'u' });
      await tick();
      await tick();
      byClass(container, 'button', 'vault-open')[0].dispatch('click', {});
      await tick();
      await tick();
      const withDownload = anchors.filter(
        (a) => (a as FakeElement & { download?: string }).download === 'boarding-pass.pdf',
      );
      expect(withDownload.length).toBeGreaterThan(0);
      view.destroy();
    } finally {
      fakeDoc.createElement = originalCreate;
    }
  });
});

describe('vault view refresh error state (fix/vault-refresh-error-state)', () => {
  // Helper: create an unlocked (non-lockable) vault view backed by a
  // controllable engine so we can make list() fail on demand.
  class ControllableEngine implements VaultEngine {
    inner = new MemoryVaultEngine();
    listShouldFail = false;

    async put(doc: VaultDocument, data: StoredBlob): Promise<void> {
      return this.inner.put(doc, data);
    }
    async get(id: string) {
      return this.inner.get(id);
    }
    async listByTrip(tripId: string): Promise<VaultDocument[]> {
      if (this.listShouldFail) throw new Error('disk read failed');
      return this.inner.listByTrip(tripId);
    }
    async remove(id: string): Promise<void> {
      return this.inner.remove(id);
    }
  }

  async function plainView() {
    const engine = new ControllableEngine();
    let tick_count = 0;
    const service = new EngineVaultService({
      engine,
      storage: undefined,
      now: () => new Date(Date.UTC(2025, 0, 1, 0, 0, tick_count++)).toISOString(),
    });
    const container = new FakeElement('div');
    const view = mountVault(container as unknown as HTMLElement, service, 'trip_1', { createdBy: 'u' });
    await tick();
    await tick();
    return { container, view, service, engine };
  }

  it('successful refresh clears a standing load error', async () => {
    const { container, view, engine } = await plainView();

    // The initial load succeeded — no error visible, empty state shown.
    const errorEl = byClass(container, 'p', 'vault-error')[0];
    expect(errorEl.hidden).toBe(true);

    // Make the next refresh fail so the load error appears.
    engine.listShouldFail = true;
    await view.refresh();
    await tick();
    expect(errorEl.hidden).toBe(false);
    expect(errorEl.textContent).toBe('Could not load documents.');

    // Now let the next refresh succeed.
    engine.listShouldFail = false;
    await view.refresh();
    await tick();

    // The error must be cleared: a successful list must not sit
    // beside a stale "Could not load documents." message.
    expect(errorEl.hidden).toBe(true);
    expect(errorEl.textContent).toBe('');
    view.destroy();
  });

  it('failed refresh clears the previous document list', async () => {
    const { container, view, engine, service } = await plainView();

    // Attach a document so the list has a row.
    const pdfBytes = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34];
    const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });
    await service.attach(blob, { tripId: 'trip_1', name: 'report.pdf', createdBy: 'u' });

    // Refresh to pick up the new document.
    await view.refresh();
    await tick();

    // The document should be listed.
    const listEl = byClass(container, 'ul', 'vault-list')[0];
    expect(listEl).toBeDefined();
    const rows = findAll(listEl, 'li').filter((n) => n.className.split(/\s+/).includes('vault-row'));
    expect(rows.length).toBe(1);
    expect(container.textContent).toContain('report.pdf');

    // Now make the next refresh fail.
    engine.listShouldFail = true;
    await view.refresh();
    await tick();

    // The error should appear.
    const errorEl = byClass(container, 'p', 'vault-error')[0];
    expect(errorEl.hidden).toBe(false);
    expect(errorEl.textContent).toBe('Could not load documents.');

    // The previous list must be cleared: the deleted/stale rows with
    // live Open and Delete buttons must not remain on screen.
    const rowsAfter = findAll(listEl, 'li').filter((n) => n.className.split(/\s+/).includes('vault-row'));
    expect(rowsAfter.length).toBe(0);
    // The document name should no longer appear in the view.
    expect(container.textContent).not.toContain('report.pdf');
    view.destroy();
  });

  it('after delete, a failed reload does not show the deleted document', async () => {
    const { container, view, engine, service } = await plainView();

    // Attach a document.
    const pdfBytes = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34];
    const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });
    const doc = await service.attach(blob, { tripId: 'trip_1', name: 'secret.pdf', createdBy: 'u' });

    // Refresh to show the document.
    await view.refresh();
    await tick();
    expect(container.textContent).toContain('secret.pdf');

    // Delete the document from the engine directly (simulating a
    // successful vault.delete that the deleteDoc flow performs).
    await engine.inner.remove(doc.id);

    // Now make the reload after delete fail.
    engine.listShouldFail = true;
    await view.refresh();
    await tick();

    // The error message should be visible.
    const errorEl = byClass(container, 'p', 'vault-error')[0];
    expect(errorEl.hidden).toBe(false);

    // The deleted document must NOT still be showing with live controls.
    expect(container.textContent).not.toContain('secret.pdf');
    const listEl = byClass(container, 'ul', 'vault-list')[0];
    const openButtons = findAll(listEl, 'button').filter((n) =>
      n.className.split(/\s+/).includes('vault-open'),
    );
    const deleteButtons = findAll(listEl, 'button').filter((n) =>
      n.className.split(/\s+/).includes('vault-delete'),
    );
    expect(openButtons.length).toBe(0);
    expect(deleteButtons.length).toBe(0);
    view.destroy();
  });

  it('a successful refresh after a failure shows the list and no error', async () => {
    const { container, view, engine, service } = await plainView();

    // Attach a document.
    const pdfBytes = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34];
    const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });
    await service.attach(blob, { tripId: 'trip_1', name: 'itinerary.pdf', createdBy: 'u' });

    // Fail, then succeed: the round trip must leave a clean state.
    engine.listShouldFail = true;
    await view.refresh();
    await tick();

    const errorEl = byClass(container, 'p', 'vault-error')[0];
    expect(errorEl.hidden).toBe(false);
    expect(errorEl.textContent).toBe('Could not load documents.');

    // The list should be cleared during the failure.
    const listEl = byClass(container, 'ul', 'vault-list')[0];
    const rowsDuringError = findAll(listEl, 'li').filter((n) =>
      n.className.split(/\s+/).includes('vault-row'),
    );
    expect(rowsDuringError.length).toBe(0);

    // Now succeed.
    engine.listShouldFail = false;
    await view.refresh();
    await tick();

    // Error gone, document back.
    expect(errorEl.hidden).toBe(true);
    expect(container.textContent).toContain('itinerary.pdf');
    const rowsAfterSuccess = findAll(listEl, 'li').filter((n) =>
      n.className.split(/\s+/).includes('vault-row'),
    );
    expect(rowsAfterSuccess.length).toBe(1);
    view.destroy();
  });
});
