import { describe, it, expect } from 'vitest';
import { presenceFor, leaveNowFrom, presenceLine, leaveNowLine } from '../src/core/stop-presence';

const here = { lat: 38.6978, lng: -9.2056 };
const stop = { id: 's1', title: 'Jerónimos Monastery', coords: here, endMin: 750 };
const far = { lat: 38.71, lng: -9.14 };
const MIN = 60000;
describe('stop presence', () => {
  it('is none with no fixes or far away', () => {
    expect(presenceFor([], [stop]).kind).toBe('none');
    expect(presenceFor([{ ...far, atMs: 0 }], [stop]).kind).toBe('none');
  });
  it('arrives, then counts as dwelled after ten minutes', () => {
    const f = (m: number) => ({ ...here, atMs: m * MIN });
    expect(presenceFor([f(0), f(3)], [stop]).kind).toBe('arrived');
    const d = presenceFor([f(0), f(5), f(12)], [stop]);
    expect(d.kind).toBe('dwelled');
    if (d.kind === 'dwelled') expect(d.minutes).toBe(12);
  });
  it('does not count time before leaving and returning', () => {
    const f = (m: number, p = here) => ({ ...p, atMs: m * MIN });
    const p = presenceFor([f(0), f(1), f(20, far), f(30), f(32)], [stop]);
    expect(p.kind).toBe('arrived');
  });
  it('says what it would offer, in words', () => {
    expect(presenceLine({ kind: 'none' }, [stop])).toBeNull();
    expect(presenceLine({ kind: 'dwelled', stopId: 's1', minutes: 14 }, [stop])).toContain('Mark it done?');
  });
});

describe('leave now from real position', () => {
  it('is unknown without a position or a deadline', () => {
    expect(leaveNowFrom(null, here, 600, 700).kind).toBe('unknown');
    expect(leaveNowFrom(here, here, 600, null).kind).toBe('unknown');
  });
  it('compares walking time with the deadline', () => {
    const near = leaveNowFrom(here, { lat: here.lat + 0.004, lng: here.lng }, 600, 700); // ~445 m
    expect(near.kind).toBe('ok');
    const late = leaveNowFrom(here, { lat: here.lat + 0.04, lng: here.lng }, 600, 610); // ~4.4 km
    expect(late.kind).toBe('late');
    expect(leaveNowLine(late)).toContain('late');
  });
});
