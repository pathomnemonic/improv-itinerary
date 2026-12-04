import { describe, expect, it } from 'vitest';
import {
  VARIANT_AREAS,
  defaultVariant,
  isRegistered,
  registerVariant,
  registeredVariants,
  resolveVariant,
} from '../src/ui/variants';

describe('variant registry', () => {
  it('resolves the settled defaults in every area with no overrides', () => {
    expect(defaultVariant('walker')).toBe('gaited');
    expect(defaultVariant('fork')).toBe('ribbon');
    expect(defaultVariant('gapClouds')).toBe('thought');
    expect(defaultVariant('daySkin')).toBe('darkTeal');
    expect(defaultVariant('stamps')).toBe('passport');
    expect(defaultVariant('nextCard')).toBe('standard');
    for (const area of VARIANT_AREAS) {
      expect(resolveVariant(area, { search: '', stored: {} })).toBe(defaultVariant(area));
      expect(registeredVariants(area)).toContain(defaultVariant(area));
    }
  });

  it('lets a URL override select a different registered id', () => {
    registerVariant('walker', 'test-alt-walker');
    expect(isRegistered('walker', 'test-alt-walker')).toBe(true);
    expect(
      resolveVariant('walker', { search: '?variant=walker:test-alt-walker', stored: {} }),
    ).toBe('test-alt-walker');
    // Other areas are untouched by the walker override.
    expect(
      resolveVariant('fork', { search: '?variant=walker:test-alt-walker', stored: {} }),
    ).toBe('ribbon');
    // Several areas can ride one parameter.
    registerVariant('fork', 'test-alt-fork');
    expect(
      resolveVariant('fork', {
        search: '?variant=walker:test-alt-walker,fork:test-alt-fork',
        stored: {},
      }),
    ).toBe('test-alt-fork');
  });

  it('falls back when an override names an unregistered id', () => {
    expect(
      resolveVariant('walker', { search: '?variant=walker:not-a-real-id', stored: {} }),
    ).toBe('gaited');
    expect(
      resolveVariant('stamps', { search: '', stored: { stamps: 'not-a-real-id' } }),
    ).toBe('passport');
  });

  it('uses the device setting when the URL is silent, and the URL wins over it', () => {
    registerVariant('gapClouds', 'test-alt-clouds');
    expect(
      resolveVariant('gapClouds', { search: '', stored: { gapClouds: 'test-alt-clouds' } }),
    ).toBe('test-alt-clouds');
    registerVariant('gapClouds', 'test-url-clouds');
    expect(
      resolveVariant('gapClouds', {
        search: '?variant=gapClouds:test-url-clouds',
        stored: { gapClouds: 'test-alt-clouds' },
      }),
    ).toBe('test-url-clouds');
  });
});
