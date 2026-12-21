// Lazy vault service (boot resilience, Item 4): when vault engine
// creation fails at boot, this wrapper defers creation to first use.
// Every method attempts to initialize the underlying service on
// demand. If initialization fails, the method throws, and the vault
// surfaces show the vault as unavailable with a way to retry (the
// next call tries again). This follows the pattern push and share
// use when there is no client: the service is effectively absent
// and surfaces that depend on it degrade honestly.

import type { BiometricStatus, LockableVaultService, UnlockMethod, UnlockResult } from './vault-lock';
import type {
  VaultService,
  VaultDocument,
  AttachInput,
  VaultQuery,
  StorageStatus,
  VaultRecoveryInfo,
} from './vault';

export class LazyVaultService implements LockableVaultService {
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

  // The lock interface. The inner service is the one that locks, so it has to
  // be reachable through this wrapper: without these the vault view finds no
  // way to unlock, and a boot that fell back to the lazy vault would be a vault
  // that can never be opened. Until the inner service exists the vault reads as
  // locked, and unlock() is what creates it.
  private lockable(svc: VaultService | null): LockableVaultService | null {
    const c = svc as Partial<LockableVaultService> | null;
    return c && typeof c.isUnlocked === 'function' && typeof c.unlock === 'function' ? (c as LockableVaultService) : null;
  }

  isUnlocked(): boolean {
    if (!this.inner) return false;
    const l = this.lockable(this.inner);
    return l ? l.isUnlocked() : true;
  }

  async unlock(): Promise<UnlockResult> {
    const svc = await this.resolve();
    const l = this.lockable(svc);
    return l ? l.unlock() : { method: 'none' };
  }

  lock(): void {
    this.lockable(this.inner)?.lock();
  }

  unlockMethod(): UnlockMethod | null {
    const l = this.lockable(this.inner);
    return l ? l.unlockMethod() : this.inner ? 'none' : null;
  }

  async biometricAvailable(): Promise<boolean> {
    const l = this.lockable(await this.resolve());
    return l ? l.biometricAvailable() : false;
  }

  async biometricStatus(): Promise<BiometricStatus> {
    const l = this.lockable(await this.resolve());
    if (l) return l.biometricStatus();
    return { state: 'no_hardware', biometryType: '', reason: 'This vault has no lock.', code: '' } as BiometricStatus;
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
