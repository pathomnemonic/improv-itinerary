import { describe, expect, it } from 'vitest';
import { seasonNote } from '../src/core/season-note';

describe('season note', () => {
  it('gives a note for a place and month', () => {
    expect(seasonNote('Kyoto', '2027-04-02')).toContain('Cherry blossom');
  });
  it('stays quiet out of season, for unknown places and no place', () => {
    expect(seasonNote('Kyoto', '2027-08-02')).toBeNull();
    expect(seasonNote('Nowheresville', '2027-04-02')).toBeNull();
    expect(seasonNote(null, '2027-04-02')).toBeNull();
  });
  it('never states a thing as certain', () => {
    expect(seasonNote('Amsterdam', '2027-04-10')).toContain('usually');
  });
});
