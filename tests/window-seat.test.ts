// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { windowSeatFor, lightFor } from '../src/core/window-seat';
import { windowSeatCard } from '../src/ui/window-seat';
import type { Item } from '../src/core/types';

const flight = (over: Partial<Item> = {}): Item =>
  ({ id: 'f', kind: 'booking', status: 'planned', title: 'ZZ214 London Heathrow to Lisbon', startMin: 520, endMin: 680, booking: { subtype: 'flight' }, ...over }) as unknown as Item;

describe('windowSeatFor', () => {
  it('finds the flight in the air and measures it', () => {
    const w = windowSeatFor([flight()], 600)!;
    expect(w.progress).toBeCloseTo(0.5, 1);
    expect(w.minutesLeft).toBe(80);
    expect(w.from).toBe('London Heathrow');
    expect(w.to).toBe('Lisbon');
    expect(w.light).toBe('day');
  });
  it('is null before takeoff, after landing, across midnight, or for other bookings', () => {
    expect(windowSeatFor([flight()], 500)).toBeNull();
    expect(windowSeatFor([flight()], 700)).toBeNull();
    expect(windowSeatFor([flight({ startMin: 1380, endMin: 60 })], 1400)).toBeNull();
    expect(windowSeatFor([flight({ booking: { subtype: 'hotel' } as never })], 600)).toBeNull();
    expect(windowSeatFor([flight({ status: 'done' as never })], 600)).toBeNull();
  });
  it('bands the light by hour', () => {
    expect([lightFor(6 * 60), lightFor(12 * 60), lightFor(19 * 60), lightFor(23 * 60)]).toEqual(['dawn', 'day', 'dusk', 'night']);
  });
});

describe('windowSeatCard', () => {
  it('says the route and the time left in words, with the drawing hidden from screen readers', () => {
    const el = windowSeatCard(windowSeatFor([flight()], 600)!);
    expect(el.getAttribute('aria-label')).toContain('London Heathrow to Lisbon');
    expect(el.querySelector('.wseat__left')!.textContent).toBe('80 min to go');
    expect(el.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
  });
});
