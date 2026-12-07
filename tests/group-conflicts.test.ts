import { describe, expect, it } from 'vitest';
import { conflictsFor } from '../src/core/group-conflicts';
import type { Vote } from '../src/core/types';

const v = (companionId: string, subjectId: string, choice: 'up' | 'down', at = '2027-01-01T00:00:00Z'): Vote => ({ id: companionId + subjectId + choice, tripId: 't', subjectKind: 'branchOption', subjectId, companionId, choice, atISO: at });
const nameOf = (id: string): string => ({ a: 'Ana', b: 'Ben', c: 'Cy' } as Record<string, string>)[id] ?? id;
const opts = [{ subjectId: 'x', label: 'Museum' }, { subjectId: 'y', label: 'Beach' }];

describe('group conflicts', () => {
  it('names a split in plain words', () => {
    const r = conflictsFor([v('a', 'x', 'up'), v('b', 'x', 'up'), v('c', 'x', 'down')], opts, nameOf);
    expect(r[0]).toEqual({ kind: 'split', text: 'Ana and Ben like Museum, but Cy does not.' });
  });
  it('names a tie at the top', () => {
    const r = conflictsFor([v('a', 'x', 'up'), v('b', 'y', 'up')], opts, nameOf);
    expect(r).toEqual([{ kind: 'tie', text: 'Museum and Beach are tied at 1 vote.' }]);
  });
  it('is quiet when everyone agrees', () => {
    expect(conflictsFor([v('a', 'x', 'up'), v('b', 'x', 'up')], opts, nameOf)).toEqual([]);
  });
  it('uses only the latest vote per companion', () => {
    const r = conflictsFor([v('c', 'x', 'down', '2027-01-01T00:00:00Z'), v('c', 'x', 'up', '2027-01-02T00:00:00Z'), v('a', 'x', 'up')], opts, nameOf);
    expect(r).toEqual([]);
  });
});
