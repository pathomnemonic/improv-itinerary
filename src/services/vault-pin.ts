// A PIN as the way into the documents vault and ticket wallet, for devices
// where the biometric check is missing, never prompts, or does not answer.
// Without it Unlock could grey out and do nothing, which leaves a traveler
// with no ticket at a gate. The PIN is a gate on this device's screen, kept as
// a salted hash; it is not the encryption key.
import type { BiometricGate, BiometricStatus, UnlockResult } from './vault-lock';

export const PIN_KEY = 'improv-itinerary.vault-pin';
export const PIN_MIN = 4;
export const PIN_MAX = 8;
const ITERATIONS = 100_000;

export interface PinStorage {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export function validPin(pin: string): boolean {
  return new RegExp('^\\d{' + PIN_MIN + ',' + PIN_MAX + '}$').test(pin);
}

function b64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
function unb64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function derive(pin: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, key, 256);
  return b64(new Uint8Array(bits));
}

export class PinStore {
  constructor(private readonly storage: PinStorage) {}

  has(): boolean {
    try {
      return !!this.storage.getItem(PIN_KEY);
    } catch {
      return false;
    }
  }

  async set(pin: string): Promise<void> {
    if (!validPin(pin)) throw new Error('A PIN is ' + PIN_MIN + ' to ' + PIN_MAX + ' digits.');
    const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
    const hash = await derive(pin, salt, ITERATIONS);
    this.storage.setItem(PIN_KEY, JSON.stringify({ salt: b64(salt), hash, iter: ITERATIONS }));
  }

  async verify(pin: string): Promise<boolean> {
    try {
      const rec = JSON.parse(this.storage.getItem(PIN_KEY) ?? 'null') as { salt: string; hash: string; iter: number } | null;
      if (!rec || !validPin(pin)) return false;
      return (await derive(pin, unb64(rec.salt), rec.iter)) === rec.hash;
    } catch {
      return false;
    }
  }

  clear(): void {
    try {
      this.storage.removeItem(PIN_KEY);
    } catch {
      // Nothing to clear.
    }
  }
}

/** Asks the traveler for a PIN. Resolves the PIN, or null when they cancel. */
export type PinPrompt = (opts: {
  mode: 'set' | 'enter';
  /** Why the PIN is being asked, in plain words. */
  note: string;
  verify?: (pin: string) => Promise<boolean>;
  /**
   * Offered on the enter screen: forget the PIN so a new one can be set, but
   * only after the traveler proves it is them. Resolves true once the PIN is
   * cleared, or a plain sentence saying why it was not.
   */
  onForgot?: () => Promise<true | string>;
}) => Promise<string | null>;

export class UnlockCancelled extends Error {
  constructor() {
    super('Unlock was cancelled');
  }
}

/**
 * Biometrics first where the device has them, bounded by a timeout so a
 * prompt that never appears cannot leave the button dead; the PIN otherwise.
 */
export class PinFallbackGate implements BiometricGate {
  constructor(
    private readonly primary: BiometricGate,
    private readonly pins: PinStore,
    private readonly prompt: PinPrompt,
    private readonly timeoutMs = 15_000,
    private readonly signedIn: () => boolean = () => false,
  ) {}

  /**
   * Forgot PIN is never a free reset. Where the device has biometrics the
   * traveler passes the device check first. Where it has none, the reset is
   * only offered to a traveler who is signed in to their account.
   */
  async resetPin(): Promise<true | string> {
    if (await this.primary.isAvailable().catch(() => false)) {
      try {
        const r = await Promise.race([
          this.primary.unlock(),
          new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), this.timeoutMs)),
        ]);
        if (r.method === 'none') return 'The device check did not confirm it is you. Try again.';
      } catch {
        return 'The device check did not confirm it is you. Try again.';
      }
    } else if (!this.signedIn()) {
      return 'To reset your PIN, sign in to your account first. This device has no fingerprint or face check to confirm it is you.';
    }
    this.pins.clear();
    return true;
  }

  isAvailable(): Promise<boolean> {
    return this.primary.isAvailable();
  }

  biometricStatus(): Promise<BiometricStatus> {
    return this.primary.biometricStatus();
  }

  async unlock(): Promise<UnlockResult> {
    let note = 'Choose a PIN to protect your documents and tickets on this device.';
    if (await this.primary.isAvailable().catch(() => false)) {
      try {
        return await Promise.race([
          this.primary.unlock(),
          new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), this.timeoutMs)),
        ]);
      } catch {
        note = 'The device check did not answer. Use your PIN.';
      }
    }
    if (this.pins.has()) {
      const pin = await this.prompt({
        mode: 'enter',
        note: note.startsWith('The device') ? note : 'Enter your PIN to unlock.',
        verify: (p) => this.pins.verify(p),
        onForgot: () => this.resetPin(),
      });
      if (pin !== null) return { method: 'pin' };
      // Forgot PIN clears it, and the traveler goes straight on to choose a new one.
      if (this.pins.has()) throw new UnlockCancelled();
      note = 'Choose a new PIN.';
    }
    const fresh = await this.prompt({ mode: 'set', note });
    if (fresh === null) throw new UnlockCancelled();
    await this.pins.set(fresh);
    return { method: 'pin' };
  }
}
