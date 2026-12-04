import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

// The native half of the photo library seam (src/services/media-library.ts)
// is app local plugin code in both native projects, following the
// WidgetBridgePlugin pattern. These pins keep the two sides of the
// bridge from drifting apart: the web layer looks the plugin up as
// Capacitor.Plugins.TripMediaLibrary and calls requestPermission,
// list and read with the shapes PluginPort declares.
const swift = readFileSync('ios/App/App/TripMediaLibraryPlugin.swift', 'utf8');
const kotlin = readFileSync('android/app/src/main/java/com/improvitinerary/app/TripMediaLibraryPlugin.kt', 'utf8');
const mainActivity = readFileSync('android/app/src/main/java/com/improvitinerary/app/MainActivity.java', 'utf8');
const pbxproj = readFileSync('ios/App/App.xcodeproj/project.pbxproj', 'utf8');
const infoPlist = readFileSync('ios/App/App/Info.plist', 'utf8');

describe('the TripMediaLibrary native plugin', () => {
  it('registers under the name the web seam looks up, on both platforms', () => {
    expect(swift).toContain('jsName = "TripMediaLibrary"');
    expect(kotlin).toContain('@CapacitorPlugin(\n    name = "TripMediaLibrary"');
    expect(mainActivity).toContain('registerPlugin(TripMediaLibraryPlugin.class)');
    expect(pbxproj).toContain('TripMediaLibraryPlugin.swift in Sources');
  });

  it('exposes the three methods the seam calls, on both platforms', () => {
    for (const method of ['requestPermission', 'list', 'read']) {
      expect(swift).toContain(`CAPPluginMethod(name: "${method}"`);
      expect(kotlin).toContain(`fun ${method}(call: PluginCall)`);
    }
  });

  it('answers in the shapes the seam parses', () => {
    // requestPermission resolves { granted }, list resolves
    // { assets: [{ id, name, takenAt, lat, lng }] }, read resolves
    // { base64, mimeType }.
    expect(swift).toContain('"granted"');
    expect(swift).toContain('"assets"');
    expect(swift).toContain('"base64"');
    expect(swift).toContain('"mimeType"');
    expect(kotlin).toContain('"granted"');
    expect(kotlin).toContain('"assets"');
    expect(kotlin).toContain('"base64"');
    expect(kotlin).toContain('"mimeType"');
  });

  it('carries the iOS photo library usage string the prompt needs', () => {
    expect(infoPlist).toContain('NSPhotoLibraryUsageDescription');
  });
});
