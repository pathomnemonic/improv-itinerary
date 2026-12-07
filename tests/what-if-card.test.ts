import { describe, expect, it } from 'vitest';
import { whatIfAnswer, whatIfCard } from '../src/ui/what-if-card';
import { installFakeDocument, type FakeElement } from './fake-dom';

const stop = (id: string, s: number, e: number, extra: Record<string, unknown> = {}) =>
  ({ id, title: id, kind: 'anchor', status: 'planned', startMin: s, endMin: e, durationMin: e - s, booking: null, ...extra }) as never;
const day = [stop('A', 540, 600), stop('B', 630, 690), stop('Tour', 700, 760, { kind: 'booking', booking: { subtype: 'tour' } })];

describe('what if card', () => {
  it('is nothing for a day with one stop', () => {
    installFakeDocument();
    expect(whatIfCard([stop('A', 540, 600)])).toBeNull();
  });
  it('offers the stops that can push something, the delays, and the room line', () => {
    installFakeDocument();
    const c = whatIfCard(day) as unknown as FakeElement;
    expect(c.textContent).toContain('What if I run late?');
    expect(c.textContent).toContain('+15 min');
    expect(c.textContent).toContain('+60 min');
    expect(c.textContent).toContain('room');
  });
  it('answers in words without touching the plan', () => {
    expect(whatIfAnswer(day, 'A', 15)).toContain('nothing else changes');
    expect(whatIfAnswer(day, 'B', 30)).toContain('late for Tour');
  });
});
