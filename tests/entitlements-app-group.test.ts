// G2: the committed App.entitlements carries the App Group.

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('G2: App.entitlements App Group', () => {
  const entitlements = readFileSync(
    resolve(__dirname, '../ios/App/App/App.entitlements'),
    'utf-8',
  );

  it('carries com.apple.security.application-groups', () => {
    expect(entitlements).toContain('com.apple.security.application-groups');
  });

  it('carries group.com.improvitinerary.app', () => {
    expect(entitlements).toContain('group.com.improvitinerary.app');
  });
});

describe('G2: build script skip-when-present', () => {
  const script = readFileSync(
    resolve(__dirname, '../scripts/ios/add_widget_target.rb'),
    'utf-8',
  );

  it('the build script checks for the group before adding it', () => {
    expect(script).toContain('unless text.include?(APP_GROUP)');
  });
});
