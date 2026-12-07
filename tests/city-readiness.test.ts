import { describe, expect, it } from 'vitest';
import { cityReadiness, cityStays, nextCityToPrepare } from '../src/core/city-readiness';

const day = (id: string, date: string, title = 'Lisbon') => ({ id, tripId: 't', date, title }) as never;
const stay = (dayId: string, city: string) =>
  ({
    id: 'i-' + dayId,
    dayId,
    tripId: 't',
    kind: 'booking',
    status: 'planned',
    sortOrder: 1,
    title: 'Hotel',
    booking: { subtype: 'hotel', place: city },
    location: { name: city, city },
  }) as never;

describe('city readiness', () => {
  it('returns no stays for an empty trip', () => {
    expect(cityStays([], [])).toEqual([]);
  });
  it('flags a missing map pack as null, then by city', () => {
    const days = [day('d1', '2026-12-10')];
    const items = [stay('d1', 'Lisbon')];
    const rows = cityReadiness(days, items, null);
    expect(rows[0]!.map).toBeNull();
    const withPack = cityReadiness(days, items, ['Lisbon']);
    expect(withPack[0]!.map).toBe(true);
    expect(withPack[0]!.essentials && withPack[0]!.phrases).toBe(true);
  });
  it('picks the next unfinished city', () => {
    const rows = [
      { city: 'A', firstDate: '2026-12-01', lastDate: '2026-12-03', nights: 3, essentials: true, phrases: true, phrasesNeeded: true, map: true, readyCount: 3 },
      { city: 'B', firstDate: '2026-12-04', lastDate: '2026-12-06', nights: 3, essentials: true, phrases: false, phrasesNeeded: true, map: null, readyCount: 1 },
    ];
    expect(nextCityToPrepare(rows, '2026-12-02')?.city).toBe('B');
    expect(nextCityToPrepare(rows, '2026-12-05')?.city).toBe('B');
    expect(nextCityToPrepare(rows, '2026-12-07')).toBeNull();
  });
});
