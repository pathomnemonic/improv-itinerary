// Code review pass 3, slice 17 (UI settings and vault): regression
// tests for the two verified major findings.
//   Finding 2: the vault's deleteDoc had no in flight guard, so a
//     double tap on Delete ran the delete twice (a second confirm,
//     and a second delete call whose failure could surface
//     deleteFailed after the first delete had already succeeded).
//   Finding 7: the bundled model settings section repainted its
//     whole innerHTML on every 500ms poll, even when the status
//     rendered to the identical string, destroying focus and screen
//     reader position twice a second during a download.
// All data fictional.

import { beforeAll, describe, expect, it, vi } from 'vitest';
import type {
  AttachInput,
  StorageStatus,
  VaultDocument,
  VaultQuery,
  VaultService,
} from '../src/services/vault';
import type { BundledStatus } from '../src/services/bundled-model';
import type { BundledSettingsManager } from '../src/ui/bundled-model-settings';
import { wireBundledModelSettings } from '../src/ui/bundled-model-settings';
import { mount as mountVault } from '../src/ui/vault';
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

function click(el: FakeElement): void {
  const listeners = (el as unknown as { listeners: Map<string, Set<(e: unknown) => void>> }).listeners;
  for (const fn of listeners.get('click') ?? []) fn({});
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

class StubVault implements VaultService {
  docs: VaultDocument[] = [];
  deleteCalls: string[] = [];
  deleteGate: Promise<void> | null = null;

  async attach(_file: Blob, _input: AttachInput): Promise<VaultDocument> {
    throw new Error('not used');
  }

  async list(_query: VaultQuery): Promise<VaultDocument[]> {
    return [...this.docs];
  }

  async open(): Promise<Blob> {
    throw new Error('not used');
  }

  async delete(id: string): Promise<void> {
    this.deleteCalls.push(id);
    if (this.deleteGate) await this.deleteGate;
    this.docs = this.docs.filter((d) => d.id !== id);
  }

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

describe('pass 3 slice 17, finding 2: vault delete double tap', () => {
  it('runs the delete once when Delete is tapped twice during the first delete', async () => {
    const vault = new StubVault();
    vault.docs = [docNamed('doc_1', 'passport-scan.pdf')];
    let releaseDelete!: () => void;
    vault.deleteGate = new Promise<void>((resolve) => {
      releaseDelete = resolve;
    });
    const container = new FakeElement('div');
    const view = mountVault(container as unknown as HTMLElement, vault, 'trip_1', {});
    await ticks(3);
    const deleteButton = findAll(container, 'button').find((b) =>
      b.className.split(/\s+/).includes('vault-delete'),
    );
    expect(deleteButton).toBeDefined();
    // B4 flow: Delete taps only arm the inline confirm; nothing is
    // deleted until the armed confirm's own Delete button is tapped,
    // and that runs the delete exactly once even when tapped twice
    // during the first delete.
    click(deleteButton!);
    click(deleteButton!);
    expect(vault.deleteCalls).toEqual([]);
    const confirmButton = findAll(container, 'button').find((b) =>
      b.className.split(/\s+/).includes('inline-confirm__yes'),
    );
    expect(confirmButton).toBeDefined();
    click(confirmButton!);
    click(confirmButton!);
    expect(vault.deleteCalls).toEqual(['doc_1']);
    releaseDelete();
    await ticks(3);
    expect(vault.deleteCalls).toEqual(['doc_1']);
    expect(container.textContent).not.toContain('passport-scan.pdf');
    view.destroy();
  });
});

class CountingContainer {
  sets = 0;
  private html = '';

  set innerHTML(value: string) {
    this.sets += 1;
    this.html = value;
  }

  get innerHTML(): string {
    return this.html;
  }

  querySelector(): null {
    return null;
  }
}

class FakeRoot {
  constructor(private readonly container: CountingContainer) {}

  querySelector(selector: string): CountingContainer | null {
    return selector === '#bundled-model-body' ? this.container : null;
  }
}

describe('pass 3 slice 17, finding 7: bundled model settings repaint', () => {
  it('does not repaint when a poll returns a status rendering to the same HTML', async () => {
    vi.useFakeTimers();
    try {
      let status: BundledStatus = {
        state: 'downloading',
        progress: 0.42,
        sizeBytes: 1024,
        error: null,
      };
      const manager: BundledSettingsManager = {
        status: () => Promise.resolve(status),
        download: () => Promise.resolve(status),
        remove: () => Promise.resolve(status),
      } as unknown as BundledSettingsManager;
      const container = new CountingContainer();
      wireBundledModelSettings(
        new FakeRoot(container) as unknown as HTMLElement,
        manager,
      );
      await vi.advanceTimersByTimeAsync(0);
      expect(container.sets).toBe(1);
      // Three polls with the identical status: no repaint.
      await vi.advanceTimersByTimeAsync(1500);
      expect(container.sets).toBe(1);
      // A changed status repaints exactly once more.
      status = { state: 'ready', progress: 1, sizeBytes: 1024, error: null };
      await vi.advanceTimersByTimeAsync(500);
      expect(container.sets).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
