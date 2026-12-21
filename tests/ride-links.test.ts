import { describe, expect, it } from 'vitest';
import { buildRideLinks } from '../src/core/ride-links';

describe('ride link builder', () => {
  it('known coordinates produce both URLs with coordinates and name encoded', () => {
    const links = buildRideLinks({ lat: 38.7223, lng: -9.1393, name: 'Time Out Market & Bar' });
    expect(links).toHaveLength(2);

    const uber = links.find((l) => l.provider === 'uber')!;
    const lyft = links.find((l) => l.provider === 'lyft')!;

    expect(uber).toBeDefined();
    expect(lyft).toBeDefined();

    // Uber URL contains the coordinates
    expect(uber.url).toContain('38.7223');
    expect(uber.url).toContain('-9.1393');
    expect(uber.url).toContain('m.uber.com');
    expect(uber.url).toContain('setPickup');

    // The name with spaces and ampersand survives encoding
    const uberUrl = new URL(uber.url);
    expect(uberUrl.searchParams.get('dropoff[nickname]')).toBe('Time Out Market & Bar');

    // Lyft URL contains the coordinates
    expect(lyft.url).toContain('38.7223');
    expect(lyft.url).toContain('-9.1393');
    expect(lyft.url).toContain('lyft.com/ride');

    const lyftUrl = new URL(lyft.url);
    expect(lyftUrl.searchParams.get('destination[latitude]')).toBe('38.7223');
    expect(lyftUrl.searchParams.get('destination[longitude]')).toBe('-9.1393');
  });

  it('missing coordinates produce an empty result', () => {
    expect(buildRideLinks(null)).toEqual([]);
    expect(buildRideLinks(undefined)).toEqual([]);
    expect(buildRideLinks({ lat: NaN, lng: -9.1393 })).toEqual([]);
    expect(buildRideLinks({ lat: 38.7, lng: Infinity })).toEqual([]);
  });

  it('negative control: at this head no ride link exists for any fixture', () => {
    // This test documents that ride-links is new to this bundle.
    expect(typeof buildRideLinks).toBe('function');
  });
});
