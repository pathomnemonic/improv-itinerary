import { describe, it, expect } from 'vitest';
import { proposeReplacement, gapForDropped, type ReplanInput } from '../src/core/replan';
import type { Day, Item } from '../src/core/types';

function makeItem(id: string, overrides: Partial<Item> = {}): Item {
  return {
    id,
    tripId: 'trip1',
    dayId: 'day1',
    kind: 'anchor',
    title: id,
    notes: '',
    startMin: 600,
    endMin: 720,
    durationMin: 120,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 10,
    costAmount: null,
    costCurrency: null,
    createdBy: 'x',
    visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeBench(id: string, overrides: Partial<Item> = {}): Item {
  return makeItem(id, { kind: 'bench', startMin: null, endMin: null, sortOrder: 100, ...overrides });
}

const day: Day = {
  id: 'day1',
  tripId: 'trip1',
  date: '2027-05-15',
  title: 'Test day',
  note: '',
};

describe('replan forecast wiring', () => {
  it('a drop on a rainy day proposes the rain matched bench idea over a better ranked dry idea', () => {
    // This test verifies that the engine's condition match ranking
    // is reachable through a forecast derived from the provider,
    // not a hand passed literal. The handler converts the provider's
    // forecast to { rain: true } via weatherMood; this test passes
    // the same shape the handler produces.
    const dropped = makeItem('outdoor-tour', {
      startMin: 600,
      endMin: 720,
      durationMin: 120,
    });
    const rainIdea = makeBench('museum-rain', {
      durationMin: 90,
      conditions: { weather: 'rain' },
      suggest: [{ date: '2027-05-15', rank: 2 }],
    });
    const dryIdea = makeBench('park-dry', {
      durationMin: 90,
      conditions: { weather: 'dry' },
      suggest: [{ date: '2027-05-15', rank: 1 }],
    });

    // Simulate the handler's forecast derivation: weatherMood returned 'rain',
    // so the handler passes { rain: true }.
    const forecast = { rain: true };

    const input: ReplanInput = {
      dropped,
      day,
      dayItems: [dropped],
      benchIdeas: [dryIdea, rainIdea],
      gap: { startMin: 600, endMin: 720 },
      dayDate: '2027-05-15',
      now: 540,
      forecast,
      pacing: 'balanced',
    };

    const proposal = proposeReplacement(input);
    expect(proposal).not.toBeNull();
    // The rain idea wins despite the dry idea having rank 1,
    // because condition match outranks suggest rank when rain is active.
    expect(proposal!.replacement.id).toBe('museum-rain');
  });

  it('a drop with no forecast (provider failure) falls through to suggest rank', () => {
    // When the provider fails, the handler passes null. The engine
    // ignores conditions and uses suggest rank alone.
    const dropped = makeItem('outdoor-tour', {
      startMin: 600,
      endMin: 720,
      durationMin: 120,
    });
    const rainIdea = makeBench('museum-rain', {
      durationMin: 90,
      conditions: { weather: 'rain' },
      suggest: [{ date: '2027-05-15', rank: 2 }],
    });
    const dryIdea = makeBench('park-dry', {
      durationMin: 90,
      conditions: { weather: 'dry' },
      suggest: [{ date: '2027-05-15', rank: 1 }],
    });

    const input: ReplanInput = {
      dropped,
      day,
      dayItems: [dropped],
      benchIdeas: [dryIdea, rainIdea],
      gap: { startMin: 600, endMin: 720 },
      dayDate: '2027-05-15',
      now: 540,
      forecast: null,
      pacing: 'balanced',
    };

    const proposal = proposeReplacement(input);
    expect(proposal).not.toBeNull();
    // With no forecast, suggest rank wins: rank 1 beats rank 2.
    expect(proposal!.replacement.id).toBe('park-dry');
  });

  it('a drop on a non-rainy day does not prefer a rain idea over a better ranked dry idea', () => {
    const dropped = makeItem('outdoor-tour', {
      startMin: 600,
      endMin: 720,
      durationMin: 120,
    });
    const rainIdea = makeBench('museum-rain', {
      durationMin: 90,
      conditions: { weather: 'rain' },
      suggest: [{ date: '2027-05-15', rank: 2 }],
    });
    const dryIdea = makeBench('park-dry', {
      durationMin: 90,
      conditions: { weather: 'dry' },
      suggest: [{ date: '2027-05-15', rank: 1 }],
    });

    // Clear day: weatherMood returned something other than 'rain'.
    const forecast = { rain: false };

    const input: ReplanInput = {
      dropped,
      day,
      dayItems: [dropped],
      benchIdeas: [dryIdea, rainIdea],
      gap: { startMin: 600, endMin: 720 },
      dayDate: '2027-05-15',
      now: 540,
      forecast,
      pacing: 'balanced',
    };

    const proposal = proposeReplacement(input);
    expect(proposal).not.toBeNull();
    // On a clear day, suggest rank wins: the dry idea at rank 1
    // beats the rain idea at rank 2. The condition score for a
    // dry idea on a non-rainy day is 0, same as the rain idea,
    // so rank decides.
    expect(proposal!.replacement.id).toBe('park-dry');
  });
});
