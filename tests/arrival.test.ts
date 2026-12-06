import { describe, expect, it } from 'vitest';
import { alreadyShown, arrivalKey, buildArrivalCards, cityAtFix, deviceArrival, dueScheduledArrival, scheduledArrivals } from '../src/core/arrival';
import { ArrivalService, ARRIVAL_KEY } from '../src/services/arrival';
import type { Day, Item, Trip } from '../src/core/types';

const trip = { id: 't', title: 'x', startDate: '2027-05-15', endDate: '2027-05-20', destinations: ['Lisbon', 'Porto'] } as Trip;
const mkDay = (id: string, date: string): Day => ({ id, tripId: 't', date, title: '', note: '' }) as Day;
let n = 0;
const flight = (dayId: string, toCity: string, arrivalUtc?: string): Item =>
  ({
    id: 'f' + ++n, tripId: 't', dayId, kind: 'booking', title: 'Flight to ' + toCity, notes: '', startMin: 480, endMin: 600, durationMin: null,
    leaveByBufferMin: null, conditions: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: n, costAmount: null, costCurrency: null,
    createdBy: 'x', visibility: 'private', createdAtISO: '2027-01-01T00:00:00Z',
    booking: { subtype: 'flight', provider: '', reference: '', address: '', cutoffs: [], toCity, arrivalUtc },
  }) as unknown as Item;
const days = [mkDay('d1', '2027-05-15'), mkDay('d2', '2027-05-16'), mkDay('d3', '2027-05-17')];
const items = [flight('d1', 'Lisbon', '2027-05-15T10:30:00Z'), flight('d3', 'Porto')];

function mem() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
}
const sent: { title: string; route?: string }[] = [];
const notify = { notify: async (m: { title: string; route?: string }) => void sent.push(m) };

describe('scheduled arrivals', () => {
  it('finds each new city with the booking arrival time', () => {
    const a = scheduledArrivals(trip, days, items);
    expect(a.map((x) => x.city)).toEqual(['Lisbon', 'Porto']);
    expect(a[0].atMs).toBe(Date.parse('2027-05-15T10:30:00Z'));
  });
  it('is due once its time passes, and only inside the window', () => {
    const a = scheduledArrivals(trip, days, items);
    expect(dueScheduledArrival(a, Date.parse('2027-05-15T10:00:00Z'), new Set())).toBeNull();
    expect(dueScheduledArrival(a, Date.parse('2027-05-15T11:00:00Z'), new Set())?.city).toBe('Lisbon');
    expect(dueScheduledArrival(a, Date.parse('2027-05-15T11:00:00Z'), new Set([a[0].key]))).toBeNull();
    expect(dueScheduledArrival(a, Date.parse('2027-05-17T01:00:00Z'), new Set())).toBeNull();
  });
});

describe('device arrival', () => {
  const lisbon = { lat: 38.7223, lng: -9.1393 };
  it('knows which trip city a fix is in', () => {
    expect(cityAtFix(lisbon, [{ city: 'Lisbon' }, { city: 'Porto' }])).toBe('Lisbon');
    expect(cityAtFix({ lat: 51.5, lng: -0.12 }, [{ city: 'Lisbon' }])).toBeNull();
  });
  it('fires on entering a city, not on staying in it', () => {
    const base = { tripId: 't', fix: lisbon, cities: [{ city: 'Lisbon' }], todayIso: '2027-05-15', nowMs: 1 };
    expect(deviceArrival({ ...base, lastCity: null }).arrival?.city).toBe('Lisbon');
    expect(deviceArrival({ ...base, lastCity: 'Lisbon' }).arrival).toBeNull();
    expect(deviceArrival({ ...base, lastCity: 'Porto' }).arrival?.city).toBe('Lisbon');
  });
  it('the same city a day apart counts as one arrival', () => {
    const k = arrivalKey('t', 'Lisbon', '2027-05-15');
    expect(alreadyShown({ key: arrivalKey('t', 'lisbon', '2027-05-16'), tripId: 't', city: 'Lisbon', dateIso: '2027-05-16', atMs: 0, source: 'device' }, new Set([k]))).toBe(true);
    expect(alreadyShown({ key: arrivalKey('t', 'Porto', '2027-05-16'), tripId: 't', city: 'Porto', dateIso: '2027-05-16', atMs: 0, source: 'device' }, new Set([k]))).toBe(false);
  });
});

