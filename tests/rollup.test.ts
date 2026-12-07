    import { describe, expect, it } from 'vitest';
    import type { Branch, Check, Day, Item, ItemEvent, Trip } from '../src/core/types';
    import {
      UNCATEGORIZED,
      benchUsage,
      costByCategory,
      costByDay,
      costForDay,
      costForTrip,
      countEvents,
      daysElapsed,
      postTripRecap,
      reconcileSpendByDay,
    } from '../src/core/rollup';
    
    const TRIP_ID = 'trip_1';
    
    function makeItem(overrides: Partial<Item>): Item {
      return {
        id: 'item_1',
        tripId: TRIP_ID,
        dayId: 'day_1',
        kind: 'anchor',
        title: 'Item',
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
        createdAtISO: '2025-03-01T00:00:00Z',
        ...overrides,
      };
    }
    
    function makeEvent(id: string, itemId: string, type: ItemEvent['type'], tripId: string = TRIP_ID): ItemEvent {
      return { id, tripId, itemId, type, atISO: '2025-03-10T12:00:00Z', detail: '' };
    }
    
    function makeCheck(id: string, deadline: string, done: boolean, tripId: string = TRIP_ID): Check {
      return {
        id,
        tripId,
        dayId: null,
        itemId: null,
        title: 'Check',
        deadline,
        done,
        createdBy: 'user_1',
        createdAtISO: '2025-03-01T00:00:00Z',
      };
    }
    
    const trip: Trip = {
      id: TRIP_ID,
      title: 'Lisbon',
      startDate: '2025-03-10',
      endDate: '2025-03-12',
      destinations: ['Lisbon'],
      createdBy: 'user_1',
      createdAtISO: '2025-03-01T00:00:00Z',
    };
    
    const days: Day[] = [
      { id: 'day_1', tripId: TRIP_ID, date: '2025-03-10', title: 'Arrive', note: '' },
      { id: 'day_2', tripId: TRIP_ID, date: '2025-03-11', title: 'City', note: '' },
      { id: 'day_3', tripId: TRIP_ID, date: '2025-03-12', title: 'Leave', note: '' },
    ];
    
    describe('cost totals', () => {
      const items: Item[] = [
        makeItem({ id: 'c1', dayId: 'day_1', costAmount: 100, costCurrency: 'USD' }),
        makeItem({ id: 'c2', dayId: 'day_1', costAmount: 50, costCurrency: 'EUR' }),
        makeItem({ id: 'c3', dayId: 'day_2', costAmount: 25.5, costCurrency: 'usd' }),
        makeItem({ id: 'c4', dayId: 'day_2', costAmount: 3000, costCurrency: 'JPY' }),
      ];
    
      it('keeps multi currency totals separate per trip', () => {
        const rollup = costForTrip(items, TRIP_ID);
        expect(rollup.totals).toEqual([
          { currency: 'EUR', amount: 50, itemCount: 1 },
          { currency: 'JPY', amount: 3000, itemCount: 1 },
          { currency: 'USD', amount: 125.5, itemCount: 2 },
        ]);
        expect(rollup.missingCurrencyItemIds).toEqual([]);
      });
    
      it('keeps multi currency totals separate per day', () => {
        const byDay = costByDay(days, items);
        expect(byDay.map((d) => d.dayId)).toEqual(['day_1', 'day_2', 'day_3']);
        expect(byDay[0].rollup.totals).toEqual([
          { currency: 'EUR', amount: 50, itemCount: 1 },
          { currency: 'USD', amount: 100, itemCount: 1 },
        ]);
        expect(byDay[1].rollup.totals).toEqual([
          { currency: 'JPY', amount: 3000, itemCount: 1 },
          { currency: 'USD', amount: 25.5, itemCount: 1 },
        ]);
      });
    
      it('returns an empty grouping for a day with no costs', () => {
        expect(costByDay(days, items)[2].rollup.totals).toEqual([]);
        const unpriced = [makeItem({ id: 'u1', dayId: 'day_3' })];
        expect(costByDay(days, unpriced)[2].rollup.totals).toEqual([]);
        expect(costByCategory(unpriced)).toEqual([]);
      });
    
      it('never invents a currency for an amount without one', () => {
        const rollup = costForDay([makeItem({ id: 'm1', dayId: 'day_3', costAmount: 40 })], 'day_3');
        expect(rollup.totals).toEqual([]);
        expect(rollup.missingCurrencyItemIds).toEqual(['m1']);
      });
    
      it('leaves dropped items out unless asked', () => {
        const withDropped = [...items, makeItem({ id: 'c5', status: 'dropped', costAmount: 10, costCurrency: 'EUR' })];
        expect(costForTrip(withDropped, TRIP_ID).totals[0]).toEqual({ currency: 'EUR', amount: 50, itemCount: 1 });
        expect(costForTrip(withDropped, TRIP_ID, { includeDropped: true }).totals[0]).toEqual({
          currency: 'EUR',
          amount: 60,
          itemCount: 2,
        });
      });
    
      it('groups priced items by the budget categories, and the groups add up to the trip total', () => {
        const split = costByCategory(items);
        expect(split.length).toBeGreaterThan(0);
        expect(split.every((s) => s.category !== UNCATEGORIZED)).toBe(true);
        const sum = new Map<string, number>();
        for (const s of split) for (const t of s.totals) sum.set(t.currency, (sum.get(t.currency) ?? 0) + t.amount);
        for (const t of costForTrip(items, TRIP_ID).totals) expect(sum.get(t.currency)).toBe(t.amount);
      });
    });
    
    describe('event counts', () => {
      const events: ItemEvent[] = [
        makeEvent('e1', 'a1', 'created'),
        makeEvent('e2', 'a3', 'done'),
        makeEvent('e3', 'b1', 'done'),
        makeEvent('e4', 'b2', 'done'),
        makeEvent('e5', 'a4', 'dropped'),
        makeEvent('e6', 'p1', 'promoted'),
        makeEvent('e7', 'd1', 'demoted'),
        makeEvent('e8', 'a4', 'restored'),
        makeEvent('e9', 'b4', 'dropped'),
      ];
    
      it('matches the hand built event log', () => {
        expect(countEvents(events)).toEqual({ done: 3, dropped: 2, promoted: 1, demoted: 1 });
        expect(countEvents(events, TRIP_ID)).toEqual({ done: 3, dropped: 2, promoted: 1, demoted: 1 });
        expect(countEvents(events, 'trip_other')).toEqual({ done: 0, dropped: 0, promoted: 0, demoted: 0 });
      });
    });
    
    describe('bench usage', () => {
      it('counts only bench items marked done', () => {
        const items: Item[] = [
          makeItem({ id: 'b1', kind: 'bench', status: 'done' }),
          makeItem({ id: 'b2', kind: 'bench', status: 'done' }),
          makeItem({ id: 'b3', kind: 'bench', status: 'planned' }),
          makeItem({ id: 'b4', kind: 'bench', status: 'dropped' }),
          makeItem({ id: 'a1', kind: 'anchor', status: 'done' }),
          makeItem({ id: 'k1', kind: 'booking', status: 'done' }),
        ];
        expect(benchUsage(items)).toEqual({ used: 2, unused: 2 });
      });
    });
    
    describe('post trip recap', () => {
      const branches: Branch[] = [
        {
          id: 'br_1',
          tripId: TRIP_ID,
          dayId: 'day_3',
          label: 'Last evening',
          scope: 'evening',
          options: [
            { id: 'opt_a', label: 'Fado' },
            { id: 'opt_b', label: 'Night tour' },
          ],
          selectedOptionId: 'opt_a',
          createdBy: 'user_1',
        },
      ];
    
      const items: Item[] = [
        makeItem({ id: 'a1', dayId: 'day_1', kind: 'anchor', startMin: 540, endMin: 600 }),
        makeItem({ id: 'k1', dayId: 'day_1', kind: 'booking', startMin: 600, endMin: 1080 }),
        makeItem({ id: 'a3', dayId: 'day_2', kind: 'anchor', startMin: 480, endMin: 1530, status: 'done' }),
        makeItem({ id: 'a4', dayId: 'day_2', kind: 'anchor', startMin: 300, endMin: 1600, status: 'dropped' }),
        // Hidden by the branch selection. Visible, it would be the longest day.
        makeItem({
          id: 'h1',
          dayId: 'day_3',
          kind: 'anchor',
          startMin: 0,
          endMin: 1439,
          branchId: 'br_1',
          branchOptionId: 'opt_b',
        }),
        makeItem({ id: 'b1', dayId: 'day_1', kind: 'bench', status: 'done' }),
        makeItem({ id: 'b2', dayId: 'day_2', kind: 'bench', status: 'done' }),
        makeItem({ id: 'b3', dayId: 'day_2', kind: 'bench', status: 'planned', durationMin: 1400 }),
        makeItem({ id: 'b4', dayId: 'day_2', kind: 'bench', status: 'dropped' }),
        makeItem({ id: 'x1', tripId: 'trip_other', dayId: 'day_x', kind: 'anchor', status: 'dropped' }),
      ];
    
      const checks: Check[] = [
        makeCheck('ch1', '2025-03-01', true),
        makeCheck('ch2', '2025-03-05', false),
        makeCheck('ch3', '2025-03-25', false),
        makeCheck('ch4', '2025-03-01', false, 'trip_other'),
      ];
    
      const events: ItemEvent[] = [
        makeEvent('e1', 'a3', 'done'),
        makeEvent('e2', 'b1', 'done'),
        makeEvent('e3', 'b2', 'done'),
        makeEvent('e4', 'a4', 'dropped'),
        makeEvent('e5', 'b4', 'dropped'),
        makeEvent('e6', 'b3', 'demoted'),
        makeEvent('e7', 'z1', 'promoted', 'trip_other'),
      ];
    
      const recap = postTripRecap({ trip, days, items, branches, checks, events, asOfDate: '2025-03-20' });
    
      it('counts days elapsed, capped at the trip end', () => {
        expect(recap.daysElapsed).toBe(3);
        expect(recap.daysTotal).toBe(3);
        expect(daysElapsed(trip, '2025-03-11')).toBe(2);
        expect(daysElapsed(trip, '2025-03-01')).toBe(0);
      });
    
      it('counts anchors and bookings kept versus dropped', () => {
        expect(recap.anchors).toEqual({ kept: 2, dropped: 1 });
        expect(recap.bookings).toEqual({ kept: 1, dropped: 0 });
      });
    
      it('counts bench items used versus unused', () => {
        expect(recap.bench).toEqual({ used: 2, unused: 2 });
      });
    
      it('counts checks completed versus missed', () => {
        expect(recap.checks).toEqual({ completed: 1, missed: 1, pending: 1 });
      });
    
      it('matches the hand built event log', () => {
        expect(recap.events).toEqual({ done: 3, dropped: 2, promoted: 0, demoted: 1 });
      });
    
      it('finds the longest day by derived span', () => {
        expect(recap.longestDay).not.toBeNull();
        expect(recap.longestDay?.dayId).toBe('day_2');
        expect(recap.longestDay?.startMin).toBe(480);
        expect(recap.longestDay?.endMin).toBe(1530);
        expect(recap.longestDay?.spanMin).toBe(1050);
      });
    });
    
    describe('spend reconciliation (panel 24)', () => {
      it('separates costed items attached to no day from those on a day', () => {
        const days = [
          { id: 'day_1', tripId: TRIP_ID, date: '2025-03-01', title: '', note: '' },
        ] as Day[];
        const onDay = makeItem({ id: 'on', dayId: 'day_1', costAmount: 10, costCurrency: 'USD' });
        const orphan = makeItem({ id: 'off', dayId: 'day_gone', costAmount: 7, costCurrency: 'USD' });
        const dropped = makeItem({
          id: 'drop',
          dayId: 'day_gone',
          costAmount: 100,
          costCurrency: 'USD',
          status: 'dropped',
        });
        const r = reconcileSpendByDay(days, [onDay, orphan, dropped]);
        expect(r.onDays.totals).toEqual([{ currency: 'USD', amount: 10, itemCount: 1 }]);
        expect(r.notOnAnyDay.totals).toEqual([{ currency: 'USD', amount: 7, itemCount: 1 }]);
      });
    });
