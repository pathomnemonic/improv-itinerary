// Defect 30 parse gate: the substituteFor field's shapes, the non-idea
// exclusion, the idea fallback reading, resolution semantics (stamped
// dates, missing target warning, duplicate title warning), and the
// prompt rule. Fictional data.
import { describe, expect, it } from 'vitest';
import {
  parseItineraryJson,
  itineraryPromptText,
} from '../src/parse/itinerary-json';

function parseOne(itemJson: Record<string, unknown>, tripShell?: Record<string, unknown>) {
  const base = {
    trip: { startDate: '2027-06-01', endDate: '2027-06-03' },
    days: [
      {
        date: '2027-06-01',
        items: [
          { title: 'Target event', start: '10:00' },
          itemJson,
        ],
      },
    ],
    ...tripShell,
  };
  const r = parseItineraryJson(JSON.stringify(base));
  if (!r.ok) throw new Error('parse failed: ' + r.error);
  const entries = r.plan.days[0].entries;
  // Find the item that is not 'Target event'
  const entry = entries.find(
    (e) => 'item' in e && e.item.title !== 'Target event',
  );
  if (!entry || !('item' in entry)) throw new Error('item not found');
  return { item: entry.item, plan: r.plan };
}

describe('readItem parses substituteFor', () => {
  it('parses substituteFor from the idea subobject as a single string', () => {
    const { item } = parseOne({
      type: 'idea',
      title: 'Rain plan',
      idea: { substituteFor: 'Target event' },
    });
    expect(item.substituteFor).toEqual([
      { title: 'Target event', date: '2027-06-01' },
    ]);
  });

  it('parses substituteFor with a parenthesised date', () => {
    // The fixture must hold a target on 2027-01-08 for resolution to succeed.
    const base = {
      trip: { startDate: '2027-01-05', endDate: '2027-06-03' },
      days: [
        {
          date: '2027-06-01',
          items: [
            { title: 'Target event', start: '10:00' },
            {
              type: 'idea',
              title: 'Rain plan',
              idea: { substituteFor: 'Target event (2027-01-08)' },
            },
          ],
        },
        {
          date: '2027-01-08',
          items: [
            { title: 'Target event', start: '09:00' },
          ],
        },
      ],
    };
    const r = parseItineraryJson(JSON.stringify(base));
    if (!r.ok) throw new Error('parse failed: ' + r.error);
    const day1 = r.plan.days.find((d) => d.date === '2027-06-01')!;
    const idea = day1.entries.find(
      (e) => 'item' in e && e.item.title === 'Rain plan',
    );
    if (!idea || !('item' in idea)) throw new Error('idea not found');
    expect(idea.item.substituteFor).toEqual([
      { title: 'Target event', date: '2027-01-08' },
    ]);
    // No warning about this reference
    expect(r.plan.warnings.some((w) => w.includes('Rain plan') && w.includes('not found'))).toBe(false);
  });

  it('parses substituteFor as an array', () => {
    // Event A on the idea's own day, Event B on 2027-01-05.
    const base = {
      trip: { startDate: '2027-01-05', endDate: '2027-06-03' },
      days: [
        {
          date: '2027-06-01',
          items: [
            { title: 'Event A', start: '10:00' },
            {
              type: 'idea',
              title: 'Rain plan',
              idea: { substituteFor: ['Event A', 'Event B (2027-01-05)'] },
            },
          ],
        },
        {
          date: '2027-01-05',
          items: [
            { title: 'Event B', start: '09:00' },
          ],
        },
      ],
    };
    const r = parseItineraryJson(JSON.stringify(base));
    if (!r.ok) throw new Error('parse failed: ' + r.error);
    const day1 = r.plan.days.find((d) => d.date === '2027-06-01')!;
    const idea = day1.entries.find(
      (e) => 'item' in e && e.item.title === 'Rain plan',
    );
    if (!idea || !('item' in idea)) throw new Error('idea not found');
    // The bare title is stamped with the idea's own day by resolution
    expect(idea.item.substituteFor).toEqual([
      { title: 'Event A', date: '2027-06-01' },
      { title: 'Event B', date: '2027-01-05' },
    ]);
  });

  it('ignores substituteFor on a non-idea type', () => {
    const { item } = parseOne({
      type: 'anchor',
      title: 'An anchor',
      start: '14:00',
      idea: { substituteFor: 'Target event' },
    });
    expect(item.substituteFor).toEqual([]);
  });

  it('returns empty array when substituteFor is absent', () => {
    const { item } = parseOne({
      type: 'idea',
      title: 'Free idea',
      idea: { weather: 'rain' },
    });
    expect(item.substituteFor).toEqual([]);
  });

  it('reads substituteFor through the idea fallback (no subobject)', () => {
    const { item } = parseOne({
      type: 'idea',
      title: 'Fallback idea',
      substituteFor: 'Target event',
    });
    expect(item.substituteFor).toEqual([
      { title: 'Target event', date: '2027-06-01' },
    ]);
  });
});

describe('resolution warnings', () => {
  it('a missing target clears the reference and warns', () => {
    const base = {
      trip: { startDate: '2027-06-01', endDate: '2027-06-03' },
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
    };
    const r = parseItineraryJson(JSON.stringify(base));
    if (!r.ok) throw new Error('parse failed');
    const idea = r.plan.days[0].entries.find(
      (e) => 'item' in e && e.item.title === 'Orphan idea',
    );
    if (!idea || !('item' in idea)) throw new Error('idea not found');
    expect(idea.item.substituteFor).toEqual([]);
    expect(r.plan.warnings.some((w) =>
      w.includes('Orphan idea') && w.includes('Nonexistent event') && w.includes('not found')
    )).toBe(true);
  });

  it('duplicate titles on one day link the first and warn', () => {
    const base = {
      trip: { startDate: '2027-06-01', endDate: '2027-06-03' },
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
    };
    const r = parseItineraryJson(JSON.stringify(base));
    if (!r.ok) throw new Error('parse failed');
    const idea = r.plan.days[0].entries.find(
      (e) => 'item' in e && e.item.title === 'Backup lunch',
    );
    if (!idea || !('item' in idea)) throw new Error('idea not found');
    expect(idea.item.substituteFor).toHaveLength(1);
    expect(idea.item.substituteFor![0].title).toBe('Lunch');
    expect(r.plan.warnings.some((w) =>
      w.includes('more than one') && w.includes('Lunch')
    )).toBe(true);
  });
});

describe('the assembled prompt carries the substitute links rule in both modes', () => {
  it('plan mode contains the SUBSTITUTE LINKS rule and the example entry', () => {
    const text = itineraryPromptText('plan');
    expect(text).toContain('SUBSTITUTE LINKS');
    expect(text).toContain('substituteFor');
    expect(text).toContain('Oceanarium instead of the Belem walk');
  });

  it('convert mode contains the SUBSTITUTE LINKS rule and the example entry', () => {
    const text = itineraryPromptText('convert');
    expect(text).toContain('SUBSTITUTE LINKS');
    expect(text).toContain('substituteFor');
    expect(text).toContain('Oceanarium instead of the Belem walk');
  });
});
