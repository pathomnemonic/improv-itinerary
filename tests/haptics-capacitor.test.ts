import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ImpactStyle } from '@capacitor/haptics';
import { CapacitorHapticsService } from '../src/services/haptics-capacitor';

describe('CapacitorHapticsService.confirm', () => {
  it('does nothing off native', async () => {
    const impact = vi.fn(async () => {});
    const svc = new CapacitorHapticsService(() => false, impact);
    await svc.confirm();
    expect(impact).not.toHaveBeenCalled();
  });

  it('fires one medium impact on native', async () => {
    const impact = vi.fn(async () => {});
    const svc = new CapacitorHapticsService(() => true, impact);
    await svc.confirm();
    expect(impact).toHaveBeenCalledTimes(1);
    expect(impact).toHaveBeenCalledWith(ImpactStyle.Medium);
  });

  it('swallows haptic failures', async () => {
    const impact = vi.fn(async () => {
      throw new Error('no taptic engine');
    });
    const svc = new CapacitorHapticsService(() => true, impact);
    await expect(svc.confirm()).resolves.toBeUndefined();
  });
});

describe('CapacitorHapticsService.tick', () => {
  it('does nothing off native, fires one light impact on native, never throws', async () => {
    const off = vi.fn(async () => {});
    await new CapacitorHapticsService(() => false, off).tick();
    expect(off).not.toHaveBeenCalled();
    const on = vi.fn(async () => {});
    await new CapacitorHapticsService(() => true, on).tick();
    expect(on).toHaveBeenCalledWith(ImpactStyle.Light);
    const bad = vi.fn(async () => {
      throw new Error('x');
    });
    await expect(new CapacitorHapticsService(() => true, bad).tick()).resolves.toBeUndefined();
  });
});

describe('selectionChangedHaptic source pin (G-D1)', () => {
  const src = readFileSync(resolve(__dirname, '../src/services/haptics-capacitor.ts'), 'utf-8');

  it('exports selectionChangedHaptic wrapping Haptics.selectionChanged', () => {
    expect(src).toContain('selectionChangedHaptic');
    expect(src).toContain('Haptics.selectionChanged()');
  });
});
