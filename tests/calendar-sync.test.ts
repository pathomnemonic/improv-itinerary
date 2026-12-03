import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import {
  CalendarSyncService,
  calendarSyncKvFromStore,
  dedupeIcsEvents,
  diffFeedEvents,
  fingerprintIcsEvent,
  type StoredFeedEvent,
} from '../src/services/calendar-sync';
import { parseIcs } from '../src/parse/ics';
import { buildTripCalendar, exportTripCalendar } from '../src/services/calendar-export';
import type { Item, Trip } from '../src/core/types';

// Calendar sync: feed subscription over the file import. A refresh
// parses, dedupes by UID, and diffs against the last accepted state;
// trip changes wait as a change review proposal until accepted, and
// events outside every trip wait in the inbox.

const AUTHOR = 'local';

const trip: Trip = {
  id: 'trip_1',
  title: 'Lisbon long weekend',
  startDate: '2027-05-14',
  endDate: '2027-05-17',
  destinations: ['Lisbon'],
  createdBy: AUTHOR,
  createdAtISO: '2026-12-01T00:00:00Z',
};

function vevent(
  uid: string,
  summary: string,
  start: string,
  end: string,
  extra = '',
): string {
  return (
    'BEGIN:VEVENT\r\nUID:' +
    uid +
    '\r\nSUMMARY:' +
    summary +
    '\r\nDTSTART;TZID=Europe/Lisbon:' +
    start +
    '\r\nDTEND;TZID=Europe/Lisbon:' +
    end +
    '\r\n' +
    extra +
    'END:VEVENT\r\n'
  );
}

function feedText(...events: string[]): string {
  return (
    'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Test//Test//EN\r\n' +
    events.join('') +
    'END:VCALENDAR\r\n'
  );
}

const MUSEUM_V1 = vevent('evt-museum', 'MAAT museum', '20270515T100000', '20270515T120000');
const MUSEUM_V2 = vevent('evt-museum', 'MAAT museum', '20270515T110000', '20270515T130000');
const WALK = vevent('evt-walk', 'Riverside walk', '20270516T090000', '20270516T103000');
const FAR_AWAY = vevent('evt-far', 'Conference in Porto', '20270602T090000', '20270602T170000');

let store: MemoryStore;
let repo: Repo;
let feedBody: string;
let svc: CalendarSyncService;

function makeService(): CalendarSyncService {
  return new CalendarSyncService({
    kv: calendarSyncKvFromStore(store),
    fetcher: async () => feedBody,
  });
}

beforeEach(async () => {
  store = new MemoryStore();
  await store.init();
  repo = new Repo(store);
  await repo.saveTrip(trip);
  feedBody = '';
  svc = makeService();
});

async function attachAndSync(body: string, tripId: string | null = null) {
  feedBody = body;
  const feed = await svc.addFeed({ label: 'Test calendar', url: 'https://example.com/cal.ics', tripId });
  const result = await svc.refreshFeed(feed.id, [trip]);
  return { feed, result };
}

describe('dedupe by ICS UID', () => {
  it('keeps one entry per UID, the last printing winning', () => {
    const { events } = parseIcs(
      feedText(
        vevent('dup-1', 'First printing', '20270515T100000', '20270515T110000'),
        vevent('dup-1', 'Second printing', '20270515T120000', '20270515T130000'),
      ),
    );
    const deduped = dedupeIcsEvents(events);
    expect(deduped).toHaveLength(1);
    expect(deduped[0].summary).toBe('Second printing');
    expect(deduped[0].startMin).toBe(12 * 60);
  });

  it('a second refresh of the same feed proposes nothing twice', async () => {
    const { feed, result } = await attachAndSync(feedText(MUSEUM_V1, WALK));
    expect(result.proposalsCreated).toBe(1);
    const proposals = await svc.listProposals(trip.id);
    expect(proposals).toHaveLength(1);
    expect(proposals[0].added.map((e) => e.uid)).toEqual(['evt-museum', 'evt-walk']);
    // Accept, then refresh the identical feed: no proposal, no copies.
    await svc.acceptProposal(proposals[0].id, repo, AUTHOR);
    const again = await svc.refreshFeed(feed.id, [trip]);
    expect(again.proposalsCreated).toBe(0);
    expect(await svc.listProposals()).toHaveLength(0);
    const items = await repo.listTripItems(trip.id);
    expect(items.filter((i) => i.status !== 'dropped')).toHaveLength(2);
  });
});

