// Vault locking: a session gate in front of a VaultService.
//
// The vault starts LOCKED on app start. While locked, every operation
// that touches document data (attach, list, open, delete,
// linkDocumentToItem, documentForItem) throws VaultLockedError.
// storageStatus is exempt: it reports platform storage figures only,
// never document data.
//
// Honest model: WebAuthn here is a presence and identity gate for
// releasing access through this service for the session. It does not
// derive, wrap, or otherwise protect the data key (see vault-crypto.ts
// for what protects the bytes). When no platform authenticator is
// available, unlock() still succeeds but reports method 'none', and the
// UI must say plainly what it knows about why biometric unlock is not
// running, without a definitive claim it cannot back up. Encryption at
// rest is unaffected either way: the bytes in the store are ciphertext
// in both cases.
//
// Idle relock: activity stamps are checked on every guarded call; once
// the idle window passes, the service locks itself before serving the
// call. There is no background timer, so a vault left open on screen
// relocks at the next interaction rather than mid view.
//
// Session generation: lock() bumps a generation counter. Every
// guarded method captures the generation before awaiting the inner
// call and re checks it after; a lock that lands mid await ends the
// session the operation started in, so the operation fails with
// VaultLockedError instead of completing (open handing back a blob,
// attach finishing its write) under a vault the traveler just locked.
// unlock() captures the generation the same way, so a lock issued
// while the biometric prompt is open wins over the pending unlock.

import {
  EngineVaultService,
  IndexedDbVaultEngine,
  type AttachInput,
  type StorageStatus,
  type VaultDocument,
  type VaultQuery,
  type VaultService,
} from './vault';
import { EncryptedVaultEngine, KeyVault } from './vault-crypto';

export class VaultLockedError extends Error {
  constructor() {
    super('The documents vault is locked');
    this.name = 'VaultLockedError';
  }
}

export function isVaultLockedError(err: unknown): boolean {
  return err instanceof VaultLockedError;
}

export type UnlockMethod = 'biometric' | 'pin' | 'none';

export interface UnlockResult {
  method: UnlockMethod;
}

/**
 * Defect 14: the structured biometric status the gate reports to the
 * locking service and from there to the UI. No field is discarded.
 *
 * States:
 *   'available'    — biometrics can run right now.
 *   'no_hardware'  — the device has no biometric sensor.
 *   'not_enrolled' — hardware present, nothing enrolled.
 *   'locked_out'   — too many failures; try again later.
 *   'unavailable'  — the plugin reported unavailable with an
 *                     inconclusive code (may be transient).
 *   'bridge_error' — the bridge threw; the check did not complete.
 */
export type BiometricState =
  | 'available'
  | 'no_hardware'
  | 'not_enrolled'
  | 'locked_out'
  | 'unavailable'
  | 'bridge_error';

export interface BiometricStatus {
  state: BiometricState;
  biometryType: string;
  reason: string;
  code: string;
}

// The gate is an interface so tests inject a fake; production uses
// WebAuthnGate below (web) or NativeBiometricGate (native).
export interface BiometricGate {
  // True when a platform authenticator check can actually run.
  isAvailable(): Promise<boolean>;
  // The full biometric status. Gates that do not support it return
  // a status derived from isAvailable().
  biometricStatus(): Promise<BiometricStatus>;
  // Resolves after the check passes (or, when unavailable, immediately
  // with method 'none'). Rejects when the user cancels or fails the
  // check, leaving the vault locked.
  unlock(): Promise<UnlockResult>;
}

export class UnavailableGate implements BiometricGate {
  async isAvailable(): Promise<boolean> {
    return false;
  }
  async biometricStatus(): Promise<BiometricStatus> {
    return { state: 'no_hardware', biometryType: 'none', reason: '', code: '' };
  }
  async unlock(): Promise<UnlockResult> {
    return { method: 'none' };
  }
}

// --- WebAuthn gate ---------------------------------------------------

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface WebAuthnGateOptions {
  storage?: KeyValueStorage;
  credentialsApi?: CredentialsContainer;
  // Test seam: replaces the platform availability probe.
  platformAuthenticatorAvailable?: () => Promise<boolean>;
}

const CREDENTIAL_ID_KEY = 'daybench-vault-credential-id';

function toBase64Url(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (const b of view) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const s = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(s.length));
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function randomBytes(n: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(n));
  globalThis.crypto.getRandomValues(out);
  return out;
}

export class WebAuthnGate implements BiometricGate {
  private readonly storage: KeyValueStorage | undefined;
  private readonly credentialsApi: CredentialsContainer | undefined;
  private readonly platformProbe: (() => Promise<boolean>) | undefined;

  constructor(options: WebAuthnGateOptions = {}) {
    this.storage =
      options.storage ??
      (typeof localStorage !== 'undefined' ? localStorage : undefined);
    this.credentialsApi =
      options.credentialsApi ??
      (typeof navigator !== 'undefined' ? navigator.credentials : undefined);
    this.platformProbe = options.platformAuthenticatorAvailable;
  }

