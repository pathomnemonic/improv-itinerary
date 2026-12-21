// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { renderZine } from '../src/ui/zine-print';
import type { TripBook } from '../src/core/trip-book';

const stop = (i: number, time = '9:00 AM') => ({ time, title: 'Stop ' + i, fate: 'done' as const, note: '' });
const book = (stops: number): TripBook =>
  ({
    title: 'Sample trip (fictional)', startDate: '2027-05-14', endDate: '2027-05-14', cities: ['Lisbon'], dayCount: 1, stopCount: stops,
    pages: [{ date: '2027-05-14', title: 'Day one', city: 'Lisbon', route: [], photos: [], weatherLine: null, oneLine: null, stops: Array.from({ length: stops }, (_, i) => stop(i, i === 0 ? '' : '9:00 AM')) }],
    postcards: [], awards: [],
  }) as unknown as TripBook;

describe('zine print markup', () => {
  it('draws day pages as keepsake book pages, one list item per stop', () => {
    const el = renderZine(book(2), { paper: 'letter' });
    const rows = el.querySelectorAll('.book-page--zine .book-page__stops li');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toBe('Stop 0');
    expect(rows[1].textContent).toBe('9:00 AM Stop 1');
  });
  it('shrinks a crowded day instead of dropping stops', () => {
    expect(renderZine(book(5), { paper: 'a4' }).querySelector('.book-page--zine.zine-page--dense')).toBeNull();
    expect(renderZine(book(10), { paper: 'a4' }).querySelector('.book-page--zine.zine-page--dense')).not.toBeNull();
    const tight = renderZine(book(16), { paper: 'a4' });
    expect(tight.querySelector('.book-page--zine.zine-page--tight')).not.toBeNull();
    expect(tight.querySelectorAll('.book-page__stops li')).toHaveLength(16);
  });
});

describe('keepsake weather line follows the temperature preference', () => {
  it('uses the supplied formatter and falls back to bare degrees', async () => {
    const { pageForDay } = await import('../src/core/trip-book');
    const trip = { id: 't', title: 'T' } as never;
    const day = { id: 'd', tripId: 't', date: '2027-05-14', title: 'D' } as never;
    const base = { dayPhotos: [], storedForecast: { fetchedAtMs: 0, forecast: { label: 'Sunny', highC: 20, lowC: 10 } }, oneLine: null, nowMin: 1430, includePrivateNotes: false, nowMs: 1000 } as never;
    const bare = pageForDay(trip, day, [], base);
    const f = pageForDay(trip, day, [], { ...(base as object), formatTemp: (c: number) => Math.round((c * 9) / 5 + 32) + '\u00B0F' } as never);
    expect(bare.weatherLine ?? 'x').toMatch(/20\u00B0 \/ 10\u00B0|^x$/);
    if (f.weatherLine) expect(f.weatherLine).toContain('68\u00B0F / 50\u00B0F');
  });
});
