import { describe, expect, it } from 'vitest';
import {
  buildExpenseShares,
  expenseBalances,
  expenseShareError,
  expensesToCsv,
  parseAmountToCents,
  resolveExpenseShares,
  settleUpPayments,
  type MemberBalance,
} from '../src/core/expenses';
import { parseEcbRates } from '../src/core/ecb';
import type { Expense } from '../src/core/types';

// Shared expenses (money completion): exact integer shares in all
// three modes, refusal of splits that do not add up, net balances,
// and a settle up that clears everyone with no payment cycle. All
// people and amounts fictional.

let seq = 0;

function makeExpense(overrides: Partial<Expense> = {}): Expense {
  seq += 1;
  return {
    id: 'exp_' + seq,
    tripId: 'trip_1',
    dayId: null,
    date: '2027-05-14',
    title: 'Expense ' + seq,
    category: 'food',
    amountCents: 10000,
    currency: 'EUR',
    paidById: 'owner',
    shareMode: 'equal',
    shares: [{ memberId: 'owner' }, { memberId: 'ana' }],
    createdBy: 'user_1',
    createdAtISO: '2027-05-14T12:00:00Z',
    ...overrides,
  };
}

describe('parseAmountToCents', () => {
  it('parses plain decimals digit by digit', () => {
    expect(parseAmountToCents('12')).toBe(1200);
    expect(parseAmountToCents('12.3')).toBe(1230);
    expect(parseAmountToCents('12.34')).toBe(1234);
    expect(parseAmountToCents(' 0.05 ')).toBe(5);
    expect(parseAmountToCents('12.345')).toBe(1235);
  });

  it('refuses anything that is not a plain non negative decimal', () => {
    expect(parseAmountToCents('')).toBeNull();
    expect(parseAmountToCents('abc')).toBeNull();
    expect(parseAmountToCents('-4.00')).toBeNull();
    expect(parseAmountToCents('1,200.00')).toBeNull();
    expect(parseAmountToCents('12.34.5')).toBeNull();
  });
});

describe('buildExpenseShares: splits that do not sum to the total are refused', () => {
  it('builds an equal split over the given members, deduplicated', () => {
    const built = buildExpenseShares({
      mode: 'equal',
      totalCents: 1000,
      memberIds: ['owner', 'ana', 'ana', 'ben'],
    });
    expect(built.error).toBeNull();
    expect(built.shares.map((s) => s.memberId)).toEqual(['owner', 'ana', 'ben']);
  });

  it('refuses custom amounts that miss the total, either way', () => {
    const under = buildExpenseShares({
      mode: 'custom',
      totalCents: 1000,
      memberIds: ['owner', 'ana'],
      customAmounts: { owner: 600, ana: 300 },
    });
    expect(under.error).toContain('add up to the expense total');
    expect(under.shares).toEqual([]);
    const over = buildExpenseShares({
      mode: 'custom',
      totalCents: 1000,
      memberIds: ['owner', 'ana'],
      customAmounts: { owner: 600, ana: 500 },
    });
    expect(over.error).toContain('add up to the expense total');
    const missing = buildExpenseShares({
      mode: 'custom',
      totalCents: 1000,
      memberIds: ['owner', 'ana'],
      customAmounts: { owner: 1000 },
    });
    expect(missing.error).not.toBeNull();
  });

  it('refuses percents that do not make 100 and accepts ones that do', () => {
    const short = buildExpenseShares({
      mode: 'percent',
      totalCents: 1000,
      memberIds: ['owner', 'ana'],
      percentBps: { owner: 5000, ana: 4000 },
    });
    expect(short.error).toContain('add up to 100%');
    const full = buildExpenseShares({
      mode: 'percent',
      totalCents: 1000,
      memberIds: ['owner', 'ana'],
      percentBps: { owner: 5000, ana: 5000 },
    });
    expect(full.error).toBeNull();
  });

  it('refuses an empty member list and a non positive total', () => {
    expect(buildExpenseShares({ mode: 'equal', totalCents: 100, memberIds: [] }).error).not.toBeNull();
    expect(buildExpenseShares({ mode: 'equal', totalCents: 0, memberIds: ['ana'] }).error).not.toBeNull();
    expect(buildExpenseShares({ mode: 'equal', totalCents: -5, memberIds: ['ana'] }).error).not.toBeNull();
  });
});