  async isAvailable(): Promise<boolean> {
    if (typeof PublicKeyCredential === 'undefined' || !this.credentialsApi) return false;
    if (this.platformProbe) {
      try {
        return await this.platformProbe();
      } catch {
        return false;
      }
    }
    if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      try {
        return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      } catch {
        return false;
      }
    }
    return true;
  }

  async biometricStatus(): Promise<BiometricStatus> {
    try {
      const available = await this.isAvailable();
      if (available) {
        return { state: 'available', biometryType: 'webauthn', reason: '', code: '' };
      }
      // WebAuthn cannot distinguish no hardware from not enrolled, so
      // report the least definitive state.
      return { state: 'unavailable', biometryType: 'webauthn', reason: 'Platform authenticator not available.', code: 'webauthnUnavailable' };
    } catch (err) {
      return {
        state: 'bridge_error',
        biometryType: 'webauthn',
        reason: err instanceof Error ? err.message : 'WebAuthn check failed.',
        code: 'webauthnException',
      };
    }
  }

  async unlock(): Promise<UnlockResult> {
    if (!(await this.isAvailable()) || !this.credentialsApi) {
      return { method: 'none' };
    }
    const storedId = this.storage?.getItem(CREDENTIAL_ID_KEY) ?? null;
    if (!storedId) {
      // First unlock on this device: creating the credential itself
      // requires user verification, so creation IS the check. The
      // credential is never sent anywhere; it exists only so later
      // unlocks have something to assert against.
      const created = (await this.credentialsApi.create({
        publicKey: {
          challenge: randomBytes(32),
          rp: { name: 'Improv Itinerary' },
          user: {
            id: randomBytes(16),
            name: 'vault',
            displayName: 'Documents vault',
          },
          pubKeyCredParams: [
            { type: 'public-key', alg: -7 },
            { type: 'public-key', alg: -257 },
          ],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required',
          },
          timeout: 60_000,
        },
      })) as PublicKeyCredential | null;
      if (!created) throw new Error('Biometric unlock was cancelled');
      this.storage?.setItem(CREDENTIAL_ID_KEY, toBase64Url(created.rawId));
      return { method: 'biometric' };
    }
    const assertion = await this.credentialsApi.get({
      publicKey: {
        challenge: randomBytes(32),
        allowCredentials: [
          { type: 'public-key', id: fromBase64Url(storedId) },
        ],
        userVerification: 'required',
        timeout: 60_000,
      },
    });
    if (!assertion) throw new Error('Biometric unlock was cancelled');
    return { method: 'biometric' };
  }
}

// --- Locking service -------------------------------------------------

export const DEFAULT_IDLE_LOCK_MS = 5 * 60 * 1000;

export interface LockingVaultServiceOptions {
  gate: BiometricGate;
  // Milliseconds of inactivity before auto relock. 0 disables.
  idleLockMs?: number;
  // Millisecond clock, injected for tests.
  nowMs?: () => number;
}

export interface LockableVaultService extends VaultService {
  isUnlocked(): boolean;
  unlock(): Promise<UnlockResult>;
  lock(): void;
  // How the current session was unlocked, or null while locked.
  unlockMethod(): UnlockMethod | null;
  // Whether the gate can actually run a biometric check.
  biometricAvailable(): Promise<boolean>;
  // Defect 14: the full biometric status.
  biometricStatus(): Promise<BiometricStatus>;
}

export class LockingVaultService implements LockableVaultService {
  private readonly inner: VaultService;
  private readonly gate: BiometricGate;
  private readonly idleLockMs: number;
  private readonly nowMs: () => number;
  private unlocked = false;
  private method: UnlockMethod | null = null;
  private lastActivityMs = 0;
  // Bumped by every lock(); see the session generation note above.
  private generation = 0;

  constructor(inner: VaultService, options: LockingVaultServiceOptions) {
    this.inner = inner;
    this.gate = options.gate;
    this.idleLockMs = options.idleLockMs ?? DEFAULT_IDLE_LOCK_MS;
    this.nowMs = options.nowMs ?? (() => Date.now());
  }

  isUnlocked(): boolean {
    this.applyIdleLock();
    return this.unlocked;
  }

  async unlock(): Promise<UnlockResult> {
    if (this.isUnlocked()) {
      return { method: this.method ?? 'none' };
    }
    const generation = this.generation;
    const result = await this.gate.unlock();
    if (generation !== this.generation) {
      // A lock landed while the gate prompt was open. The explicit
      // lock wins: stay locked instead of applying the stale unlock.
      throw new VaultLockedError();
    }
    this.unlocked = true;
    this.method = result.method;
    this.touch();
    return result;
  }

