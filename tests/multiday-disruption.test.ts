import { describe, it, expect } from 'vitest';
import type { Branch, Day, Item } from '../src/core/types';
import { planDisruption } from '../src/core/disruption';
import { planMultiDayDisruption, isMultiDay } from '../src/core/multiday-disruption';

let counter = 0;
const opts = { atISO: '2025-05-10T08:00:00.000Z', makeId: (p: string) => p + '_' + ++counter };

function day(id: string, date: string): Day {
  return { id, tripId: 'trip_1', date, title: date, note: '' };
}
const day1 = day('day_1', '2025-05-10');
const day2 = day('day_2', '2025-05-11');
const day3 = day('day_3', '2025-05-12');

function item(over: Partial<Item> & Pick<Item, 'id' | 'kind' | 'title' | 'dayId'>): Item {
  return {
    tripId: 'trip_1',
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2025-05-01T00:00:00.000Z',
    ...over,
  };
}
const bookingDetails = { subtype: 'flight' as const, provider: 'Test Air', reference: 'TEST1', address: '', cutoffs: [] };
const byId = (items: readonly Item[], id: string) => items.find((i) => i.id === id) as Item;

// Day 1: last flight 10:00-11:00 PM missed with a 60 minute knock on;
// the night anchor 11:00 PM to midnight shifts to midnight to 1:00 AM,
// so the added spill is exactly 60 minutes.
function spillFixture(): Item[] {
  return [
    item({ id: 'flight', dayId: 'day_1', kind: 'booking', title: 'Flight to Porto', startMin: 1320, endMin: 1380, sortOrder: 1, booking: bookingDetails }),
    item({ id: 'night', dayId: 'day_1', kind: 'anchor', title: 'Night market', startMin: 1380, endMin: 1440, sortOrder: 2 }),
    item({ id: 'breakfast', dayId: 'day_2', kind: 'anchor', title: 'Breakfast', startMin: 540, endMin: 600, sortOrder: 1 }),
    item({ id: 'museum', dayId: 'day_2', kind: 'anchor', title: 'Museum', startMin: 660, endMin: 720, sortOrder: 2 }),
    item({ id: 'train2', dayId: 'day_2', kind: 'booking', title: 'Train to Lisbon', startMin: 900, endMin: 960, sortOrder: 3, booking: { ...bookingDetails, subtype: 'transport' } }),
    item({ id: 'cafe2', dayId: 'day_2', kind: 'bench', title: 'Cafe idea', durationMin: 45, sortOrder: 4 }),
    item({ id: 'walk3', dayId: 'day_3', kind: 'anchor', title: 'Morning walk', startMin: 540, endMin: 600, sortOrder: 1 }),
  ];
}

