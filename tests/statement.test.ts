import { beforeEach, describe, expect, it } from 'vitest';
import {
  defaultStatementCurrency,
  isStatementImport,
  parseStatementAmountToCents,
  parseStatementCsv,
  parseStatementDate,
  planStatementImport,
  splitCsv,
  statementKeyOf,
  statementNote,
  statementReviewLines,
  tripCurrencies,
} from '../src/core/statement';
import { applyStatementImport } from '../src/parse/apply-statement';
import { buildMoneyView } from '../src/core/money';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import type { Day, Trip } from '../src/core/types';

// Statement import: the Money free path. All banks, merchants and
// figures are fictional. The trip runs 2027-03-10 to 2027-03-12.

const TRIP: Trip = {
  id: 'trip_stmt',
  title: 'Fictional Break',
  startDate: '2027-03-10',
  endDate: '2027-03-12',
  destinations: ['Testville'],
  createdBy: 'user_1',
  createdAtISO: '2026-11-01T00:00:00Z',
};

const DAYS: Day[] = [
  { id: 'day_10', tripId: TRIP.id, date: '2027-03-10', title: '', note: '' },
  { id: 'day_11', tripId: TRIP.id, date: '2027-03-11', title: '', note: '' },
  { id: 'day_12', tripId: TRIP.id, date: '2027-03-12', title: '', note: '' },
];

const RANGE = { startDate: TRIP.startDate, endDate: TRIP.endDate };

// Shape one: a card export with a signed Amount column (negative is a
// purchase), quoted descriptions carrying commas, and a positive money
// in row. From the invented First Fictional Bank.
const CARD_CSV = [
  'Transaction Date,Description,Amount,Running Balance',
  '03/10/2027,"NOODLE HOUSE, TESTVILLE",-24.50,975.50',
  '03/11/2027,METRO CARD KIOSK,-7.25,968.25',
  '03/11/2027,REFUND FROM HOTEL,150.00,1118.25',
  '03/09/2027,AIRPORT COFFEE CART,-6.00,981.50',
].join('\n');

// Shape two: a current account export with split Debit and Credit
// columns and ISO dates. From the invented Harbor Test Bank.
const SPLIT_CSV = [
  'Date,Description,Debit,Credit,Balance',
  '2027-03-10,GROCER ONE MARKET,18.20,,500.00',
  '2027-03-11,FERRY TICKET DESK,12.00,,488.00',
  '2027-03-12,SALARY FROM TEST LABS,,900.00,1388.00',
  '2027-03-15,MUSEUM GIFT SHOP,9.99,,1378.01',
].join('\n');

