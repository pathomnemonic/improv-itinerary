import { describe, expect, it } from 'vitest';
import { checkIsOpen, dueToday, dueWithin, overdue } from '../src/core/checks';
import type { Check } from '../src/core/types';

function check(o: Partial<Check>): Check {
  return { id: 'c1', tripId: 't1', dayId: null, itemId: null, title: 'Renew visa', deadline: '2027-05-10', done: false, createdBy: 'u', createdAtISO: '2027-01-01T00:00:00Z', ...o };
}

describe('check status (S-374)', () => {
  it('open means not done and not closed some other way', () => {
    expect(checkIsOpen(check({}))).toBe(true);
    expect(checkIsOpen(check({ status: 'open' }))).toBe(true);
    expect(checkIsOpen(check({ done: true }))).toBe(false);
    for (const status of ['skipped', 'cancelled', 'not-applicable'] as const) expect(checkIsOpen(check({ status }))).toBe(false);
  });
  it('a closed check no longer counts as overdue, due today or due soon', () => {
    const skipped = check({ status: 'skipped' });
    const open = check({ id: 'c2' });
    expect(overdue([skipped, open], '2027-05-12T12:00:00Z').map((c) => c.id)).toEqual(['c2']);
    expect(dueToday([skipped, open], '2027-05-10T12:00:00Z').map((c) => c.id)).toEqual(['c2']);
    expect(dueWithin([skipped, open], '2027-05-09T12:00:00Z', 24).map((c) => c.id)).toEqual(['c2']);
  });
  it('records written before the field read as they always did', () => {
    expect(checkIsOpen(check({ done: false }))).toBe(true);
    expect(checkIsOpen(check({ done: true }))).toBe(false);
  });
});
