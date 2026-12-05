import { describe, expect, it } from 'vitest';
import { isCalmNow, isNightHour, calmPickerHtml } from '../src/ui/calm-mode';

const day = { hour: 14, battery: 0.8, charging: false };

describe('calm mode', () => {
  it('night hours are 9 PM to 6 AM', () => {
    expect(isNightHour(21)).toBe(true);
    expect(isNightHour(5)).toBe(true);
    expect(isNightHour(6)).toBe(false);
    expect(isNightHour(20)).toBe(false);
  });
  it('auto goes calm at night or on a low unplugged battery', () => {
    expect(isCalmNow('auto', day)).toBe(false);
    expect(isCalmNow('auto', { ...day, hour: 23 })).toBe(true);
    expect(isCalmNow('auto', { ...day, battery: 0.15 })).toBe(true);
    expect(isCalmNow('auto', { ...day, battery: 0.15, charging: true })).toBe(false);
    expect(isCalmNow('auto', { ...day, battery: null })).toBe(false);
  });
  it('on and off ignore the clock', () => {
    expect(isCalmNow('on', day)).toBe(true);
    expect(isCalmNow('off', { ...day, hour: 2 })).toBe(false);
  });
  it('the picker offers three choices with one checked', () => {
    const html = calmPickerHtml('auto');
    expect(html.match(/name="calm"/g)?.length).toBe(3);
    expect(html.match(/ checked/g)?.length).toBe(1);
  });
});
