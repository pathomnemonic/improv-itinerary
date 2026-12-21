import { describe, expect, it } from 'vitest';
import { routeReturn } from '../src/core/route-return';
import { liveCardHtml } from '../src/ui/navigate';

const line = [
  { lat: 38.7, lng: -9.14 },
  { lat: 38.7, lng: -9.13 },
  { lat: 38.7, lng: -9.12 },
];

describe('route return (works with no signal)', () => {
  it('points at the nearest route point in plain words', () => {
    const r = routeReturn({ lat: 38.7009, lng: -9.13 }, line);
    expect(r?.point).toEqual(line[1]);
    expect(r?.distanceM).toBeGreaterThan(80);
    expect(r?.distanceM).toBeLessThan(120);
    expect(r?.line).toMatch(/^The route is .* to the south\.$/);
  });
  it('is null for an empty line', () => {
    expect(routeReturn({ lat: 0, lng: 0 }, [])).toBeNull();
  });
  it('shows the way back on the off route card, and still works without it', () => {
    const base = { steps: [], state: { stepIndex: 0, toStepM: 0, remainingM: 500, offRouteM: 100, arrived: false }, offRoute: true, following: true };
    expect(liveCardHtml({ ...base, returnLine: 'The route is 100 m to the south.' }, 500)).toContain('The route is 100 m to the south.');
    expect(liveCardHtml(base, 500)).toContain('Walk back toward the line');
  });
});