describe('resolveExpenseShares: remainders land deterministically', () => {
  it('equal splits give the remainder cents to the earliest members', () => {
    const expense = makeExpense({
      amountCents: 100,
      shares: [{ memberId: 'ana' }, { memberId: 'ben' }, { memberId: 'cy' }],
    });
    expect(resolveExpenseShares(expense)).toEqual([
      { memberId: 'ana', amountCents: 34 },
      { memberId: 'ben', amountCents: 33 },
      { memberId: 'cy', amountCents: 33 },
    ]);
  });

  it('percent splits resolve by largest remainder, ties by share order', () => {
    const halves = makeExpense({
      amountCents: 101,
      shareMode: 'percent',
      shares: [
        { memberId: 'ana', percentBps: 5000 },
        { memberId: 'ben', percentBps: 5000 },
      ],
    });
    expect(resolveExpenseShares(halves).map((s) => s.amountCents)).toEqual([51, 50]);
    const thirds = makeExpense({
      amountCents: 100,
      shareMode: 'percent',
      shares: [
        { memberId: 'ana', percentBps: 3333 },
        { memberId: 'ben', percentBps: 3333 },
        { memberId: 'cy', percentBps: 3334 },
      ],
    });
    expect(resolveExpenseShares(thirds).map((s) => s.amountCents)).toEqual([33, 33, 34]);
  });

  it('resolved shares always sum to the total, in every mode', () => {
    for (const total of [1, 2, 3, 99, 100, 101, 9999, 123456]) {
      const percent = makeExpense({
        amountCents: total,
        shareMode: 'percent',
        shares: [
          { memberId: 'ana', percentBps: 2500 },
          { memberId: 'ben', percentBps: 2500 },
          { memberId: 'cy', percentBps: 5000 },
        ],
      });
      expect(resolveExpenseShares(percent).reduce((n, s) => n + s.amountCents, 0)).toBe(total);
      const equal = makeExpense({
        amountCents: total,
        shares: [{ memberId: 'ana' }, { memberId: 'ben' }, { memberId: 'cy' }],
      });
      expect(resolveExpenseShares(equal).reduce((n, s) => n + s.amountCents, 0)).toBe(total);
    }
  });

  it('custom shares resolve exactly as stored', () => {
    const expense = makeExpense({
      amountCents: 1000,
      shareMode: 'custom',
      shares: [
        { memberId: 'ana', amountCents: 250 },
        { memberId: 'ben', amountCents: 750 },
      ],
    });
    expect(resolveExpenseShares(expense)).toEqual([
      { memberId: 'ana', amountCents: 250 },
      { memberId: 'ben', amountCents: 750 },
    ]);
    expect(expenseShareError(expense)).toBeNull();
  });
});

describe('expenseBalances', () => {
  it('nets what each member paid against their shares, per currency', () => {
    const dinner = makeExpense({
      amountCents: 9000,
      paidById: 'owner',
      shares: [{ memberId: 'owner' }, { memberId: 'ana' }, { memberId: 'ben' }],
    });
    const taxi = makeExpense({
      amountCents: 3000,
      paidById: 'ana',
      shares: [{ memberId: 'owner' }, { memberId: 'ana' }],
    });
    const { balances, invalidExpenseIds } = expenseBalances([dinner, taxi]);
    expect(invalidExpenseIds).toEqual([]);
    const byMember = new Map(balances.map((b) => [b.memberId, b]));
    expect(byMember.get('owner')).toMatchObject({ paidCents: 9000, shareCents: 4500, netCents: 4500 });
    expect(byMember.get('ana')).toMatchObject({ paidCents: 3000, shareCents: 4500, netCents: -1500 });
    expect(byMember.get('ben')).toMatchObject({ paidCents: 0, shareCents: 3000, netCents: -3000 });
    expect(balances.reduce((n, b) => n + b.netCents, 0)).toBe(0);
  });

  it('never nets one currency against another', () => {
    const eur = makeExpense({ amountCents: 1000, currency: 'EUR', paidById: 'ana' });
    const usd = makeExpense({ amountCents: 1000, currency: 'USD', paidById: 'owner' });
    const { balances } = expenseBalances([eur, usd]);
    expect(balances.filter((b) => b.currency === 'EUR').reduce((n, b) => n + b.netCents, 0)).toBe(0);
    expect(balances.filter((b) => b.currency === 'USD').reduce((n, b) => n + b.netCents, 0)).toBe(0);
    expect(balances.find((b) => b.memberId === 'ana' && b.currency === 'EUR')?.netCents).toBe(500);
    expect(balances.find((b) => b.memberId === 'ana' && b.currency === 'USD')?.netCents).toBe(-500);
  });

  it('excludes a stored split that does not add up and names it', () => {
    const broken = makeExpense({
      shareMode: 'custom',
      shares: [
        { memberId: 'owner', amountCents: 100 },
        { memberId: 'ana', amountCents: 100 },
      ],
    });
    const { balances, invalidExpenseIds } = expenseBalances([broken]);
    expect(invalidExpenseIds).toEqual([broken.id]);
    expect(balances).toEqual([]);
  });
});

