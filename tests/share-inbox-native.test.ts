import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';

// The native share extension and inbox plugins are the file route
// into the share view: the Web Share Target carries text and links
// only. These pins keep the four native pieces and the web seam
// (src/services/share-inbox.ts) agreeing on the plugin name, the one
// drain method, the manifest shape and the deposit routes.
const web = readFileSync('src/services/share-inbox.ts', 'utf8');
const app = readFileSync('src/ui/app.ts', 'utf8');
const swiftPlugin = readFileSync('ios/App/App/ShareInboxPlugin.swift', 'utf8');
const extension = readFileSync('ios/App/ShareExtension/ShareViewController.swift', 'utf8');
const extensionPlist = readFileSync('ios/App/ShareExtension/Info.plist', 'utf8');
const kotlinPlugin = readFileSync('android/app/src/main/java/com/improvitinerary/app/ShareInboxPlugin.kt', 'utf8');
const store = readFileSync('android/app/src/main/java/com/improvitinerary/app/ShareInboxStore.java', 'utf8');
const mainActivity = readFileSync('android/app/src/main/java/com/improvitinerary/app/MainActivity.java', 'utf8');
const manifest = readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8');
const pbxproj = readFileSync('ios/App/App.xcodeproj/project.pbxproj', 'utf8');
const codemagic = readFileSync('codemagic.yaml', 'utf8');

describe('the native share extension and inbox', () => {
  it('the web seam drains a plugin registered as ShareInbox on both platforms', () => {
    expect(web).toContain("Plugins?.['ShareInbox']");
    expect(web).toContain('takeShared');
    expect(swiftPlugin).toContain('jsName = "ShareInbox"');
    expect(swiftPlugin).toContain('CAPPluginMethod(name: "takeShared"');
    expect(kotlinPlugin).toContain('@CapacitorPlugin(name = "ShareInbox")');
    expect(kotlinPlugin).toContain('fun takeShared(call: PluginCall)');
    expect(mainActivity).toContain('registerPlugin(ShareInboxPlugin.class)');
    expect(pbxproj).toContain('ShareInboxPlugin.swift in Sources');
  });

  it('both deposit routes write the manifest shape the plugins drain', () => {
    for (const source of [extension, store]) {
      expect(source).toContain('shared-inbox');
      expect(source).toContain('inbox.json');
      expect(source).toContain('"file"');
    }
    expect(extension).toContain('group.com.improvitinerary.app');
    expect(swiftPlugin).toContain('group.com.improvitinerary.app');
    expect(store).toContain('ACTION_SEND');
    expect(store).toContain('ACTION_SEND_MULTIPLE');
    expect(mainActivity).toContain('ShareInboxStore.deposit');
  });

  it('the extension is a real share extension with a bundle identifier in its plist', () => {
    expect(extensionPlist).toContain('com.apple.share-services');
    expect(extensionPlist).toContain('<key>CFBundleIdentifier</key>');
    expect(extensionPlist).toContain('$(PRODUCT_BUNDLE_IDENTIFIER)');
    expect(extensionPlist).toContain('NSExtensionActivationSupportsFileWithMaxCount');
    expect(extensionPlist).toContain('NSExtensionActivationSupportsImageWithMaxCount');
    expect(existsSync('scripts/ios/add_share_extension.rb')).toBe(true);
    expect(codemagic).toContain('ruby scripts/ios/add_share_extension.rb');
    expect(codemagic).toContain('$BUNDLE_ID.ShareExtension');
  });

  it('Android advertises the SEND routes the store deposits', () => {
    expect(manifest).toContain('android.intent.action.SEND');
    expect(manifest).toContain('android.intent.action.SEND_MULTIPLE');
    expect(manifest).toContain('image/*');
  });

  it('the app routes the extension arrival and drains the inbox in the share view', () => {
    expect(app).toContain("'/share-target': () => {");
    expect(app).toContain('takeNativeShares()');
    expect(app).toContain('isTextLikeShareFile');
    expect(extension).toContain('com.improvitinerary.app://x/share-target');
  });
});
