import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

// The screen brightness seam (src/services/capabilities.ts) looks the
// plugin up as Capacitor.Plugins.ScreenBrightness and calls
// getBrightness and setBrightness. The community plugin of that name
// is the native half: these pins keep the dependency declared, so a
// fresh install carries it into the Capacitor projects at sync time,
// and keep the lookup name in the seam from drifting away from the
// plugin's registered name.
const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as {
  dependencies: Record<string, string>;
};
const capabilities = readFileSync('src/services/capabilities.ts', 'utf8');

describe('the ScreenBrightness community plugin wiring', () => {
  it('is a declared dependency, at the Capacitor 8 line', () => {
    expect(pkg.dependencies['@capacitor-community/screen-brightness']).toBe('^8.0.0');
  });

  it('is looked up under the name the plugin registers', () => {
    expect(capabilities).toContain("Plugins?.['ScreenBrightness']");
    expect(capabilities).toContain('getBrightness');
    expect(capabilities).toContain('setBrightness');
  });
});
