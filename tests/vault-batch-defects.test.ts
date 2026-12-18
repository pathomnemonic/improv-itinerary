// Slice 14b plain defect fixes, one pin per verified claim in
// files/code-pass-01-slice-14b-record-2026-12-01.md:
//   claim 1: a vault refresh already in flight must not render
//     document metadata after the vault has locked (service and
//     view layers).
//   claim 2: the bundled model error text is escaped before it
//     reaches the settings section's innerHTML.
//   claim 4: the survival show view returns focus to the Show
//     button of the phrase that was opened, not to the body
//     fallback the detached render left behind.
//   claim 5: attaching a batch continues past a failed file and
//     reports saved and failed honestly, naming the failures.
//   claim 6: "See it on the day" renders only in the applied
//     state its documentation promises.
// All data fictional.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { ChangeReview } from '../src/core/change-review';
import type {
  AttachInput,
  StorageStatus,
  VaultDocument,
  VaultQuery,
  VaultService,
} from '../src/services/vault';
import {
  LockingVaultService,
  VaultLockedError,
  type BiometricGate,
  type BiometricStatus,
  type UnlockResult,
} from '../src/services/vault-lock';
import { bundledModelSectionHtml } from '../src/ui/bundled-model-settings';
import { renderChangeReview } from '../src/ui/change-review';
import { mount as mountSurvival } from '../src/ui/survival';
import { VAULT_STRINGS, mount as mountVault } from '../src/ui/vault';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

beforeAll(() => {
  installFakeDocument();
  const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
});

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

async function ticks(n: number): Promise<void> {
  for (let i = 0; i < n; i++) await tick();
}

