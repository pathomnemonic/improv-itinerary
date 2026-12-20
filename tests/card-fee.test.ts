import { describe, expect, it } from 'vitest';
import {
  EMPTY_FX_SETTINGS,
  estimatedCardFeeCents,
  fxSettingsFromRecord,
  fxSettingsToRecord,
  homeBottomLine,
  makeFxRate,
  normalizeCardFeePercent,
  withCardFee,
  withHomeCurrency,
  withRate,
  withoutRate,
} from '../src/core/fx';

const view = {
  spendByCurrency: [
    { currency: 'USD', total: 100, itemCount: 1 },
    { currency: 'EUR', total: 200.5, itemCount: 2 },
  ],
} as never;

function settings() {
  const rate = makeFxRate('EUR', 'USD', 1.1, '2026-12-01')!;
  return withRate(withHomeCurrency(EMPTY_FX_SETTINGS, 'USD'), rate);
}

describe('card and bank fee estimate', () => {
  it('is null when no fee is set, and the total is untouched', () => {
    const s = settings();
    const line = homeBottomLine(view, s)!;
    expect(estimatedCardFeeCents(line, s)).toBeNull();
    expect(line.totalCents).toBe(10000 + Math.round(20050 * 1.1));
  });

  it('rounds to integer cents on foreign spend only, never in the total', () => {
    const s = withCardFee(settings(), 3);
    const line = homeBottomLine(view, s)!;
    expect(line.convertedForeignCents).toBe(Math.round(20050 * 1.1));
    expect(estimatedCardFeeCents(line, s)).toBe(Math.round((line.convertedForeignCents * 3) / 100));
    expect(line.totalCents).toBe(10000 + line.convertedForeignCents);
  });

  it('is null when there is no converted foreign spend', () => {
    const s = withCardFee(withHomeCurrency(EMPTY_FX_SETTINGS, 'USD'), 3);
    const line = homeBottomLine(view, s)!;
    expect(estimatedCardFeeCents(line, s)).toBeNull();
  });

  it('rejects unusable percents and clears on them', () => {
    expect(normalizeCardFeePercent(-1)).toBeNull();
    expect(normalizeCardFeePercent(11)).toBeNull();
    expect(normalizeCardFeePercent(NaN)).toBeNull();
    expect(normalizeCardFeePercent('3')).toBeNull();
    expect(withCardFee(withCardFee(settings(), 3), 50).cardFeePercent).toBeUndefined();
    expect(withCardFee(withCardFee(settings(), 3), 0).cardFeePercent).toBeUndefined();
  });

  it('survives rate edits, home change and the stored record', () => {
    let s = withCardFee(settings(), 2.5);
    s = withoutRate(s, 'EUR');
    expect(s.cardFeePercent).toBe(2.5);
    s = withHomeCurrency(s, 'GBP');
    expect(s.cardFeePercent).toBe(2.5);
    const back = fxSettingsFromRecord(fxSettingsToRecord(s));
    expect(back.cardFeePercent).toBe(2.5);
    expect(fxSettingsFromRecord({ homeCurrency: 'USD', rates: [], cardFeePercent: 'x' }).cardFeePercent).toBeUndefined();
    expect(fxSettingsFromRecord({ homeCurrency: 'USD', rates: [], cardFeePercent: 99 }).cardFeePercent).toBeUndefined();
  });
});