describe('parseStatementAmountToCents', () => {
  it('parses printed amounts to exact integer cents', () => {
    expect(parseStatementAmountToCents('19.99')).toBe(1999);
    expect(parseStatementAmountToCents('0.10')).toBe(10);
    expect(parseStatementAmountToCents('0.20')).toBe(20);
    expect(parseStatementAmountToCents('$1,234.56')).toBe(123456);
    expect(parseStatementAmountToCents('-7.25')).toBe(-725);
    expect(parseStatementAmountToCents('(45.00)')).toBe(-4500);
    expect(parseStatementAmountToCents('12')).toBe(1200);
    expect(parseStatementAmountToCents('12.5')).toBe(1250);
  });

  it('rejects text that is not a plain amount', () => {
    expect(parseStatementAmountToCents('')).toBeNull();
    expect(parseStatementAmountToCents('abc')).toBeNull();
    expect(parseStatementAmountToCents('12.34.56')).toBeNull();
  });

  it('reads a decimal comma as the decimal mark, never as grouping', () => {
    // The hundredfold misread: stripping every comma unconditionally
    // once turned each of these into a figure a hundred times larger.
    expect(parseStatementAmountToCents('49,99')).toBe(4999);
    expect(parseStatementAmountToCents('258,00')).toBe(25800);
    expect(parseStatementAmountToCents('-49,99')).toBe(-4999);
    // European thousands: dots group, the comma is the decimal mark.
    expect(parseStatementAmountToCents('1.258,00')).toBe(125800);
    expect(parseStatementAmountToCents('1.234,56')).toBe(123456);
    expect(parseStatementAmountToCents('1.258.000,00')).toBe(125800000);
    // Space grouped, French shape.
    expect(parseStatementAmountToCents('1 258,00')).toBe(125800);
  });

  it('keeps US grouping distinct from a decimal comma', () => {
    expect(parseStatementAmountToCents('1,258')).toBe(125800);
    expect(parseStatementAmountToCents('1,258.00')).toBe(125800);
    expect(parseStatementAmountToCents('1,234,567.89')).toBe(123456789);
    expect(parseStatementAmountToCents('1.258.000')).toBe(125800000);
  });

  it('rejects amounts whose grouping does not validate', () => {
    expect(parseStatementAmountToCents('12,34.56')).toBeNull();
    expect(parseStatementAmountToCents('1,23,456')).toBeNull();
    expect(parseStatementAmountToCents('12.34,56')).toBeNull();
    expect(parseStatementAmountToCents(',99')).toBeNull();
    expect(parseStatementAmountToCents('49,')).toBeNull();
  });

  it('rounds fractions past two digits to the nearest cent, half up', () => {
    // Three decimal currencies (KWD, BHD, OMR) print three digits;
    // exports also print trailing zeros. String arithmetic, so the
    // classic float trap 2.675 rounds the way it prints.
    expect(parseStatementAmountToCents('1.234')).toBe(123);
    expect(parseStatementAmountToCents('19.990')).toBe(1999);
    expect(parseStatementAmountToCents('1.005')).toBe(101);
    expect(parseStatementAmountToCents('2.675')).toBe(268);
    expect(parseStatementAmountToCents('0.004')).toBe(0);
    expect(parseStatementAmountToCents('0.999')).toBe(100);
    expect(parseStatementAmountToCents('-1.005')).toBe(-101);
    // A three decimal comma fraction reads the same way.
    expect(parseStatementAmountToCents('1.234,567')).toBe(123457);
  });
});

describe('parseStatementDate', () => {
  it('reads the common statement date shapes', () => {
    expect(parseStatementDate('2027-03-10')).toBe('2027-03-10');
    expect(parseStatementDate('03/10/2027')).toBe('2027-03-10');
    expect(parseStatementDate('13/03/2027')).toBe('2027-03-13');
    expect(parseStatementDate('10 Mar 2027')).toBe('2027-03-10');
    expect(parseStatementDate('Mar 10, 2027')).toBe('2027-03-10');
  });

  it('rejects impossible and unreadable dates', () => {
    expect(parseStatementDate('2027-02-30')).toBeNull();
    expect(parseStatementDate('not a date')).toBeNull();
    expect(parseStatementDate('')).toBeNull();
  });
});

describe('parseStatementCsv shape one: signed amount column', () => {
  const parsed = parseStatementCsv(CARD_CSV, 'usd');

  it('normalizes purchases to positive dated spends in the chosen currency', () => {
    expect(parsed.error).toBeNull();
    expect(parsed.currency).toBe('USD');
    expect(parsed.dataRowCount).toBe(4);
    expect(parsed.spends.map((r) => [r.date, r.description, r.amountCents])).toEqual([
      ['2027-03-10', 'NOODLE HOUSE, TESTVILLE', 2450],
      ['2027-03-11', 'METRO CARD KIOSK', 725],
      ['2027-03-09', 'AIRPORT COFFEE CART', 600],
    ]);
  });

  it('reports the positive row as money in, never as a spend', () => {
    expect(parsed.credits).toHaveLength(1);
    expect(parsed.credits[0]).toMatchObject({
      date: '2027-03-11',
      description: 'REFUND FROM HOTEL',
      amountCents: 15000,
      reason: 'credit',
    });
    expect(parsed.malformed).toEqual([]);
  });
});

