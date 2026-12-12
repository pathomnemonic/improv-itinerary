import { describe, expect, it } from 'vitest';
import { parseTier1 } from '../src/parse/tier1';
import { computeReadinessItems } from '../src/core/readiness-items';
import { generateReadinessLayer } from '../src/core/readiness-layer';
import { parseItineraryJson } from '../src/parse/itinerary-json';

let s = 12345;
const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const junk = ['', ' ', 'null', 'undefined', '😀', '2027-02-30', '2027-13-01', '99:99', '<script>alert(1)</script>', '\u0000', '{', '}', '[', '"', '\\', 'Flight', 'Hotel', 'Check in:', '12 June 2027', '10:00', 'PHX', 'BKK', '→', 'x'.repeat(5000), '\n\n\n', 'Ref: ABC123', 'AM', 'PM', '-1', '1e9', '٣٤'];
const gen = () => Array.from({ length: Math.floor(rnd() * 30) }, () => pick(junk)).join(pick([' ', '\n', '']));

describe('fuzz', { timeout: 60000 }, () => {
  it('tier1 never throws or yields bad dates', () => {
    for (let i = 0; i < 800; i++) {
      const t = gen();
      const r = parseTier1(t) as unknown;
      expect(JSON.stringify(r)).not.toContain('NaN');
    }
  });
  it('itinerary json parser never throws on junk', () => {
    for (let i = 0; i < 600; i++) {
      const t = rnd() < 0.5 ? gen() : '{"days":' + gen().slice(0, 40) + '}';
      expect(() => parseItineraryJson(t)).not.toThrow();
    }
  });
  it('readiness never throws and dates are valid for odd trips', () => {
    const dates = ['2027-04-10', '2027-02-29', '', 'bad', '2028-02-29', '2027-12-31', '2027-01-01', '1999-01-01', '2100-06-06'];
    const dests = ['Thailand', 'Cambodia', 'Japan', '', 'Atlantis', 'India', '😀'];
    for (let i = 0; i < 600; i++) {
      const trip: any = { id: 't', title: gen().slice(0, 20), startDate: pick(dates), endDate: pick(dates), destinations: [pick(dests), pick(dests)], createdBy: 'u', createdAtISO: '2026-12-01T00:00:00Z' };
      const days: any[] = Array.from({ length: Math.floor(rnd() * 4) }, (_, k) => ({ id: 'd' + k, tripId: 't', date: pick(dates), title: pick(['Bangkok', 'Tokyo', gen().slice(0, 10), 'Delhi']), note: '' }));
      const items: any[] = days.map((d, k) => ({ id: 'i' + k, tripId: 't', dayId: d.id, kind: 'anchor', title: gen().slice(0, 30), notes: gen().slice(0, 30), status: 'planned', booking: null }));
      const today = pick(dates.filter((x) => x.length === 10 && !x.includes('02-29') || x === '2028-02-29'));
      let out: any[] = [];
      expect(() => { out = computeReadinessItems(trip, days, items, today, { home: pick([null, 'United States', 'Thailand']) }); generateReadinessLayer(trip, days, items, [], today); }).not.toThrow();
      for (const it of out) {
        expect(it.dueISO).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(it.offsetDays).not.toBeNaN();
      }
    }
  });
});

import { buildExpenseShares, expenseBalances, settleUpPayments } from '../src/core/expenses';

describe('money invariants', { timeout: 60000 }, () => {
  it('shares sum to the total, nets sum to zero, and settling clears every balance', () => {
    const people = ['a', 'b', 'c', 'd', 'e'];
    for (let n = 0; n < 400; n++) {
      const expenses: any[] = [];
      for (let k = 0; k < 1 + Math.floor(rnd() * 8); k++) {
        const total = 1 + Math.floor(rnd() * 100000);
        const members = people.filter(() => rnd() < 0.6);
        if (members.length === 0) members.push('a');
        const r = buildExpenseShares({ mode: 'equal', totalCents: total, memberIds: members });
        expect(r.error).toBeNull();
        expenses.push({
          id: 'e' + k, tripId: 't', dayId: null, date: '2027-01-01', title: 'x', category: 'food', amountCents: total,
          currency: pick(['USD', 'EUR']), paidById: pick(people), shareMode: 'equal', shares: r.shares, createdBy: 'a', createdAtISO: '',
        });
      }
      const { balances } = expenseBalances(expenses);
      for (const cur of ['USD', 'EUR']) {
        expect(balances.filter((b) => b.currency === cur).reduce((s, b) => s + b.netCents, 0)).toBe(0);
      }
      const pay = settleUpPayments(balances);
      const left = new Map<string, number>();
      for (const b of balances) left.set(b.currency + b.memberId, b.netCents);
      for (const p of pay) {
        expect(p.amountCents).toBeGreaterThan(0);
        left.set(p.currency + p.fromId, (left.get(p.currency + p.fromId) ?? 0) + p.amountCents);
        left.set(p.currency + p.toId, (left.get(p.currency + p.toId) ?? 0) - p.amountCents);
      }
      for (const v of left.values()) expect(v).toBe(0);
    }
  });
});