describe('the sync diff', () => {
  it('reports added, changed, and removed against the stored state', () => {
    const v1 = parseIcs(feedText(MUSEUM_V1, WALK)).events;
    const state: Record<string, StoredFeedEvent> = {};
    for (const event of v1) {
      state[event.uid] = {
        uid: event.uid,
        fingerprint: fingerprintIcsEvent(event),
        event,
        status: 'in-trip',
        itemId: 'item-' + event.uid,
        tripId: trip.id,
      };
    }
    const v2 = parseIcs(feedText(MUSEUM_V2, FAR_AWAY)).events;
    const diff = diffFeedEvents(state, v2);
    expect(diff.added.map((e) => e.uid)).toEqual(['evt-far']);
    expect(diff.changed.map((c) => c.event.uid)).toEqual(['evt-museum']);
    expect(diff.removed.map((r) => r.uid)).toEqual(['evt-walk']);
    expect(diff.unchanged).toBe(0);
  });

  it('a changed event updates its placed item on accept, and a removed one drops it', async () => {
    const { feed } = await attachAndSync(feedText(MUSEUM_V1, WALK));
    const first = await svc.listProposals(trip.id);
    await svc.acceptProposal(first[0].id, repo, AUTHOR);
    const before = await repo.listTripItems(trip.id);
    const museum = before.find((i) => i.title === 'MAAT museum')!;
    expect(museum.startMin).toBe(10 * 60);

    feedBody = feedText(MUSEUM_V2);
    const result = await svc.refreshFeed(feed.id, [trip]);
    expect(result.proposalsCreated).toBe(1);
    const proposal = (await svc.listProposals(trip.id))[0];
    expect(proposal.changed.map((c) => c.event.uid)).toEqual(['evt-museum']);
    expect(proposal.removed.map((r) => r.uid)).toEqual(['evt-walk']);
    // Nothing has landed yet: the proposal is only a proposal.
    const mid = await repo.listTripItems(trip.id);
    expect(mid.find((i) => i.id === museum.id)!.startMin).toBe(10 * 60);
    expect(mid.filter((i) => i.status !== 'dropped')).toHaveLength(2);

    await svc.acceptProposal(proposal.id, repo, AUTHOR);
    const after = await repo.listTripItems(trip.id);
    expect(after.find((i) => i.id === museum.id)!.startMin).toBe(11 * 60);
    expect(after.find((i) => i.id === museum.id)!.endMin).toBe(13 * 60);
    const walk = after.find((i) => i.title === 'Riverside walk')!;
    expect(walk.status).toBe('dropped');
  });

  it('dismissing a proposal applies nothing and is not re offered until the event changes', async () => {
    const { feed } = await attachAndSync(feedText(MUSEUM_V1));
    const proposal = (await svc.listProposals(trip.id))[0];
    await svc.dismissProposal(proposal.id);
    expect(await repo.listTripItems(trip.id)).toHaveLength(0);
    const again = await svc.refreshFeed(feed.id, [trip]);
    expect(again.proposalsCreated).toBe(0);
    // The event changes on the feed: it is offered once more.
    feedBody = feedText(MUSEUM_V2);
    const third = await svc.refreshFeed(feed.id, [trip]);
    expect(third.proposalsCreated).toBe(1);
  });
});

describe('trip attachment and the inbox', () => {
  it('an account feed attaches events inside a trip and holds the rest in the inbox', async () => {
    await attachAndSync(feedText(MUSEUM_V1, FAR_AWAY), null);
    const proposals = await svc.listProposals(trip.id);
    expect(proposals).toHaveLength(1);
    expect(proposals[0].added.map((e) => e.uid)).toEqual(['evt-museum']);
    const inbox = await svc.listInbox();
    expect(inbox.map((e) => e.stored.uid)).toEqual(['evt-far']);
  });

  it('placing an inbox event puts it on the chosen trip; ignoring retires it', async () => {
    const { feed } = await attachAndSync(feedText(FAR_AWAY), null);
    expect(await svc.listInbox()).toHaveLength(1);
    await svc.placeInboxEvent(feed.id, 'evt-far', trip.id, repo, AUTHOR);
    expect(await svc.listInbox()).toHaveLength(0);
    const items = await repo.listTripItems(trip.id);
    expect(items.map((i) => i.title)).toEqual(['Conference in Porto']);

    feedBody = feedText(MUSEUM_V1);
    await svc.refreshFeed(feed.id, [trip]);
    // MUSEUM_V1 is inside the trip, so it proposes; nothing new in inbox.
    expect(await svc.listInbox()).toHaveLength(0);
    const proposals = await svc.listProposals(trip.id);
    expect(proposals[0].added.map((e) => e.uid)).toEqual(['evt-museum']);
  });

  it('a feed attached to one trip sends all its events to that trip', async () => {
    await attachAndSync(feedText(FAR_AWAY), trip.id);
    const proposals = await svc.listProposals(trip.id);
    expect(proposals).toHaveLength(1);
    expect(proposals[0].added.map((e) => e.uid)).toEqual(['evt-far']);
    expect(await svc.listInbox()).toHaveLength(0);
  });
});