describe('parseStatementCsv shape two: split debit and credit columns', () => {
  const parsed = parseStatementCsv(SPLIT_CSV, 'EUR');

  it('takes spends from the debit column only', () => {
    expect(parsed.error).toBeNull();
    expect(parsed.currency).toBe('EUR');
    expect(parsed.spends.map((r) => [r.date, r.description, r.amountCents])).toEqual([
      ['2027-03-10', 'GROCER ONE MARKET', 1820],
      ['2027-03-11', 'FERRY TICKET DESK', 1200],
      ['2027-03-15', 'MUSEUM GIFT SHOP', 999],
    ]);
  });

  it('reports a credit column row as money in', () => {
    expect(parsed.credits.map((r) => r.description)).toEqual(['SALARY FROM TEST LABS']);
    expect(parsed.credits[0].amountCents).toBe(90000);
  });
});

describe('parseStatementCsv split columns: signs and both set rows', () => {
  it('reads a negative debit as money in and a negative credit as a spend', () => {
    const csv = [
      'Date,Description,Debit,Credit',
      '2027-03-10,REVERSAL OF CARD FEE,-3.50,',
      '2027-03-11,CLAWBACK OF CASHBACK,,-2.00',
      '2027-03-11,PLAIN GROCER,10.00,',
    ].join('\n');
    const parsed = parseStatementCsv(csv, 'USD');
    expect(parsed.error).toBeNull();
    expect(parsed.spends.map((r) => [r.description, r.amountCents])).toEqual([
      ['CLAWBACK OF CASHBACK', 200],
      ['PLAIN GROCER', 1000],
    ]);
    expect(parsed.credits.map((r) => [r.description, r.amountCents])).toEqual([
      ['REVERSAL OF CARD FEE', 350],
    ]);
    expect(parsed.malformed).toEqual([]);
  });

  it('reports a row with both debit and credit set as malformed, never imported', () => {
    const csv = [
      'Date,Description,Debit,Credit',
      '2027-03-10,CONTRADICTORY ROW,10.00,4.00',
      '2027-03-11,CLEAN ROW,5.00,',
    ].join('\n');
    const parsed = parseStatementCsv(csv, 'USD');
    expect(parsed.spends.map((r) => r.description)).toEqual(['CLEAN ROW']);
    expect(parsed.credits).toEqual([]);
    expect(parsed.malformed).toEqual([
      { line: 2, raw: '2027-03-10, CONTRADICTORY ROW, 10.00, 4.00', reason: 'both debit and credit set' },
    ]);
  });

  it('reports physical line numbers when a quoted field spans lines', () => {
    const csv = [
      'Date,Description,Amount',
      '2027-03-10,"MULTI',
      'LINE MERCHANT",-8.00',
      'not-a-date,BAD DATE ROW,-5.00',
    ].join('\n');
    const parsed = parseStatementCsv(csv, 'USD');
    expect(parsed.spends).toHaveLength(1);
    expect(parsed.spends[0].line).toBe(2);
    expect(parsed.spends[0].description).toBe('MULTI LINE MERCHANT');
    expect(parsed.malformed).toHaveLength(1);
    expect(parsed.malformed[0].line).toBe(4);
  });
});

