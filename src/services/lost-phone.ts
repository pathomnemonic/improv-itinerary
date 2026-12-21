// Lost phone recovery service: enable, refresh, restore, disable.
// Follows the port, service, factory, and lazy getter shape of
// src/services/email-inbox.ts.
//
// The recovery code is 16 random bytes, never sent to the server,
// never stored server side, never logged. On the device it is kept
// only in the device-local (never synced) settings seam.

import { createSupabaseClient } from './supabase-client';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createBackup, restoreBackup, type RestoreResult } from './backup';
import {
  generateRecoveryCode,
  formatRecoveryCode,
  parseRecoveryCode,
  encryptRestore,
  decryptRestore,
} from '../core/restore-crypto';
import type { Store } from './store';

// ---------------------------------------------------------------------------
// Interfaces
// ---------------------------------------------------------------------------

export interface RestoreStatus {
  exists: boolean;
  bytes?: number;
  updatedAt?: string;
}

export interface LostPhonePort {
  status(): Promise<RestoreStatus>;
  uploadUrl(): Promise<{ signedUrl: string; path: string }>;
  downloadUrl(): Promise<{ signedUrl: string }>;
  remove(): Promise<void>;
}

export interface LostPhoneService {
  enable(store: Store): Promise<{ formattedCode: string }>;
  refresh(store: Store): Promise<void>;
  restore(formattedCode: string, store: Store): Promise<RestoreResult>;
  disable(): Promise<void>;
  status(): Promise<RestoreStatus | { exists: false; unavailable: true }>;
}

// Device-local settings key for the held recovery code.
const RECOVERY_CODE_SETTING_ID = 'lost-phone:recovery-code';

// ---------------------------------------------------------------------------
// Settings seam helpers
// ---------------------------------------------------------------------------

interface DeviceLocalSettings {
  get(id: string): string | null;
  set(id: string, value: string): void;
  remove(id: string): void;
}

