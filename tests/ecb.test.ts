import { describe, expect, it } from 'vitest';
import {
  convertCentsEcb,
  ecbDateFor,
  ecbRateOn,
  ecbTableFromRecord,
  mergeEcbTables,
  parseEcbRates,
  parseScaledRate,
} from '../src/core/ecb';

// ECB reference rates: exact scaled parsing, business day fallback,
// and integer conversion through the euro. All rates fictional.

const HIST_XML = `<?xml version="1.0" encoding="UTF-8"?>
<gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref">
<Cube>
<Cube time="2027-05-17">
<Cube currency="USD" rate="1.0900"/>
<Cube currency="GBP" rate="0.8500"/>
<Cube currency="JPY" rate="165.00"/>
</Cube>
<Cube time="2027-05-14">
<Cube currency="USD" rate="1.0800"/>
<Cube currency="GBP" rate="0.8600"/>
<Cube currency="JPY" rate="160.00"/>
</Cube>
</Cube>
</gesmes:Envelope>`;

describe('parseScaledRate', () => {
  it('parses decimal text into scaled integers digit by digit', () => {
    expect(parseScaledRate('1.0856')).toBe(1085600);
    expect(parseScaledRate('163.24')).toBe(163240000);
    expect(parseScaledRate('0.85655')).toBe(856550);
    expect(parseScaledRate('2')).toBe(2000000);
  });

  it('refuses text that is not a positive decimal', () => {
    expect(parseScaledRate('')).toBeNull();
    expect(parseScaledRate('abc')).toBeNull();
    expect(parseScaledRate('0')).toBeNull();
    expect(parseScaledRate('-1.08')).toBeNull();
    expect(parseScaledRate('1.08.5')).toBeNull();
  });
});

describe('parseEcbRates', () => {
  it('reads every dated section and its rates', () => {
    const table = parseEcbRates(HIST_XML);
    expect(table.dates).toEqual(['2027-05-14', '2027-05-17']);
    expect(table.latestDate).toBe('2027-05-17');
    expect(table.rates['2027-05-14'].USD).toBe(1080000);
    expect(table.rates['2027-05-17'].JPY).toBe(165000000);
  });

  it('yields an empty table for an unreadable document', () => {
    expect(parseEcbRates('not xml at all').dates).toEqual([]);
    expect(parseEcbRates('').latestDate).toBeNull();
  });
});

describe('ecbDateFor and ecbRateOn', () => {
  const table = parseEcbRates(HIST_XML);

  it('falls back to the most recent published day on or before the date', () => {
    // 2027-05-16 is a Sunday in this fixture's world: Friday's rates.
    expect(ecbDateFor(table, '2027-05-16')).toBe('2027-05-14');
    expect(ecbDateFor(table, '2027-05-17')).toBe('2027-05-17');
    expect(ecbDateFor(table, '2027-06-01')).toBe('2027-05-17');
  });

  it('uses the first published day for a date before the table starts', () => {
    expect(ecbDateFor(table, '2027-01-01')).toBe('2027-05-14');
  });

  it('rates the euro itself at exactly 1 and refuses unknown currencies', () => {
    expect(ecbRateOn(table, 'EUR', '2027-05-16')).toEqual({
      scaled: 1000000,
      rateDate: '2027-05-14',
    });
    expect(ecbRateOn(table, 'XXX', '2027-05-16')).toBeNull();
    expect(ecbRateOn(table, 'US', '2027-05-16')).toBeNull();
  });
});

describe('convertCentsEcb', () => {
  const table = parseEcbRates(HIST_XML);

  it('converts through the euro in integer cents', () => {
    // 108.00 USD at 1.08 USD per euro is exactly 100.00 EUR.
    expect(convertCentsEcb(10800, 'USD', 'EUR', '2027-05-16', table)).toEqual({
      cents: 10000,
      rateDate: '2027-05-14',
    });
    // 86.00 GBP at 0.86 GBP per euro is 100.00 EUR, which is 108.00 USD.
    expect(convertCentsEcb(8600, 'GBP', 'USD', '2027-05-14', table)).toEqual({
      cents: 10800,
      rateDate: '2027-05-14',
    });
    // 100.00 EUR at 160 JPY per euro is 16000.00 JPY.
    expect(convertCentsEcb(10000, 'EUR', 'JPY', '2027-05-14', table)?.cents).toBe(1600000);
  });

  it('uses the rate of the expense date, not the latest rate', () => {
    // On 2027-05-17 the dollar rate moved to 1.09: 109.00 USD is 100.00 EUR.
    expect(convertCentsEcb(10900, 'USD', 'EUR', '2027-05-17', table)?.cents).toBe(10000);
    expect(convertCentsEcb(10800, 'USD', 'EUR', '2027-05-17', table)?.rateDate).toBe('2027-05-17');
  });

  it('rounds half up and never drifts on repeated conversion', () => {
    // 1 cent USD at 1.08: 0.9259... euro cents rounds to 1.
    expect(convertCentsEcb(1, 'USD', 'EUR', '2027-05-14', table)?.cents).toBe(1);
    for (const cents of [1, 7, 99, 12345, 999999]) {
      const eur = convertCentsEcb(cents, 'USD', 'EUR', '2027-05-14', table);
      const back = eur ? convertCentsEcb(eur.cents, 'EUR', 'USD', '2027-05-14', table) : null;
      expect(Math.abs((back?.cents ?? 0) - cents)).toBeLessThanOrEqual(1);
    }
  });

  it('converts a currency into itself with no rate and refuses a missing one', () => {
    expect(convertCentsEcb(500, 'USD', 'USD', '2027-05-14', table)?.cents).toBe(500);
    expect(convertCentsEcb(500, 'XXX', 'EUR', '2027-05-14', table)).toBeNull();
    expect(convertCentsEcb(500, 'USD', 'XXX', '2027-05-14', table)).toBeNull();
  });
});

describe('mergeEcbTables and the cache record', () => {
  it('lets the fresher table win on a shared date', () => {
    const daily = parseEcbRates(
      '<Cube><Cube time="2027-05-17"><Cube currency="USD" rate="1.1000"/></Cube></Cube>',
    );
    const merged = mergeEcbTables(parseEcbRates(HIST_XML), daily);
    expect(merged.rates['2027-05-17'].USD).toBe(1100000);
    expect(merged.rates['2027-05-14'].USD).toBe(1080000);
  });

  it('round trips a cache record and drops malformed rows', () => {
    const table = parseEcbRates(HIST_XML);
    const record = ecbTableFromRecord({ id: 'ecb-rates', fetchedOn: '2027-05-17', table });
    expect(record?.table.dates).toEqual(table.dates);
    expect(record?.table.rates['2027-05-14'].GBP).toBe(860000);
    expect(ecbTableFromRecord({ fetchedOn: 'soon', table })).toBeNull();
    expect(ecbTableFromRecord(null)).toBeNull();
    const partial = ecbTableFromRecord({
      fetchedOn: '2027-05-17',
      table: { rates: { '2027-05-17': { USD: 1090000, BAD: 'x', TOOLONG: 5 } } },
    });
    expect(partial?.table.rates['2027-05-17']).toEqual({ USD: 1090000 });
  });
});