describe('parseStatementCsv other shapes', () => {
  it('honors a transaction type column over the amount sign (Mint shape)', () => {
    const csv = [
      'Date,Description,Amount,Transaction Type',
      '3/10/2027,BOOKSHOP OF TESTS,15.00,debit',
      '3/11/2027,CARD PAYMENT,200.00,credit',
    ].join('\n');
    const parsed = parseStatementCsv(csv, 'USD');
    expect(parsed.spends.map((r) => r.amountCents)).toEqual([1500]);
    expect(parsed.credits.map((r) => r.description)).toEqual(['CARD PAYMENT']);
  });

  it('reads compound card types as spends, not money in', () => {
    const csv = [
      'Date,Description,Amount,Transaction Type',
      '3/10/2027,NOODLE HOUSE,24.50,Credit Card Purchase',
      '3/11/2027,CARD BILL,200.00,Debit Card Payment',
      '3/11/2027,PAYROLL,900.00,Credit',
      '3/12/2027,SALARY,900.00,Deposit',
      '3/12/2027,HOTEL BACK,150.00,Refund',
      '3/12/2027,SAVINGS YIELD,3.25,Interest',
      '3/12/2027,BOOKSHOP,15.00,Debit',
    ].join('\n');
    const parsed = parseStatementCsv(csv, 'USD');
    expect(parsed.spends.map((r) => r.description)).toEqual(['NOODLE HOUSE', 'CARD BILL', 'BOOKSHOP']);
    expect(parsed.spends.map((r) => r.amountCents)).toEqual([2450, 20000, 1500]);
    expect(parsed.credits.map((r) => r.description)).toEqual([
      'PAYROLL',
      'SALARY',
      'HOTEL BACK',
      'SAVINGS YIELD',
    ]);
  });

  it('reads a semicolon delimited export', () => {
    const csv = ['Date;Merchant;Amount', '2027-03-10;BAKERY TEST;-3.40'].join('\n');
    const parsed = parseStatementCsv(csv, 'EUR');
    expect(parsed.spends).toHaveLength(1);
    expect(parsed.spends[0]).toMatchObject({ description: 'BAKERY TEST', amountCents: 340 });
  });

  it('fails cleanly when no header row names the needed columns', () => {
    const parsed = parseStatementCsv('a,b,c\n1,2,3', 'USD');
    expect(parsed.error).toContain('No statement header row');
    expect(parsed.spends).toEqual([]);
    const empty = parseStatementCsv('', 'USD');
    expect(empty.error).toBe('The file is empty.');
  });
});

describe('planStatementImport', () => {
  it('filters to the trip dates and lists out of range rows as skipped', () => {
    const plan = planStatementImport(parseStatementCsv(CARD_CSV, 'USD'), RANGE, []);
    expect(plan.toImport.map((r) => r.description)).toEqual([
      'NOODLE HOUSE, TESTVILLE',
      'METRO CARD KIOSK',
    ]);
    expect(plan.outOfRange).toHaveLength(1);
    expect(plan.outOfRange[0]).toMatchObject({
      date: '2027-03-09',
      description: 'AIRPORT COFFEE CART',
      amountCents: 600,
      reason: 'out-of-range',
    });
    expect(plan.rowsFound).toBe(4);
    expect(plan.totalCents).toBe(3175);
    const lines = statementReviewLines(plan);
    expect(lines[0]).toBe('4 rows found in the file');
    expect(lines[1]).toBe('2 spends in the trip dates, totalling 31.75 USD');
    expect(lines.some((l) => l.includes('outside the trip dates'))).toBe(true);
  });

  it('imports two identical spends in one file as distinct rows, told apart by ordinal', () => {
    const csv = [
      'Date,Description,Amount',
      '2027-03-10,COFFEE TEST STAND,-4.00',
      '2027-03-10,COFFEE TEST STAND,-4.00',
    ].join('\n');
    const parsed = parseStatementCsv(csv, 'USD');
    expect(parsed.spends.map((r) => r.dedupeKey)).toEqual([
      '2027-03-10|400|USD|coffee test stand#0',
      '2027-03-10|400|USD|coffee test stand#1',
    ]);
    const plan = planStatementImport(parsed, RANGE, []);
    expect(plan.toImport).toHaveLength(2);
    expect(plan.duplicates).toEqual([]);
    expect(plan.totalCents).toBe(800);
  });
});

