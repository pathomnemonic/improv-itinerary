import { describe, expect, it } from 'vitest';
import { passportFindings, VALIDITY_MONTHS } from '../src/core/passport-watch';
import { canonicalCountry } from '../src/data/gazetteer';

const base = { tripEndISO: '2027-06-20', destinations: ['Bangkok'] };

describe('passport watch', () => {
  it('warns hard when the passport ends before the trip', () => {
    const f = passportFindings({ ...base, expiryISO: '2027-05-01' });
    expect(f).toHaveLength(1);
    expect(f[0].severity).toBe('warn');
    expect(f[0].text).toContain('before this trip ends');
  });
  it('warns when a six month country is short, and names the country', () => {
    const f = passportFindings({ ...base, expiryISO: '2027-09-01' });
    expect(f[0].text).toContain('Thailand');
    expect(f[0].text).toContain('6 months');
  });
  it('is quiet when there is enough validity', () => {
    expect(passportFindings({ ...base, expiryISO: '2028-06-01' })).toEqual([]);
  });
  it('uses three months for a Schengen country', () => {
    expect(passportFindings({ tripEndISO: '2027-06-20', destinations: ['Lisbon'], expiryISO: '2027-08-01' })[0].text).toContain('3 months');
    expect(passportFindings({ tripEndISO: '2027-06-20', destinations: ['Lisbon'], expiryISO: '2027-10-01' })).toEqual([]);
  });
  it('gives only a general note for a country with no written rule', () => {
    const f = passportFindings({ tripEndISO: '2027-06-20', destinations: ['Reykjavik'.replace('Reykjavik', 'Tbilisi')], expiryISO: '2027-09-01' });
    expect(f[0].severity).toBe('note');
  });
  it('ignores a malformed date', () => {
    expect(passportFindings({ ...base, expiryISO: 'soon' })).toEqual([]);
  });
  it('keys are canonical gazetteer countries', () => {
    for (const k of Object.keys(VALIDITY_MONTHS)) expect(canonicalCountry(k), k).toBe(k);
  });
});
