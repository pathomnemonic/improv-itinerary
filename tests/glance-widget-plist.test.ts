// GlanceWidget bundle identifier (Dec 4, 2026): the first TestFlight
// archive failed ValidateEmbeddedBinary with "Embedded Binary Bundle
// Identifier: (null)". The widget target's build settings carried the
// right PRODUCT_BUNDLE_IDENTIFIER all along (its signing entitlements
// showed 98SK474T3G.com.improvitinerary.app.GlanceWidget), but the
// target is built with GENERATE_INFOPLIST_FILE off, so Xcode only
// expands build settings into keys that already exist in the widget's
// Info.plist, and that plist had no CFBundleIdentifier key at all.
// These pins keep the plist, the generator script, and the App ID in
// agreement so the archived appex always carries its identifier.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const plist = readFileSync(
  join(process.cwd(), 'ios/App/GlanceWidget/Info.plist'),
  'utf8',
);
const generator = readFileSync(
  join(process.cwd(), 'scripts/ios/add_widget_target.rb'),
  'utf8',
);

describe('the widget Info.plist carries its bundle identifier', () => {
  it('sets CFBundleIdentifier from the target build setting', () => {
    expect(plist).toContain('<key>CFBundleIdentifier</key>');
    expect(plist).toContain('<string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>');
  });

  it('keeps the WidgetKit extension point', () => {
    expect(plist).toContain('<key>NSExtensionPointIdentifier</key>');
    expect(plist).toContain('com.apple.widgetkit-extension');
  });
});

describe('the generator gives the widget target the matching identifier', () => {
  it('derives the widget id from the App id plus the GlanceWidget suffix', () => {
    expect(generator).toContain("WIDGET_ID_SUFFIX = 'GlanceWidget'");
    expect(generator).toContain('widget_id = "#{bundle_id}.#{WIDGET_ID_SUFFIX}"');
    expect(generator).toContain(
      "c.build_settings['PRODUCT_BUNDLE_IDENTIFIER'] = widget_id",
    );
  });

  it('refuses to build a widget whose plist lacks the identifier key', () => {
    expect(generator).toContain('<key>CFBundleIdentifier</key>');
    expect(generator).toContain('GENERATE_INFOPLIST_FILE');
  });
});