describe('malformed rows', () => {
  it('reports bad rows with reasons and never crashes the parse', () => {
    const csv = [
      'Date,Description,Amount',
      '2027-03-10,GOOD ROW DINER,-10.00',
      'not-a-date,BAD DATE ROW,-5.00',
      '2027-03-11,BAD AMOUNT ROW,abc',
      '2027-03-11,,-5.00',
      '2027-03-12,SHORT ROW',
      '2027-03-12,ZERO ROW,0.00',
    ].join('\n');
    const parsed = parseStatementCsv(csv, 'USD');
    expect(parsed.error).toBeNull();
    expect(parsed.spends.map((r) => r.description)).toEqual(['GOOD ROW DINER']);
    expect(parsed.malformed.map((m) => m.reason)).toEqual([
      'unreadable date "not-a-date"',
      'unreadable amount "abc"',
      'no description',
      'too few fields for the header row',
      'zero amount',
    ]);
    expect(parsed.malformed.map((m) => m.line)).toEqual([3, 4, 5, 6, 7]);
    const plan = planStatementImport(parsed, RANGE, []);
    expect(statementReviewLines(plan).some((l) => l.includes('could not be read'))).toBe(true);
  });
});

describe('damaged CSV quoting', () => {
  it('flags an unterminated quoted field and characters after a closing quote', () => {
    const unterminated = splitCsv('a,b\n"x,y', ',');
    expect(unterminated.rows).toEqual([['a', 'b'], ['x,y']]);
    expect(unterminated.issues).toEqual([
      null,
      'damaged CSV quoting: unterminated quoted field',
    ]);
    const afterClose = splitCsv('a,b\n"x"junk,y', ',');
    expect(afterClose.rows).toEqual([['a', 'b'], ['xjunk', 'y']]);
    expect(afterClose.issues).toEqual([
      null,
      'damaged CSV quoting: characters after a closing quote',
    ]);
    const clean = splitCsv('a,b\n"x,y",z', ',');
    expect(clean.issues).toEqual([null, null]);
  });

  it('reports a record with damaged quoting as malformed, never a clean spend', () => {
    const csv = [
      'Date,Description,Amount',
      '2027-03-10,GOOD ROW DINER,-10.00',
      '2027-03-11,"QUOTED"junk,-5.00',
      '2027-03-12,"UNTERMINATED ROW,-7.00',
    ].join('\n');
    const parsed = parseStatementCsv(csv, 'USD');
    expect(parsed.error).toBeNull();
    expect(parsed.spends.map((r) => r.description)).toEqual(['GOOD ROW DINER']);
    expect(parsed.malformed).toEqual([
      {
        line: 3,
        raw: '2027-03-11, QUOTEDjunk, -5.00',
        reason: 'damaged CSV quoting: characters after a closing quote',
      },
      {
        line: 4,
        raw: '2027-03-12, UNTERMINATED ROW,-7.00',
        reason: 'damaged CSV quoting: unterminated quoted field',
      },
    ]);
    expect(parsed.dataRowCount).toBe(3);
  });
});

describe('split columns: damaged amount cells', () => {
  it('reports a nonblank unreadable debit or credit cell instead of reading it as blank', () => {
    const csv = [
      'Date,Description,Debit,Credit',
      '2027-03-10,DAMAGED DEBIT,abc,50.00',
      '2027-03-11,DAMAGED CREDIT,10.00,xyz',
      '2027-03-12,CLEAN DEBIT,5.00,',
    ].join('\n');
    const parsed = parseStatementCsv(csv, 'USD');
    expect(parsed.error).toBeNull();
    // Neither damaged row proceeds on its healthy column: the first
    // once imported as a clean 50.00 credit, the second as a spend.
    expect(parsed.spends.map((r) => [r.description, r.amountCents])).toEqual([
      ['CLEAN DEBIT', 500],
    ]);
    expect(parsed.credits).toEqual([]);
    expect(parsed.malformed).toEqual([
      {
        line: 2,
        raw: '2027-03-10, DAMAGED DEBIT, abc, 50.00',
        reason: 'unreadable debit amount "abc"',
      },
      {
        line: 3,
        raw: '2027-03-11, DAMAGED CREDIT, 10.00, xyz',
        reason: 'unreadable credit amount "xyz"',
      },
    ]);
  });
});

