import { describe, expect, it, vi } from 'vitest';
import { stampsFor, stampToCelebrate } from '../src/core/stamps';
import { celebrateStamp, mountStamps, readCelebrated, markCelebrated } from '../src/ui/stamps';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';
import type { GhostTrail } from '../src/core/trails';

const trail: GhostTrail = {
  tripId: 't', dayCount: 8, live: false,
  stops: [{ city: 'Lisbon', firstDay: 1, lastDay: 4 }, { city: 'Porto', firstDay: 5, lastDay: 6 }, { city: 'Braga', firstDay: 7, lastDay: 8 }],
};

describe('passport stamps', () => {
  it('earns a stamp on the arrival day, marks the next one, and dates them', () => {
    const s = stampsFor(trail, '2027-05-12', '2027-05-16');
    expect(s.map((x) => x.status)).toEqual(['earned', 'earned', 'next']);
    expect(s[1].current).toBe(true);
    expect(s[0].current).toBe(false);
    expect(s[1].startISO).toBe('2027-05-16');
    expect(s[1].endISO).toBe('2027-05-17');
  });
  it('is deterministic per city and bounded', () => {
    const a = stampsFor(trail, '2027-05-12', '2027-05-12');
    const b = stampsFor(trail, '2027-05-12', '2027-05-12');
    expect(a).toEqual(b);
    for (const x of a) {
      expect(x.tilt).toBeGreaterThanOrEqual(-7);
      expect(x.tilt).toBeLessThanOrEqual(7);
      expect(x.hue).toBeLessThan(360);
    }
    expect(a.map((x) => x.status)).toEqual(['earned', 'next', 'ahead']);
  });
  it('celebrates the current city once', () => {
    const s = stampsFor(trail, '2027-05-12', '2027-05-16');
    expect(stampToCelebrate(s, new Set())?.city).toBe('Porto');
    expect(stampToCelebrate(s, new Set(['porto']))).toBeNull();
    expect(stampToCelebrate(stampsFor(trail, '2027-05-12', '2027-05-01'), new Set())).toBeNull();
  });
});

describe('stamp view', () => {
  it('renders a stamp per city with words, and the toast with a close button', () => {
    installFakeDocument();
    const host = new FakeElement('div');
    const s = stampsFor(trail, '2027-05-12', '2027-05-16');
    mountStamps(host as unknown as HTMLElement, s);
    expect(findAll(host, 'li')).toHaveLength(3);
    expect(findAll(host, 'li')[2].getAttribute('aria-label')).toContain('next');
    const toastHost = new FakeElement('div');
    celebrateStamp(toastHost as unknown as HTMLElement, s[1]);
    const toast = toastHost.children[0];
    expect(toast.getAttribute('role')).toBe('status');
    expect(findAll(toast, 'button')[0].textContent).toBe('Nice');
  });
  it('remembers what it celebrated per trip and survives no storage', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
    markCelebrated('t', 'Porto');
    expect(readCelebrated('t').has('porto')).toBe(true);
    expect(readCelebrated('other').size).toBe(0);
    vi.stubGlobal('localStorage', undefined);
    expect(() => markCelebrated('t', 'X')).not.toThrow();
    vi.unstubAllGlobals();
  });
});
