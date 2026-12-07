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

describe('who a shared check is for and who finished it (S-377)', () => {
  const base = { id: 'c', tripId: 't', dayId: null, itemId: null, title: 'Book the ferry', deadline: '2027-06-01', done: false, createdBy: 'u1', createdAtISO: '2027-01-01T00:00:00Z' } as const;
  const names = (id: string): string => ({ u2: 'Sam', u3: 'Robin' } as Record<string, string>)[id] ?? 'Someone';
  it('names the assignee and the finisher, and says you for the current user', async () => {
    const { checkWhoLine } = await import('../src/core/checks');
    expect(checkWhoLine({ ...base, assignee: 'u2' }, names, 'u1')).toBe('For Sam');
    expect(checkWhoLine({ ...base, assignee: 'u1', done: true, completedBy: 'u3' }, names, 'u1')).toBe('For you · Finished by Robin');
    expect(checkWhoLine({ ...base, done: true, completedBy: 'local' }, names, null)).toBe('Finished by you');
  });
  it('says nothing when neither is recorded, and ignores a finisher on an open check', async () => {
    const { checkWhoLine } = await import('../src/core/checks');
    expect(checkWhoLine(base, names, 'u1')).toBe('');
    expect(checkWhoLine({ ...base, completedBy: 'u2' }, names, 'u1')).toBe('');
  });
});