describe('statementKeyOf after a currency edit', () => {
  it('returns a current format key as stored when the item currency was edited', () => {
    const stored = '2027-03-10|2450|USD|noodle house, testville#0';
    // The splice once produced the five segment key
    // '2027-03-10|2450|EUR|USD|noodle house, testville#0', which
    // matches nothing, so the row imported again on reimport.
    expect(statementKeyOf({ notes: statementNote(stored), costCurrency: 'EUR' })).toBe(stored);
    expect(statementKeyOf({ notes: statementNote(stored), costCurrency: 'USD' })).toBe(stored);
  });

  it('still splices the currency into a legacy key after an edit', () => {
    const legacy = '2027-03-10|2450|noodle house, testville#0';
    expect(statementKeyOf({ notes: statementNote(legacy), costCurrency: 'EUR' })).toBe(
      '2027-03-10|2450|EUR|noodle house, testville#0',
    );
  });

  it('dedupes a reimport against an item whose currency was edited after import', () => {
    const csv = [
      'Date,Description,Amount',
      '2027-03-10,NOODLE HOUSE TESTVILLE,-24.50',
    ].join('\n');
    const parsed = parseStatementCsv(csv, 'USD');
    const edited = {
      notes: statementNote('2027-03-10|2450|USD|noodle house testville#0'),
      status: 'planned' as const,
      costCurrency: 'EUR',
    };
    const plan = planStatementImport(parsed, RANGE, [edited]);
    expect(plan.toImport).toEqual([]);
    expect(plan.duplicates).toHaveLength(1);
  });
});

describe('currency choice', () => {
  it('defaults to the trip first recorded currency and never guesses per row', () => {
    const items = [
      { costCurrency: 'thb' },
      { costCurrency: 'USD' },
      { costCurrency: null },
      { costCurrency: 'THB' },
    ];
    expect(tripCurrencies(items)).toEqual(['THB', 'USD']);
    expect(defaultStatementCurrency(items)).toBe('THB');
    expect(defaultStatementCurrency([])).toBe('USD');
    const parsed = parseStatementCsv(SPLIT_CSV, 'thb');
    expect(parsed.currency).toBe('THB');
  });
});

