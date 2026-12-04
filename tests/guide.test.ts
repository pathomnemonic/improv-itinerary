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
    expect(GUIDE_SECTIONS).toHaveLength(12);
    expect(isGuideSection("emergency") && isGuideSection("safety")).toBe(true);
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
    expect(groups.find((g) => g.section === 'money')?.notes.map((n) => n.id)).toEqual(['a', 'b']);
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

import { buildBudgetView } from '../src/core/budget';
import { costLabel } from '../src/ui/expansion';
import type { Item, Trip } from '../src/core/types';

describe('cost ranges', () => {
  const trip: Trip = { id: 't1', title: 'T', startDate: '2027-05-14', endDate: '2027-05-15', destinations: [], createdBy: 'x', createdAtISO: '2027-01-01T00:00:00Z' };
  function item(over: Partial<Item>): Item {
    return {
      id: 'i', tripId: 't1', dayId: 'd1', kind: 'anchor', title: 'Transfer', notes: '', startMin: 600, endMin: null, durationMin: null,
      leaveByBufferMin: null, conditions: null, booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: 1,
      costAmount: 8, costCurrency: 'EUR', createdBy: 'x', visibility: 'private', createdAtISO: '2027-01-01T00:00:00Z', ...over,
    };
  }
  it('labels a range and ignores a max at or below the low end', () => {
    expect(costLabel(item({ costMaxAmount: 12 }))).toBe('8.00 to 12.00 EUR');
    expect(costLabel(item({ costMaxAmount: 8 }))).toBe('8.00 EUR');
    expect(costLabel(item({}))).toBe('8.00 EUR');
  });
  it('rolls the top of every range into the planned maximum', () => {
    const view = buildBudgetView({
      trip,
      days: [{ id: 'd1', tripId: 't1', date: '2027-05-14', title: '', note: '' }],
      items: [item({ costMaxAmount: 12 }), item({ id: 'j', costAmount: 20, costCurrency: 'EUR' })],
      expenses: [],
      homeCurrency: 'EUR',
      rates: null,
    } as never);
    expect(view.totals.plannedCents).toBe(2800);
    expect(view.totals.plannedMaxCents).toBe(3200);
  });
});

describe('AI written notes', () => {
  it('accepts the ai source marker and nothing else', () => {
    expect(guideNoteFromRecord({ ...note(), source: 'ai' })).not.toBeNull();
    expect(guideNoteFromRecord({ ...note(), source: 'you' })).toBeNull();
  });
  it('marks imported notes as AI written and the prompt asks for destination knowledge', async () => {
    const { itineraryPromptText } = await import('../src/parse/itinerary-json');
    const text = itineraryPromptText('plan');
    for (const w of ['DESTINATION KNOWLEDGE', 'emergency', 'safety', 'scams', 'Never invent a phone number']) expect(text).toContain(w);
    expect(itineraryPromptText('convert')).toContain('DESTINATION KNOWLEDGE');
  });
});

describe('nothing gets lost', () => {
  it('the prompt tells the AI where every kind of leftover goes', async () => {
    const { itineraryPromptText } = await import('../src/parse/itinerary-json');
    for (const mode of ['plan', 'convert'] as const) {
      const t = itineraryPromptText(mode);
      for (const w of ['NOTHING GETS LOST', 'leftovers', '"people" guide note', 'origin', 'line by line']) expect(t).toContain(w);
    }
  });
});

describe('the prompt asks the AI to do the discovery work', () => {
  it('covers the bench, decisions, backups, checks, cutoffs, rest, assumptions and a self check', async () => {
    const { itineraryPromptText } = await import('../src/parse/itinerary-json');
    for (const mode of ['plan', 'convert'] as const) {
      const t = itineraryPromptText(mode);
      for (const w of ['THE BENCH', '5 to 8 ideas', 'BACKUP PLANS', 'DECISIONS', 'CHECKS (the readiness list)', 'cutoffs', '"rest"', 'bestOn', 'ASSUMPTIONS', 'Assumptions I made', 'nothing overlaps', 'Verify:'])
        expect(t).toContain(w);
    }
    expect(itineraryPromptText('convert')).toContain('Suggested:');
    expect(itineraryPromptText('plan')).toContain('up to six short questions');
  });
  it('reads cutoffs, rest and bestOn forgivingly', async () => {
    const { parseItineraryJson } = await import('../src/parse/itinerary-json');
    const r = parseItineraryJson(JSON.stringify({
      startDate: '2027-05-14', endDate: '2027-05-14',
      days: [{ date: '2027-05-14', rest: [{ start: '4 pm', end: '6:30 pm' }, { start: 'bad' }], items: [
        { type: 'booking', title: 'Tour', booking: { kind: 'tour', cutoffs: [{ label: 'Pay by', at: '2027-05-10 09:00' }, { label: 'x', at: 'soon' }, { at: '2027-05-01' }] } },
        { type: 'idea', title: 'Museum', idea: { bestOn: 'Closed Mondays' } },
      ] }],
    }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const d = r.plan.days[0];
    expect(d.rest).toEqual([{ startMin: 960, endMin: 1110, label: '' }]);
    expect(r.plan.warnings.join(' ')).toContain('rest block');
    const tour = d.entries[0];
    expect('item' in tour && tour.item.booking?.cutoffs).toEqual([{ label: 'Pay by', at: '2027-05-10T09:00' }]);
    const m = d.entries[1];
    expect('item' in m && m.item.bestOn).toBe('Closed Mondays');
  });
});
