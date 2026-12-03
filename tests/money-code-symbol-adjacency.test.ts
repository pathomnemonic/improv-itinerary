import { describe, expect, it } from 'vitest';
import { extractTotalPaid, extractBalanceDue } from '../src/parse/tier1';

// Tests for fix/money-code-symbol-adjacency (GPT 5):
// An ISO code immediately before a currency symbol governs the token's
// currency, and letter prefixed symbol forms (A$, CA$, NZ$, HK$, S$)
// map to their own currencies, so the bare symbol fallback to USD
// applies only when nothing more specific is printed.

describe('ISO code before currency symbol (code-symbol adjacency)', () => {
  it('reads CAD from "CAD $100"', () => {
    expect(extractTotalPaid('Total paid: CAD $100')).toEqual({ amount: 100, currency: 'CAD' });
  });

  it('reads AUD from "AUD $250.00"', () => {
    expect(extractTotalPaid('Total paid: AUD $250.00')).toEqual({ amount: 250, currency: 'AUD' });
  });

  it('reads GBP from "GBP £45.00"', () => {
    expect(extractTotalPaid('Total paid: GBP £45.00')).toEqual({ amount: 45, currency: 'GBP' });
  });

  it('reads JPY from "JPY ¥3000"', () => {
    expect(extractTotalPaid('Total paid: JPY ¥3000')).toEqual({ amount: 3000, currency: 'JPY' });
  });

  it('reads EUR from "EUR €120.50"', () => {
    expect(extractTotalPaid('Total paid: EUR €120.50')).toEqual({ amount: 120.5, currency: 'EUR' });
  });

  it('reads CAD from "CAD $100" in balance due context', () => {
    expect(extractBalanceDue('Balance due: CAD $100')).toEqual({ amount: 100, currency: 'CAD' });
  });

  it('still reads bare $100 as USD when no code precedes it', () => {
    expect(extractTotalPaid('Total paid: $100')).toEqual({ amount: 100, currency: 'USD' });
  });

  it('still reads bare €50 as EUR', () => {
    expect(extractTotalPaid('Total paid: €50')).toEqual({ amount: 50, currency: 'EUR' });
  });
});

describe('letter prefixed symbol forms (A$, CA$, NZ$, HK$, S$)', () => {
  it('reads A$100 as AUD', () => {
    expect(extractTotalPaid('Total paid: A$100')).toEqual({ amount: 100, currency: 'AUD' });
  });

  it('reads CA$250.00 as CAD', () => {
    expect(extractTotalPaid('Total paid: CA$250.00')).toEqual({ amount: 250, currency: 'CAD' });
  });

  it('reads NZ$80 as NZD', () => {
    expect(extractTotalPaid('Total paid: NZ$80')).toEqual({ amount: 80, currency: 'NZD' });
  });

  it('reads HK$500 as HKD', () => {
    expect(extractTotalPaid('Total paid: HK$500')).toEqual({ amount: 500, currency: 'HKD' });
  });

  it('reads S$120 as SGD', () => {
    expect(extractTotalPaid('Total paid: S$120')).toEqual({ amount: 120, currency: 'SGD' });
  });

  it('reads A$1,258.00 with thousands separators as AUD', () => {
    expect(extractTotalPaid('Total paid: A$1,258.00')).toEqual({ amount: 1258, currency: 'AUD' });
  });

  it('reads prefixed symbols in balance due context', () => {
    expect(extractBalanceDue('Pay at the property: CA$96.00')).toEqual({ amount: 96, currency: 'CAD' });
    expect(extractBalanceDue('Balance due: NZ$45')).toEqual({ amount: 45, currency: 'NZD' });
  });
});

describe('existing money forms still work', () => {
  it('reads USD 100 (code first, no symbol)', () => {
    expect(extractTotalPaid('Total paid: USD 100')).toEqual({ amount: 100, currency: 'USD' });
  });

  it('reads 100 USD (code last, no symbol)', () => {
    expect(extractTotalPaid('Total paid: 100 USD')).toEqual({ amount: 100, currency: 'USD' });
  });

  it('reads EUR 1.258,00 (European format)', () => {
    expect(extractTotalPaid('Total paid: EUR 1.258,00')).toEqual({ amount: 1258, currency: 'EUR' });
  });

  it('reads THB 1,258 (US thousands)', () => {
    expect(extractTotalPaid('Total charged 1,258 THB')).toEqual({ amount: 1258, currency: 'THB' });
  });
});