describe('settleUpPayments', () => {
  function balance(memberId: string, netCents: number, currency = 'EUR'): MemberBalance {
    return {
      memberId,
      currency,
      paidCents: Math.max(netCents, 0),
      shareCents: Math.max(-netCents, 0),
      netCents,
    };
  }

  it('settles a three way split with two payments', () => {
    const payments = settleUpPayments([
      balance('owner', 4500),
      balance('ana', -1500),
      balance('ben', -3000),
    ]);
    expect(payments).toEqual([
      { fromId: 'ben', toId: 'owner', amountCents: 3000, currency: 'EUR' },
      { fromId: 'ana', toId: 'owner', amountCents: 1500, currency: 'EUR' },
    ]);
  });

  it('clears every balance and never creates a payment cycle', () => {
    // Deterministic pseudo random balances (seeded LCG): the
    // settlement must zero everyone out, stay within d + c - 1
    // payments per currency, and never make a member both a payer
    // and a receiver in one currency, which is what a cycle needs.
    let seed = 42;
    const rand = (): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let round = 0; round < 60; round++) {
      const members = ['a', 'b', 'c', 'd', 'e', 'f'].slice(0, 2 + Math.floor(rand() * 5));
      const nets = members.map(() => Math.floor(rand() * 20000) - 10000);
      nets[nets.length - 1] = -nets.slice(0, -1).reduce((n, x) => n + x, 0);
      const balances = members.map((id, i) => balance(id, nets[i]));
      const payments = settleUpPayments(balances);
      const after = new Map(members.map((id, i) => [id, nets[i]] as const));
      const payers = new Set<string>();
      const receivers = new Set<string>();
      for (const p of payments) {
        expect(p.amountCents).toBeGreaterThan(0);
        expect(p.fromId).not.toBe(p.toId);
        after.set(p.fromId, (after.get(p.fromId) ?? 0) + p.amountCents);
        after.set(p.toId, (after.get(p.toId) ?? 0) - p.amountCents);
        payers.add(p.fromId);
        receivers.add(p.toId);
      }
      for (const value of after.values()) expect(value).toBe(0);
      for (const id of payers) expect(receivers.has(id)).toBe(false);
      const d = nets.filter((n) => n < 0).length;
      const c = nets.filter((n) => n > 0).length;
      if (d > 0 && c > 0) expect(payments.length).toBeLessThanOrEqual(d + c - 1);
    }
  });

  it('owes nothing when everyone is already settled', () => {
    expect(settleUpPayments([balance('ana', 0), balance('ben', 0)])).toEqual([]);
  });
});

describe('expensesToCsv', () => {
  const table = parseEcbRates(
    '<Cube><Cube time="2027-05-14"><Cube currency="USD" rate="1.0800"/></Cube></Cube>',
  );
  const names: Record<string, string> = { owner: 'You', ana: 'Ana' };
  const nameOf = (id: string): string => names[id] ?? id;

  it('writes one row per share with payer, total, and home conversion', () => {
    const expense = makeExpense({
      title: 'Dinner, with commas',
      amountCents: 10800,
      currency: 'USD',
      paidById: 'owner',
      shares: [{ memberId: 'owner' }, { memberId: 'ana' }],
    });
    const csv = expensesToCsv([expense], { memberName: nameOf, homeCurrency: 'EUR', table });
    const lines = csv.trim().split('\n');
    expect(lines[0]).toBe(
      'date,title,category,paid_by,shared_with,share_amount,share_currency,expense_total,expense_currency,share_amount_home,home_currency,rate_date',
    );
    expect(lines).toHaveLength(3);
    // 54.00 USD is exactly 50.00 EUR at the fixture rate for 2027-05-14.
    expect(lines[1]).toContain('"Dinner, with commas"');
    expect(lines[1]).toContain('You,You,54.00,USD,108.00,USD,50.00,EUR,2027-05-14');
    expect(lines[2]).toContain('You,Ana,54.00,USD,108.00,USD,50.00,EUR,2027-05-14');
  });

  it('leaves the home columns empty when no rate converts the share', () => {
    const expense = makeExpense({ amountCents: 1000, currency: 'THB' });
    const csv = expensesToCsv([expense], { memberName: nameOf, homeCurrency: 'EUR', table });
    const row = csv.trim().split('\n')[1];
    expect(row.endsWith(',,,')).toBe(true);
  });

  it('skips expenses whose split does not resolve', () => {
    const broken = makeExpense({
      shareMode: 'custom',
      shares: [{ memberId: 'owner', amountCents: 1 }],
    });
    const csv = expensesToCsv([broken], { memberName: nameOf, homeCurrency: null, table: null });
    expect(csv.trim().split('\n')).toHaveLength(1);
  });
});
