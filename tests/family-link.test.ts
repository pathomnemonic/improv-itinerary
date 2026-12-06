import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FAMILY_OPTIONS,
  BLURRED_TITLE,
  decodeFamilyPayload,
  encodeFamilyPayload,
  familyNow,
  parseBlockWords,
  planFamilyShare,
  validateFamilyPayload,
  type FamilyOptions,
} from '../src/core/family-link';
import type { Day, Item, Trip } from '../src/core/types';

const TRIP: Trip = { id: 't1', title: 'Secret title $4,200', startDate: '2027-05-14', endDate: '2027-05-15', destinations: ['Lisbon'], createdBy: 'u', createdAtISO: '2027-01-01T00:00:00Z' };
const DAYS: Day[] = [
  { id: 'd1', tripId: 't1', date: '2027-05-14', title: '', note: '' },
  { id: 'd2', tripId: 't1', date: '2027-05-15', title: '', note: '' },
];
let n = 0;
function item(o: Partial<Item>): Item {
  n += 1;
  return {
    id: 'i' + n, tripId: 't1', dayId: 'd1', kind: 'anchor', title: 'Plan', notes: 'PRIVATE NOTE', startMin: 600, endMin: 660, durationMin: null,
    leaveByBufferMin: null, conditions: null, booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: n,
    costAmount: 99, costCurrency: 'EUR', createdBy: 'u', visibility: 'private', createdAtISO: '2027-01-01T00:00:00Z', ...o,
  } as Item;
}
const ITEMS = [
  item({ id: 'walk', title: 'Walk in Alfama', startMin: 600, endMin: 720 }),
  item({ id: 'dentist', title: 'Dentist appointment', startMin: 780, endMin: 840 }),
  item({ id: 'pnr', title: 'Hotel booking K7QX2P', startMin: 900, endMin: null }),
  item({ id: 'idea', kind: 'bench', title: 'Cooking class', startMin: null, endMin: null }),
  item({ id: 'drop', title: 'Dropped thing', status: 'dropped' }),
  item({ id: 'day2', dayId: 'd2', title: 'Sintra day', startMin: 540, endMin: 1020 }),
];
const opts = (o: Partial<FamilyOptions> = {}): FamilyOptions => ({ ...DEFAULT_FAMILY_OPTIONS, ...o });
const titles = (p: ReturnType<typeof planFamilyShare>, di = 0): string[] => p.payload.days[di].items.map((i) => i.title);

describe('family link plan', () => {
  it('includes private items the traveler chose, never notes, costs or the trip title', () => {
    const p = planFamilyShare(TRIP, DAYS, ITEMS, opts({ title: '' }));
    const json = JSON.stringify(p.payload);
    expect(titles(p)).toContain('Walk in Alfama');
    expect(json).not.toContain('PRIVATE NOTE');
    expect(json).not.toContain('EUR');
    expect(json).not.toContain('cost');
    expect(json).not.toContain('Secret title');
    expect(p.payload.title).toBe('Our trip');
  });
  it('leaves out dropped plans and optional ideas by default', () => {
    const p = planFamilyShare(TRIP, DAYS, ITEMS, opts());
    expect(titles(p)).not.toContain('Dropped thing');
    expect(titles(p)).not.toContain('Cooking class');
    expect(titles(planFamilyShare(TRIP, DAYS, ITEMS, opts({ kinds: { booking: true, anchor: true, bench: true } })))).toContain('Cooking class');
  });
  it('holds back a title that looks like a reference and says so', () => {
    const p = planFamilyShare(TRIP, DAYS, ITEMS, opts());
    expect(titles(p)).not.toContain('Hotel booking K7QX2P');
    expect(p.heldBack).toBe(1);
    expect(p.preview[0].rows.find((r) => r.itemId === 'pnr')?.status).toBe('held-back');
  });
  it('hides by day, by plan and by word', () => {
    expect(planFamilyShare(TRIP, DAYS, ITEMS, opts({ days: ['2027-05-15'] })).payload.days.map((d) => d.date)).toEqual(['2027-05-15']);
    expect(titles(planFamilyShare(TRIP, DAYS, ITEMS, opts({ hiddenItemIds: ['walk'] })))).not.toContain('Walk in Alfama');
    const w = planFamilyShare(TRIP, DAYS, ITEMS, opts({ blockWords: ['DENTIST'] }));
    expect(titles(w)).not.toContain('Dentist appointment');
    expect(w.preview[0].rows.find((r) => r.itemId === 'dentist')?.status).toBe('hidden-by-word');
  });
  it('can blur a matching plan instead of hiding it, keeping the time', () => {
    const p = planFamilyShare(TRIP, DAYS, ITEMS, opts({ blockWords: ['dentist'], blockMode: 'blur' }));
    const row = p.payload.days[0].items.find((i) => i.title === BLURRED_TITLE);
    expect(row?.startMin).toBe(780);
    expect(JSON.stringify(p.payload)).not.toContain('Dentist');
  });
  it('detail levels drop times, then titles', () => {
    expect(planFamilyShare(TRIP, DAYS, ITEMS, opts({ detail: 'titles' })).payload.days[0].items.every((i) => i.startMin === null)).toBe(true);
    const o = planFamilyShare(TRIP, DAYS, ITEMS, opts({ detail: 'outline' }));
    expect(JSON.stringify(o.payload)).not.toContain('Alfama');
    expect(o.payload.tz).toBeNull();
  });
  it('parses block words', () => {
    expect(parseBlockWords('Dentist, ex wife\n x , Dr Lee')).toEqual(['Dentist', 'ex wife', 'Dr Lee']);
  });
});

