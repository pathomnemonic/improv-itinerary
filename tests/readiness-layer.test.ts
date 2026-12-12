import { afterEach, describe, expect, it } from 'vitest';
import type { BookingDetails, Check, Day, Item, Trip } from '../src/core/types';
import { computeReadinessItems, readinessPromptBlock, readinessPromptLines } from '../src/core/readiness-items';
import { generateReadinessLayer, isLayerCheck } from '../src/core/readiness-layer';
import { generateReadiness } from '../src/core/readiness-gen';
import { ENTRY_RULES } from '../src/data/entry-rules';
import { HEALTH_RULES, VISA_RULES, MONEY_RULES, ESIM_REGIONS, PLUG_TYPES, VACCINES, entryStaleness } from '../src/data/readiness-rules';
import { setHomeCountry } from '../src/core/home';
import { aiPromptText } from '../src/parse/ai-prompt';

// All fictional: invented trip, invented dates, no real person or booking.
const TODAY = '2026-12-12';
const trip = (over: Partial<Trip> = {}): Trip => ({
  id: 'trip_1', title: 'Sample loop', startDate: '2027-04-10', endDate: '2027-05-25',
  destinations: ['Thailand', 'Cambodia'], createdBy: 'user_1', createdAtISO: '2026-12-01T00:00:00.000Z', ...over,
});
const day = (id: string, date: string, title: string): Day => ({ id, tripId: 'trip_1', date, title, note: '' });
let seq = 0;
function item(over: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'itm_' + seq, tripId: 'trip_1', dayId: 'day_1', kind: 'anchor', title: 'Item ' + seq, notes: '',
    startMin: null, endMin: null, durationMin: null, leaveByBufferMin: null, conditions: null, booking: null,
    branchId: null, branchOptionId: null, status: 'planned', sortOrder: 0, costAmount: null, costCurrency: null,
    createdBy: 'user_1', visibility: 'shared', createdAtISO: '2026-12-01T00:00:00.000Z', ...over,
  };
}
function flight(dayId: string, toCity: string, toCode: string): Item {
  const booking: BookingDetails = {
    subtype: 'flight', provider: 'Test Air', reference: 'TESTF1', address: '', cutoffs: [], carrier: 'TA', flightNumber: '100',
    fromCity: 'Phoenix', toCity, fromCode: 'PHX', toCode,
  };
  return item({ dayId, kind: 'booking', title: 'Flight to ' + toCity, booking });
}
// Thailand 10 Apr to 14 May (35 days), Cambodia 15 May to 25 May.
const days = [day('day_1', '2027-04-10', 'Bangkok'), day('day_2', '2027-05-14', 'Bangkok'), day('day_3', '2027-05-15', 'Siem Reap')];
const baseItems = [flight('day_1', 'Bangkok', 'BKK'), flight('day_3', 'Siem Reap', 'SAI')];
const ids = (xs: { id: string }[]): string[] => xs.map((x) => x.id);

afterEach(() => setHomeCountry(null));

describe('rules table', () => {
  it('has a source page and a written date on every entry, and fresh dates parse', () => {
    for (const r of [...HEALTH_RULES, ...VISA_RULES, ...MONEY_RULES]) {
      expect(r.sourceUrl.startsWith('https://')).toBe(true);
      expect(entryStaleness(r, TODAY)).toBe('fresh');
    }
  });
  it('ages like entry rules: stale after 90 days, expired after 180', () => {
    const r = HEALTH_RULES[0];
    expect(entryStaleness(r, '2027-03-20')).toBe('stale');
    expect(entryStaleness(r, '2027-07-01')).toBe('expired');
    expect(entryStaleness({ ...r, writtenAt: 'nonsense' }, TODAY)).toBe('expired');
  });
  it('only names real vaccines and countries once each', () => {
    const seen = new Set<string>();
    for (const r of HEALTH_RULES) {
      expect(seen.has(r.country)).toBe(false);
      seen.add(r.country);
      for (const v of r.vaccines) expect(VACCINES[v.vaccine]).toBeTruthy();
    }
    for (const list of Object.values(ESIM_REGIONS)) expect(list.length).toBeGreaterThan(1);
    expect(PLUG_TYPES.Thailand).toBeTruthy();
  });
  it('never names a drug or a dose', () => {
    const text = JSON.stringify([HEALTH_RULES, VACCINES]).toLowerCase();
    for (const w of ['mg', 'doxycycline', 'atovaquone', 'mefloquine', 'chloroquine']) expect(text).not.toContain(w + '"');
    expect(text).not.toMatch(/doxycycline|atovaquone|mefloquine|chloroquine/);
  });
});

