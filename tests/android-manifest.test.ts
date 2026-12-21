import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The Android manifest is the contract with the OS: a permission the code
// needs but the manifest lacks fails silently on a device (the precise
// location miss was exactly that). The set below is deliberate; adding or
// removing a permission means editing this list on purpose.
const root = join(__dirname, '..');
const manifest = readFileSync(join(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
const declared = [...manifest.matchAll(/<uses-permission\s+android:name="android\.permission\.([A-Z_]+)"/g)].map((m) => m[1]);

describe('AndroidManifest permissions', () => {
  it('declares exactly the permissions the app uses', () => {
    expect([...declared].sort()).toEqual(
      [
        'ACCESS_BACKGROUND_LOCATION',
        'ACCESS_COARSE_LOCATION',
        'ACCESS_FINE_LOCATION',
        'CAMERA',
        'INTERNET',
        // NFC (F12 sensors): the NfcBridge tap to share and tap to
        // read. Added on purpose with the F12 landing; the manifest
        // pairs it with a uses-feature entry at required false, so a
        // phone with no NFC still installs the app.
        'NFC',
        'READ_EXTERNAL_STORAGE',
        'READ_MEDIA_IMAGES',
        'SET_WALLPAPER',
      ].sort(),
    );
  });
  it('asks for precise location together with approximate (Android 12 lets the traveler pick approximate)', () => {
    expect(declared).toContain('ACCESS_FINE_LOCATION');
    expect(declared).toContain('ACCESS_COARSE_LOCATION');
  });
  it('legacy storage read is capped at API 32', () => {
    expect(manifest).toMatch(/READ_EXTERNAL_STORAGE"\s+android:maxSdkVersion="32"/);
  });
  it('the notification small icon exists as a drawable and the config names it', () => {
    expect(existsSync(join(root, 'android/app/src/main/res/drawable/ic_notification.xml'))).toBe(true);
    expect(readFileSync(join(root, 'capacitor.config.ts'), 'utf8')).toContain("smallIcon: 'ic_notification'");
  });
});
