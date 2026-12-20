// Defect 30 apply gate: resolution by title and by title+date, the
// not-found warning, duplicate title warning, chain, booking target,
// deduplication, branch option target, and the re-derivation on import.
// Fictional data.
import { beforeEach, describe, expect, it } from 'vitest';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { parseItineraryJson } from '../src/parse/itinerary-json';
import { applyImportPlan } from '../src/parse/apply-plan';

let repo: Repo;
beforeEach(() => {
  repo = new Repo(new MemoryStore());
});

function makePlan(overrides: Record<string, unknown>) {
  const base = {
    trip: { title: 'Test', startDate: '2027-06-01', endDate: '2027-06-03' },
    days: [],
    ideas: [],
    ...overrides,
  };
  const r = parseItineraryJson(JSON.stringify(base));
  if (!r.ok) throw new Error('parse failed: ' + r.error);
  return r.plan;
}

describe('substitute resolution at apply', () => {
  it('links an idea to a same-day anchor by exact title', async () => {
    const plan = makePlan({
      days: [
        {
          date: '2027-06-01',
          items: [
            { title: 'Morning walk', start: '09:00', flex: 'movable', matters: 'want' },
            {
              type: 'idea',
              title: 'Rain backup',
              flex: 'loose',
              matters: 'nice',
              suggest: [{ day: '2027-06-01', rank: 1 }],
              idea: { substituteFor: 'Morning walk' },
            },
          ],
        },
      ],
    });
    expect(plan.warnings).toEqual([]);
    const res = await applyImportPlan(repo, plan, 'tester');
    const items = await repo.listTripItems(res.trip.id);
    const idea = items.find((i) => i.title === 'Rain backup')!;
    const anchor = items.find((i) => i.title === 'Morning walk')!;
    expect(idea.substituteForIds).toEqual([anchor.id]);
  });

  it('links an idea to a different-day anchor by title and date', async () => {
    const plan = makePlan({
      days: [
        {
          date: '2027-06-01',
          items: [{ title: 'City tour', start: '10:00', flex: 'movable', matters: 'want' }],
        },
        {
          date: '2027-06-02',
          items: [
            {
              type: 'idea',
              title: 'Museum instead',
              flex: 'loose',
              matters: 'nice',
              suggest: [{ day: '2027-06-02', rank: 1 }],
              idea: { substituteFor: 'City tour (2027-06-01)' },
            },
          ],
        },
      ],
    });
    expect(plan.warnings).toEqual([]);
    const res = await applyImportPlan(repo, plan, 'tester');
    const items = await repo.listTripItems(res.trip.id);
    const idea = items.find((i) => i.title === 'Museum instead')!;
    const anchor = items.find((i) => i.title === 'City tour')!;
    expect(idea.substituteForIds).toEqual([anchor.id]);
  });

  it('emits a warning and clears the field when the target is not found', async () => {
    const plan = makePlan({
      days: [
        {
          date: '2027-06-01',
          items: [
            {
              type: 'idea',
              title: 'Orphan idea',
              idea: { substituteFor: 'Nonexistent event' },
            },
          ],
        },
      ],
    });
    expect(plan.warnings.some((w) => w.includes('not found'))).toBe(true);
    const res = await applyImportPlan(repo, plan, 'tester');
    const items = await repo.listTripItems(res.trip.id);
    const idea = items.find((i) => i.title === 'Orphan idea')!;
    expect(idea.substituteForIds ?? []).toEqual([]);
  });

  it('handles duplicate titles with a warning and picks the first', async () => {
    const plan = makePlan({
      days: [
        {
          date: '2027-06-01',
          items: [
            { title: 'Lunch', start: '12:00' },
            { title: 'Lunch', start: '13:00' },
            {
              type: 'idea',
              title: 'Backup lunch',
              idea: { substituteFor: 'Lunch' },
            },
          ],
        },
      ],
    });
    expect(plan.warnings.some((w) => w.includes('more than one'))).toBe(true);
    const res = await applyImportPlan(repo, plan, 'tester');
    const items = await repo.listTripItems(res.trip.id);
    const idea = items.find((i) => i.title === 'Backup lunch')!;
    expect(idea.substituteForIds).toHaveLength(1);
  });

  it('links an idea to another idea (chain)', async () => {
    const plan = makePlan({
      days: [
        {
          date: '2027-06-01',
          items: [
            { title: 'Outdoor event', start: '10:00', flex: 'movable', matters: 'want' },
            {
              type: 'idea',
              title: 'Indoor backup',
              flex: 'loose',
              matters: 'nice',
              suggest: [{ day: '2027-06-01', rank: 1 }],
              idea: { substituteFor: 'Outdoor event' },
            },
            {
              type: 'idea',
              title: 'Last resort',
              flex: 'loose',
              matters: 'nice',
              suggest: [{ day: '2027-06-01', rank: 2 }],
              idea: { substituteFor: 'Indoor backup' },
            },
          ],
        },
      ],
    });
    expect(plan.warnings).toEqual([]);
    const res = await applyImportPlan(repo, plan, 'tester');
    const items = await repo.listTripItems(res.trip.id);
    const chain = items.find((i) => i.title === 'Last resort')!;
    const middle = items.find((i) => i.title === 'Indoor backup')!;
    const anchor = items.find((i) => i.title === 'Outdoor event')!;
    expect(chain.substituteForIds).toEqual([middle.id]);
    expect(middle.substituteForIds).toEqual([anchor.id]);
  });

  it('allows linking to a booking', async () => {
    const plan = makePlan({
      days: [
        {
          date: '2027-06-01',
          items: [
            {
              type: 'booking',
              title: 'Hotel Marvelous',
              start: '15:00',
              flex: 'fixed',
              matters: 'must',
              booking: { kind: 'hotel', provider: 'Test', reference: 'X' },
            },
            {
              type: 'idea',
              title: 'Hostel alternative',
              flex: 'loose',
              matters: 'nice',
              suggest: [{ day: '2027-06-01', rank: 1 }],
              idea: { substituteFor: 'Hotel Marvelous' },
            },
          ],
        },
      ],
    });
    expect(plan.warnings).toEqual([]);
    const res = await applyImportPlan(repo, plan, 'tester');
    const items = await repo.listTripItems(res.trip.id);
    const idea = items.find((i) => i.title === 'Hostel alternative')!;
    const booking = items.find((i) => i.title === 'Hotel Marvelous')!;
    expect(idea.substituteForIds).toEqual([booking.id]);
  });

  it('deduplicates repeated references', async () => {
    const plan = makePlan({
      days: [
        {
          date: '2027-06-01',
          items: [
            { title: 'Walk', start: '10:00' },
            {
              type: 'idea',
              title: 'Duped idea',
              idea: { substituteFor: ['Walk', 'Walk'] },
            },
          ],
        },
      ],
    });
    const res = await applyImportPlan(repo, plan, 'tester');
    const items = await repo.listTripItems(res.trip.id);
    const idea = items.find((i) => i.title === 'Duped idea')!;
    expect(idea.substituteForIds).toHaveLength(1);
  });

  it('resolves against branch-option items', async () => {
    const plan = makePlan({
      days: [
        {
          date: '2027-06-01',
          items: [
            {
              type: 'choice',
              label: 'Dinner',
              scope: 'evening',
              options: [
                { title: 'Fancy dinner', start: '20:00', flex: 'movable', matters: 'want' },
                { title: 'Street food', start: '19:00', flex: 'movable', matters: 'nice' },
              ],
            },
            {
              type: 'idea',
              title: 'Takeaway backup',
              flex: 'loose',
              matters: 'nice',
              suggest: [{ day: '2027-06-01', rank: 1 }],
              idea: { substituteFor: 'Fancy dinner' },
            },
          ],
        },
      ],
    });
    expect(plan.warnings).toEqual([]);
    const res = await applyImportPlan(repo, plan, 'tester');
    const items = await repo.listTripItems(res.trip.id);
    const idea = items.find((i) => i.title === 'Takeaway backup')!;
    const target = items.find((i) => i.title === 'Fancy dinner')!;
    expect(idea.substituteForIds).toEqual([target.id]);
  });

  it('a file carrying substituteFor imports with the link stored', async () => {
    const json = JSON.stringify({
      trip: { title: 'Round trip', startDate: '2027-06-01', endDate: '2027-06-02' },
      days: [
        {
          date: '2027-06-01',
          items: [
            { title: 'Beach day', start: '09:00', flex: 'movable', matters: 'want' },
            {
              type: 'idea',
              title: 'Museum day',
              flex: 'loose',
              matters: 'nice',
              suggest: [{ day: '2027-06-01', rank: 1 }],
              idea: { weather: 'rain', substituteFor: 'Beach day' },
            },
          ],
        },
      ],
    });
    const r = parseItineraryJson(json);
    if (!r.ok) throw new Error('parse failed');
    expect(r.plan.warnings).toEqual([]);
    const res = await applyImportPlan(repo, r.plan, 'tester');
    const items = await repo.listTripItems(res.trip.id);
    const idea = items.find((i) => i.title === 'Museum day')!;
    const anchor = items.find((i) => i.title === 'Beach day')!;
    expect(idea.substituteForIds).toEqual([anchor.id]);
    expect(idea.conditions?.weather).toBe('rain');
  });
});
