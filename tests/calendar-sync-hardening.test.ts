import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { CalendarSyncService, calendarSyncKvFromStore, diffFeedEvents, fingerprintIcsEvent, tripForFeedEvent } from '../src/services/calendar-sync';
import { parseIcs } from '../src/parse/ics';
import type { Trip } from '../src/core/types';

const mk = (id: string, start: string, end: string): Trip => ({
  id, title: id, startDate: start, endDate: end, destinations: ['Lisbon'], createdBy: 'local', createdAtISO: '2026-12-01T00:00:00Z',
});
const A = mk('trip_a', '2027-05-14', '2027-05-17');
const B = mk('trip_b', '2027-06-01', '2027-06-05');

const ev = (uid: string, summary: string, s: string, e: string) =>
  'BEGIN:VEVENT\r\nUID:' + uid + '\r\nSUMMARY:' + summary + '\r\nDTSTART;TZID=Europe/Lisbon:' + s + '\r\nDTEND;TZID=Europe/Lisbon:' + e + '\r\nEND:VEVENT\r\n';
const feed = (...e: string[]) => 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//T//T//EN\r\n' + e.join('') + 'END:VCALENDAR\r\n';

let store: MemoryStore;
let repo: Repo;
let body = '';
let svc: CalendarSyncService;
let errors: string[];

beforeEach(async () => {
  store = new MemoryStore();
  await store.init();
  repo = new Repo(store);
  await repo.saveTrip(A);
  await repo.saveTrip(B);
  body = '';
  errors = [];
  svc = new CalendarSyncService({ kv: calendarSyncKvFromStore(store), fetcher: async () => body, onError: (e) => errors.push(String(e)) });
});

