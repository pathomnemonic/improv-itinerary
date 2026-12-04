import { describe, expect, it } from 'vitest';
import { PluginScreenBrightnessService } from '../src/services/capabilities';

describe('screen brightness for a scanned ticket', () => {
  it('raises to full and restores the earlier level, once', async () => {
    const calls: number[] = [];
    const svc = new PluginScreenBrightnessService({
      getBrightness: async () => ({ brightness: 0.4 }),
      setBrightness: async ({ brightness }) => void calls.push(brightness),
    });
    expect(svc.isSupported()).toBe(true);
    expect(await svc.boost()).toBe(true);
    expect(await svc.boost()).toBe(true);
    await svc.restore();
    await svc.restore();
    expect(calls).toEqual([1, 1, 0.4]);
  });
  it('is unsupported without a plugin and never throws', async () => {
    const svc = new PluginScreenBrightnessService();
    expect(svc.isSupported()).toBe(false);
    expect(await svc.boost()).toBe(false);
    await svc.restore();
    const bad = new PluginScreenBrightnessService({ getBrightness: async () => { throw new Error('x'); }, setBrightness: async () => undefined });
    expect(await bad.boost()).toBe(false);
  });
});
