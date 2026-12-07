// Calendar sync: the living version of the calendar file import.
// A traveler attaches a calendar feed (the secret ICS link Google
// Calendar, Apple Calendar, and Outlook all publish) to their account
// or to one trip. Each refresh fetches the feed, parses it with the
// existing ICS parser (src/parse/ics.ts), dedupes by ICS UID, and diffs
// against the last accepted state. Nothing lands silently: events that
// belong to a trip arrive as a change review proposal (core/change-
// review.ts, rendered by ui/change-review.ts) and reach the trip only
// when the traveler applies it, the same contract as every other plan
// change in the app. Events outside every trip wait in an inbox the
// traveler can place or ignore.
//
// Self containment, so a second app can lift this module wholesale:
// the only imports are the ICS parser and its apply path, the change
// review builder, core types and time helpers, the store interface,
// and the feed fetcher seam. Persistence goes through the small
// CalendarSyncKv seam below; this app's adapter stores the records in
// the store's 'settings' collection, which is device local and never
// account synced (a feed URL is a secret link, and the Settings page
// already promises app settings stay on the device).
//
// State discipline: a feed's stored event state advances only when a
// proposal is accepted or dismissed, never at refresh time. A refresh
// therefore re-derives the same proposal until the traveler answers
// it, and a dismissed change is remembered by fingerprint so it is
// not offered again until the event changes once more.

import type { Store } from './store';
import type { Repo } from './repo';
import type { Trip } from '../core/types';
import { newId } from '../core/types';
import { dateLabel, minutesToLabel } from '../core/time';
import { parseIcs, type IcsEvent } from '../parse/ics';
import { applyCalendarEvents, icsEventNotes } from '../parse/apply-ics';
import { dayForDate } from '../parse/apply';
import {
  buildCalendarSyncChangeReview,
  type ChangeReview,
  type ChangeReviewEntry,
} from '../core/change-review';
import {
  isPlausibleFeedUrl,
  normalizeFeedUrl,
  type FeedFetcher,
} from './calendar-feed-fetch';

// ---------- records (stored through the KV seam) ----------

export interface CalendarFeedRecord {
  id: string;
  rec: 'calfeed';
  label: string;
  url: string;
  // The trip this feed is attached to, or null for an account feed:
  // an account feed's events attach to whichever trip's dates they
  // fall inside, and to the inbox when they fall inside none.
  tripId: string | null;
  createdAtISO: string;
  lastSyncAtISO: string | null;
  lastError: string | null;
  lastSummary: string | null;
}

export type FeedEventStatus = 'in-trip' | 'inbox' | 'dismissed';

export interface StoredFeedEvent {
  uid: string;
  fingerprint: string;
  event: IcsEvent;
  status: FeedEventStatus;
  // The trip item this event became, once placed. Null until then.
  itemId: string | null;
  tripId: string | null;
}

export interface CalendarFeedStateRecord {
  id: string;
  rec: 'calfeed-state';
  feedId: string;
  events: Record<string, StoredFeedEvent>;
}

export interface CalendarSyncProposalRecord {
  id: string;
  rec: 'calsync-proposal';
  feedId: string;
  feedLabel: string;
  tripId: string;
  createdAtISO: string;
  added: IcsEvent[];
  changed: { event: IcsEvent; itemId: string }[];
  removed: { uid: string; itemId: string; title: string }[];
  review: ChangeReview;
}

export interface InboxEntry {
  feedId: string;
  feedLabel: string;
  stored: StoredFeedEvent;
}

// ---------- the persistence seam ----------

export interface CalendarSyncKv {
  get<T extends { id: string }>(id: string): Promise<T | null>;
  put<T extends { id: string }>(record: T): Promise<void>;
  all<T extends { id: string }>(): Promise<T[]>;
  remove(id: string): Promise<void>;
}

// This app's adapter: the store's 'settings' collection, which holds
// arbitrary id keyed records and never leaves the device.
export function calendarSyncKvFromStore(store: Store): CalendarSyncKv {
  return {
    get: (id) => store.get('settings', id),
    put: (record) => store.put('settings', record),
    all: () => store.all('settings'),
    remove: (id) => store.remove('settings', id),
  };
}

// ---------- pure pieces ----------

