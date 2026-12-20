import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';

/**
 * Gate: the notification smallIcon named in capacitor.config.ts must
 * exist as a drawable resource in the Android project, and the
 * schedule-time constants in notify-capacitor.ts must agree with the
 * config. This catches the class of "artwork wired in config but the
 * file is missing" and "config and runtime disagree on the name."
 */
describe('Notification icon drawable gate', () => {
  // Read the Capacitor config to extract the configured smallIcon name.
  const configPath = resolve(__dirname, '..', 'capacitor.config.ts');
  const configText = readFileSync(configPath, 'utf-8');

  it('capacitor.config.ts declares a LocalNotifications smallIcon', () => {
    expect(configText).toMatch(/smallIcon\s*:\s*['"][^'"]+['"]/);
  });

  it('capacitor.config.ts declares a LocalNotifications iconColor', () => {
    expect(configText).toMatch(/iconColor\s*:\s*['"]#[0-9A-Fa-f]+['"]/);
  });

  it('the named smallIcon drawable exists on disk', () => {
    const match = configText.match(/smallIcon\s*:\s*['"]([^'"]+)['"]/);
    expect(match).toBeTruthy();
    const drawableName = match![1];
    const drawablePath = resolve(
      __dirname,
      '..',
      'android',
      'app',
      'src',
      'main',
      'res',
      'drawable',
      `${drawableName}.xml`,
    );
    expect(
      existsSync(drawablePath),
      `Drawable resource ${drawableName}.xml must exist at ${drawablePath}`,
    ).toBe(true);
  });

  it('notify-capacitor.ts schedule-time icon matches the config', () => {
    const notifyPath = resolve(__dirname, '..', 'src', 'services', 'notify-capacitor.ts');
    const notifyText = readFileSync(notifyPath, 'utf-8');

    // Extract the config smallIcon value.
    const configMatch = configText.match(/smallIcon\s*:\s*['"]([^'"]+)['"]/);
    expect(configMatch).toBeTruthy();

    // The service file must use the same drawable name.
    expect(notifyText).toContain(configMatch![1]);

    // Extract the config iconColor value.
    const colorMatch = configText.match(/iconColor\s*:\s*['"]([^'"]+)['"]/);
    expect(colorMatch).toBeTruthy();

    // The service file must use the same color.
    expect(notifyText).toContain(colorMatch![1]);
  });

  it('adaptive launcher icon foreground artwork exists', () => {
    const fgPath = resolve(
      __dirname,
      '..',
      'android',
      'app',
      'src',
      'main',
      'res',
      'mipmap-xxxhdpi',
      'ic_launcher_foreground.png',
    );
    expect(
      existsSync(fgPath),
      'Adaptive icon foreground drawable must exist',
    ).toBe(true);
  });

  it('adaptive launcher icon XML references the foreground drawable', () => {
    const launcherPath = resolve(
      __dirname,
      '..',
      'android',
      'app',
      'src',
      'main',
      'res',
      'mipmap-anydpi-v26',
      'ic_launcher.xml',
    );
    expect(existsSync(launcherPath), 'ic_launcher.xml must exist').toBe(true);
    const launcherText = readFileSync(launcherPath, 'utf-8');
    expect(launcherText).toContain('ic_launcher_foreground');
  });

  it('splash drawable exists', () => {
    const splashPath = resolve(
      __dirname,
      '..',
      'android',
      'app',
      'src',
      'main',
      'res',
      'drawable',
      'splash.png',
    );
    expect(
      existsSync(splashPath),
      'Splash drawable must exist',
    ).toBe(true);
  });
});
