import { describe, expect, it, vi } from 'vitest';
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