/** Default device-local settings using localStorage. */
function defaultDeviceSettings(): DeviceLocalSettings {
  return {
    get(id: string): string | null {
      try {
        return localStorage.getItem(id);
      } catch {
        return null;
      }
    },
    set(id: string, value: string): void {
      try {
        localStorage.setItem(id, value);
      } catch {
        // Device storage full or unavailable; the code was returned
        // to the caller in memory. Refresh will refuse until the
        // traveler re-enables.
      }
    },
    remove(id: string): void {
      try {
        localStorage.removeItem(id);
      } catch {
        // Best effort.
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Port: Supabase Edge Function
// ---------------------------------------------------------------------------

class SupabaseLostPhonePort implements LostPhonePort {
  constructor(private readonly client: SupabaseClient) {}

  private async invoke(action: string): Promise<Record<string, unknown>> {
    const { data, error } = await this.client.functions.invoke('improv-restore', {
      body: { action },
    });
    if (error) throw error;
    return (data ?? {}) as Record<string, unknown>;
  }

  async status(): Promise<RestoreStatus> {
    const data = await this.invoke('status');
    if (!data.exists) return { exists: false };
    return {
      exists: true,
      bytes: typeof data.bytes === 'number' ? data.bytes : undefined,
      updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : undefined,
    };
  }

  async uploadUrl(): Promise<{ signedUrl: string; path: string }> {
    const data = await this.invoke('uploadUrl');
    return {
      signedUrl: data.signedUrl as string,
      path: data.path as string,
    };
  }

  async downloadUrl(): Promise<{ signedUrl: string }> {
    const data = await this.invoke('downloadUrl');
    return { signedUrl: data.signedUrl as string };
  }

  async remove(): Promise<void> {
    await this.invoke('remove');
  }
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

const MAX_CIPHERTEXT_BYTES = 5242880;

export class DefaultLostPhoneService implements LostPhoneService {
  private readonly port: LostPhonePort;
  private readonly settings: DeviceLocalSettings;

  constructor(port: LostPhonePort, settings?: DeviceLocalSettings) {
    this.port = port;
    this.settings = settings ?? defaultDeviceSettings();
  }

  async enable(store: Store): Promise<{ formattedCode: string }> {
    const code = generateRecoveryCode();
    const formatted = formatRecoveryCode(code);

    const { json: backupJson } = await createBackup(store);
    const plaintext = new TextEncoder().encode(backupJson);

    if (plaintext.byteLength > MAX_CIPHERTEXT_BYTES) {
      throw new Error(
        'Your backup is too large for the recovery file. Remove some trips and try again.',
      );
    }

    const ciphertext = await encryptRestore(code, plaintext.buffer);

    // Upload through signed URL.
    const { signedUrl, path } = await this.port.uploadUrl();
    const uploadResponse = await fetch(signedUrl, {
      method: 'PUT',
      body: ciphertext,
      headers: { 'Content-Type': 'application/octet-stream' },
    });
    if (!uploadResponse.ok) {
      throw new Error('Could not upload the recovery file. Try again.');
    }

    // Store the code on device (device-local only, never synced).
    this.settings.set(RECOVERY_CODE_SETTING_ID, formatted);

    return { formattedCode: formatted };
  }

  async refresh(store: Store): Promise<void> {
    const heldCode = this.settings.get(RECOVERY_CODE_SETTING_ID);
    if (!heldCode) {
      throw new Error(
        'No recovery code is held on this device. Enable the recovery feature again and print a new card.',
      );
    }

    const code = parseRecoveryCode(heldCode);
    if (!code) {
      throw new Error(
        'The held recovery code is invalid. Enable the recovery feature again and print a new card.',
      );
    }

    const { json: backupJson } = await createBackup(store);
    const plaintext = new TextEncoder().encode(backupJson);

    if (plaintext.byteLength > MAX_CIPHERTEXT_BYTES) {
      throw new Error(
        'Your backup is too large for the recovery file. Remove some trips and try again.',
      );
    }

    const ciphertext = await encryptRestore(code, plaintext.buffer);

    const { signedUrl } = await this.port.uploadUrl();
    const uploadResponse = await fetch(signedUrl, {
      method: 'PUT',
      body: ciphertext,
      headers: { 'Content-Type': 'application/octet-stream' },
    });
    if (!uploadResponse.ok) {
      throw new Error('Could not upload the recovery file. Try again.');
    }
  }

  async restore(formattedCode: string, store: Store): Promise<RestoreResult> {
    const code = parseRecoveryCode(formattedCode);
    if (!code) {
      return { ok: false, reason: 'That does not look like a recovery code.' };
    }

    let signedUrl: string;
    try {
      const urlData = await this.port.downloadUrl();
      signedUrl = urlData.signedUrl;
    } catch {
      return { ok: false, reason: 'Could not reach the recovery file. Check your connection and try again.' };
    }

    const response = await fetch(signedUrl);
    if (!response.ok) {
      return { ok: false, reason: 'The recovery file could not be downloaded. It may have been removed.' };
    }

    const ciphertext = await response.arrayBuffer();

    let plaintext: ArrayBuffer;
    try {
      plaintext = await decryptRestore(code, ciphertext);
    } catch (e) {
      const message = e instanceof Error ? e.message : '';
      if (message === 'Wrong recovery code') {
        return { ok: false, reason: 'Wrong recovery code. Check the card and try again.' };
      }
      return { ok: false, reason: 'The recovery file could not be read.' };
    }

    const text = new TextDecoder().decode(plaintext);
    return restoreBackup(store, text);
  }

  async disable(): Promise<void> {
    try {
      await this.port.remove();
    } catch {
      // Best effort: the server copy may already be gone.
    }
    this.settings.remove(RECOVERY_CODE_SETTING_ID);
  }

  async status(): Promise<RestoreStatus | { exists: false; unavailable: true }> {
    try {
      return await this.port.status();
    } catch {
      return { exists: false, unavailable: true };
    }
  }
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

let _lazyService: LostPhoneService | null = null;

export function createLostPhonePort(client: SupabaseClient): LostPhonePort {
  return new SupabaseLostPhonePort(client);
}

export function createLostPhoneService(port: LostPhonePort): LostPhoneService {
  return new DefaultLostPhoneService(port);
}

export async function getDefaultLostPhoneService(): Promise<LostPhoneService | null> {
  const client = createSupabaseClient();
  if (!client) return null;
  const { data } = await client.auth.getUser();
  if (!data?.user) return null;
  if (_lazyService) return _lazyService;
  _lazyService = new DefaultLostPhoneService(new SupabaseLostPhonePort(client));
  return _lazyService;
}

export function resetLostPhoneService(): void {
  _lazyService = null;
}
