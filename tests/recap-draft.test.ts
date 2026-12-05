import { describe, expect, it } from 'vitest';
import { draftJournalLine } from '../src/core/recap-draft';

describe('draftJournalLine', () => {
  it('names what was done, shortened past two', () => {
    expect(draftJournalLine([])).toBeNull();
    expect(draftJournalLine(['A'])).toBe('Today: A.');
    expect(draftJournalLine(['A', 'B'])).toBe('Today: A and B.');
    expect(draftJournalLine(['A', 'B', 'C', 'D'])).toBe('Today: A, B and 2 more.');
    expect(draftJournalLine([' ', 'A'])).toBe('Today: A.');
  });
});
