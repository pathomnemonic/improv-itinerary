import { describe, expect, it } from 'vitest';
import { distance, zoomFromPinch } from '../src/core/pinch';

describe('pinch', () => {
  it('pinch in goes to overview, spread goes to detail, small moves do nothing', () => {
    expect(zoomFromPinch(200, 120, 'detail')).toBe('overview');
    expect(zoomFromPinch(100, 160, 'overview')).toBe('detail');
    expect(zoomFromPinch(100, 90, 'detail')).toBeNull();
    expect(zoomFromPinch(200, 100, 'overview')).toBeNull();
  });
  it('bad input is ignored', () => {
    expect(zoomFromPinch(0, 100, 'detail')).toBeNull();
    expect(zoomFromPinch(100, NaN, 'detail')).toBeNull();
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });
});
