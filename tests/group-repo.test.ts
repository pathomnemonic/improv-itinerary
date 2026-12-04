import { beforeEach, describe, expect, it } from 'vitest';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { Companion, CostSplit, Vote } from '../src/core/types';

// Repo level group trip records over the memory store: companions, votes
// with replace on re cast, and cost splits, including the cleanup that
// removing a companion performs.

let repo: Repo;

beforeEach(async () => {
  const store = new MemoryStore();
  await store.init();
  repo = new Repo(store);
});

function companion(id: string, name: string, tripId = 'trip_1'): Companion {
  return { id, tripId, name, createdBy: 'user_1' };
}

function vote(overrides: Partial<Vote> = {}): Vote {
  return {
    id: 'vote_x',
    tripId: 'trip_1',
    subjectKind: 'item',
    subjectId: 'item_1',
    companionId: 'companion_a',
    choice: 'up',
    atISO: '2026-11-28T10:00:00.000Z',
    ...overrides,
  };
}

describe('companions', () => {
  it('saves and lists companions for one trip, sorted by name', async () => {
    await repo.saveCompanion(companion('companion_b', 'Bea'));
    await repo.saveCompanion(companion('companion_a', 'Ana'));
    await repo.saveCompanion(companion('companion_z', 'Zed', 'trip_2'));
    const listed = await repo.listCompanions('trip_1');
    expect(listed.map((c) => c.name)).toEqual(['Ana', 'Bea']);
  });

  it('round trips through the companions collection', async () => {
    await repo.saveCompanion(companion('companion_a', 'Ana'));
    expect(await repo.listCompanions('trip_1')).toEqual([companion('companion_a', 'Ana')]);
  });
});

describe('votes', () => {
  it('castVote replaces the same companion\u2019s earlier vote on a subject', async () => {
    await repo.castVote(vote({ id: 'vote_1', choice: 'up', atISO: '2026-11-28T10:00:00.000Z' }));
    await repo.castVote(vote({ id: 'vote_2', choice: 'down', atISO: '2026-11-28T11:00:00.000Z' }));
    const votes = await repo.listVotes('trip_1');
    expect(votes).toHaveLength(1);
    expect(votes[0].choice).toBe('down');
  });

  it('keeps votes from different companions and on different subjects', async () => {
    await repo.castVote(vote({ id: 'vote_1', companionId: 'companion_a' }));
    await repo.castVote(vote({ id: 'vote_2', companionId: 'companion_b' }));
    await repo.castVote(vote({ id: 'vote_3', companionId: 'companion_a', subjectId: 'item_2' }));
    await repo.castVote(
      vote({ id: 'vote_4', companionId: 'companion_a', subjectKind: 'branchOption', subjectId: 'branch_1:opt_a' }),
    );
    expect(await repo.listVotes('trip_1')).toHaveLength(4);
  });

  it('clearVote removes only the named companion\u2019s vote on the subject', async () => {
    await repo.castVote(vote({ id: 'vote_1', companionId: 'companion_a' }));
    await repo.castVote(vote({ id: 'vote_2', companionId: 'companion_b' }));
    await repo.clearVote('trip_1', 'item', 'item_1', 'companion_a');
    const votes = await repo.listVotes('trip_1');
    expect(votes.map((v) => v.companionId)).toEqual(['companion_b']);
  });

  it('lists votes in cast time order', async () => {
    await repo.saveVote(vote({ id: 'vote_2', atISO: '2026-11-28T12:00:00.000Z' }));
    await repo.saveVote(vote({ id: 'vote_1', atISO: '2026-11-28T09:00:00.000Z' }));
    expect((await repo.listVotes('trip_1')).map((v) => v.id)).toEqual(['vote_1', 'vote_2']);
  });
});

describe('cost splits', () => {
  it('saves, lists, and removes splits per trip', async () => {
    const split: CostSplit = {
      id: 'split_1',
      tripId: 'trip_1',
      itemId: 'item_1',
      companionIds: ['companion_a', 'owner'],
      settledCompanionIds: [],
    };
    await repo.saveCostSplit(split);
    await repo.saveCostSplit({ ...split, id: 'split_2', tripId: 'trip_2' });
    expect(await repo.listCostSplits('trip_1')).toEqual([split]);
    await repo.removeCostSplit('split_1');
    expect(await repo.listCostSplits('trip_1')).toEqual([]);
  });
});

describe('removeCompanion cleanup', () => {
  it('removes the companion, their votes, and their split membership', async () => {
    await repo.saveCompanion(companion('companion_a', 'Ana'));
    await repo.saveCompanion(companion('companion_b', 'Bea'));
    await repo.castVote(vote({ id: 'vote_1', companionId: 'companion_a' }));
    await repo.castVote(vote({ id: 'vote_2', companionId: 'companion_b' }));
    await repo.saveCostSplit({
      id: 'split_1',
      tripId: 'trip_1',
      itemId: 'item_1',
      companionIds: ['companion_a', 'companion_b'],
      settledCompanionIds: ['companion_a'],
    });
    await repo.removeCompanion('trip_1', 'companion_a');
    expect((await repo.listCompanions('trip_1')).map((c) => c.id)).toEqual(['companion_b']);
    expect((await repo.listVotes('trip_1')).map((v) => v.companionId)).toEqual(['companion_b']);
    expect(await repo.listCostSplits('trip_1')).toEqual([
      {
        id: 'split_1',
        tripId: 'trip_1',
        itemId: 'item_1',
        companionIds: ['companion_b'],
        settledCompanionIds: [],
      },
    ]);
  });

  it('deletes a split left with nobody in it', async () => {
    await repo.saveCompanion(companion('companion_a', 'Ana'));
    await repo.saveCostSplit({
      id: 'split_1',
      tripId: 'trip_1',
      itemId: 'item_1',
      companionIds: ['companion_a'],
      settledCompanionIds: ['companion_a'],
    });
    await repo.removeCompanion('trip_1', 'companion_a');
    expect(await repo.listCostSplits('trip_1')).toEqual([]);
  });

  it('leaves other trips untouched', async () => {
    await repo.saveCompanion(companion('companion_a', 'Ana'));
    await repo.saveCompanion(companion('companion_b', 'Ana', 'trip_2'));
    await repo.castVote(vote({ id: 'vote_1', tripId: 'trip_2', companionId: 'companion_b' }));
    await repo.removeCompanion('trip_1', 'companion_a');
    expect(await repo.listCompanions('trip_2')).toHaveLength(1);
    expect(await repo.listVotes('trip_2')).toHaveLength(1);
  });
});