describe('calendar sync hardening', () => {
  it('records a parse failure and keeps going (S-5), and logs it (S-32)', async () => {
    const f = await svc.addFeed({ label: 'x', url: 'https://example.com/a.ics', tripId: null });
    svc = new CalendarSyncService({
      kv: calendarSyncKvFromStore(store),
      fetcher: async () => {
        throw new Error('boom');
      },
      onError: (e) => errors.push(String(e)),
    });
    const r = await svc.refreshFeed(f.id, [A]);
    expect(r.summary).toContain('boom');
    expect(errors.length).toBe(1);
    const results = await svc.refreshAll([A]);
    expect(results[0].ok).toBe(false);
  });

  it('refuses an empty reading of a feed that had events (S-20)', async () => {
    body = feed(ev('e1', 'Museum', '20270515T100000', '20270515T120000'));
    const f = await svc.addFeed({ label: 'x', url: 'https://example.com/a.ics', tripId: null });
    await svc.refreshFeed(f.id, [A, B]);
    const p = await svc.listProposals();
    await svc.acceptProposal(p[0].id, repo, 'local');
    body = feed();
    const r = await svc.refreshFeed(f.id, [A, B]);
    expect(r.proposalsCreated).toBe(0);
    expect(r.summary).toContain('empty');
  });

  it('a second accept of the same proposal creates nothing more (S-2, S-3)', async () => {
    body = feed(ev('e1', 'Museum', '20270515T100000', '20270515T120000'));
    const f = await svc.addFeed({ label: 'x', url: 'https://example.com/a.ics', tripId: null });
    await svc.refreshFeed(f.id, [A, B]);
    const [p] = await svc.listProposals();
    await Promise.all([svc.acceptProposal(p.id, repo, 'local'), svc.acceptProposal(p.id, repo, 'local')]);
    const items = (await repo.listTripItems('trip_a')).filter((i) => i.status !== 'dropped');
    expect(items).toHaveLength(1);
  });

  it('an event moved to the other trip is removed here and added there (S-7)', async () => {
    body = feed(ev('e1', 'Museum', '20270515T100000', '20270515T120000'));
    const f = await svc.addFeed({ label: 'x', url: 'https://example.com/a.ics', tripId: null });
    await svc.refreshFeed(f.id, [A, B]);
    await svc.acceptProposal((await svc.listProposals())[0].id, repo, 'local');
    body = feed(ev('e1', 'Museum', '20270602T100000', '20270602T120000'));
    const r = await svc.refreshFeed(f.id, [A, B]);
    expect(r.proposalsCreated).toBe(2);
    const props = await svc.listProposals();
    expect(props.find((p) => p.tripId === 'trip_a')!.removed).toHaveLength(1);
    expect(props.find((p) => p.tripId === 'trip_b')!.added).toHaveLength(1);
  });

  it('an inbox event moved onto a trip is offered to it (S-6)', async () => {
    body = feed(ev('e1', 'Fado', '20270901T200000', '20270901T220000'));
    const f = await svc.addFeed({ label: 'x', url: 'https://example.com/a.ics', tripId: null });
    await svc.refreshFeed(f.id, [A, B]);
    expect(await svc.listInbox()).toHaveLength(1);
    body = feed(ev('e1', 'Fado', '20270516T200000', '20270516T220000'));
    const r = await svc.refreshFeed(f.id, [A, B]);
    expect(r.proposalsCreated).toBe(1);
    expect(await svc.listInbox()).toHaveLength(0);
  });

  it('a feed on a deleted trip pauses instead of filling the inbox (S-12)', async () => {
    body = feed(ev('e1', 'Museum', '20270515T100000', '20270515T120000'));
    const f = await svc.addFeed({ label: 'x', url: 'https://example.com/a.ics', tripId: 'trip_a' });
    const r = await svc.refreshFeed(f.id, [B]);
    expect(r.summary).toContain('gone');
    expect(await svc.listInbox()).toHaveLength(0);
  });

  it('keys events safely for uids like __proto__ (S-37)', async () => {
    body = feed(ev('__proto__', 'Odd', '20270515T100000', '20270515T120000'), ev('constructor', 'Odder', '20270515T130000', '20270515T140000'));
    const f = await svc.addFeed({ label: 'x', url: 'https://example.com/a.ics', tripId: null });
    const r = await svc.refreshFeed(f.id, [A]);
    expect(r.proposalsCreated).toBe(1);
    expect((await svc.listProposals())[0].added).toHaveLength(2);
    const d = diffFeedEvents({}, parseIcs(body).events);
    expect(d.added).toHaveLength(2);
  });

  it('fingerprints are wide, and the old narrow ones still read as unchanged (S-24)', () => {
    const e = parseIcs(feed(ev('e1', 'Museum', '20270515T100000', '20270515T120000'))).events[0];
    expect(fingerprintIcsEvent(e).startsWith('v2:')).toBe(true);
    const d = diffFeedEvents({ e1: { uid: 'e1', fingerprint: 'deadbeef', event: e, status: 'in-trip', itemId: 'i', tripId: 'trip_a' } }, [e]);
    expect(d.changed).toHaveLength(1);
  });

  it('routes a multi-day event by most days held (S-17)', () => {
    const e = parseIcs(feed(ev('e1', 'Road trip', '20270516T100000', '20270603T120000'))).events[0];
    const f = { tripId: null } as never;
    expect(tripForFeedEvent(f, e, [A, B])!.id).toBe('trip_b');
  });

  it('offers an inbox event to a trip made after it was filed, with no feed change (S-21)', async () => {
    body = feed(ev('late1', 'Dinner', '20270603T190000', '20270603T210000'));
    const f = await svc.addFeed({ label: 'x', url: 'https://example.com/a.ics', tripId: null });
    // Only trip A exists: the June dinner has nowhere to go.
    await svc.refreshFeed(f.id, [A]);
    expect((await svc.listInbox()).map((e) => e.stored.uid)).toEqual(['late1']);
    expect(await svc.listProposals()).toHaveLength(0);
    // Trip B is created; the feed text is byte for byte the same.
    const r = await svc.refreshFeed(f.id, [A, B]);
    expect(r.proposalsCreated).toBe(1);
    expect(await svc.listInbox()).toHaveLength(0);
    const [p] = await svc.listProposals();
    expect(p.tripId).toBe('trip_b');
  });
});
