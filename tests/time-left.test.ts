import { describe, expect, it } from 'vitest';
import { timeLeftDisplay } from '../src/core/time-left';

describe('timeLeftDisplay', () => {
  it('draws minutes under an hour as the numeral and "min left"', () => {
    expect(timeLeftDisplay(40)).toEqual({ big: '40', unit: 'min left' });
    expect(timeLeftDisplay(1)).toEqual({ big: '1', unit: 'min left' });
    expect(timeLeftDisplay(59)).toEqual({ big: '59', unit: 'min left' });
  });
  it('draws an hour and over as hours and padded minutes', () => {
    expect(timeLeftDisplay(80)).toEqual({ big: '1h 20', unit: 'min left' });
    expect(timeLeftDisplay(65)).toEqual({ big: '1h 05', unit: 'min left' });
    expect(timeLeftDisplay(125)).toEqual({ big: '2h 05', unit: 'min left' });
  });
  it('draws whole hours plainly', () => {
    expect(timeLeftDisplay(60)).toEqual({ big: '1h', unit: 'left' });
    expect(timeLeftDisplay(180)).toEqual({ big: '3h', unit: 'left' });
  });
  it('says under a minute, and rounds fractions', () => {
    expect(timeLeftDisplay(0)).toEqual({ big: '<1', unit: 'min left' });
    expect(timeLeftDisplay(0.4)).toEqual({ big: '<1', unit: 'min left' });
    expect(timeLeftDisplay(39.6)).toEqual({ big: '40', unit: 'min left' });
  });
  it('draws nothing for no measured time', () => {
    expect(timeLeftDisplay(null)).toBeNull();
    expect(timeLeftDisplay(undefined)).toBeNull();
    expect(timeLeftDisplay(-5)).toBeNull();
    expect(timeLeftDisplay(Number.NaN)).toBeNull();
  });
});
