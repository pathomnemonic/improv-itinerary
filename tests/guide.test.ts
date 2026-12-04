// Guide notes: sections, validation, ordering, and the repo round trip.
// Fictional data.
import { describe, expect, it } from 'vitest';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { GUIDE_SECTIONS, groupGuideNotes, guideNoteFromRecord, isGuideSection } from '../src/core/guide';
import type { GuideNote } from '../src/core/types';

function note(over: Partial<GuideNote> = {}): GuideNote {
  return {
    id: 'g1',
    tripId: 't1',
    section: 'money',
    title: 'Cards and ATMs',
    body: 'Use the travel card. Withdraw the daily maximum once.',
    place: 'Vietnam',
    sortOrder: 10,
    createdBy: 'local',
    createdAtISO: '2027-01-01T00:00:00.000Z',
    ...over,
  };
}

describe('guide notes', () => {
  it('knows its sections', () => {
    expect(isGuideSection('money')).toBe(true);
    expect(isGuideSection('food')).toBe(false);
    expect(GUIDE_SECTIONS).toHaveLength(8);
  });
  it('rejects malformed records and unknown keys', () => {
    expect(guideNoteFromRecord(note())).not.toBeNull();
    expect(guideNoteFromRecord({ ...note(), title: '  ' })).toBeNull();
    expect(guideNoteFromRecord({ ...note(), section: 'x' })).toBeNull();
    expect(guideNoteFromRecord({ ...note(), extra: 1 })).toBeNull();
    expect(guideNoteFromRecord(null)).toBeNull();
  });
  it('groups every section, empty ones included, in section then order', () => {
    const groups = groupGuideNotes([note({ id: 'b', sortOrder: 20 }), note({ id: 'a', sortOrder: 10 }), note({ id: 'c', section: 'health' })]);
    expect(groups.map((g) => g.section)).toEqual([...GUIDE_SECTIONS]);
    expect(groups[0].notes.map((n) => n.id)).toEqual(['a', 'b']);
    expect(groups.find((g) => g.section === 'stay')?.notes).toEqual([]);
  });
  it('round trips through the repo, trip scoped', async () => {
    const repo = new Repo(new MemoryStore());
    await repo.saveGuideNote(note());
    await repo.saveGuideNote(note({ id: 'g2', tripId: 't2' }));
    expect((await repo.listGuideNotes('t1')).map((n) => n.id)).toEqual(['g1']);
    await repo.removeGuideNote('g1');
    expect(await repo.listGuideNotes('t1')).toEqual([]);
  });
});
