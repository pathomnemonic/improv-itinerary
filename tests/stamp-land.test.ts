// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const play = vi.fn();
vi.mock('../src/services/haptics-capacitor', () => ({ playHaptic: (n: string) => play(n) }));

import { landStamp, momentCard, puffOnce, STAMP_CONTACT_MS } from '../src/ui/moments';
import type { Stamp } from '../src/core/stamps';

const stamp: Stamp = {
  city: 'Lisbon', firstDay: 1, lastDay: 3, startISO: '2027-05-14', endISO: '2027-05-16',
  status: 'earned', current: true, shape: 'round', hue: 40, tilt: 3,
};
const card = () => {
  const c = momentCard({ pose: 'cheer', title: 'New stamp: Lisbon', stamp });
  document.body.appendChild(c);
  return c;
};

describe('the stamp that lands', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    play.mockClear();
    localStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('marks the stamp as landing and thumps once at contact', () => {
    const c = card();
    landStamp(c);
    expect(c.querySelector('.stamp')!.classList.contains('stamp--landing')).toBe(true);
    expect(play).not.toHaveBeenCalled();
    vi.advanceTimersByTime(STAMP_CONTACT_MS + 5);
    expect(play).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledWith('arrival');
  });

  it('plays only the first time a moment is shown on the device', () => {
    const first = card();
    puffOnce('stamp:t:Lisbon', first);
    expect(first.querySelector('.stamp')!.classList.contains('stamp--landing')).toBe(true);
    const again = card();
    puffOnce('stamp:t:Lisbon', again);
    expect(again.querySelector('.stamp')!.classList.contains('stamp--landing')).toBe(false);
  });

  it('shows the stamp plainly, with no thump, for reduced motion', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const c = card();
    landStamp(c);
    vi.advanceTimersByTime(1000);
    expect(c.querySelector('.stamp')!.classList.contains('stamp--landing')).toBe(false);
    expect(play).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('does nothing on a card with no stamp', () => {
    const c = momentCard({ pose: 'ready', title: 'Day one' });
    document.body.appendChild(c);
    landStamp(c);
    vi.advanceTimersByTime(1000);
    expect(play).not.toHaveBeenCalled();
  });
});