describe('family link encoding', () => {
  it('round trips through the link text', async () => {
    const p = planFamilyShare(TRIP, DAYS, ITEMS, opts());
    const frag = await encodeFamilyPayload(p.payload);
    expect(frag).toMatch(/^[zp]\./);
    const back = await decodeFamilyPayload(frag);
    expect(back.days).toEqual(p.payload.days);
  });
  it('rejects junk, wrong versions and payloads that fail the scan', async () => {
    await expect(decodeFamilyPayload('nonsense')).rejects.toThrow();
    await expect(decodeFamilyPayload('p.!!!')).rejects.toThrow();
    expect(() => validateFamilyPayload({ v: 2, days: [] })).toThrow();
    const bad = { v: 1, title: 'x', createdAtISO: '', tz: null, days: [{ date: '2027-05-14', items: [{ kind: 'anchor', title: 'Call +1 415 555 0132' }] }] };
    expect(() => validateFamilyPayload(bad)).toThrow();
    expect(() => validateFamilyPayload({ ...bad, days: [{ date: '2027-13-40', items: [] }] })).toThrow();
  });
  it('drops unknown fields a hand edited link carries', () => {
    const v = validateFamilyPayload({ v: 1, title: 'T', days: [{ date: '2027-05-14', items: [{ kind: 'anchor', title: 'Walk', notes: 'SECRET', startMin: 600 }] }] });
    expect(JSON.stringify(v)).not.toContain('SECRET');
  });
});

describe('follow along', () => {
  const p = planFamilyShare(TRIP, DAYS, ITEMS, opts()).payload;
  const at = (iso: string): number => Date.parse(iso);
  it('knows the plan zone and says where the plan has the traveler', () => {
    expect(p.tz).toBe('Europe/Lisbon');
    // 10:30 Lisbon (UTC+1 in May) = 09:30Z, inside the walk 10:00-12:00
    const now = familyNow(p, at('2027-05-14T09:30:00Z'));
    expect(now?.state).toBe('during');
    expect(now?.current?.title).toBe('Walk in Alfama');
    expect(now?.next?.title).toBe('Dentist appointment');
  });
  it('handles before, between and after', () => {
    expect(familyNow(p, at('2027-05-10T12:00:00Z'))?.state).toBe('before');
    expect(familyNow(p, at('2027-05-10T12:00:00Z'))?.daysToStart).toBe(4);
    expect(familyNow(p, at('2027-05-14T11:30:00Z'))?.state).toBe('between');
    expect(familyNow(p, at('2027-05-20T12:00:00Z'))?.state).toBe('after');
  });
  it('is off when follow along is off', () => {
    expect(familyNow(planFamilyShare(TRIP, DAYS, ITEMS, opts({ follow: false })).payload, Date.now())).toBeNull();
  });
});

import { familyBuilderHtml, loadFamilyOptions, saveFamilyOptions } from '../src/ui/family-builder';
import { familyViewHtml } from '../src/ui/family-view';

describe('family link screens', () => {
  it('the viewer escapes everything it shows', () => {
    const p = validateFamilyPayload({ v: 1, title: '<img src=x onerror=alert(1)>', days: [{ date: '2027-05-14', items: [{ kind: 'anchor', title: '<b>Hi</b>' }] }] });
    const h = familyViewHtml(p, 0);
    expect(h).not.toContain('<img');
    expect(h).not.toContain('<b>Hi');
  });
  it('the builder shows held back plans with the reason and remembers choices', () => {
    const plan = planFamilyShare(TRIP, DAYS, ITEMS, opts());
    const h = familyBuilderHtml(TRIP, plan, opts());
    expect(h).toContain('held back');
    expect(h).toContain('no account');
    const m = new Map<string, string>();
    const s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } as unknown as Storage;
    saveFamilyOptions('t1', opts({ blockWords: ['x1'], detail: 'titles' }), s);
    expect(loadFamilyOptions('t1', s)).toMatchObject({ blockWords: ['x1'], detail: 'titles' });
    expect(loadFamilyOptions('other', s).detail).toBe('full');
  });
});