describe('planMultiDayDisruption', () => {
  it('(a) missed last flight spills only the added minutes into tomorrow', () => {
    const plan = planMultiDayDisruption({
      days: [day2, day1, day3], // unsorted on purpose
      items: spillFixture(),
      disruption: { kind: 'missed', itemId: 'flight', delayMin: 60 },
      options: opts,
    });
    expect(plan.targetDayId).toBe('day_1');
    expect(isMultiDay(plan)).toBe(true);
    // Day 2 absorbs the spill (its latest end stays before midnight),
    // so day 3 is never re examined.
    expect(plan.dayPlans).toHaveLength(2);
    expect(plan.dayPlans[1].followOn).toBe(true);
    expect(plan.dayPlans[1].spillInMin).toBe(60);
    const day2Items = plan.dayPlans[1].plan.result.items;
    expect(byId(day2Items, 'breakfast')).toMatchObject({ startMin: 600, endMin: 660 });
    expect(byId(day2Items, 'museum')).toMatchObject({ startMin: 720, endMin: 780 });
    // Bookings never move.
    expect(byId(day2Items, 'train2')).toMatchObject({ startMin: 900, endMin: 960 });
    expect(plan.plainEnglish.some((l) => l.startsWith('The next day,') && l.endsWith(':'))).toBe(true);
    expect(plan.plainEnglish).toContain('Breakfast moves from 9:00 AM to 10:00 AM.');
    expect(plan.plainEnglish).toContain('Museum moves from 11:00 AM to 12:00 PM.');
    expect(plan.plainEnglish).toContain(
      'Because the day before now runs past midnight, this day starts 60 minutes late.',
    );
  });

  it('(b) a delay inside the day is identical to planDisruption', () => {
    const items: Item[] = [
      item({ id: 'train', dayId: 'day_1', kind: 'booking', title: 'Train to Porto', startMin: 870, endMin: 960, sortOrder: 1, booking: { ...bookingDetails, subtype: 'transport' } }),
      item({ id: 'museum', dayId: 'day_1', kind: 'anchor', title: 'Museum', startMin: 1020, endMin: 1080, sortOrder: 2 }),
      item({ id: 'dinner', dayId: 'day_1', kind: 'anchor', title: 'Dinner', startMin: 1140, endMin: 1200, sortOrder: 3 }),
    ];
    const disruption = { kind: 'delay' as const, itemId: 'train', delayMin: 30 };
    const single = planDisruption(day1, items, disruption, { ...opts, nowMinutes: 800 });
    const multi = planMultiDayDisruption({
      days: [day1, day2],
      items,
      disruption,
      options: { ...opts, nowMinutes: 800 },
    });
    expect(multi.dayPlans).toHaveLength(1);
    expect(isMultiDay(multi)).toBe(false);
    expect(multi.plainEnglish).toEqual(single.plainEnglish);
    expect(multi.dayPlans[0].plan.result.items).toEqual(single.result.items);
    expect(multi.dayPlans[0].plan.plainEnglish).toEqual(single.plainEnglish);
  });

  it('(c) a flight already arriving after midnight contributes only its added spill', () => {
    const items: Item[] = [
      // Already in the plan arriving 1:00 AM: crossBefore is 60.
      item({ id: 'red-eye', dayId: 'day_1', kind: 'booking', title: 'Red eye flight', startMin: 1380, endMin: 1500, sortOrder: 1, booking: bookingDetails }),
      // Point anchor just before the arrival; a 30 minute delay moves
      // its end from 1490 to 1520, so the day's latest end grows from
      // 1500 to 1520: only 20 added minutes propagate, not 80, not 30.
      item({ id: 'snack', dayId: 'day_1', kind: 'anchor', title: 'Night snack', startMin: 1480, endMin: 1490, sortOrder: 2 }),
      item({ id: 'breakfast', dayId: 'day_2', kind: 'anchor', title: 'Breakfast', startMin: 540, endMin: 600, sortOrder: 1 }),
    ];
    const plan = planMultiDayDisruption({
      days: [day1, day2],
      items,
      disruption: { kind: 'delay', itemId: 'red-eye', delayMin: 30 },
      options: opts,
    });
    expect(plan.dayPlans).toHaveLength(2);
    expect(plan.dayPlans[1].spillInMin).toBe(20);
    expect(byId(plan.dayPlans[1].plan.result.items, 'breakfast')).toMatchObject({ startMin: 560, endMin: 620 });
    expect(plan.plainEnglish).toContain('Breakfast moves from 9:00 AM to 9:20 AM.');
  });

  it('(d) a large spill chains into day 3, and stops when a day absorbs it', () => {
    const items: Item[] = [
      item({ id: 'flight', dayId: 'day_1', kind: 'booking', title: 'Flight to Porto', startMin: 1320, endMin: 1380, sortOrder: 1, booking: bookingDetails }),
      item({ id: 'night', dayId: 'day_1', kind: 'anchor', title: 'Night market', startMin: 1380, endMin: 1440, sortOrder: 2 }),
      item({ id: 'breakfast', dayId: 'day_2', kind: 'anchor', title: 'Breakfast', startMin: 540, endMin: 600, sortOrder: 1 }),
      // Day 2's late anchor already ended 40 minutes past midnight;
      // shifting it 60 more makes day 2 spill 60 added minutes.
      item({ id: 'late-show', dayId: 'day_2', kind: 'anchor', title: 'Late show', startMin: 1420, endMin: 1480, sortOrder: 2 }),
      item({ id: 'walk3', dayId: 'day_3', kind: 'anchor', title: 'Morning walk', startMin: 540, endMin: 600, sortOrder: 1 }),
    ];
    const plan = planMultiDayDisruption({
      days: [day1, day2, day3],
      items,
      disruption: { kind: 'missed', itemId: 'flight', delayMin: 60 },
      options: opts,
    });
    expect(plan.dayPlans).toHaveLength(3);
    expect(plan.dayPlans[1].spillInMin).toBe(60);
    expect(plan.dayPlans[2].spillInMin).toBe(60);
    expect(plan.dayPlans[2].followOn).toBe(true);
    expect(byId(plan.dayPlans[2].plan.result.items, 'walk3')).toMatchObject({ startMin: 600, endMin: 660 });
    expect(plan.plainEnglish).toContain('Morning walk moves from 9:00 AM to 10:00 AM.');
    // Later follow on headers carry no "The next day" prefix.
    const headers = plan.plainEnglish.filter((l) => l.endsWith(':') && l.includes('May'));
    expect(headers).toHaveLength(2);
    expect(headers[0].startsWith('The next day,')).toBe(true);
    expect(headers[1].startsWith('The next day,')).toBe(false);
  });

  it('(e) a follow on day with only an early booking warns and changes nothing', () => {
    const items: Item[] = [
      item({ id: 'flight', dayId: 'day_1', kind: 'booking', title: 'Flight to Porto', startMin: 1320, endMin: 1380, sortOrder: 1, booking: bookingDetails }),
      item({ id: 'night', dayId: 'day_1', kind: 'anchor', title: 'Night market', startMin: 1380, endMin: 1440, sortOrder: 2 }),
      item({ id: 'early-bus', dayId: 'day_2', kind: 'booking', title: 'Early bus', startMin: 30, endMin: 120, sortOrder: 1, booking: { ...bookingDetails, subtype: 'transport' } }),
      item({ id: 'cafe2', dayId: 'day_2', kind: 'bench', title: 'Cafe idea', durationMin: 45, sortOrder: 2 }),
    ];
    const plan = planMultiDayDisruption({
      days: [day1, day2],
      items,
      disruption: { kind: 'missed', itemId: 'flight', delayMin: 60 },
      options: opts,
    });
    expect(plan.dayPlans).toHaveLength(2);
    const follow = plan.dayPlans[1].plan;
    expect(follow.plainEnglish).toContain(
      "Early bus is at 12:30 AM, while the previous day's plan now runs past midnight.",
    );
    // No item changes and no bench drops on a warning only day.
    expect(follow.result.shifts).toEqual([]);
    expect(follow.result.drops).toEqual([]);
    expect(follow.droppedItemIds).toEqual([]);
    expect(byId(follow.result.items, 'early-bus')).toMatchObject({ startMin: 30, endMin: 120, status: 'planned' });
    expect(byId(follow.result.items, 'cafe2').status).toBe('planned');
  });

  it('(h) a spill crosses a rest day and reaches the day after it', () => {
    const items: Item[] = [
      item({ id: 'flight', dayId: 'day_1', kind: 'booking', title: 'Flight to Porto', startMin: 1320, endMin: 1380, sortOrder: 1, booking: bookingDetails }),
      item({ id: 'night', dayId: 'day_1', kind: 'anchor', title: 'Night market', startMin: 1380, endMin: 1440, sortOrder: 2 }),
      // Day 2 is a rest day: nothing timed, only an untimed bench idea.
      item({ id: 'cafe2', dayId: 'day_2', kind: 'bench', title: 'Cafe idea', durationMin: 45, sortOrder: 1 }),
      item({ id: 'walk3', dayId: 'day_3', kind: 'anchor', title: 'Morning walk', startMin: 540, endMin: 600, sortOrder: 1 }),
    ];
    const plan = planMultiDayDisruption({
      days: [day1, day2, day3],
      items,
      disruption: { kind: 'missed', itemId: 'flight', delayMin: 60 },
      options: opts,
    });
    // The rest day gets no plan of its own, but it no longer ends the
    // chain: day 3 starts the full 60 minutes late.
    expect(plan.dayPlans.map((d) => d.day.id)).toEqual(['day_1', 'day_3']);
    expect(plan.dayPlans[1].followOn).toBe(true);
    expect(plan.dayPlans[1].spillInMin).toBe(60);
    expect(byId(plan.dayPlans[1].plan.result.items, 'walk3')).toMatchObject({ startMin: 600, endMin: 660 });
    expect(plan.plainEnglish).toContain('Morning walk moves from 9:00 AM to 10:00 AM.');
  });

  it('(h2) a spill crossing a rest day names the day it came from, not the rest day', () => {
    const items: Item[] = [
      item({ id: 'flight', dayId: 'day_1', kind: 'booking', title: 'Flight to Porto', startMin: 1320, endMin: 1380, sortOrder: 1, booking: bookingDetails }),
      item({ id: 'night', dayId: 'day_1', kind: 'anchor', title: 'Night market', startMin: 1380, endMin: 1440, sortOrder: 2 }),
      // Day 2 is a rest day: nothing timed, only an untimed bench idea.
      item({ id: 'cafe2', dayId: 'day_2', kind: 'bench', title: 'Cafe idea', durationMin: 45, sortOrder: 1 }),
      item({ id: 'walk3', dayId: 'day_3', kind: 'anchor', title: 'Morning walk', startMin: 540, endMin: 600, sortOrder: 1 }),
      // An early booking on day 3 inside the spill window, so the
      // warning line's attribution is exercised too.
      item({ id: 'shuttle3', dayId: 'day_3', kind: 'booking', title: 'Airport shuttle', startMin: 30, endMin: 90, sortOrder: 2, booking: bookingDetails }),
    ];
    const plan = planMultiDayDisruption({
      days: [day1, day2, day3],
      items,
      disruption: { kind: 'missed', itemId: 'flight', delayMin: 60 },
      options: opts,
    });
    const follow = plan.dayPlans[1].plan;
    // Day 2 had no plan, so it cannot be the day that ran past
    // midnight: the line names day 1 (Sat, May 10) as the source.
    expect(follow.plainEnglish).toContain(
      "Because Sat, May 10's plan now runs past midnight, this day starts 60 minutes late.",
    );
    expect(follow.plainEnglish).not.toContain(
      'Because the day before now runs past midnight, this day starts 60 minutes late.',
    );
    expect(follow.plainEnglish).toContain(
      "Airport shuttle is at 12:30 AM, while Sat, May 10's plan now runs past midnight.",
    );
  });

  it('(i) a spill crosses a booking only day and reaches the day after it', () => {
    const items: Item[] = [
      item({ id: 'flight', dayId: 'day_1', kind: 'booking', title: 'Flight to Porto', startMin: 1320, endMin: 1380, sortOrder: 1, booking: bookingDetails }),
      item({ id: 'night', dayId: 'day_1', kind: 'anchor', title: 'Night market', startMin: 1380, endMin: 1440, sortOrder: 2 }),
      // Day 2 has no anchors: a night train, already arriving 1:00 AM,
      // is its only timed item. Nothing on day 2 can shift.
      item({ id: 'sleeper', dayId: 'day_2', kind: 'booking', title: 'Night train', startMin: 1380, endMin: 1500, sortOrder: 1, booking: { ...bookingDetails, subtype: 'transport' } }),
      item({ id: 'walk3', dayId: 'day_3', kind: 'anchor', title: 'Morning walk', startMin: 540, endMin: 600, sortOrder: 1 }),
    ];
    const plan = planMultiDayDisruption({
      days: [day1, day2, day3],
      items,
      disruption: { kind: 'missed', itemId: 'flight', delayMin: 60 },
      options: opts,
    });
    expect(plan.dayPlans).toHaveLength(3);
    // Day 2's own plan is unchanged: the booking never moves and
    // nothing shifts.
    const day2Plan = plan.dayPlans[1];
    expect(day2Plan.spillInMin).toBe(60);
    expect(day2Plan.plan.result.shifts).toEqual([]);
    expect(byId(day2Plan.plan.result.items, 'sleeper')).toMatchObject({ startMin: 1380, endMin: 1500 });
    // But the delay is measured against the train's past midnight
    // end, so day 3 still starts 60 minutes late.
    expect(plan.dayPlans[2].spillInMin).toBe(60);
    expect(byId(plan.dayPlans[2].plan.result.items, 'walk3')).toMatchObject({ startMin: 600, endMin: 660 });
    expect(plan.plainEnglish).toContain('Morning walk moves from 9:00 AM to 10:00 AM.');
  });

  it('(f) with no next day the plan is a single day plan', () => {
    const plan = planMultiDayDisruption({
      days: [day1],
      items: spillFixture().filter((i) => i.dayId === 'day_1'),
      disruption: { kind: 'missed', itemId: 'flight', delayMin: 60 },
      options: opts,
    });
    expect(plan.dayPlans).toHaveLength(1);
    expect(plan.plainEnglish).toEqual(plan.dayPlans[0].plan.plainEnglish);
  });

  it('throws the planDisruption style error for an unknown item', () => {
    expect(() =>
      planMultiDayDisruption({ days: [day1], items: [], disruption: { kind: 'cancel', itemId: 'nope' }, options: opts }),
    ).toThrow('Disruption item is not on this day: nope');
  });

  it('(g) does not mutate its inputs', () => {
    const days = [day1, day2, day3];
    const items = spillFixture();
    const beforeDays = JSON.parse(JSON.stringify(days));
    const beforeItems = JSON.parse(JSON.stringify(items));
    planMultiDayDisruption({
      days,
      items,
      disruption: { kind: 'missed', itemId: 'flight', delayMin: 60 },
      options: opts,
    });
    expect(days).toEqual(beforeDays);
    expect(items).toEqual(beforeItems);
  });
  it('(j) following day uses its own branch selections when branches are supplied', () => {
    // Day 2 has a resolved branch: option A is selected. An anchor on
    // option B (the unchosen alternative) must NOT be shifted by the
    // follow on reflow — it is hidden by the selection. Without the
    // fix, the reflow sees no selection for day 2's branch and treats
    // both options as visible, shifting the unchosen alternative.
    const br2: Branch = {
      id: 'br_day2',
      tripId: 'trip_1',
      dayId: 'day_2',
      label: 'Evening',
      scope: 'evening',
      options: [
        { id: 'opt_a', label: 'Option A' },
        { id: 'opt_b', label: 'Option B' },
      ],
      selectedOptionId: 'opt_a',
      createdBy: 'user_1',
    };
    const items: Item[] = [
      item({ id: 'flight', dayId: 'day_1', kind: 'booking', title: 'Flight to Porto', startMin: 1320, endMin: 1380, sortOrder: 1, booking: bookingDetails }),
      item({ id: 'night', dayId: 'day_1', kind: 'anchor', title: 'Night market', startMin: 1380, endMin: 1440, sortOrder: 2 }),
      // Day 2: chosen option A anchor
      item({ id: 'dinner_a', dayId: 'day_2', kind: 'anchor', title: 'Dinner A', startMin: 540, endMin: 600, sortOrder: 1, branchId: 'br_day2', branchOptionId: 'opt_a' }),
      // Day 2: unchosen option B anchor — should stay untouched
      item({ id: 'dinner_b', dayId: 'day_2', kind: 'anchor', title: 'Dinner B', startMin: 540, endMin: 600, sortOrder: 2, branchId: 'br_day2', branchOptionId: 'opt_b' }),
    ];

    const plan = planMultiDayDisruption({
      days: [day1, day2],
      items,
      disruption: { kind: 'missed', itemId: 'flight', delayMin: 60 },
      options: opts,
      branches: [br2],
    });

    expect(plan.dayPlans).toHaveLength(2);
    const day2Items = plan.dayPlans[1].plan.result.items;
    // The chosen option's anchor shifts by the spill.
    expect(byId(day2Items, 'dinner_a')).toMatchObject({ startMin: 600, endMin: 660 });
    // The unchosen option's anchor is untouched: it was hidden by the
    // branch selection, so the reflow never moved it.
    expect(byId(day2Items, 'dinner_b')).toMatchObject({ startMin: 540, endMin: 600 });
    expect(plan.plainEnglish).toContain('Dinner A moves from 9:00 AM to 10:00 AM.');
    // Dinner B must NOT appear in the shift lines.
    expect(plan.plainEnglish.some((l) => l.includes('Dinner B'))).toBe(false);
  });

  it('(k) without branches supplied, following day reflow sees all options (previous behavior)', () => {
    // Same setup as (j) but without passing branches: the old behavior
    // where both options are visible (no selection loaded for day 2).
    const items: Item[] = [
      item({ id: 'flight', dayId: 'day_1', kind: 'booking', title: 'Flight to Porto', startMin: 1320, endMin: 1380, sortOrder: 1, booking: bookingDetails }),
      item({ id: 'night', dayId: 'day_1', kind: 'anchor', title: 'Night market', startMin: 1380, endMin: 1440, sortOrder: 2 }),
      item({ id: 'dinner_a', dayId: 'day_2', kind: 'anchor', title: 'Dinner A', startMin: 540, endMin: 600, sortOrder: 1, branchId: 'br_day2', branchOptionId: 'opt_a' }),
      item({ id: 'dinner_b', dayId: 'day_2', kind: 'anchor', title: 'Dinner B', startMin: 540, endMin: 600, sortOrder: 2, branchId: 'br_day2', branchOptionId: 'opt_b' }),
    ];

    const plan = planMultiDayDisruption({
      days: [day1, day2],
      items,
      disruption: { kind: 'missed', itemId: 'flight', delayMin: 60 },
      options: opts,
      // No branches supplied: previous behavior preserved.
    });

    expect(plan.dayPlans).toHaveLength(2);
    const day2Items = plan.dayPlans[1].plan.result.items;
    // Without branches, both options are visible and both shift.
    expect(byId(day2Items, 'dinner_a')).toMatchObject({ startMin: 600, endMin: 660 });
    expect(byId(day2Items, 'dinner_b')).toMatchObject({ startMin: 600, endMin: 660 });
  });
});