describe('health lead time', () => {
  it('schedules a two dose course by trip start minus span, lead and a clinic booking buffer', () => {
    const out = computeReadinessItems(trip(), days, baseItems, TODAY, { home: 'United States' });
    const je = out.find((i) => i.id === 'health-japanese-encephalitis')!;
    expect(je.timing).toBe('ok');
    expect(je.offsetDays).toBe(28 + 7 + 14);
    expect(je.dueISO).toBe('2027-02-20');
    expect(je.notes).toContain('2 dose');
    expect(je.notes).toContain('clinic');
  });
  it('says plainly when a two dose course no longer fits', () => {
    const out = computeReadinessItems(trip(), days, baseItems, '2027-03-20', { home: 'United States' });
    const je = out.find((i) => i.id === 'health-japanese-encephalitis')!;
    expect(je.timing).toBe('no-fit');
    expect(je.title).toContain('no longer fits');
    expect(je.notes).toContain('Ask a travel clinic today');
    // a one dose vaccine still fits at 21 days out
    expect(out.find((i) => i.id === 'health-typhoid')!.timing).not.toBe('no-fit');
  });
  it('marks a course that fits but with no booking slack as tight', () => {
    const out = computeReadinessItems(trip(), days, baseItems, '2027-03-01', { home: 'United States' });
    expect(out.find((i) => i.id === 'health-japanese-encephalitis')!.timing).toBe('tight');
  });
  it('raises Japanese encephalitis only from a long stay, and rabies for animal plans or long stays', () => {
    const short = trip({ startDate: '2027-04-10', endDate: '2027-04-20' });
    const d = [day('day_1', '2027-04-10', 'Bangkok')];
    const out = computeReadinessItems(short, d, [flight('day_1', 'Bangkok', 'BKK')], TODAY, { home: 'United States' });
    expect(ids(out)).not.toContain('health-japanese-encephalitis');
    expect(ids(out)).not.toContain('health-rabies-pre');
    const trek = item({ dayId: 'day_1', title: 'Day trek past the monkey temple' });
    const out2 = computeReadinessItems(short, d, [flight('day_1', 'Bangkok', 'BKK'), trek], TODAY, { home: 'United States' });
    expect(ids(out2)).toContain('health-rabies-pre');
  });
  it('treats malaria as a clinician call per country, never advice', () => {
    const out = computeReadinessItems(trip(), days, baseItems, TODAY, { home: 'United States' });
    const m = out.find((i) => i.id === 'health-malaria-thailand')!;
    expect(m.country).toBe('Thailand');
    expect(m.notes).toContain("clinician's call");
    expect(ids(out)).toContain('health-malaria-cambodia');
  });
  it('raises no health items once the trip has started', () => {
    const out = computeReadinessItems(trip(), days, baseItems, '2027-04-15', { home: 'United States' });
    expect(out.some((i) => i.category === 'health')).toBe(false);
  });
  it('softens an expired rule to a generic confirm with no quoted figures', () => {
    const out = computeReadinessItems(trip(), days, baseItems, '2027-08-01', { home: 'United States' });
    expect(out).toEqual([]); // the trip is over by then
    const late = trip({ startDate: '2027-09-10', endDate: '2027-09-30' });
    const d = [day('day_1', '2027-09-10', 'Bangkok')];
    const out2 = computeReadinessItems(late, d, [flight('day_1', 'Bangkok', 'BKK')], '2027-07-01', { home: 'United States' });
    const typhoid = out2.find((i) => i.id === 'health-typhoid')!;
    expect(typhoid.notes).toContain('out of date');
    expect(typhoid.notes).not.toMatch(/\d+ dose/);
  });
});

