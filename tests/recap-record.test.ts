import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { buildDayRecap } from '../src/core/recap';
import type { Day, Item } from '../src/core/types';

// Persistence tests for evening recap records: the journal line and
// the recap photo pick live in the repo's 'recaps' collection, one
// record per day, and feed the recap core output unchanged.

const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-05-10', title: 'Lisbon', note: '' };

function item(o: Partial<Item> & { id: string }): Item {
  return {
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: o.id,
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'done',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'traveler',
    visibility: 'shared',
    createdAtISO: '2027-05-01T00:00:00Z',
    ...o,
  };
}

describe('Repo recap records', () => {
  let repo: Repo;

  beforeEach(async () => {
    const store = new MemoryStore();
    await store.init();
    repo = new Repo(store);
  });

  it('has no recap for a day until one is saved', async () => {
    expect(await repo.getRecap('trip_1', 'day_1')).toBeNull();
    expect(await repo.listRecaps('trip_1')).toEqual([]);
  });

  it('persists a journal line and reads it back', async () => {
    const saved = await repo.setRecapJournalLine(
      'trip_1',
      'day_1',
      'The miradouro at sunset, then sardines.',
      'traveler',
      '2027-05-10T21:30:00Z',
    );
    expect(saved.journalLine).toBe('The miradouro at sunset, then sardines.');
    const read = await repo.getRecap('trip_1', 'day_1');
    expect(read?.journalLine).toBe('The miradouro at sunset, then sardines.');
    expect(read?.photoId).toBeNull();
    expect(read?.createdAtISO).toBe('2027-05-10T21:30:00Z');
  });

  it('keeps one record per day: journal and photo edits preserve each other', async () => {
    await repo.setRecapJournalLine('trip_1', 'day_1', 'First line.', 'traveler', '2027-05-10T21:00:00Z');
    await repo.setRecapPhoto('trip_1', 'day_1', 'photo_a', 'traveler', '2027-05-10T21:05:00Z');
    const afterPhoto = await repo.getRecap('trip_1', 'day_1');
    expect(afterPhoto?.journalLine).toBe('First line.');
    expect(afterPhoto?.photoId).toBe('photo_a');
    await repo.setRecapJournalLine('trip_1', 'day_1', 'Edited line.', 'traveler', '2027-05-10T21:10:00Z');
    const afterEdit = await repo.getRecap('trip_1', 'day_1');
    expect(afterEdit?.journalLine).toBe('Edited line.');
    expect(afterEdit?.photoId).toBe('photo_a');
    expect(afterEdit?.id).toBe(afterPhoto?.id);
    expect(afterEdit?.createdAtISO).toBe('2027-05-10T21:00:00Z');
    expect(afterEdit?.updatedAtISO).toBe('2027-05-10T21:10:00Z');
    expect(await repo.listRecaps('trip_1')).toHaveLength(1);
  });

  it('lists recaps per trip only', async () => {
    await repo.setRecapJournalLine('trip_1', 'day_1', 'One.', 'traveler', '2027-05-10T21:00:00Z');
    await repo.setRecapJournalLine('trip_2', 'day_9', 'Other trip.', 'traveler', '2027-05-10T21:00:00Z');
    const list = await repo.listRecaps('trip_1');
    expect(list.map((r) => r.dayId)).toEqual(['day_1']);
  });

  it('feeds buildDayRecap: a saved journal line and photo pick come back out', async () => {
    await repo.setRecapJournalLine('trip_1', 'day_1', 'Tram day.', 'traveler', '2027-05-10T21:00:00Z');
    await repo.setRecapPhoto('trip_1', 'day_1', 'photo_a', 'traveler', '2027-05-10T21:01:00Z');
    const recap = buildDayRecap({
      day,
      items: [item({ id: 'i1' })],
      events: [],
      checks: [],
      record: await repo.getRecap('trip_1', 'day_1'),
      photos: [{ id: 'photo_a', dayId: 'day_1' }],
    });
    expect(recap.journalLine).toBe('Tram day.');
    expect(recap.recapPhotoId).toBe('photo_a');
  });
});
