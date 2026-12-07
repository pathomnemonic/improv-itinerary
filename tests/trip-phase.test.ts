import { describe, expect, it } from 'vitest';
import { tripPhase, tripPhaseInfo } from '../src/core/trip-phase';

const t = { startDate: '2027-05-14', endDate: '2027-05-16' };
describe('trip phase', () => {
  it('before, during (inclusive), after', () => {
    expect(tripPhase(t, '2027-05-13T12:00:00Z')).toBe('before');
    expect(tripPhase(t, '2027-05-14T00:00:00Z')).toBe('during');
    expect(tripPhase(t, '2027-05-16T23:59:00Z')).toBe('during');
    expect(tripPhase(t, '2027-05-17T00:00:00Z')).toBe('after');
  });
  it('counts days', () => {
    expect(tripPhaseInfo(t, '2027-05-10T08:00:00Z').daysUntilStart).toBe(4);
    expect(tripPhaseInfo(t, '2027-05-15T08:00:00Z').dayNumber).toBe(2);
    expect(tripPhaseInfo(t, '2027-05-20T08:00:00Z').dayNumber).toBeNull();
  });
  it('zone offset moves now across midnight', () => {
    expect(tripPhase(t, '2027-05-13T20:00:00Z', 0)).toBe('before');
    expect(tripPhase(t, '2027-05-13T20:00:00Z', 540)).toBe('during');
  });
  it('one day trip, reversed dates and junk do not throw', () => {
    expect(tripPhase({ startDate: '2027-05-14', endDate: '2027-05-14' }, '2027-05-14T10:00:00Z')).toBe('during');
    expect(tripPhase({ startDate: '2027-05-16', endDate: '2027-05-14' }, '2027-05-15T10:00:00Z')).not.toBe('during');
    expect(tripPhase({ startDate: 'x', endDate: '' }, 'nope')).toBe('before');
  });
});