describe('applyStatementImport through the repo', () => {
  let repo: Repo;

  beforeEach(async () => {
    const store = new MemoryStore();
    await store.init();
    repo = new Repo(store);
    await repo.saveTrip(TRIP);
    for (const day of DAYS) await repo.saveDay(day);
  });

  it('lands spends as marked items the money rollup counts, in cents exact amounts', async () => {
    const plan = planStatementImport(parseStatementCsv(SPLIT_CSV, 'EUR'), RANGE, []);
    const result = await applyStatementImport(repo, TRIP, plan, 'user_1');
    expect(result.items).toHaveLength(2);
    expect(result.skippedDuplicates).toEqual([]);
    const first = result.items[0];
    expect(first.title).toBe('GROCER ONE MARKET');
    expect(first.dayId).toBe('day_10');
    expect(first.costAmount).toBe(18.2);
    expect(first.costCurrency).toBe('EUR');
    expect(isStatementImport(first)).toBe(true);
    expect(first.notes).toContain('Source: statement import');

    const stored = await repo.listTripItems(TRIP.id);
    const view = buildMoneyView({ trip: TRIP, days: DAYS, items: stored });
    expect(view.spendByCurrency).toEqual([
      { currency: 'EUR', bookings: 0, other: 30.2, total: 30.2 },
    ]);
    const events = await repo.listEvents(TRIP.id);
    expect(events.map((e) => e.detail)).toEqual([
      'Imported from a bank statement',
      'Imported from a bank statement',
    ]);
  });

  it('re importing the same file adds nothing and reports every row a duplicate', async () => {
    const parsed = parseStatementCsv(CARD_CSV, 'USD');
    const first = await applyStatementImport(
      repo,
      TRIP,
      planStatementImport(parsed, RANGE, []),
      'user_1',
    );
    expect(first.items).toHaveLength(2);

    const stored = await repo.listTripItems(TRIP.id);
    const secondPlan = planStatementImport(parsed, RANGE, stored);
    expect(secondPlan.toImport).toEqual([]);
    expect(secondPlan.duplicates.map((d) => d.description)).toEqual([
      'NOODLE HOUSE, TESTVILLE',
      'METRO CARD KIOSK',
    ]);
    expect(secondPlan.totalCents).toBe(0);

    // Even a stale first plan confirmed again is stopped at apply time.
    const stale = await applyStatementImport(
      repo,
      TRIP,
      planStatementImport(parsed, RANGE, []),
      'user_1',
    );
    expect(stale.items).toEqual([]);
    expect(stale.skippedDuplicates).toHaveLength(2);
    expect(await repo.listTripItems(TRIP.id)).toHaveLength(2);
  });

  it('imports both of two identical spends and dedupes them on reimport', async () => {
    const csv = [
      'Date,Description,Amount',
      '2027-03-10,COFFEE TEST STAND,-5.00',
      '2027-03-10,COFFEE TEST STAND,-5.00',
    ].join('\n');
    const parsed = parseStatementCsv(csv, 'USD');
    const first = await applyStatementImport(
      repo,
      TRIP,
      planStatementImport(parsed, RANGE, []),
      'user_1',
    );
    expect(first.items).toHaveLength(2);
    const stored = await repo.listTripItems(TRIP.id);
    const secondPlan = planStatementImport(parsed, RANGE, stored);
    expect(secondPlan.toImport).toEqual([]);
    expect(secondPlan.duplicates).toHaveLength(2);
  });

  it('skips stale plan rows outside the trip dates at apply time and creates no day for them', async () => {
    const wide = { startDate: '2027-03-01', endDate: '2027-03-31' };
    const plan = planStatementImport(parseStatementCsv(CARD_CSV, 'USD'), wide, []);
    expect(plan.toImport.map((r) => r.description)).toContain('AIRPORT COFFEE CART');
    const result = await applyStatementImport(repo, TRIP, plan, 'user_1');
    expect(result.items.map((i) => i.title)).toEqual([
      'NOODLE HOUSE, TESTVILLE',
      'METRO CARD KIOSK',
    ]);
    expect(result.skippedOutOfRange.map((r) => r.description)).toEqual(['AIRPORT COFFEE CART']);
    const days = await repo.listDays(TRIP.id);
    expect(days.map((d) => d.date)).not.toContain('2027-03-09');
  });

  it('does not resurrect a dropped statement spend on reimport', async () => {
    const parsed = parseStatementCsv(CARD_CSV, 'USD');
    const first = await applyStatementImport(
      repo,
      TRIP,
      planStatementImport(parsed, RANGE, []),
      'user_1',
    );
    expect(first.items).toHaveLength(2);
    const dropped = { ...first.items[0], status: 'dropped' as const };
    await repo.saveItem(dropped);

    const stored = await repo.listTripItems(TRIP.id);
    const secondPlan = planStatementImport(parsed, RANGE, stored);
    expect(secondPlan.toImport).toEqual([]);
    expect(secondPlan.duplicates).toHaveLength(2);

    const stale = await applyStatementImport(
      repo,
      TRIP,
      planStatementImport(parsed, RANGE, []),
      'user_1',
    );
    expect(stale.items).toEqual([]);
    expect(stale.skippedDuplicates).toHaveLength(2);
    const after = await repo.listTripItems(TRIP.id);
    expect(after.filter((i) => i.status !== 'dropped')).toHaveLength(1);
  });

  it('does not treat a hand logged spend with the same figures as a statement row', async () => {
    const plan = planStatementImport(parseStatementCsv(CARD_CSV, 'USD'), RANGE, []);
    await applyStatementImport(repo, TRIP, plan, 'user_1');
    const stored = await repo.listTripItems(TRIP.id);
    const manual = stored.find((i) => i.title === 'METRO CARD KIOSK');
    expect(manual).toBeDefined();
    // A cash spend typed by hand carries no statement marker, so it is
    // told apart from the imported row beside it.
    const cash = { ...manual!, id: 'item_cash', notes: '' };
    expect(isStatementImport(cash)).toBe(false);
    expect(isStatementImport(manual!)).toBe(true);
  });
});
