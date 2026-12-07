import { describe, expect, it } from 'vitest';
import { anchorForDeadline, deadlineFromAnchor, rebaseAnchoredChecks } from '../src/core/checks';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import type { Check, Trip } from '../src/core/types';

const trip: Trip = { id: 't1', title: 'Fictional', startDate: '2027-06-10', endDate: '2027-06-15', destinations: ['Lisbon'], createdBy: 'u', createdAtISO: '2027-01-01T00:00:00Z' };
const mk = (o: Partial<Check>): Check => ({ id: 'c', tripId: 't1', dayId: null, itemId: null, title: 'Check in online', deadline: '2027-06-03', done: false, createdBy: 'u', createdAtISO: '2027-01-01T00:00:00Z', ...o });

describe('anchored check deadlines', () => {
  it('derives the anchor a fixed date implies and applies it back', () => {
    const a = anchorForDeadline('2027-06-03', trip);
    expect(a).toEqual({ to: 'trip-start', offsetDays: -7 });
    expect(deadlineFromAnchor(a, trip)).toBe('2027-06-03');
    expect(deadlineFromAnchor({ to: 'trip-end', offsetDays: 1 }, trip)).toBe('2027-06-16');
  });
  it('moves open anchored checks and leaves the rest alone', () => {
    const moved = { ...trip, startDate: '2027-06-17', endDate: '2027-06-22' };
    const checks = [
      mk({ id: 'a', deadlineAnchor: { to: 'trip-start', offsetDays: -7 } }),
      mk({ id: 'fixed' }),
      mk({ id: 'done', done: true, deadlineAnchor: { to: 'trip-start', offsetDays: -7 } }),
      mk({ id: 'other', tripId: 't2', deadlineAnchor: { to: 'trip-start', offsetDays: -7 } }),
    ];
    const out = rebaseAnchoredChecks(checks, moved);
    expect(out.map((c) => [c.id, c.deadline])).toEqual([['a', '2027-06-10']]);
  });
  it('shifting the trip dates in the repo shifts the stored deadline', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    await repo.saveTrip(trip);
    await repo.saveCheck(mk({ id: 'a', deadlineAnchor: { to: 'trip-start', offsetDays: -7 } }));
    await repo.saveTrip({ ...trip, startDate: '2027-06-17', endDate: '2027-06-22' });
    expect((await repo.listChecks('t1'))[0].deadline).toBe('2027-06-10');
  });
});

describe('recurring checks', () => {
  it('appear on each occurrence date and stay independent', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    await repo.saveTrip(trip);
    await repo.saveCheck(mk({ id: 'water', title: 'Refill the water bottle', deadline: '2027-06-10', recurrence: { everyDays: 2 } }));
    const all = await repo.listChecks('t1');
    expect(all.map((c) => c.deadline).sort()).toEqual(['2027-06-10', '2027-06-12', '2027-06-14']);
    const second = all.find((c) => c.id === 'water~1')!;
    expect(second.recurrenceOf).toBe('water');
    expect(second.recurrence).toBeUndefined();
    // Completing one occurrence, then saving the parent again, neither duplicates nor reopens it.
    await repo.saveCheck({ ...second, done: true });
    await repo.saveCheck(all.find((c) => c.id === 'water')!);
    const again = await repo.listChecks('t1');
    expect(again).toHaveLength(3);
    expect(again.find((c) => c.id === 'water~1')!.done).toBe(true);
  });
  it('stops at the until date and never repeats an occurrence', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    await repo.saveTrip(trip);
    await repo.saveCheck(mk({ id: 'p', deadline: '2027-06-10', recurrence: { everyDays: 1, until: '2027-06-12' } }));
    expect((await repo.listChecks('t1')).map((c) => c.deadline).sort()).toEqual(['2027-06-10', '2027-06-11', '2027-06-12']);
    await repo.saveCheck(mk({ id: 'bad', deadline: '2027-06-10', recurrence: { everyDays: 0 } }));
    expect((await repo.listChecks('t1')).filter((c) => c.id.startsWith('bad'))).toHaveLength(1);
  });
});
