// Records written by earlier releases lack fields added since. Whatever the
// reader does with them must not throw and must give a sensible answer: the
// store keeps payload JSON, so there is no schema migration to lean on.
import { describe, expect, it } from 'vitest';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { tripHealth } from '../src/core/trip-health';
import { lintDay } from '../src/core/plan-lint';

describe('records from earlier releases', () => {
  it('read, lint and health-check without the newer optional fields', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    // The oldest shapes: no gloss, suggest, daypart, booking cutoffs detail, check status/assignee.
    await store.put('trips', { id: 't1', title: 'Old trip', startDate: '2026-01-01', endDate: '2026-01-02' });
    await store.put('days', { id: 'd1', tripId: 't1', date: '2026-01-01', title: '', note: '' });
    await store.put('items', { id: 'i1', tripId: 't1', dayId: 'd1', kind: 'anchor', title: 'Museum', notes: '', startMin: 600, endMin: 660, durationMin: null, status: 'planned', booking: null });
    await store.put('items', { id: 'i2', tripId: 't1', dayId: 'd1', kind: 'bench', title: 'Cafe', notes: '', startMin: null, endMin: null, durationMin: 45, status: 'planned', booking: null });
    await store.put('checks', { id: 'c1', tripId: 't1', dayId: null, itemId: null, title: 'Book', deadline: '2026-01-01', done: false });
    const days = await repo.listDays('t1');
    const items = await repo.listItems('d1');
    const checks = await repo.listChecks('t1');
    expect(days).toHaveLength(1);
    expect(items).toHaveLength(2);
    expect(checks[0].done).toBe(false);
    expect(() => lintDay(days[0], items)).not.toThrow();
    expect(() => tripHealth(days, items)).not.toThrow();
    expect(await repo.getTrip('t1')).not.toBeNull();
  });
});
