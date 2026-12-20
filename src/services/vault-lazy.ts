// Lazy vault service (boot resilience, Item 4): when vault engine
// creation fails at boot, this wrapper defers creation to first use.
// Every method attempts to initialize the underlying service on
// demand. If initialization fails, the method throws, and the vault
// surfaces show the vault as unavailable with a way to retry (the
// next call tries again). This follows the pattern push and share
// use when there is no client: the service is effectively absent
// and surfaces that depend on it degrade honestly.

import type {
  VaultService,
  VaultDocument,
  AttachInput,
  VaultQuery,
  StorageStatus,
  VaultRecoveryInfo,
} from './vault';

export class LazyVaultService implements VaultService {
  private factory: () => Promise<VaultService>;
  private inner: VaultService | null = null;
  private pending: Promise<VaultService> | null = null;

  constructor(factory: () => Promise<VaultService>) {
    this.factory = factory;
  }

  private async resolve(): Promise<VaultService> {
    if (this.inner) return this.inner;
    if (!this.pending) {
      this.pending = this.factory().then(
        (svc) => {
          this.inner = svc;
          this.pending = null;
          return svc;
        },
        (err) => {
          this.pending = null;
          throw err;
        },
      );
    }
    return this.pending;
  }

  async attach(file: Blob, input: AttachInput): Promise<VaultDocument> {
    const svc = await this.resolve();
    return svc.attach(file, input);
  }

  vaultRecoveryInfo(): VaultRecoveryInfo | null {
    // The signal lives on the resolved service; before the first
    // successful resolution there is nothing to report.
    return this.inner?.vaultRecoveryInfo?.() ?? null;
  }

  async list(query: VaultQuery): Promise<VaultDocument[]> {
    const svc = await this.resolve();
    return svc.list(query);
  }

  async open(id: string): Promise<Blob> {
    const svc = await this.resolve();
    return svc.open(id);
  }

  async delete(id: string): Promise<void> {
    const svc = await this.resolve();
    return svc.delete(id);
  }

  async linkDocumentToItem(
    id: string,
    itemId: string | null,
    placement?: { tripId?: string; dayId?: string | null; itemId?: string | null },
  ): Promise<VaultDocument> {
    const svc = await this.resolve();
    return svc.linkDocumentToItem(id, itemId, placement);
  }

  async documentForItem(tripId: string, itemId: string): Promise<VaultDocument | null> {
    const svc = await this.resolve();
    return svc.documentForItem(tripId, itemId);
  }

  async storageStatus(): Promise<StorageStatus> {
    const svc = await this.resolve();
    return svc.storageStatus();
  }
}
