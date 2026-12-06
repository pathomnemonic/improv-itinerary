import { describe, expect, it } from 'vitest';
import {
  buildLocationPayload,
  buildLocationText,
  describeLocation,
  pointForPrecision,
  sessionStop,
  startSession,
  suggestMoment,
  validateLocationPayload,
  smsUrl,
} from '../src/core/location-share';
import { decodeJsonFragment, encodeJsonFragment } from '../src/core/family-link';
import { LinkRelay, LocationShareService, LOCATION_SHARE_KEY } from '../src/services/location-share';

const NOW = Date.parse('2027-05-15T10:00:00Z');
const fix = { lat: 38.69751, lng: -9.20681, accuracyM: 12, atISO: '2027-05-15T09:59:00Z' };

function mem() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
}

describe('precision', () => {
  it('rounds nearby to about a kilometre and exact to a few metres', () => {
    expect(pointForPrecision(fix, 'area')).toEqual({ lat: 38.7, lng: -9.21 });
    expect(pointForPrecision(fix, 'exact')).toEqual({ lat: 38.69751, lng: -9.20681 });
  });
});

describe('payload', () => {
  const facts = { fix, precision: 'area' as const, nowMs: NOW, expiresMs: NOW + 3_600_000, place: 'Jerónimos Monastery', next: 'Time Out Market', nextMin: 750, etaMin: 14 };
  it('never builds without a fix', () => {
    expect(buildLocationPayload({ ...facts, fix: null })).toBeNull();
    expect(buildLocationPayload({ ...facts, fix: { lat: 200, lng: 0, atISO: fix.atISO } })).toBeNull();
  });
  it('shares the rounded point, not the exact one', () => {
    const p = buildLocationPayload(facts)!;
    expect(p.lat).toBe(38.7);
    expect(p.area).toBe(true);
  });
  it('drops labels that look like a phone, price or reference', () => {
    const p = buildLocationPayload({ ...facts, place: 'Call +351 912 345 678', next: 'Pay €45.00 now' })!;
    expect(p.place).toBeNull();
    expect(p.next).toBeNull();
  });
  it('round trips through a link and rejects tampering', async () => {
    const p = buildLocationPayload(facts)!;
    const frag = await encodeJsonFragment(p);
    expect(validateLocationPayload(await decodeJsonFragment(frag))).toEqual(p);
    expect(() => validateLocationPayload({ ...p, lat: 999 })).toThrow();
    expect(() => validateLocationPayload({ ...p, v: 2 })).toThrow();
    expect(() => validateLocationPayload(null)).toThrow();
    const hostile = validateLocationPayload({ ...p, place: '<img src=x onerror=1> +44 7700 900123' });
    expect(hostile.place).toBeNull();
  });
});

describe('what the viewer sees', () => {
  const p = buildLocationPayload({ fix, precision: 'exact', nowMs: NOW, expiresMs: NOW + 3_600_000, place: 'Belém Tower', from: 'Sam' })!;
  it('is fresh, then stale, then expired', () => {
    expect(describeLocation(p, NOW).state).toBe('fresh');
    expect(describeLocation(p, NOW + 40 * 60_000).state).toBe('stale');
    expect(describeLocation(p, NOW + 40 * 60_000).detail).toContain('out of date');
    const gone = describeLocation(p, NOW + 2 * 3_600_000);
    expect(gone.state).toBe('expired');
    expect(gone.showMap).toBe(false);
  });
  it('says so when sharing ended', () => {
    const e = describeLocation({ ...p, ended: true }, NOW);
    expect(e.headline).toBe('Sam stopped sharing');
    expect(e.showMap).toBe(false);
  });
  it('the text carries a map link and the expiry', () => {
    const t = buildLocationText(p, 'https://app.example/#/l/x');
    expect(t).toContain('I am near Belém Tower');
    expect(t).toContain('https://www.google.com/maps/search/?api=1&query=38.69751,-9.20681');
    expect(t).toContain('#/l/x');
  });
});

