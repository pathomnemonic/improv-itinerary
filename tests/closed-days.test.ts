import { describe, expect, it } from 'vitest';
import { closedOnDate, closedWeekdays, weekdayOf } from '../src/core/closed-days';

const mon = '2027-05-17';
const tue = '2027-05-18';
describe('closed days', () => {
  it('knows the weekday', () => {
    expect(weekdayOf(mon)).toBe(1);
    expect(weekdayOf('nope')).toBeNull();
  });
  it('reads closures stated outright', () => {
    expect([...closedWeekdays('Tue to Sun, closed Mondays')!]).toEqual([1]);
    expect([...closedWeekdays('Closed on Mon and Tue.')!].sort()).toEqual([1, 2]);
    expect([...closedWeekdays('closed Sat-Mon')!].sort()).toEqual([0, 1, 6]);
  });
  it('never guesses from vaguer wording', () => {
    expect(closedWeekdays('Best on weekdays')).toBeNull();
    expect(closedWeekdays('Tue to Sun')).toBeNull();
    expect(closedWeekdays('closed for lunch')).toBeNull();
  });
  it('answers for a date, structured wording first, then notes', () => {
    const idea = { title: 'Museum', notes: '', conditions: { dayOfWeek: 'Tue to Sun, closed Mondays' } };
    expect(closedOnDate(idea, mon)).toEqual({ closed: true, label: 'Mondays' });
    expect(closedOnDate(idea, tue)?.closed).toBe(false);
    expect(closedOnDate({ title: 'x', notes: 'Why: quiet. Closed Mondays.', conditions: null }, mon)?.closed).toBe(true);
    expect(closedOnDate({ title: 'x', notes: 'nothing', conditions: null }, mon)).toBeNull();
  });
});
