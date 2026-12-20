// Defect 30 bench gate: ideasForDay excludes an idea attached to an
// event on the queried day, and includes it on a day where its target
// is absent. Fictional data.
import { describe, expect, it } from 'vitest';
import { ideasForDay } from '../src/core/idea-suggest';
import type { Item } from '../src/core/types';

const baseItem = (overrides: Partial<Item>): Item => ({
  id: 'item_1',
  tripId: 't',
  dayId: 'd1',
  kind: 'anchor',
  title: 'Test',
  notes: '',
  startMin: 600,
  endMin: 660,
  durationMin: 60,
  leaveByBufferMin: null,
  conditions: null,
  booking: null,
  branchId: null,
  branchOptionId: null,
  status: 'planned',
  sortOrder: 1,
  costAmount: null,
  costCurrency: null,
  createdBy: 'me',
  visibility: 'private',
  createdAtISO: '',
  ...overrides,
});

describe('ideasForDay with substitute links', () => {
  it('excludes an idea attached to an event on the queried day', () => {
    const target = baseItem({
      id: 'target_1',
      title: 'Beach walk',
      dayId: 'd1',
      startMin: 540,
      endMin: 600,
    });
    const standby = baseItem({
      id: 'idea_1',
      kind: 'bench',
      title: 'Museum visit',
      dayId: 'd1',
      startMin: null,
      endMin: null,
      sortOrder: 10,
      substituteForIds: ['target_1'],
    });

    const ideas = ideasForDay([target, standby], 'd1', '2027-06-01');
    expect(ideas.map((d) => d.item.title)).not.toContain('Museum visit');
  });

  it('includes an attached idea on a day where its target is absent', () => {
    // The target is on day d1, but we query day d2
    const target = baseItem({
      id: 'target_1',
      title: 'Beach walk',
      dayId: 'd1',
      startMin: 540,
      endMin: 600,
    });
    const standby = baseItem({
      id: 'idea_1',
      kind: 'bench',
      title: 'Museum visit',
      dayId: 'd2',
      startMin: null,
      endMin: null,
      sortOrder: 10,
      substituteForIds: ['target_1'],
      suggest: [{ date: '2027-06-02', rank: 1 }],
    });

    // Query day d2 — the target is NOT on d2
    const ideas = ideasForDay([target, standby], 'd2', '2027-06-02');
    expect(ideas.map((d) => d.item.title)).toContain('Museum visit');
  });
});
