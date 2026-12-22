import { describe, expect, it } from 'vitest';
import { glanceCardFor } from '../src/core/glance-card';
import type { Glance } from '../src/core/glance';

const blk = (title: string, startMin: number, endMin: number | null, timeLabel: string) => ({ title, startMin, endMin, timeLabel });
const base: Glance = {
  tripId: 't', tripTitle: 'Lisbon and Porto', dateISO: '2027-05-15', state: 'today', dayNumber: 2, dayCount: 4,
  dayLabel: 'Day 2 of 4', currentBlock: null, nextBlock: null, blocksLeft: 0, statusLine: '', otherCoveringTrips: 0,
};

describe('glance card', () => {
  it('counts down to the next block', () => {
    const c = glanceCardFor({ ...base, nextBlock: blk('Tram 28', 600, 660, '10:00 AM'), blocksLeft: 1 }, { nowMin: 560 });
    expect(c.tone).toBe('next');
    expect(c.count).toEqual({ value: 40, unit: 'min', verb: 'to go' });
    expect(c.oneLine).toBe('Tram 28 · in 40 min');
    expect(c.kicker).toBe('Lisbon and Porto · Day 2 of 4');
  });
  it('counts to the leave moment when known, and goes loud when it arrives', () => {
    const g = { ...base, nextBlock: blk('Ferry', 600, null, '10:00 AM') };
    expect(glanceCardFor(g, { nowMin: 560, leaveInMin: 15 }).count?.verb).toBe('to leave');
    const leave = glanceCardFor(g, { nowMin: 585, leaveInMin: 0 });
    expect(leave.tone).toBe('leave');
    expect(leave.headline).toBe('Time to leave');
  });
  it('drains while a block runs and names what follows', () => {
    const c = glanceCardFor({ ...base, currentBlock: blk('Museum', 600, 720, '10:00 AM'), nextBlock: blk('Lunch', 750, null, '12:30 PM') }, { nowMin: 660 });
    expect(c.tone).toBe('now');
    expect(c.count).toEqual({ value: 60, unit: 'min', verb: 'left' });
    expect(c.progress).toBeCloseTo(0.5);
    expect(c.detail).toBe('Then Lunch at 12:30 PM');
  });
  it('uses hours past two hours', () => {
    expect(glanceCardFor({ ...base, nextBlock: blk('Train', 900, null, '3:00 PM') }, { nowMin: 600 }).count).toMatchObject({ value: 5, unit: 'h' });
  });
  it('rests when nothing is left, and when there is no trip', () => {
    expect(glanceCardFor(base, { nowMin: 1000 }).tone).toBe('done');
    expect(glanceCardFor(null, { nowMin: 0 }).tone).toBe('idle');
    expect(glanceCardFor({ ...base, state: 'upcoming', statusLine: 'Starts Jan 18, 2027' }, { nowMin: 0 }).headline).toBe('Starts Jan 18, 2027');
  });
  it('never invents numbers or exclamations', () => {
    const c = glanceCardFor({ ...base, nextBlock: blk('Walk', 600, null, '10:00 AM') }, { nowMin: 100 });
    expect(c.oneLine).not.toMatch(/!|NaN|undefined/);
  });
});