describe('sessions', () => {
  const dest = { lat: 38.6979, lng: -9.2068, title: 'Hotel' };
  const base = { id: 's1', tripId: 't', nowMs: NOW, dayEndMs: NOW + 5 * 3_600_000, precision: 'exact' as const, destination: dest };
  it('always ends: no open ended sharing', () => {
    for (const end of ['hour', 'day', 'arrive'] as const) {
      const s = startSession({ ...base, end });
      expect(Date.parse(s.endsAtISO)).toBeGreaterThan(NOW);
      expect(Date.parse(s.endsAtISO)).toBeLessThanOrEqual(NOW + 24 * 3_600_000);
    }
  });
  it('until arrival without a destination falls back to an hour', () => {
    expect(startSession({ ...base, end: 'arrive', destination: null }).end).toBe('hour');
  });
  it('stops on arrival and on time', () => {
    const s = startSession({ ...base, end: 'arrive' });
    expect(sessionStop(s, NOW, { ...fix, lat: 38.7, lng: -9.3 })).toBeNull();
    expect(sessionStop(s, NOW, { ...fix, lat: 38.69795, lng: -9.20685 })).toBe('arrived');
    expect(sessionStop(s, Date.parse(s.endsAtISO) + 1, null)).toBe('time');
  });
});

describe('the service', () => {
  it('keeps one session, sends a link, and stops', async () => {
    const kv = mem();
    let t = NOW;
    const svc = new LocationShareService(kv, new LinkRelay('https://app.example/x/#/home'), () => t);
    expect(svc.current()).toBeNull();
    const s = svc.start({ id: 's', tripId: 't', dayEndMs: null, end: 'hour', precision: 'area', destination: null, recipientName: 'Sam', recipientPhone: '+1 555 0100' });
    expect(svc.current()?.recipientName).toBe('Sam');
    const r = await svc.send(s, fix, { place: 'Belém' });
    expect(r?.url).toMatch(/^https:\/\/app\.example\/x\/#\/l\/(z|p)\./);
    expect(await svc.send(s, null, {})).toBeNull();
    expect(svc.current()?.lastSentISO).not.toBeNull();
    t += 2 * 3_600_000;
    expect(svc.check(null)).toBe('time');
    expect(svc.current()).toBeNull();
    expect(kv.m.has(LOCATION_SHARE_KEY)).toBe(false);
  });
  it('ignores a corrupt record', () => {
    const kv = mem();
    kv.setItem(LOCATION_SHARE_KEY, '{nope');
    expect(new LocationShareService(kv, new LinkRelay('https://a/')).current()).toBeNull();
  });
});

describe('moments', () => {
  const stops = [
    { title: 'Museum', startMin: 600, endMin: 720, done: false, isStay: false },
    { title: 'Hotel', startMin: 1260, endMin: null, done: false, isStay: true },
  ];
  it('offers a late note once a stop is 20 minutes past its start', () => {
    expect(suggestMoment({ nowMin: 615, stops, recipient: 'Sam' })).toBeNull();
    const m = suggestMoment({ nowMin: 625, stops, recipient: 'Sam' });
    expect(m?.kind).toBe('late');
    expect(m?.label).toBe('Tell Sam I am late');
  });
  it('offers heading out within half an hour of the next stop', () => {
    expect(suggestMoment({ nowMin: 575, stops, recipient: null })?.kind).toBe('leaving');
  });
  it('offers back safe in the evening at the stay', () => {
    const done = [{ ...stops[0], done: true }, stops[1]];
    expect(suggestMoment({ nowMin: 1250, stops: done, recipient: 'Sam' })?.kind).toBe('back');
    expect(suggestMoment({ nowMin: 900, stops: done, recipient: 'Sam' })).toBeNull();
  });
});

describe('sms', () => {
  it('addresses and encodes', () => {
    expect(smsUrl('+1 (555) 0100', 'hi there')).toBe('sms:+15550100?&body=hi%20there');
    expect(smsUrl(null, 'x')).toBe('sms:?&body=x');
  });
});