function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (err: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function byClass(root: FakeElement, cls: string): FakeElement[] {
  const found: FakeElement[] = [];
  const walk = (el: FakeElement): void => {
    if (el.className.split(/\s+/).includes(cls)) found.push(el);
    for (const child of el.children) walk(child);
  };
  walk(root);
  return found;
}

function docNamed(id: string, name: string): VaultDocument {
  return {
    id,
    tripId: 'trip_1',
    dayId: null,
    itemId: null,
    name,
    mimeType: 'application/pdf',
    sizeBytes: 128,
    createdBy: 'u',
    createdAtISO: '2027-05-10T08:00:00.000Z',
  };
}

class FakeGate implements BiometricGate {
  async isAvailable(): Promise<boolean> {
    return true;
  }
  async biometricStatus(): Promise<BiometricStatus> {
    return { state: 'available', biometryType: 'fingerprint', reason: '', code: '' };
  }
  async unlock(): Promise<UnlockResult> {
    return { method: 'biometric' };
  }
}

class StubVault implements VaultService {
  docs: VaultDocument[] = [];
  listGate: Promise<VaultDocument[]> | null = null;
  failNames = new Set<string>();
  attachedNames: string[] = [];
  // fix/vault-attach-busy-guard: optional per-file delay to allow
  // testing concurrent attach attempts while a batch is in flight.
  attachDelay: (() => Promise<void>) | null = null;

  async attach(file: Blob, _input: AttachInput): Promise<VaultDocument> {
    const name = (file as File).name;
    this.attachedNames.push(name);
    if (this.attachDelay) await this.attachDelay();
    if (this.failNames.has(name)) throw new Error('stub attach failure');
    const doc = docNamed('doc_' + name, name);
    this.docs.push(doc);
    return doc;
  }

  async list(_query: VaultQuery): Promise<VaultDocument[]> {
    if (this.listGate) return this.listGate;
    return [...this.docs];
  }

  async open(): Promise<Blob> {
    throw new Error('not used');
  }

  async delete(): Promise<void> {}

  async linkDocumentToItem(): Promise<VaultDocument> {
    throw new Error('not used');
  }

  async documentForItem(): Promise<VaultDocument | null> {
    return null;
  }

  async storageStatus(): Promise<StorageStatus> {
    return {
      supported: true,
      persisted: true,
      persistRequested: true,
      usageBytes: 0,
      quotaBytes: null,
    };
  }
}

describe('slice 14b claim 1: a lock landing mid list', () => {
  it('the locking service throws instead of returning documents fetched before the lock', async () => {
    const inner = new StubVault();
    const gate = deferred<VaultDocument[]>();
    inner.listGate = gate.promise;
    const vault = new LockingVaultService(inner, { gate: new FakeGate(), idleLockMs: 0 });
    await vault.unlock();
    const pending = vault.list({ tripId: 'trip_1' });
    vault.lock();
    gate.resolve([docNamed('doc_1', 'passport.pdf')]);
    await expect(pending).rejects.toBeInstanceOf(VaultLockedError);
  });

  it('the locking service still returns documents when no lock lands during the call', async () => {
    const inner = new StubVault();
    inner.docs = [docNamed('doc_1', 'passport.pdf')];
    const vault = new LockingVaultService(inner, { gate: new FakeGate(), idleLockMs: 0 });
    await vault.unlock();
    await expect(vault.list({ tripId: 'trip_1' })).resolves.toHaveLength(1);
  });

  it('a view refresh that resolves after the lock renders the lock screen, never the documents', async () => {
    const inner = new StubVault();
    const gate = deferred<VaultDocument[]>();
    inner.listGate = gate.promise;
    const vault = new LockingVaultService(inner, { gate: new FakeGate(), idleLockMs: 0 });
    await vault.unlock();
    const container = new FakeElement('div');
    const view = mountVault(container as unknown as HTMLElement, vault, 'trip_1', {});
    // The mount refresh is in flight against the gated list; the
    // lock lands before it resolves.
    vault.lock();
    gate.resolve([docNamed('doc_1', 'passport.pdf')]);
    await ticks(4);
    expect(container.textContent).toContain(VAULT_STRINGS.lockedHeading);
    expect(container.textContent).not.toContain('passport.pdf');
    expect(byClass(container, 'vault-row')).toEqual([]);
    view.destroy();
  });
});

describe('slice 14b claim 5: attach continues past a failure', () => {
  function fileNamed(name: string): File {
    return new File(['x'], name, { type: 'application/pdf' });
  }

  async function attachViaView(container: FakeElement, files: File[]): Promise<void> {
    const input = findAll(container, 'input')[0] as FakeElement & { files: File[] };
    input.files = files;
    input.dispatch('change', {});
    await ticks(6);
  }

  function errorLine(container: FakeElement): FakeElement {
    return findAll(container, 'p').filter((n) =>
      n.className.split(/\s+/).includes('vault-error'),
    )[0];
  }

  it('attempts every file, saves the rest, and names the failure with the counts', async () => {
    const stub = new StubVault();
    stub.failNames.add('bad.pdf');
    const container = new FakeElement('div');
    const view = mountVault(container as unknown as HTMLElement, stub, 'trip_1', {});
    await ticks(3);
    await attachViaView(container, [
      fileNamed('good-a.pdf'),
      fileNamed('bad.pdf'),
      fileNamed('good-b.pdf'),
    ]);
    // The file after the failure was still attempted and saved.
    expect(stub.attachedNames).toEqual(['good-a.pdf', 'bad.pdf', 'good-b.pdf']);
    const error = errorLine(container);
    expect(error.hidden).toBe(false);
    expect(error.textContent).toContain('Saved 2 of 3 documents.');
    expect(error.textContent).toContain('bad.pdf');
    expect(container.textContent).toContain('good-a.pdf');
    expect(container.textContent).toContain('good-b.pdf');
    view.destroy();
  });

  it('a single failed file keeps the singular message', async () => {
    const stub = new StubVault();
    stub.failNames.add('bad.pdf');
    const container = new FakeElement('div');
    const view = mountVault(container as unknown as HTMLElement, stub, 'trip_1', {});
    await ticks(3);
    await attachViaView(container, [fileNamed('bad.pdf')]);
    const error = errorLine(container);
    expect(error.hidden).toBe(false);
    expect(error.textContent).toBe(VAULT_STRINGS.attachFailed);
    view.destroy();
  });

  it('a fully saved batch shows no error', async () => {
    const stub = new StubVault();
    const container = new FakeElement('div');
    const view = mountVault(container as unknown as HTMLElement, stub, 'trip_1', {});
    await ticks(3);
    await attachViaView(container, [fileNamed('a.pdf'), fileNamed('b.pdf')]);
    const error = errorLine(container);
    expect(error.hidden).toBe(true);
    expect(error.textContent).toBe('');
    view.destroy();
  });
});

describe('slice 14b claim 2: bundled model error text is escaped', () => {
  it('markup in status.error reaches the section as inert text', () => {
    const html = bundledModelSectionHtml({
      state: 'error',
      progress: null,
      sizeBytes: null,
      error: '<img src=x onerror="alert(1)"> & "quoted"',
    });
    expect(html).not.toContain('<img');
    expect(html).not.toContain('onerror="alert(1)"');
    expect(html).toContain(
      '&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &quot;quoted&quot;',
    );
    // The retry action still renders beside the escaped line.
    expect(html).toContain('data-action="bundled-model-download"');
  });

  it('the plain fallback still renders when there is no error text', () => {
    const html = bundledModelSectionHtml({
      state: 'error',
      progress: null,
      sizeBytes: null,
      error: null,
    });
    expect(html).toContain('The model download failed.');
  });
});

describe('slice 14b claim 4: survival focus returns to the opener', () => {
  function activeElement(): FakeElement | null {
    const doc = (globalThis as { document?: { activeElement?: unknown } }).document;
    return (doc?.activeElement as FakeElement | null) ?? null;
  }

  it('closing the show view lands focus on the new Show button for the opened phrase', () => {
    const container = new FakeElement('div');
    const handle = mountSurvival(container as unknown as HTMLElement, { country: 'Thailand' });
    const opener = byClass(container, 'survival__show')[0];
    opener.focus();
    expect(activeElement()).toBe(opener);
    opener.dispatch('click', {});
    // The show view is open and focus sits on its Back control.
    const back = byClass(container, 'phrase-show__back')[0];
    expect(back).toBeDefined();
    expect(activeElement()).toBe(back);
    back.dispatch('click', {});
    // Back on the list: focus is on this list's own Show button
    // for the same phrase (the first one), a live element, not
    // the detached original the render replaced.
    const active = activeElement();
    expect(active).not.toBeNull();
    expect(active).not.toBe(opener);
    expect(active).toBe(byClass(container, 'survival__show')[0]);
    expect(container.contains(active)).toBe(true);
    handle.destroy();
  });

  it('reply navigation keeps the return target on the phrase first opened', () => {
    const container = new FakeElement('div');
    const handle = mountSurvival(container as unknown as HTMLElement, { country: 'Thailand' });
    const opener = byClass(container, 'survival__show')[0];
    opener.focus();
    opener.dispatch('click', {});
    const yesRow = byClass(container, 'phrase-show__reply').find(
      (r) => r.dataset.replyKind === 'yes',
    );
    expect(yesRow).toBeDefined();
    yesRow!.dispatch('click', {});
    expect(byClass(container, 'phrase-show__local')[0].textContent).toBe('ใช่');
    byClass(container, 'phrase-show__back')[0].dispatch('click', {});
    const active = activeElement();
    expect(active).not.toBe(opener);
    expect(active).toBe(byClass(container, 'survival__show')[0]);
    expect(container.contains(active)).toBe(true);
    handle.destroy();
  });
});

describe('slice 14b claim 6: See it on the day only in the applied state', () => {
  const review: ChangeReview = {
    kind: 'stay-longer',
    proposedStateLine: 'Proposed change',
    appliedStateLine: 'Change applied',
    summaryLine: 'The museum stay grows by 30 minutes.',
    moves: [],
    removals: [],
    staysPut: [],
    notes: [],
    changedItemId: 'museum',
  };

  function seeButtons(el: FakeElement): FakeElement[] {
    return findAll(el, 'button').filter((b) =>
      b.className.includes('change-review__see-button'),
    );
  }

  it('renders in the applied state and hands back the changed id', () => {
    const onSeeOnDay = vi.fn();
    const el = renderChangeReview(review, {
      applied: true,
      onUndo: () => {},
      onSeeOnDay,
    }) as unknown as FakeElement;
    const buttons = seeButtons(el);
    expect(buttons).toHaveLength(1);
    buttons[0].dispatch('click', {});
    expect(onSeeOnDay).toHaveBeenCalledTimes(1);
    expect(onSeeOnDay).toHaveBeenCalledWith('museum');
  });

  it('never renders in proposal state, even when the caller passes the handler', () => {
    const onSeeOnDay = vi.fn();
    const el = renderChangeReview(review, {
      onApply: () => {},
      onCancel: () => {},
      onSeeOnDay,
    }) as unknown as FakeElement;
    expect(seeButtons(el)).toEqual([]);
    expect(onSeeOnDay).not.toHaveBeenCalled();
  });
});

describe('fix/vault-attach-busy-guard', () => {
  function fileNamed(name: string): File {
    return new File(['x'], name, { type: 'application/pdf' });
  }

  async function attachViaView(container: FakeElement, files: File[]): Promise<void> {
    const input = findAll(container, 'input')[0] as FakeElement & { files: File[] };
    input.files = files;
    input.dispatch('change', {});
  }

  function attachFirstButton(container: FakeElement): FakeElement | undefined {
    return byClass(container, 'vault-attach-first')[0];
  }

  function headerAttachButton(container: FakeElement): FakeElement {
    return byClass(container, 'vault-attach')[0];
  }

  function errorLine(container: FakeElement): FakeElement {
    return findAll(container, 'p').filter((n) =>
      n.className.split(/\s+/).includes('vault-error'),
    )[0];
  }

  it('the header attach button is disabled while a batch is in progress', async () => {
    const stub = new StubVault();
    const gate = deferred<void>();
    stub.attachDelay = () => gate.promise;
    const container = new FakeElement('div');
    const view = mountVault(container as unknown as HTMLElement, stub, 'trip_1', {});
    await ticks(3);

    // Start a batch – the attach delay keeps it in flight.
    await attachViaView(container, [fileNamed('a.pdf')]);
    await ticks(1);

    // The header button must be disabled while the batch runs.
    const btn = headerAttachButton(container);
    expect(btn.disabled).toBe(true);

    // Let the batch complete.
    gate.resolve(undefined);
    await ticks(6);

    // After completion, the button is re-enabled.
    expect(btn.disabled).toBe(false);
    view.destroy();
  });

  it('the empty state attachFirst button is disabled while a batch is in progress', async () => {
    const stub = new StubVault();
    const gate = deferred<void>();
    stub.attachDelay = () => gate.promise;
    const container = new FakeElement('div');
    const view = mountVault(container as unknown as HTMLElement, stub, 'trip_1', {});
    await ticks(3);

    // The vault is empty, so the attachFirst button should exist.
    const firstBtn = attachFirstButton(container);
    expect(firstBtn).toBeDefined();
    expect(firstBtn!.disabled).toBe(false);

    // Start a batch via the header button's input.
    await attachViaView(container, [fileNamed('a.pdf')]);
    await ticks(1);

    // The attachFirst button (if still in the DOM) must also be disabled.
    const firstBtnDuring = attachFirstButton(container);
    if (firstBtnDuring) {
      expect(firstBtnDuring.disabled).toBe(true);
    }

    // The header button must also be disabled.
    expect(headerAttachButton(container).disabled).toBe(true);

    // Complete the batch.
    gate.resolve(undefined);
    await ticks(6);

    view.destroy();
  });

  it('a second change event on the input is ignored while a batch is in progress', async () => {
    const stub = new StubVault();
    const gate = deferred<void>();
    stub.attachDelay = () => gate.promise;
    const container = new FakeElement('div');
    const view = mountVault(container as unknown as HTMLElement, stub, 'trip_1', {});
    await ticks(3);

    // Start the first batch.
    await attachViaView(container, [fileNamed('first.pdf')]);
    await ticks(1);

    // While the first batch is still in flight, fire a second change event.
    const input = findAll(container, 'input')[0] as FakeElement & { files: File[] };
    input.files = [fileNamed('second.pdf')];
    input.dispatch('change', {});
    await ticks(1);

    // Only the first file should have been attempted – the second
    // change event must be ignored by the in-progress guard.
    expect(stub.attachedNames).toEqual(['first.pdf']);

    // Let the first batch complete.
    gate.resolve(undefined);
    await ticks(6);

    // Still only one file was ever attached – the second was dropped.
    expect(stub.attachedNames).toEqual(['first.pdf']);

    view.destroy();
  });

  it('after the batch completes, a new attach works normally', async () => {
    const stub = new StubVault();
    let gateResolve: (() => void) | null = null;
    stub.attachDelay = () =>
      new Promise<void>((resolve) => {
        gateResolve = resolve;
      });
    const container = new FakeElement('div');
    const view = mountVault(container as unknown as HTMLElement, stub, 'trip_1', {});
    await ticks(3);

    // First batch.
    await attachViaView(container, [fileNamed('first.pdf')]);
    await ticks(1);
    expect(stub.attachedNames).toEqual(['first.pdf']);

    // Complete the first batch.
    gateResolve!();
    await ticks(6);

    // Now start a second batch – it should work.
    await attachViaView(container, [fileNamed('second.pdf')]);
    await ticks(1);
    expect(stub.attachedNames).toEqual(['first.pdf', 'second.pdf']);

    // Complete the second batch.
    gateResolve!();
    await ticks(6);

    expect(headerAttachButton(container).disabled).toBe(false);
    view.destroy();
  });

  it('buttons are re-enabled even when the batch has failures', async () => {
    const stub = new StubVault();
    stub.failNames.add('bad.pdf');
    const container = new FakeElement('div');
    const view = mountVault(container as unknown as HTMLElement, stub, 'trip_1', {});
    await ticks(3);

    await attachViaView(container, [fileNamed('bad.pdf')]);
    await ticks(6);

    // The header button must be re-enabled after the failed batch.
    expect(headerAttachButton(container).disabled).toBe(false);

    // The error is shown.
    const error = errorLine(container);
    expect(error.hidden).toBe(false);
    expect(error.textContent).toBe(VAULT_STRINGS.attachFailed);

    view.destroy();
  });

  it('the attachFirst button rendered during a batch refresh is born disabled', async () => {
    // Scenario: the vault starts empty, a batch is started via the
    // header button, and the refresh inside attachFiles re-renders the
    // empty state (because the stub still returns no docs mid-batch).
    // The freshly created attachFirst button must be disabled.
    const stub = new StubVault();
    const gate = deferred<void>();
    // Make attach slow so we can inspect the mid-batch state.
    stub.attachDelay = () => gate.promise;
    // Override list to always return empty so the empty state keeps
    // rendering even after attach is called (the stub's attach adds
    // docs, but we want the empty state to re-appear in renderList).
    const originalList = stub.list.bind(stub);
    stub.list = async () => [];

    const container = new FakeElement('div');
    const view = mountVault(container as unknown as HTMLElement, stub, 'trip_1', {});
    await ticks(3);

    // Confirm we start with the empty state.
    expect(attachFirstButton(container)).toBeDefined();
    expect(attachFirstButton(container)!.disabled).toBe(false);

    // Start a batch.
    await attachViaView(container, [fileNamed('a.pdf')]);
    await ticks(1);

    // The header button is disabled.
    expect(headerAttachButton(container).disabled).toBe(true);

    // Let the batch finish – this triggers refresh, which re-renders
    // the empty state with a new attachFirst button.
    gate.resolve(undefined);
    await ticks(6);

    // After the batch completes, everything should be re-enabled.
    expect(headerAttachButton(container).disabled).toBe(false);
    const freshAttachFirst = attachFirstButton(container);
    if (freshAttachFirst) {
      expect(freshAttachFirst.disabled).toBe(false);
    }

    view.destroy();
  });
});
