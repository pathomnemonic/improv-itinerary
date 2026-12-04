import { describe, expect, it } from 'vitest';
import type { Item } from '../src/core/types';
import { glossSeededFromNotes, mount } from '../src/ui/expansion';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Pass 3 slice 13, finding 6: the stale seeded gloss detection in
// the expansion compared the stored gloss to the notes' first
// sentence with exact string equality. A traveler who edited the
// first sentence's punctuation, spacing, or capitalization after
// the gloss was seeded broke the equality, so the stored gloss read
// as an independently supplied one: the gloss paragraph kept
// showing the pre edit sentence and the Notes row repeated the
// full notes beside it. The comparison now forgives case,
// whitespace, and terminal punctuation. A genuinely supplied gloss
// (different words) still wins, and a letter level edit still
// reads as supplied, with the full notes shown, so nothing hides.
// All sample data fictional.

let seq = 0;
function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Fictional Falls viewpoint',
    notes: '',
    startMin: 600,
    endMin: 660,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: seq,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2027-03-01T00:00:00Z',
    ...overrides,
  };
}

function installDom(): void {
  installFakeDocument();
  const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
}

describe('glossSeededFromNotes (pass 3 slice 13)', () => {
  it('matches an exact seeded gloss', () => {
    expect(
      glossSeededFromNotes(
        'The old town market at dawn.',
        'The old town market at dawn. Go before the tour groups.',
      ),
    ).toBe(true);
  });

  it('still matches after punctuation, spacing, and case edits to the notes', () => {
    expect(
      glossSeededFromNotes(
        'The old town market at dawn.',
        'The old town market at dawn! Go before the tour groups.',
      ),
    ).toBe(true);
    expect(
      glossSeededFromNotes(
        'The old town market at dawn.',
        'The  old town   market at dawn. Go before the tour groups.',
      ),
    ).toBe(true);
    expect(
      glossSeededFromNotes(
        'The old town market at dawn.',
        'the old town market at dawn. Go before the tour groups.',
      ),
    ).toBe(true);
  });

  it('does not match a genuinely supplied gloss with different words', () => {
    expect(
      glossSeededFromNotes(
        'A curated line written for this stop.',
        'The old town market at dawn. Go before the tour groups.',
      ),
    ).toBe(false);
  });

  it('does not match on empty input', () => {
    expect(glossSeededFromNotes('', 'The old town market at dawn.')).toBe(false);
    expect(glossSeededFromNotes('The old town market at dawn.', '')).toBe(false);
  });
});

describe('expansion gloss after a trivial notes edit (pass 3 slice 13)', () => {
  it('shows the edited first sentence as the gloss and only the remainder as notes', () => {
    installDom();
    const container = new FakeElement('div');
    const item = makeItem({
      gloss: 'The old town market at dawn.',
      notes: 'The old town market at dawn! Go before the tour groups.',
    });
    const handle = mount(container as unknown as HTMLElement, { item });
    const gloss = findAll(container, 'p').find((p) => p.className === 'expansion__gloss');
    expect(gloss?.textContent).toBe('The old town market at dawn!');
    const dds = findAll(container, 'dd');
    expect(dds.map((d) => d.textContent)).toContain('Go before the tour groups.');
    expect(dds.map((d) => d.textContent)).not.toContain(
      'The old town market at dawn! Go before the tour groups.',
    );
    handle.destroy();
  });

  it('a genuinely supplied gloss still wins over edited notes', () => {
    installDom();
    const container = new FakeElement('div');
    const item = makeItem({
      gloss: 'A curated line written for this stop.',
      notes: 'The old town market at dawn! Go before the tour groups.',
    });
    const handle = mount(container as unknown as HTMLElement, { item });
    const gloss = findAll(container, 'p').find((p) => p.className === 'expansion__gloss');
    expect(gloss?.textContent).toBe('A curated line written for this stop.');
    const dds = findAll(container, 'dd');
    expect(dds.map((d) => d.textContent)).toContain(
      'The old town market at dawn! Go before the tour groups.',
    );
    handle.destroy();
  });
});