  lock(): void {
    this.generation++;
    this.unlocked = false;
    this.method = null;
  }

  unlockMethod(): UnlockMethod | null {
    return this.isUnlocked() ? this.method : null;
  }

  async biometricAvailable(): Promise<boolean> {
    try {
      return await this.gate.isAvailable();
    } catch {
      return false;
    }
  }

  async biometricStatus(): Promise<BiometricStatus> {
    try {
      return await this.gate.biometricStatus();
    } catch {
      return {
        state: 'bridge_error',
        biometryType: 'none',
        reason: 'The biometric check did not complete.',
        code: 'gateBridgeError',
      };
    }
  }

  async attach(file: Blob, input: AttachInput): Promise<VaultDocument> {
    const generation = this.captureSession();
    const doc = await this.inner.attach(file, input);
    try {
      this.assertSession(generation);
      this.assertUnlocked();
    } catch (err) {
      // The write landed under a vault that locked meanwhile: take it back,
      // so "locked" means nothing was stored (debug pass M13).
      try {
        await this.inner.delete(doc.id);
      } catch {
        /* the lock error is the one to report */
      }
      throw err;
    }
    this.touch();
    return doc;
  }

  async list(query: VaultQuery): Promise<VaultDocument[]> {
    const generation = this.captureSession();
    const docs = await this.inner.list(query);
    // Recheck after the await: a lock that landed while the inner
    // list was in flight (the Lock button, the idle window passing
    // mid call) must not let this call hand document metadata to a
    // caller that would render it into a now locked view. Throwing
    // here routes the view to its lock screen instead (slice 14b
    // claim 1). The generation check catches an explicit lock; the
    // unlocked check catches the idle window passing mid call.
    this.assertSession(generation);
    this.assertUnlocked();
    this.touch();
    return docs;
  }

  async open(id: string): Promise<Blob> {
    const generation = this.captureSession();
    const blob = await this.inner.open(id);
    this.assertSession(generation);
    this.assertUnlocked();
    this.touch();
    return blob;
  }

  async delete(id: string): Promise<void> {
    const generation = this.captureSession();
    await this.inner.delete(id);
    // The deletion has already happened, so it is reported as done: telling
    // the traveler it failed would leave them believing the document is
    // still there (debug pass M13). Nothing is handed back, so nothing leaks.
    if (this.generation === generation && this.isUnlocked()) this.touch();
  }

  async linkDocumentToItem(
    id: string,
    itemId: string | null,
    placement?: { tripId?: string; dayId?: string | null; itemId?: string | null },
  ): Promise<VaultDocument> {
    const generation = this.captureSession();
    const doc = await this.inner.linkDocumentToItem(id, itemId, placement);
    this.assertSession(generation);
    this.assertUnlocked();
    this.touch();
    return doc;
  }

  async documentForItem(tripId: string, itemId: string): Promise<VaultDocument | null> {
    const generation = this.captureSession();
    const doc = await this.inner.documentForItem(tripId, itemId);
    this.assertSession(generation);
    this.assertUnlocked();
    this.touch();
    return doc;
  }

  vaultRecoveryInfo(): import('./vault').VaultRecoveryInfo | null {
    // Exempt from the lock, like storageStatus: the signal carries no
    // document data (reason, time, length, quarantine path only), and
    // a locked vault is exactly when startup needs to read it.
    const info = this.inner.vaultRecoveryInfo?.() ?? null;
    return info ? { ...info } : null;
  }

  async storageStatus(): Promise<StorageStatus> {
    return this.inner.storageStatus();
  }

  private applyIdleLock(): void {
    if (
      this.unlocked &&
      this.idleLockMs > 0 &&
      this.nowMs() - this.lastActivityMs > this.idleLockMs
    ) {
      this.lock();
    }
  }

  private assertUnlocked(): void {
    this.applyIdleLock();
    if (!this.unlocked) throw new VaultLockedError();
  }

  // Entry half of the generation check: assert the session is live
  // and remember which generation it belongs to.
  private captureSession(): number {
    this.assertUnlocked();
    return this.generation;
  }

  // Exit half: a lock that landed during the await bumped the
  // generation, so this operation's session is over and its result
  // (a blob from open, a finished write from attach) must not be
  // delivered as if the vault were still unlocked.
  private assertSession(generation: number): void {
    if (generation !== this.generation) throw new VaultLockedError();
  }

  private touch(): void {
    this.lastActivityMs = this.nowMs();
  }
}

// The app's construction site: IndexedDB engine, encrypted at rest,
// behind the locking service with the WebAuthn gate. Starts locked.
export function createLockedIndexedDbVault(): LockingVaultService {
  const engine = new EncryptedVaultEngine(new IndexedDbVaultEngine(), new KeyVault());
  const service = new EngineVaultService({ engine });
  return new LockingVaultService(service, { gate: new WebAuthnGate() });
}
