import { describe, expect, it } from 'vitest';
import {
  branchOptionSubjectId,
  effectiveVotes,
  suggestWinner,
  talliesFor,
  tallyFor,
} from '../src/core/votes';
import type { Vote } from '../src/core/types';

let seq = 0;

function vote(overrides: Partial<Vote> = {}): Vote {
  seq += 1;
  return {
    id: 'vote_' + seq,
    tripId: 'trip_1',
    subjectKind: 'item',
    subjectId: 'item_1',
    companionId: 'companion_a',
    choice: 'up',
    atISO: '2026-11-28T10:00:00.000Z',
    ...overrides,
  };
}

describe('branchOptionSubjectId', () => {
  it('names the option inside its branch', () => {
    expect(branchOptionSubjectId('branch_1', 'opt_a')).toBe('branch_1:opt_a');
  });
});

describe('tallyFor', () => {
  it('counts effective up and down votes with who cast them', () => {
    const votes = [
      vote({ companionId: 'companion_a', choice: 'up', atISO: '2026-11-28T10:00:00.000Z' }),
      vote({ companionId: 'companion_b', choice: 'up', atISO: '2026-11-28T11:00:00.000Z' }),
      vote({ companionId: 'companion_c', choice: 'down', atISO: '2026-11-28T12:00:00.000Z' }),
      vote({ companionId: 'companion_d', subjectId: 'item_2', choice: 'up' }),
    ];
    const tally = tallyFor(votes, 'item_1');
    expect(tally.up).toBe(2);
    expect(tally.down).toBe(1);
    expect(tally.net).toBe(1);
    expect(tally.upBy).toEqual(['companion_a', 'companion_b']);
    expect(tally.downBy).toEqual(['companion_c']);
    expect(tally.firstUpAtISO).toBe('2026-11-28T10:00:00.000Z');
  });

  it('returns an empty tally for a subject nobody voted on', () => {
    const tally = tallyFor([vote({})], 'item_unknown');
    expect(tally).toMatchObject({ up: 0, down: 0, net: 0, upBy: [], downBy: [], firstUpAtISO: null });
  });

  it('counts only the latest vote when a companion changes their mind', () => {
    const votes = [
      vote({ companionId: 'companion_a', choice: 'up', atISO: '2026-11-28T10:00:00.000Z' }),
      vote({ companionId: 'companion_a', choice: 'down', atISO: '2026-11-28T12:00:00.000Z' }),
    ];
    const tally = tallyFor(votes, 'item_1');
    expect(tally.up).toBe(0);
    expect(tally.down).toBe(1);
    expect(tally.firstUpAtISO).toBeNull();
  });

  it('breaks an exact timestamp tie by input order, the later vote winning', () => {
    const at = '2026-11-28T10:00:00.000Z';
    const votes = [
      vote({ companionId: 'companion_a', choice: 'down', atISO: at }),
      vote({ companionId: 'companion_a', choice: 'up', atISO: at }),
    ];
    expect(tallyFor(votes, 'item_1').up).toBe(1);
    expect(effectiveVotes(votes)).toHaveLength(1);
  });

  it('keeps branch option votes apart from item votes', () => {
    const subjectId = branchOptionSubjectId('branch_1', 'opt_a');
    const votes = [
      vote({ subjectKind: 'branchOption', subjectId, companionId: 'companion_a', choice: 'up' }),
      vote({ subjectKind: 'item', subjectId: 'item_9', companionId: 'companion_a', choice: 'down' }),
    ];
    expect(tallyFor(votes, subjectId).up).toBe(1);
    expect(tallyFor(votes, 'item_9').down).toBe(1);
  });
});

describe('talliesFor', () => {
  it('returns a tally per requested subject, empty ones included', () => {
    const votes = [vote({ subjectId: 'item_1', choice: 'up' })];
    const tallies = talliesFor(votes, ['item_1', 'item_2']);
    expect(tallies.get('item_1')?.up).toBe(1);
    expect(tallies.get('item_2')?.up).toBe(0);
  });
});

describe('suggestWinner', () => {
  it('picks the subject with the most up votes', () => {
    const votes = [
      vote({ subjectId: 'item_1', companionId: 'companion_a', choice: 'up' }),
      vote({ subjectId: 'item_2', companionId: 'companion_a', choice: 'up' }),
      vote({ subjectId: 'item_2', companionId: 'companion_b', choice: 'up' }),
    ];
    expect(suggestWinner(votes, ['item_1', 'item_2'])).toBe('item_2');
  });

  it('breaks an up vote tie by the earliest first up vote', () => {
    const votes = [
      vote({ subjectId: 'item_1', companionId: 'companion_a', choice: 'up', atISO: '2026-11-28T12:00:00.000Z' }),
      vote({ subjectId: 'item_2', companionId: 'companion_b', choice: 'up', atISO: '2026-11-28T09:00:00.000Z' }),
    ];
    expect(suggestWinner(votes, ['item_1', 'item_2'])).toBe('item_2');
  });

  it('falls back to subject order when up counts and first up times both tie', () => {
    const at = '2026-11-28T10:00:00.000Z';
    const votes = [
      vote({ subjectId: 'item_2', companionId: 'companion_a', choice: 'up', atISO: at }),
      vote({ subjectId: 'item_1', companionId: 'companion_b', choice: 'up', atISO: at }),
    ];
    expect(suggestWinner(votes, ['item_1', 'item_2'])).toBe('item_1');
    expect(suggestWinner(votes, ['item_2', 'item_1'])).toBe('item_2');
  });

  it('returns null when nobody voted up, even with down votes present', () => {
    const votes = [vote({ subjectId: 'item_1', choice: 'down' })];
    expect(suggestWinner(votes, ['item_1', 'item_2'])).toBeNull();
    expect(suggestWinner([], ['item_1'])).toBeNull();
  });

  it('ignores subjects outside the candidate set', () => {
    const votes = [
      vote({ subjectId: 'item_3', companionId: 'companion_a', choice: 'up' }),
      vote({ subjectId: 'item_3', companionId: 'companion_b', choice: 'up' }),
      vote({ subjectId: 'item_1', companionId: 'companion_a', choice: 'up' }),
    ];
    expect(suggestWinner(votes, ['item_1', 'item_2'])).toBe('item_1');
  });
});