describe('paperwork, connectivity, money, insurance', () => {
  const out = computeReadinessItems(trip(), days, baseItems, TODAY, { home: 'United States' });
  it('checks passport validity six months past return for Thailand', () => {
    const p = out.find((i) => i.id === 'paper-passport')!;
    expect(p.title).toContain('Nov 25, 2027');
    expect(p.notes).toContain('6 months');
  });
  it('sizes one regional eSIM to a Southeast Asia route', () => {
    const c = out.find((i) => i.id === 'connect-data')!;
    expect(c.notes).toContain('Southeast Asia');
    expect(c.notes).toContain('46 days');
  });
  it('prefers a local SIM for a long single country stay', () => {
    const t = trip({ startDate: '2027-04-10', endDate: '2027-05-20', destinations: ['Thailand'] });
    const d = [day('day_1', '2027-04-10', 'Bangkok')];
    const o = computeReadinessItems(t, d, [flight('day_1', 'Bangkok', 'BKK')], TODAY, { home: 'United States' });
    expect(o.find((i) => i.id === 'connect-data')!.notes).toContain('local SIM');
  });
  it('gives cash posture, ATM rule, small bills and a separate backup card', () => {
    const n = out.find((i) => i.id === 'money-cash')!.notes;
    expect(n).toContain('Cambodia: mostly cash');
    expect(n).toContain('decline');
    expect(n).toContain('small bills');
    expect(n).toContain('different bag');
  });
  it('covers the whole trip dates in insurance and warns against buying twice', () => {
    const n = out.find((i) => i.id === 'insurance')!;
    expect(n.title).toContain('Apr 10 to May 25');
    expect(n.notes).toContain('2027-04-10 to 2027-05-25');
    expect(n.notes).toContain('program, rotation');
    expect(n.notes).toContain('do not pay twice');
  });
  it('raises a visa check with a planning buffer, and names the passport dependence', () => {
    const t = trip({ destinations: ['India'], startDate: '2027-04-10', endDate: '2027-04-30' });
    const d = [day('day_1', '2027-04-10', 'Delhi')];
    const o = computeReadinessItems(t, d, [flight('day_1', 'Delhi', 'DEL')], TODAY, { home: 'United States' });
    const v = o.find((i) => i.id === 'paper-visa-india')!;
    expect(v.notes).toContain('depend on your passport');
    expect(v.sourceUrl).toContain('https://');
  });
});

describe('packing from the plan', () => {
  it('raises padlock and towel for a hostel and a dry bag for boat and waterfall days', () => {
    const items = [
      ...baseItems,
      item({ dayId: 'day_1', kind: 'booking', title: 'Riverside Hostel', booking: { subtype: 'hotel', provider: 'Riverside Hostel', reference: 'H1', address: '', cutoffs: [] } as BookingDetails }),
      item({ dayId: 'day_2', title: 'Waterfall hike and boat back' }),
    ];
    const out = computeReadinessItems(trip(), days, items, TODAY, { home: 'United States' });
    expect(ids(out)).toContain('pack-hostel');
    expect(ids(out)).toContain('pack-drybag');
    expect(computeReadinessItems(trip(), days, baseItems, TODAY, { home: 'United States' }).some((i) => i.id === 'pack-hostel')).toBe(false);
  });
  it('raises an adapter only when home sockets differ, and asks for a home when unknown', () => {
    const us = computeReadinessItems(trip(), days, baseItems, TODAY, { home: 'United States' });
    expect(us.some((i) => i.id === 'pack-adapter')).toBe(false); // Thailand takes type A and B
    const uk = computeReadinessItems(trip(), days, baseItems, TODAY, { home: 'United Kingdom' });
    expect(uk.find((i) => i.id === 'pack-adapter')!.notes).toContain('probably not');
    const none = computeReadinessItems(trip(), days, baseItems, TODAY, { home: null });
    expect(none.find((i) => i.id === 'pack-adapter')!.notes).toContain('Set your home country');
  });
});

