import { describe, expect, it } from 'vitest';
import { bufferReport, bufferWords, whatIfLate, whatIfWords } from '../src/core/what-if';

const stop = (id: string, startMin: number, endMin: number, extra: Record<string, unknown> = {}) =>
  ({ id, title: id, kind: 'anchor', status: 'planned', startMin, endMin, durationMin: endMin - startMin, booking: null, ...extra }) as never;
const tour = (id: string, startMin: number, endMin: number) => stop(id, startMin, endMin, { kind: 'booking', booking: { subtype: 'tour' } });

describe('what if a stop runs late', () => {
  const day = [stop('A', 540, 600), stop('B', 630, 690, { timeFlex: 'movable' }), tour('Tour', 720, 800)];

  it('is absorbed by a gap', () => {
    const r = whatIfLate(day, 'A', 20);
    expect(r.absorbed).toBe(true);
    expect(whatIfWords(day, 'A', r)).toContain('nothing else changes');
  });

  it('pushes a movable stop and then reaches the booking', () => {
    const r = whatIfLate(day, 'A', 65);
    expect(r.pushed).toEqual([{ id: 'B', byMin: 35 }]);
    expect(r.broken).toEqual([{ id: 'Tour', lateByMin: 5 }]);
    expect(r.absorbed).toBe(false);
  });

  it('never moves a booking, only reports it missed', () => {
    const r = whatIfLate([stop('A', 540, 600), tour('Tour', 610, 700)], 'A', 30);
    expect(r.pushed).toEqual([]);
    expect(r.broken).toEqual([{ id: 'Tour', lateByMin: 20 }]);
  });

  it('ignores dropped stops, unknown ids and zero delays', () => {
    expect(whatIfLate(day, 'nope', 30).absorbed).toBe(true);
    expect(whatIfLate(day, 'A', 0).pushed).toEqual([]);
    const dropped = [stop('A', 540, 600), stop('X', 605, 650, { status: 'dropped' })];
    expect(whatIfLate(dropped, 'A', 30).absorbed).toBe(true);
  });

  it('words the result in plain language', () => {
    const w = whatIfWords(day, 'A', whatIfLate(day, 'A', 65));
    expect(w).toContain('pushes B by 35 min');
    expect(w).toContain('5 min late for Tour');
  });
});

describe('buffer report', () => {
  it('measures room, the tightest gap and the first break', () => {
    const day = [stop('A', 540, 600), stop('B', 630, 690), tour('Tour', 700, 760)];
    const r = bufferReport(day);
    expect(r.slackMin).toBe(40);
    expect(r.tightestGapMin).toBe(10);
    expect(r.firstBreak).toMatchObject({ breaksId: 'Tour' });
    expect(r.firstBreak!.delayMin).toBeLessThanOrEqual(15);
    expect(bufferWords(day, r)).toContain('you miss Tour');
  });

  it('says nothing breaks when only movable stops follow', () => {
    const day = [stop('A', 540, 600), stop('B', 700, 760)];
    const r = bufferReport(day);
    expect(r.firstBreak).toBeNull();
    expect(bufferWords(day, r)).toContain('nothing fixed breaks');
  });

  it('has no sentence for a one-stop day', () => {
    expect(bufferWords([stop('A', 540, 600)], bufferReport([stop('A', 540, 600)]))).toBeNull();
  });
});