describe('the change review proposal', () => {
  it('carries the standard proposal state line and groups removals with their reason', async () => {
    await attachAndSync(feedText(MUSEUM_V1, WALK));
    const first = (await svc.listProposals(trip.id))[0];
    expect(first.review.kind).toBe('calendar-sync');
    expect(first.review.proposedStateLine).toContain('nothing has changed yet');
    await svc.acceptProposal(first.id, repo, AUTHOR);
    feedBody = feedText(MUSEUM_V2);
    const feed = (await svc.listFeeds())[0];
    await svc.refreshFeed(feed.id, [trip]);
    const proposal = (await svc.listProposals(trip.id))[0];
    expect(proposal.review.moves.map((m) => m.title)).toEqual(['MAAT museum']);
    expect(proposal.review.removals).toHaveLength(1);
    expect(proposal.review.removals[0].title).toBe('Riverside walk');
    expect(proposal.review.removals[0].reason).toBe('It is no longer in the calendar feed.');
    expect(proposal.review.summaryLine).toContain('Calendar sync from Test calendar');
  });

  it('a failed fetch is recorded on the feed and creates nothing', async () => {
    const failing = new CalendarSyncService({
      kv: calendarSyncKvFromStore(store),
      fetcher: async () => {
        throw new Error('The calendar feed answered with status 404.');
      },
    });
    const feed = await failing.addFeed({ label: 'Dead feed', url: 'https://example.com/dead.ics', tripId: null });
    const result = await failing.refreshFeed(feed.id, [trip]);
    expect(result.proposalsCreated).toBe(0);
    const stored = (await failing.listFeeds())[0];
    expect(stored.lastError).toContain('404');
    expect(await failing.listProposals()).toHaveLength(0);
  });
});

describe('trip export UID stability', () => {
  it('re exporting the same plan yields the same UIDs, and an edit keeps its UID', async () => {
    await repo.saveDay({ id: 'day_1', tripId: trip.id, date: '2027-05-15', title: '', note: '' });
    const item: Item = {
      id: 'item-museum',
      tripId: trip.id,
      dayId: 'day_1',
      kind: 'anchor',
      title: 'MAAT museum',
      notes: '',
      startMin: 600,
      endMin: 720,
      durationMin: 120,
      leaveByBufferMin: null,
      conditions: null,
      booking: null,
      branchId: null,
      branchOptionId: null,
      status: 'planned',
      sortOrder: 20,
      costAmount: null,
      costCurrency: null,
      createdBy: AUTHOR,
      visibility: 'private',
      createdAtISO: '2026-12-01T00:00:00Z',
    };
    await repo.saveItem(item);
    const uidsOf = (ics: string) =>
      ics
        .split('\r\n')
        .filter((l) => l.startsWith('UID:'))
        .sort();
    const first = await exportTripCalendar(repo, trip.id, { viewerId: AUTHOR });
    const second = await exportTripCalendar(repo, trip.id, { viewerId: AUTHOR });
    expect(first).not.toBeNull();
    expect(uidsOf(first!)).toEqual(['UID:item-museum@daybench']);
    expect(uidsOf(second!)).toEqual(uidsOf(first!));
    // The plan changes (the title is edited): the UID stands, so a
    // receiving calendar updates this event instead of adding a copy.
    await repo.saveItem({ ...item, title: 'MAAT museum, extended visit' });
    const third = await exportTripCalendar(repo, trip.id, { viewerId: AUTHOR });
    expect(uidsOf(third!)).toEqual(['UID:item-museum@daybench']);
    expect(third).toContain('MAAT museum\\, extended visit');
    // And the pure builder agrees with the repo driven export.
    const days = await repo.listDays(trip.id);
    const items = await repo.listTripItems(trip.id);
    const built = buildTripCalendar(
      { trip, days, items, branches: [], checks: [] },
      { viewerId: AUTHOR },
    );
    expect(uidsOf(built)).toEqual(['UID:item-museum@daybench']);
  });
});

describe('concurrent refreshes of one feed', () => {
  it('coalesce onto one run: one fetch, one set of proposals, one outcome for both callers', async () => {
    // A fetcher that holds its answer until the test releases it, so
    // both refresh calls are genuinely in flight at once: the shape
    // of a background refreshAll overlapping a manual refresh.
    let fetchCalls = 0;
    let release: (body: string) => void = () => undefined;
    const gate = new Promise<string>((resolve) => {
      release = resolve;
    });
    const gated = new CalendarSyncService({
      kv: calendarSyncKvFromStore(store),
      fetcher: async () => {
        fetchCalls += 1;
        return gate;
      },
    });
    const feed = await gated.addFeed({
      label: 'Test calendar',
      url: 'https://example.com/cal.ics',
      tripId: null,
    });
    const first = gated.refreshFeed(feed.id, [trip]);
    const second = gated.refreshFeed(feed.id, [trip]);
    release(feedText(MUSEUM_V1));
    const [one, two] = await Promise.all([first, second]);
    expect(fetchCalls).toBe(1);
    expect(two).toEqual(one);
    expect(one.proposalsCreated).toBe(1);
    // Exactly one proposal exists: two competing diffs over the
    // same pre proposal state would each have filed their own.
    expect(await gated.listProposals()).toHaveLength(1);
    // And once the run settles, a later refresh runs fresh again.
    const third = await gated.refreshFeed(feed.id, [trip]);
    expect(fetchCalls).toBe(2);
    expect(third.proposalsCreated).toBe(0);
  });
});