describe('scope', () => {
  it('raises nothing for a domestic trip or when the trip is over', () => {
    const t = trip({ destinations: ['Thailand'] });
    expect(computeReadinessItems(t, days, baseItems, TODAY, { home: 'Thailand' }).filter((i) => i.country === 'Thailand')).toEqual([]);
    expect(computeReadinessItems(trip(), days, baseItems, '2028-01-01', { home: 'United States' })).toEqual([]);
  });
  it('is sorted soonest due first and deterministic', () => {
    const a = computeReadinessItems(trip(), days, baseItems, TODAY, { home: 'United Kingdom' });
    const b = computeReadinessItems(trip(), days, baseItems, TODAY, { home: 'United Kingdom' });
    expect(a).toEqual(b);
    const dues = a.map((i) => i.dueISO);
    expect(dues).toEqual([...dues].sort());
  });
});

describe('generated checks on the timeline', () => {
  const plan1 = generateReadinessLayer(trip(), days, baseItems, [], TODAY, { home: 'United States' });
  it('creates one dated, anchored check per item, never undated', () => {
    expect(plan1.create.length).toBeGreaterThan(5);
    for (const c of plan1.create) {
      expect(c.generated).toBe(true);
      expect(isLayerCheck(c)).toBe(true);
      expect(c.deadline).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(c.deadlineAnchor?.to).toBe('trip-start');
    }
    const je = plan1.create.find((c) => c.sourceRef === 'rl:health-japanese-encephalitis')!;
    expect(je.deadline).toBe('2027-02-20');
    expect(je.deadlineAnchor?.offsetDays).toBe(-49);
  });
  it('is idempotent and never resurrects a done check', () => {
    const done = plan1.create.map((c, i) => ({ ...c, done: i === 0 }));
    const again = generateReadinessLayer(trip(), days, baseItems, done, TODAY, { home: 'United States' });
    expect(again.create).toEqual([]);
    expect(again.retire).toEqual([]);
    expect(again.keep.length).toBe(done.length);
  });
  it('retires an open check whose reason is gone but keeps a done one', () => {
    const open = plan1.create;
    const t = trip({ destinations: ['Thailand'] });
    const d = [day('day_1', '2027-04-10', 'Bangkok')];
    const it = [flight('day_1', 'Bangkok', 'BKK')];
    const doneMalariaKh = open.map((c) => (c.sourceRef === 'rl:health-malaria-cambodia' ? { ...c, done: true } : c));
    const p = generateReadinessLayer(t, d, it, doneMalariaKh, TODAY, { home: 'United States' });
    expect(p.retire.some((c) => c.sourceRef === 'rl:health-malaria-cambodia')).toBe(false);
    expect(p.keep.some((c) => c.sourceRef === 'rl:health-malaria-cambodia')).toBe(true);
    const p2 = generateReadinessLayer(t, d, it, open, TODAY, { home: 'United States' });
    expect(p2.retire.some((c) => c.sourceRef === 'rl:health-malaria-cambodia')).toBe(true);
  });
  it('and the entry form generator leaves these checks alone', () => {
    const existing: Check[] = plan1.create;
    const entry = generateReadiness(trip(), days, baseItems, existing, ENTRY_RULES, TODAY);
    expect(entry.retire).toEqual([]);
    expect(entry.keep.filter(isLayerCheck)).toEqual([]);
  });
});

describe('AI prompt context', () => {
  const items = computeReadinessItems(trip(), days, baseItems, TODAY, { home: 'United States' });
  it('lands in the trip prompt before the format, with dates and the confirm rule', () => {
    const text = aiPromptText(trip(), readinessPromptBlock(items));
    expect(text).toContain('TRIP READINESS');
    expect(text).toContain('Japanese encephalitis');
    expect(text).toContain('by 2027-02-20');
    expect(text.indexOf('TRIP READINESS')).toBeLessThan(text.indexOf('FORMAT'));
  });
  it('leaves the prompt as it was when there is nothing to add', () => {
    expect(aiPromptText(trip())).toBe(aiPromptText(trip(), ''));
    expect(readinessPromptBlock([])).toBe('');
  });
  it('carries no booking, reference, traveler or trip title', () => {
    const block = readinessPromptBlock(items);
    for (const bad of ['TESTF1', 'Test Air', 'Sample loop', 'user_1', 'trip_1', 'Phoenix', '@']) expect(block).not.toContain(bad);
    expect(readinessPromptLines(items).length).toBe(items.length);
  });
});
