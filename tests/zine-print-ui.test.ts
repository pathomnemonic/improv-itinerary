// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { renderZine } from '../src/ui/zine-print';
import type { TripBook } from '../src/core/trip-book';

const stop = (i: number, time = '9:00 AM') => ({ time, title: 'Stop ' + i, fate: 'done' as const, note: '' });
const book = (stops: number): TripBook =>
  ({
    title: 'Sample trip (fictional)', startDate: '2027-05-14', endDate: '2027-05-14', cities: ['Lisbon'], dayCount: 1, stopCount: stops,
    pages: [{ date: '2027-05-14', title: 'Day one', city: 'Lisbon', stops: Array.from({ length: stops }, (_, i) => stop(i, i === 0 ? '' : '9:00 AM')) }],
    postcards: [], awards: [],
  }) as unknown as TripBook;

describe('zine print markup', () => {
  it('gives a timed stop a time column and an untimed one the full width', () => {
    const el = renderZine(book(2), { paper: 'letter' });
    const rows = el.querySelectorAll('.zine-page__stop');
    expect(rows[0].classList.contains('zine-page__stop--untimed')).toBe(true);
    expect(rows[1].querySelector('.zine-page__time')?.textContent).toBe('9:00 AM');
    expect(rows[1].querySelector('.zine-page__what')?.textContent).toBe('Stop 1');
  });
  it('shrinks a crowded day instead of dropping stops', () => {
    expect(renderZine(book(5), { paper: 'a4' }).querySelector('.zine-page--dense')).toBeNull();
    expect(renderZine(book(10), { paper: 'a4' }).querySelector('.zine-page--dense')).not.toBeNull();
    const tight = renderZine(book(16), { paper: 'a4' });
    expect(tight.querySelector('.zine-page--tight')).not.toBeNull();
    expect(tight.querySelectorAll('.zine-page__stop')).toHaveLength(16);
  });
});
