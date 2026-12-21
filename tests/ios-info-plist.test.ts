import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// iOS ends the app the moment it touches a protected resource without a usage string, and App
// Review rejects strings that are missing or empty. These tie the plist to what the web layer
// can actually trigger, so a new capability cannot ship without its string.

const plist = readFileSync('ios/App/App/Info.plist', 'utf8');
const manifest = readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8');

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) sourceFiles(p, out);
    else if (p.endsWith('.ts')) out.push(p);
  }
  return out;
}
const src = sourceFiles('src').map((f) => readFileSync(f, 'utf8')).join('\n');

function stringFor(key: string): string | null {
  const m = new RegExp('<key>' + key + '</key>\\s*<string>([^<]*)</string>').exec(plist);
  return m ? m[1].trim() : null;
}

describe('iOS usage descriptions', () => {
  it('a camera string exists when any file input opens the camera', () => {
    expect(/capture="(environment|user)"/.test(src)).toBe(true);
    const s = stringFor('NSCameraUsageDescription');
    expect(s && s.length > 30).toBe(true);
  });
  it('Face ID, location and photo library strings exist and say why', () => {
    for (const k of ['NSFaceIDUsageDescription', 'NSLocationWhenInUseUsageDescription', 'NSPhotoLibraryUsageDescription']) {
      const s = stringFor(k);
      expect(s && s.length > 30, k).toBe(true);
    }
  });
  it('never asks for always-on location on iOS; Android background location is the fog fork opt in only', () => {
    expect(plist).not.toContain('NSLocationAlwaysAndWhenInUseUsageDescription');
    expect(plist).not.toContain('NSLocationAlwaysUsageDescription');
    expect(plist).not.toMatch(/<string>location<\/string>/);
    // Android differs by settled design (fog of war upgrade, Dec 21,
    // 2026): ACCESS_BACKGROUND_LOCATION is declared and is asked only
    // from the recording control, after the in app disclosure, for a
    // trip the traveler turned recording on for. iOS background
    // recording is not built, so no Always string exists there.
    expect(manifest).toContain('ACCESS_BACKGROUND_LOCATION');
  });
  it('declares no microphone, speech or contacts use the web layer cannot reach on iOS', () => {
    // Speech and contacts pickers are web APIs WKWebView does not provide; if a native plugin
    // ever calls them, the matching string must be added with it.
    expect(plist).not.toContain('NSMicrophoneUsageDescription');
    expect(src).not.toMatch(/from '@capacitor-community\/(speech-recognition|contacts)'/);
  });
});