describe('the service', () => {
  it('fires once from the schedule and notifies with a route', async () => {
    sent.length = 0;
    const kv = mem();
    let t = Date.parse('2027-05-15T11:00:00Z');
    const svc = new ArrivalService(kv, notify, () => t);
    const input = { trip, days, items, fix: null, todayIso: '2027-05-15', cityExtra: () => [] };
    const a = await svc.check(input);
    expect(a?.city).toBe('Lisbon');
    expect(sent[0].title).toBe('Welcome to Lisbon');
    expect(sent[0].route).toBe('#/trip/t/arrive');
    expect(await svc.check(input)).toBeNull();
    expect(svc.active('t')?.city).toBe('Lisbon');
    svc.dismiss(a!.key);
    expect(svc.active('t')).toBeNull();
    t += 40 * 3_600_000;
    expect(kv.m.has(ARRIVAL_KEY)).toBe(true);
  });
  it('the device fires first and the schedule does not repeat it', async () => {
    sent.length = 0;
    const svc = new ArrivalService(mem(), notify, () => Date.parse('2027-05-15T10:50:00Z'));
    const input = { trip, days, items, fix: { lat: 38.7223, lng: -9.1393 }, todayIso: '2027-05-15', cityExtra: () => [] };
    expect((await svc.check(input))?.source).toBe('device');
    expect(await svc.check(input)).toBeNull();
    expect(sent).toHaveLength(1);
  });
  it('a city the traveler has long been in is not an arrival', async () => {
    sent.length = 0;
    const svc = new ArrivalService(mem(), notify, () => Date.parse('2027-05-19T12:00:00Z'));
    const r = await svc.check({ trip, days, items, fix: { lat: 38.7223, lng: -9.1393 }, todayIso: '2027-05-19', cityExtra: () => [] });
    expect(r?.city).not.toBe('Lisbon');
  });
  it('schedules ahead only where it can', async () => {
    sent.length = 0;
    const svc = new ArrivalService(mem(), { notify: async (m) => void sent.push(m as never) }, () => Date.parse('2027-05-14T00:00:00Z'), true);
    await svc.check({ trip, days, items, fix: null, todayIso: '2027-05-14', cityExtra: () => [] });
    expect(sent.length).toBe(2);
    await svc.check({ trip, days, items, fix: null, todayIso: '2027-05-14', cityExtra: () => [] });
    expect(sent.length).toBe(2);
  });
});

describe('the cards', () => {
  const input = {
    tripId: 't', city: 'Lisbon', guide: [], now: new Date('2027-05-15T12:00:00Z'), dateIso: '2027-05-15',
    stay: { title: 'Hotel Sol', address: '1 Rua Augusta, Lisbon' }, directionsUrl: (q: string) => 'https://maps.example/?q=' + encodeURIComponent(q),
  };
  it('always carries pay, ride, data and safety, with no network', () => {
    const cards = buildArrivalCards(input);
    const ids = cards.map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(['pay', 'ride', 'data', 'safety']));
    expect(cards.find((c) => c.id === 'ride')?.actions[0].href).toContain('Rua%20Augusta');
    expect(cards.find((c) => c.id === 'safety')?.actions.some((a) => a.href?.startsWith('tel:'))).toBe(true);
  });
  it('puts a nearby first meal on the meal card when the catalog has food there', () => {
    const meal = buildArrivalCards(input).find((c) => c.id === 'meal');
    expect(meal?.lines.length).toBeGreaterThan(0);
  });
  it('shows guide notes and labels AI written ones', () => {
    const guide = [
      { id: 'g', tripId: 't', section: 'money', title: 'Cards', body: 'Cards work almost everywhere.', place: 'Lisbon', source: 'ai', sortOrder: 1, createdBy: 'x', createdAtISO: '' },
      { id: 'h', tripId: 't', section: 'money', title: 'Other city', body: 'Not here.', place: 'Porto', sortOrder: 2, createdBy: 'x', createdAtISO: '' },
    ] as never;
    const pay = buildArrivalCards({ ...input, guide }).find((c) => c.id === 'pay');
    expect(pay?.lines[0]).toMatchObject({ source: 'ai' });
    expect(pay?.lines.some((l) => l.text.includes('Not here'))).toBe(false);
  });
});