// A stable fingerprint of everything about an event a traveler would
// call a change: title, place, description, and its full placement.
// Hashed over the JSON of those fields with two independent 32 bit
// hashes, so a false "unchanged" needs both to collide.
function fingerprintParts(event: IcsEvent): string {
  return JSON.stringify([
    event.summary,
    event.location,
    event.description,
    event.dateIso,
    event.endDateIso,
    event.startMin,
    event.endMin,
    event.timeKind,
    event.tzid,
  ]);
}

/** The first, 32 bit form. Kept only so a fingerprint stored before the
 *  wider one existed still reads as unchanged. */
function legacyFingerprint(event: IcsEvent): string {
  const parts = fingerprintParts(event);
  let hash = 0x811c9dc5;
  for (let i = 0; i < parts.length; i++) {
    hash ^= parts.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

export function fingerprintIcsEvent(event: IcsEvent): string {
  // Two independent 32 bit hashes (FNV-1a and a murmur style mix), so a
  // collision needs both to collide at once.
  const parts = fingerprintParts(event);
  let h1 = 0x811c9dc5;
  let h2 = 0x9747b28c;
  for (let i = 0; i < parts.length; i++) {
    const c = parts.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x5bd1e995);
    h2 ^= h2 >>> 13;
  }
  return 'v2:' + (h1 >>> 0).toString(16) + (h2 >>> 0).toString(16);
}

export function fingerprintMatches(stored: string, event: IcsEvent): boolean {
  return stored.startsWith('v2:') ? stored === fingerprintIcsEvent(event) : stored === legacyFingerprint(event);
}

// One entry per ICS UID. A feed that prints the same UID twice (a
// series master plus an override is the usual shape) resolves to the
// last printing, the parser's own reading order.
export function dedupeIcsEvents(events: IcsEvent[]): IcsEvent[] {
  const byUid = new Map<string, IcsEvent>();
  for (const event of events) byUid.set(event.uid, event);
  return [...byUid.values()];
}

export interface FeedDiff {
  added: IcsEvent[];
  changed: { event: IcsEvent; stored: StoredFeedEvent }[];
  removed: StoredFeedEvent[];
  unchanged: number;
}

// The diff between the last accepted state and a fresh reading.
// Dismissed entries take part fully: a dismissed event whose
// fingerprint changed is a change like any other (the caller's
// planning decides what a change to a dismissed event means).
export function diffFeedEvents(
  state: Record<string, StoredFeedEvent>,
  next: IcsEvent[],
): FeedDiff {
  const diff: FeedDiff = { added: [], changed: [], removed: [], unchanged: 0 };
  const seen = new Set<string>();
  for (const event of dedupeIcsEvents(next)) {
    seen.add(event.uid);
    const stored = Object.prototype.hasOwnProperty.call(state, event.uid) ? state[event.uid] : undefined;
    if (!stored) {
      diff.added.push(event);
    } else if (!fingerprintMatches(stored.fingerprint, event)) {
      diff.changed.push({ event, stored });
    } else {
      diff.unchanged += 1;
    }
  }
  for (const stored of Object.values(state)) {
    if (!seen.has(stored.uid)) diff.removed.push(stored);
  }
  return diff;
}

// Which trip an event belongs to: the feed's own trip when attached,
// otherwise the first trip whose dates contain the event's start.
export function tripForFeedEvent(
  feed: CalendarFeedRecord,
  event: IcsEvent,
  trips: Trip[],
): Trip | null {
  if (feed.tripId !== null) {
    return trips.find((t) => t.id === feed.tripId) ?? null;
  }
  // By the event's whole span: the trip holding most of its days wins;
  // a tie goes to the earlier trip, then the smaller id, so the answer
  // never depends on list order.
  const end = event.endDateIso >= event.dateIso ? event.endDateIso : event.dateIso;
  let best: Trip | null = null;
  let bestDays = 0;
  for (const t of trips) {
    const from = t.startDate > event.dateIso ? t.startDate : event.dateIso;
    const to = t.endDate < end ? t.endDate : end;
    if (to < from) continue;
    const days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
    const better =
      days > bestDays ||
      (days === bestDays && best !== null && (t.startDate < best.startDate || (t.startDate === best.startDate && t.id < best.id)));
    if (better) {
      best = t;
      bestDays = days;
    }
  }
  return best;
}

function eventWhenLine(event: IcsEvent): string {
  if (event.startMin === null) {
    return (
      dateLabel(event.dateIso) +
      (event.endDateIso > event.dateIso ? ' to ' + dateLabel(event.endDateIso) : '') +
      ', all day'
    );
  }
  const endsLater = event.endDateIso > event.dateIso;
  return (
    dateLabel(event.dateIso) +
    ', ' +
    minutesToLabel(event.startMin) +
    (event.endMin !== null && (event.endMin !== event.startMin || endsLater)
      ? ' to ' + (endsLater ? dateLabel(event.endDateIso) + ', ' : '') + minutesToLabel(event.endMin)
      : '') +
    (event.tzid ? ' (' + event.tzid + ')' : '')
  );
}

function entryFor(event: IcsEvent, verb: string): ChangeReviewEntry {
  return {
    itemId: null,
    title: event.summary,
    line: event.summary + ' — ' + verb + ', ' + eventWhenLine(event) + '.',
  };
}

// ---------- the service ----------

export interface CalendarSyncDeps {
  kv: CalendarSyncKv;
  fetcher: FeedFetcher;
  now?: () => Date;
  /** Called with a plain message and context when a refresh fails, so the
   *  failure reaches the app's error log as well as the feed's own line. */
  onError?: (error: unknown, context: string) => void;
}

const FEED_PREFIX = 'calfeed-';
const STATE_PREFIX = 'calfeed-state-';
const PROPOSAL_PREFIX = 'calsync-proposal-';

function tripsKey(trips: Trip[]): string {
  return trips.map((t) => t.id + ':' + t.startDate + ':' + t.endDate).sort().join('|');
}

export class CalendarSyncService {
  private kv: CalendarSyncKv;
  private fetcher: FeedFetcher;
  private now: () => Date;
  private onError: ((error: unknown, context: string) => void) | null;
  /** One queue per feed: every change to a feed's state runs one at a
   *  time, so a refresh, an answer and an inbox action never write over
   *  each other's load, change, save. */
  private readonly feedQueues = new Map<string, Promise<unknown>>();
  /** Refreshes currently running, by feed: a second caller for a
   *  feed whose refresh is already in flight joins that run instead
   *  of starting a competing one. Two runs over the same pre
   *  proposal state would each file the same changes as their own
   *  proposal (the frozen trips guard only sees proposals written
   *  before a run started), so concurrent runs must never both
   *  compute a diff. */
  private readonly refreshInFlight = new Map<
    string,
    { key: string; run: Promise<{ summary: string; proposalsCreated: number }> }
  >();

  constructor(deps: CalendarSyncDeps) {
    this.kv = deps.kv;
    this.fetcher = deps.fetcher;
    this.now = deps.now ?? (() => new Date());
    this.onError = deps.onError ?? null;
  }

  private withFeed<T>(feedId: string, work: () => Promise<T>): Promise<T> {
    const prev = this.feedQueues.get(feedId) ?? Promise.resolve();
    const run = prev.then(work, work);
    const tail = run.catch(() => undefined);
    this.feedQueues.set(feedId, tail);
    void tail.then(() => {
      if (this.feedQueues.get(feedId) === tail) this.feedQueues.delete(feedId);
    });
    return run;
  }

  // ----- feeds -----

  async listFeeds(): Promise<CalendarFeedRecord[]> {
    const all = await this.kv.all<CalendarFeedRecord>();
    return all
      .filter((r) => r.rec === 'calfeed')
      .sort((a, b) => a.createdAtISO.localeCompare(b.createdAtISO));
  }

  async addFeed(input: {
    label: string;
    url: string;
    tripId: string | null;
  }): Promise<CalendarFeedRecord> {
    const url = normalizeFeedUrl(input.url);
    if (!isPlausibleFeedUrl(url)) {
      throw new Error('That does not look like a calendar feed link.');
    }
    const feed: CalendarFeedRecord = {
      id: FEED_PREFIX + newId('feed'),
      rec: 'calfeed',
      label: input.label.trim() || 'Calendar feed',
      url,
      tripId: input.tripId,
      createdAtISO: this.now().toISOString(),
      lastSyncAtISO: null,
      lastError: null,
      lastSummary: null,
    };
    await this.kv.put(feed);
    return feed;
  }

  async removeFeed(feedId: string): Promise<void> {
    return this.withFeed(feedId, async () => {
      await this.kv.remove(feedId);
      await this.kv.remove(STATE_PREFIX + feedId);
      for (const proposal of await this.listProposals()) {
        if (proposal.feedId === feedId) await this.kv.remove(proposal.id);
      }
    });
  }

  // ----- state -----

  private async loadState(feedId: string): Promise<CalendarFeedStateRecord> {
    const found = await this.kv.get<CalendarFeedStateRecord>(STATE_PREFIX + feedId);
    // Events are keyed by the feed's own uid, so the map must have no
    // prototype: a uid such as __proto__ or constructor is then an ordinary key.
    const events: Record<string, StoredFeedEvent> = Object.create(null);
    if (found) for (const [k, v] of Object.entries(found.events ?? {})) events[k] = v;
    return { id: STATE_PREFIX + feedId, rec: 'calfeed-state', feedId, events };
  }

  private async saveState(state: CalendarFeedStateRecord): Promise<void> {
    await this.kv.put(state);
  }

  // ----- proposals and inbox -----

  async listProposals(tripId?: string): Promise<CalendarSyncProposalRecord[]> {
    const all = await this.kv.all<CalendarSyncProposalRecord>();
    return all
      .filter((r) => r.rec === 'calsync-proposal')
      .filter((r) => tripId === undefined || r.tripId === tripId)
      .sort((a, b) => a.createdAtISO.localeCompare(b.createdAtISO));
  }

  async listInbox(): Promise<InboxEntry[]> {
    const feeds = await this.listFeeds();
    const labelById = new Map(feeds.map((f) => [f.id, f.label]));
    const entries: InboxEntry[] = [];
    for (const feed of feeds) {
      const state = await this.loadState(feed.id);
      for (const stored of Object.values(state.events)) {
        if (stored.status === 'inbox') {
          entries.push({ feedId: feed.id, feedLabel: labelById.get(feed.id) ?? feed.label, stored });
        }
      }
    }
    return entries.sort((a, b) =>
      a.stored.event.dateIso.localeCompare(b.stored.event.dateIso),
    );
  }

  // ----- refresh -----

  async refreshAll(
    trips: Trip[],
  ): Promise<{ feedId: string; label: string; summary: string; proposalsCreated: number; ok: boolean }[]> {
    const results: { feedId: string; label: string; summary: string; proposalsCreated: number; ok: boolean }[] = [];
    for (const feed of await this.listFeeds()) {
      try {
        const r = await this.refreshFeed(feed.id, trips);
        const after = await this.kv.get<CalendarFeedRecord>(feed.id);
        results.push({ feedId: feed.id, label: feed.label, ...r, ok: !after?.lastError });
      } catch (e) {
        this.onError?.(e, 'calendar refresh');
        results.push({ feedId: feed.id, label: feed.label, summary: 'The calendar feed could not be refreshed.', proposalsCreated: 0, ok: false });
      }
    }
    return results;
  }

  // Fetches, parses, diffs, and files the outcome: trip changes become
  // one proposal per (feed, trip); events outside every trip update
  // the inbox. Returns a one line summary, also stored on the feed.
  // A fetch or parse failure is recorded on the feed, never thrown:
  // a background refresh on app open must not break startup.
  // Concurrent calls for the same feed coalesce onto the run already
  // in flight (see refreshInFlight): a background refreshAll and a
  // manual refresh can overlap, and both callers get the one run's
  // outcome rather than two competing diffs.
  async refreshFeed(
    feedId: string,
    trips: Trip[],
  ): Promise<{ summary: string; proposalsCreated: number }> {
    const key = tripsKey(trips);
    const inFlight = this.refreshInFlight.get(feedId);
    if (inFlight) {
      if (inFlight.key === key) return inFlight.run;
      // A newer trip list: let the run in progress finish, then route
      // with the current list rather than joining a stale one.
      await inFlight.run.catch(() => undefined);
      return this.refreshFeed(feedId, trips);
    }
    const run = this.withFeed(feedId, () => this.doRefreshFeed(feedId, trips));
    this.refreshInFlight.set(feedId, { key, run });
    try {
      return await run;
    } finally {
      if (this.refreshInFlight.get(feedId)?.run === run) {
        this.refreshInFlight.delete(feedId);
      }
    }
  }

  private async failRefresh(feed: CalendarFeedRecord, error: unknown, fallback: string): Promise<{ summary: string; proposalsCreated: number }> {
    const message = error instanceof Error && error.message ? error.message : fallback;
    this.onError?.(error, 'calendar feed refresh');
    await this.kv.put({ ...feed, lastError: message });
    return { summary: message, proposalsCreated: 0 };
  }

  private async doRefreshFeed(
    feedId: string,
    trips: Trip[],
  ): Promise<{ summary: string; proposalsCreated: number }> {
    const feed = await this.kv.get<CalendarFeedRecord>(feedId);
    if (!feed) return { summary: 'That calendar feed is gone.', proposalsCreated: 0 };
    // A feed attached to a trip that was deleted has nowhere to file
    // anything: it waits, with a plain line, instead of filling the inbox.
    if (feed.tripId !== null && !trips.some((t) => t.id === feed.tripId)) {
      const message = 'The trip this calendar feed belonged to is gone. Remove the feed or attach a new one.';
      await this.kv.put({ ...feed, lastError: message });
      return { summary: message, proposalsCreated: 0 };
    }
    let text: string;
    try {
      text = await this.fetcher(feed.url);
    } catch (e) {
      return this.failRefresh(feed, e, 'The calendar feed could not be read.');
    }
    let parsed: ReturnType<typeof parseIcs>;
    try {
      parsed = parseIcs(text);
    } catch (e) {
      return this.failRefresh(feed, e, 'The calendar feed could not be understood.');
    }
    const state = await this.loadState(feedId);
    // An empty reading of a feed that had events is far more likely a
    // broken response than everything being deleted: remove nothing.
    if (parsed.events.length === 0 && Object.keys(state.events).length > 0) {
      const message = 'The feed came back empty, so nothing was removed. Try again later.';
      await this.kv.put({ ...feed, lastError: message });
      return { summary: message, proposalsCreated: 0 };
    }
    const diff = diffFeedEvents(state.events, parsed.events);
    // An event filed in the inbox before its trip existed is unchanged as far as the feed goes, but
    // the trips may have changed under it: re-read each unchanged inbox event against the current
    // trips, and offer it where it now belongs through the same path a changed one takes.
    {
      const changedUids = new Set(diff.changed.map((c) => c.event.uid));
      for (const event of dedupeIcsEvents(parsed.events)) {
        const stored = state.events[event.uid];
        if (!stored || stored.status !== 'inbox' || changedUids.has(event.uid)) continue;
        if (tripForFeedEvent(feed, event, trips)) {
          diff.changed.push({ event, stored });
          diff.unchanged = Math.max(0, diff.unchanged - 1);
        }
      }
    }
    const tripIds = new Set(trips.map((t) => t.id));
    const tripTitle = new Map(trips.map((t) => [t.id, t.title]));

    // A pending proposal for a (feed, trip) freezes that trip's slice
    // of the state: the diff was computed against the pre proposal
    // state, so a second proposal would offer the same changes twice.
    const pending = await this.listProposals();
    const frozenTrips = new Set(
      pending.filter((p) => p.feedId === feedId).map((p) => p.tripId),
    );

    type Bucket = { added: IcsEvent[]; changed: { event: IcsEvent; itemId: string }[]; removed: { uid: string; itemId: string; title: string }[] };
    const byTrip = new Map<string, Bucket>();
    const bucketFor = (tripId: string): Bucket => {
      let bucket = byTrip.get(tripId);
      if (!bucket) {
        bucket = { added: [], changed: [], removed: [] };
        byTrip.set(tripId, bucket);
      }
      return bucket;
    };
    let inboxChanged = false;
    const waitingTrips = new Set<string>();
    const toInbox = (event: IcsEvent): void => {
      state.events[event.uid] = {
        uid: event.uid,
        fingerprint: fingerprintIcsEvent(event),
        event,
        status: 'inbox',
        itemId: null,
        tripId: null,
      };
      inboxChanged = true;
    };
    // An event with no stored plan, offered afresh: to its trip, or the inbox.
    const offerAsAddition = (event: IcsEvent): void => {
      const trip = tripForFeedEvent(feed, event, trips);
      if (!trip) toInbox(event);
      else if (frozenTrips.has(trip.id)) waitingTrips.add(trip.id);
      else bucketFor(trip.id).added.push(event);
    };

    for (const event of diff.added) offerAsAddition(event);
    for (const { event, stored } of diff.changed) {
      if (stored.status === 'inbox') {
        // Not on any plan yet. It may now belong to a trip (moved onto
        // trip dates, or the trip was made since): offer it there.
        const trip = tripForFeedEvent(feed, event, trips);
        if (trip) {
          delete state.events[event.uid];
          offerAsAddition(event);
        } else {
          state.events[event.uid] = { ...stored, fingerprint: fingerprintIcsEvent(event), event };
          inboxChanged = true;
        }
        continue;
      }
      // A dismissed change keeps the item it was placed as, if any.
      const placed = stored.itemId !== null && stored.tripId !== null;
      if (!placed) {
        // Dismissed before it was ever placed, or placed without an
        // item we can follow: a fresh offer, like an addition.
        offerAsAddition(event);
        continue;
      }
      const storedTripId = stored.tripId as string;
      const itemId = stored.itemId as string;
      if (!tripIds.has(storedTripId)) {
        // The trip is gone: there is nothing to propose against.
        delete state.events[event.uid];
        continue;
      }
      // Where the event belongs now: an account feed's event that moved
      // across a trip boundary is a removal here and an addition there.
      const now = feed.tripId === null ? tripForFeedEvent(feed, event, trips) : null;
      if (feed.tripId === null && (!now || now.id !== storedTripId)) {
        if (frozenTrips.has(storedTripId)) {
          waitingTrips.add(storedTripId);
          continue;
        }
        bucketFor(storedTripId).removed.push({ uid: event.uid, itemId, title: stored.event.summary });
        if (now) {
          if (frozenTrips.has(now.id)) waitingTrips.add(now.id);
          else bucketFor(now.id).added.push(event);
        }
        continue;
      }
      if (frozenTrips.has(storedTripId)) {
        waitingTrips.add(storedTripId);
        continue;
      }
      bucketFor(storedTripId).changed.push({ event, itemId });
    }
    for (const stored of diff.removed) {
      const placed = stored.itemId !== null && stored.tripId !== null && stored.status !== 'inbox';
      if (!placed) {
        // Never on a plan: leaving the feed just leaves the records.
        const wasInbox = stored.status === 'inbox';
        delete state.events[stored.uid];
        if (wasInbox) inboxChanged = true;
        continue;
      }
      const tripId = stored.tripId as string;
      if (!tripIds.has(tripId)) {
        delete state.events[stored.uid];
        continue;
      }
      if (frozenTrips.has(tripId)) {
        waitingTrips.add(tripId);
        continue;
      }
      bucketFor(tripId).removed.push({
        uid: stored.uid,
        itemId: stored.itemId as string,
        title: stored.event.summary,
      });
    }

    let proposalsCreated = 0;
    const written: string[] = [];
    for (const [tripId, bucket] of byTrip) {
      if (bucket.added.length + bucket.changed.length + bucket.removed.length === 0) continue;
      // The feed may have been removed while this refresh was running.
      if (!(await this.kv.get<CalendarFeedRecord>(feedId))) {
        for (const id of written) await this.kv.remove(id);
        return { summary: 'That calendar feed is gone.', proposalsCreated: 0 };
      }
      const proposal: CalendarSyncProposalRecord = {
        id: PROPOSAL_PREFIX + newId('prop'),
        rec: 'calsync-proposal',
        feedId,
        feedLabel: feed.label,
        tripId,
        createdAtISO: this.now().toISOString(),
        added: bucket.added,
        changed: bucket.changed,
        removed: bucket.removed,
        review: buildCalendarSyncChangeReview({
          feedLabel: feed.label,
          added: bucket.added.map((e) => entryFor(e, 'new on the feed')),
          changed: bucket.changed.map((c) => entryFor(c.event, 'changed on the feed')),
          removed: bucket.removed.map((r) => ({
            itemId: r.itemId,
            title: r.title,
            line: r.title + ' — removed from the feed.',
          })),
        }),
      };
      await this.kv.put(proposal);
      written.push(proposal.id);
      proposalsCreated += 1;
    }
    if (!(await this.kv.get<CalendarFeedRecord>(feedId))) {
      for (const id of written) await this.kv.remove(id);
      return { summary: 'That calendar feed is gone.', proposalsCreated: 0 };
    }

    await this.saveState(state);
    const parts: string[] = [];
    if (proposalsCreated > 0) {
      parts.push(
        proposalsCreated === 1
          ? '1 change review is waiting.'
          : proposalsCreated + ' change reviews are waiting.',
      );
    }
    if (waitingTrips.size > 0) {
      const names = [...waitingTrips].map((id) => tripTitle.get(id) ?? 'a trip');
      parts.push('A review is already waiting for ' + names.join(', ') + '.');
    }
    if (inboxChanged) parts.push('The calendar inbox was updated.');
    if (parts.length === 0) parts.push('Up to date: nothing new on the feed.');
    const summary = parts.join(' ');
    await this.kv.put({
      ...feed,
      lastSyncAtISO: this.now().toISOString(),
      lastError: null,
      lastSummary: summary,
    });
    return { summary, proposalsCreated };
  }

  // ----- answering a proposal -----

  // Applies the proposal through the same paths the file import uses:
  // additions through applyCalendarEvents, changes onto the placed
  // item, removals as a drop. Then advances the feed state so the
  // same changes are never offered twice.
  async acceptProposal(
    proposalId: string,
    repo: Repo,
    createdBy: string,
  ): Promise<void> {
    const first = await this.kv.get<CalendarSyncProposalRecord>(proposalId);
    if (!first) return;
    // One answer at a time per feed. The proposal is read again inside
    // the queue, so a second tap on the same proposal finds it consumed.
    return this.withFeed(first.feedId, () => this.applyProposal(proposalId, repo, createdBy));
  }

  private async applyProposal(
    proposalId: string,
    repo: Repo,
    createdBy: string,
  ): Promise<void> {
    const proposal = await this.kv.get<CalendarSyncProposalRecord>(proposalId);
    if (!proposal) return;
    const trip = await repo.getTrip(proposal.tripId);
    if (!trip) {
      await this.kv.remove(proposalId);
      return;
    }
    const state = await this.loadState(proposal.feedId);

    if (proposal.added.length > 0) {
      const result = await applyCalendarEvents(repo, trip, proposal.added, createdBy);
      const placed = [...result.items];
      const claimed = new Set<string>();
      // Days and items are read once for the whole proposal, after the
      // additions landed (they may have made days of their own).
      const days = await repo.listDays(trip.id);
      const dateByDayId = new Map(days.map((d) => [d.id, d.date]));
      let tripItems: Awaited<ReturnType<Repo['listTripItems']>> | null = null;
      const claim = (event: IcsEvent) => {
        const match =
          placed.find(
            (it) =>
              !claimed.has(it.id) &&
              dateByDayId.get(it.dayId) === event.dateIso &&
              it.title === event.summary &&
              it.startMin === event.startMin &&
              it.endMin === event.endMin,
          ) ?? null;
        if (match) claimed.add(match.id);
        return match;
      };
      for (const event of proposal.added) {
        let item = claim(event);
        if (!item) {
          // A skipped duplicate: the event is already on the trip;
          // adopt the existing item so later changes find it.
          const items = (tripItems ??= await repo.listTripItems(trip.id));
          item =
            items.find(
              (it) =>
                !claimed.has(it.id) &&
                it.kind !== 'booking' &&
                it.status !== 'dropped' &&
                dateByDayId.get(it.dayId) === event.dateIso &&
                it.title.trim().toLowerCase() === event.summary.trim().toLowerCase() &&
                it.startMin === event.startMin &&
                it.endMin === event.endMin,
            ) ?? null;
          if (item) claimed.add(item.id);
        }
        state.events[event.uid] = {
          uid: event.uid,
          fingerprint: fingerprintIcsEvent(event),
          event,
          status: 'in-trip',
          itemId: item?.id ?? null,
          tripId: trip.id,
        };
      }
    }

    for (const { event, itemId } of proposal.changed) {
      const item = await repo.getItem(itemId);
      if (!item || item.status === 'dropped') {
        // The placed item is gone (the traveler removed it by hand):
        // the change becomes a fresh addition, like the import's.
        const result = await applyCalendarEvents(repo, trip, [event], createdBy);
        state.events[event.uid] = {
          uid: event.uid,
          fingerprint: fingerprintIcsEvent(event),
          event,
          status: 'in-trip',
          itemId: result.items[0]?.id ?? null,
          tripId: trip.id,
        };
        continue;
      }
      const day = await dayForDate(repo, trip, event.dateIso);
      const timed = event.startMin !== null;
      item.dayId = day.id;
      item.title = event.summary;
      item.notes = icsEventNotes(event);
      item.startMin = event.startMin;
      item.endMin = event.endMin;
      item.durationMin =
        timed && event.endMin !== null && event.startMin !== null && event.endMin > event.startMin
          ? event.endMin - event.startMin
          : null;
      item.kind = timed ? 'anchor' : 'bench';
      await repo.saveItem(item);
      await repo.logEvent(trip.id, item.id, 'moved', 'Updated from the calendar feed');
      state.events[event.uid] = {
        uid: event.uid,
        fingerprint: fingerprintIcsEvent(event),
        event,
        status: 'in-trip',
        itemId: item.id,
        tripId: trip.id,
      };
    }

    for (const removed of proposal.removed) {
      const item = await repo.getItem(removed.itemId);
      if (item && item.status !== 'dropped') {
        item.status = 'dropped';
        await repo.saveItem(item);
        await repo.logEvent(trip.id, item.id, 'dropped', 'Removed from the calendar feed');
      }
      // An event that moved to another trip has already been re-tracked
      // there; only untrack it when it still points at this trip.
      if (!state.events[removed.uid] || state.events[removed.uid].tripId === trip.id || state.events[removed.uid].tripId === null) {
        delete state.events[removed.uid];
      }
    }

    await this.saveState(state);
    await this.kv.remove(proposalId);
  }

  // Dismissing remembers the answer: additions and changes are stored
  // as dismissed at their new fingerprint (not offered again until
  // they change once more), and a dismissed removal untracks the
  // event, leaving its item as the traveler's own.
  async dismissProposal(proposalId: string): Promise<void> {
    const first = await this.kv.get<CalendarSyncProposalRecord>(proposalId);
    if (!first) return;
    return this.withFeed(first.feedId, () => this.dismissNow(proposalId));
  }

  private async dismissNow(proposalId: string): Promise<void> {
    const proposal = await this.kv.get<CalendarSyncProposalRecord>(proposalId);
    if (!proposal) return;
    const state = await this.loadState(proposal.feedId);
    for (const event of proposal.added) {
      state.events[event.uid] = {
        uid: event.uid,
        fingerprint: fingerprintIcsEvent(event),
        event,
        status: 'dismissed',
        itemId: null,
        tripId: null,
      };
    }
    for (const { event } of proposal.changed) {
      const stored = state.events[event.uid];
      if (stored) {
        state.events[event.uid] = {
          ...stored,
          fingerprint: fingerprintIcsEvent(event),
          event,
          status: 'dismissed',
        };
      }
    }
    for (const removed of proposal.removed) {
      const cur = state.events[removed.uid];
      if (!cur || cur.tripId === proposal.tripId || cur.tripId === null) delete state.events[removed.uid];
    }
    await this.saveState(state);
    await this.kv.remove(proposalId);
  }

  // ----- the inbox -----

  async placeInboxEvent(
    feedId: string,
    uid: string,
    tripId: string,
    repo: Repo,
    createdBy: string,
  ): Promise<void> {
    const trip = await repo.getTrip(tripId);
    if (!trip) return;
    return this.withFeed(feedId, async () => {
      if (!(await this.kv.get<CalendarFeedRecord>(feedId))) return;
      const state = await this.loadState(feedId);
      const stored = state.events[uid];
      if (!stored || stored.status !== 'inbox') return;
      const result = await applyCalendarEvents(repo, trip, [stored.event], createdBy);
      state.events[uid] = {
        ...stored,
        status: 'in-trip',
        itemId: result.items[0]?.id ?? stored.itemId,
        tripId: trip.id,
      };
      await this.saveState(state);
    });
  }

  async ignoreInboxEvent(feedId: string, uid: string): Promise<void> {
    return this.withFeed(feedId, async () => {
      if (!(await this.kv.get<CalendarFeedRecord>(feedId))) return;
      const state = await this.loadState(feedId);
      const stored = state.events[uid];
      if (!stored || stored.status !== 'inbox') return;
      state.events[uid] = { ...stored, status: 'dismissed' };
      await this.saveState(state);
    });
  }
}
