// Typed repository over the store interface. All reads and writes of trips,
// days, items, branches, checks, share links, and events go through here.

import { getErrorLog } from './error-log';
import { rebaseAnchoredChecks, recurrenceOccurrences } from '../core/checks';
import { domesticPackingLabels, isDomesticTrip } from '../core/home';
import { COLLECTIONS, type Store } from './store';
import type { VaultService } from './vault';
import { guideNoteFromRecord, sortGuideNotes } from '../core/guide';
import { addOpenversePhoto, searchOpenversePhotos, type PhotoCandidate } from './openverse-photos';
import { addCommonsPhotos, pendingCommonsPhotos, type CommonsRunResult, type FetchLike } from './commons-photos';
import type { ReceivedTrail } from '../core/trail-exchange';
import {
  attachPhoto,
  attachPhotoToSuggestedItem,
  listPhotosForDay,
  listPhotosForItem,
  listPhotosForTrip,
  movePhoto,
  removePhoto,
  suggestItemsForPhotoMatch,
  type PhotoMeta,
  type PhotoRecord,
} from './photos';
import type {
  PhotoMatchConfirmation,
  PhotoMatchSuggestion,
} from '../core/photo-match';
import { UndoHistory } from './undo-history';
import { CalendarSyncService, calendarSyncKvFromStore } from './calendar-sync';
import type { PlaceEnrichment } from '../core/place-enrichment';
import { OfflinePackService, offlinePackKvFromStore } from './offline-packs';
import { fetchFeedText, type FeedFetcher } from './calendar-feed-fetch';
import { recordEditUndo } from './apply-edit-undo';
import { editChange } from '../core/edit-undo';
import type { UnifiedUndoEntry } from '../core/undo';
import { listFieldConfirmations, recordFieldConfirmation } from './field-confirmations';
import type { FieldConfirmation } from '../core/field-confirmations';
import type { NeedsCheckFieldKind } from '../core/needs-check';
import type {
  Branch,
  Check,
  Companion,
  CostSplit,
  Annotation,
  Day,
  DayRecapRecord,
  EmergencyContact,
  GuideNote,
  Expense,
  Item,
  ItemEvent,
  PackingItem,
  ShareLink,
  Trip,
  Vote,
  VoteSubjectKind,
} from '../core/types';
import { newId } from '../core/types';
import {
  buildDefaultPackingItems,
  DEFAULT_PACKING_LABELS,
  buildPackingItemsFromLabels,
  sortPackingItems,
  templateLabelsFromItems,
} from '../core/packing';
import {
  emergencyContactFromRecord,
  sortEmergencyContacts,
} from '../core/emergency-contacts';
import {
  EMPTY_FX_SETTINGS,
  fxSettingsFromRecord,
  fxSettingsToRecord,
  FX_SETTINGS_ID,
  type FxSettings,
  type FxSettingsRecord,
} from '../core/fx';
import {
  ECB_CACHE_ID,
  ecbTableFromRecord,
  type EcbRateCacheRecord,
} from '../core/ecb';

export class Repo {
  private store: Store;

  constructor(store: Store) {
    this.store = store;
  }

  // ---------- Unified undo history and field confirmations ----------
  // Both live in their own collections and their own services
  // (services/undo-history.ts, services/field-confirmations.ts); the
  // repo is the seam the app shell already holds.

  /** The raw store, for whole device operations (backup and restore) only. */
  rawStore(): Store {
    return this.store;
  }

  undoHistory(): UndoHistory {
    return new UndoHistory(this.store);
  }

  // Calendar sync (services/calendar-sync.ts): its records live in the
  // store's 'settings' collection through the module's own KV seam, so
  // they stay device local and never ride account sync, like the field
  // confirmations above ride theirs.
  calendarSync(fetcher?: FeedFetcher): CalendarSyncService {
    return new CalendarSyncService({
      kv: calendarSyncKvFromStore(this.store),
      fetcher: fetcher ?? fetchFeedText,
      onError: (error, context) => {
        try {
          getErrorLog().record('error', error, context);
        } catch {
          // Logging must never break a refresh.
        }
      },
    });
  }

  // Offline packs (services/offline-packs.ts): the pack records live
  // in the store's 'settings' collection through the module's own KV
  // seam, device local like the calendar feeds.
  offlinePacks(): OfflinePackService {
    return new OfflinePackService(offlinePackKvFromStore(this.store));
  }

  // Departure readiness manual ticks: one device local settings
  // record per trip holding the ids the traveler ticked by hand.
  // The checklist itself is derived fresh from the trip's data on
  // every read (core/departure-readiness.ts); only the hand ticks
  // are stored, so a data entry can never be ticked into done.
  async readinessManualDone(tripId: string): Promise<Set<string>> {
    const record = await this.store.get<{ id: string; doneIds?: string[] }>(
      'settings',
      'readiness-manual-' + tripId,
    );
    return new Set(record?.doneIds ?? []);
  }

  async setReadinessManualDone(
    tripId: string,
    entryId: string,
    done: boolean,
  ): Promise<void> {
    const current = await this.readinessManualDone(tripId);
    if (done) current.add(entryId);
    else current.delete(entryId);
    await this.store.put('settings', {
      id: 'readiness-manual-' + tripId,
      tripId,
      doneIds: [...current],
    });
  }

  async recordFieldConfirmation(input: {
    tripId: string;
    itemId: string;
    field: NeedsCheckFieldKind;
    confirmedBy: string;
    confirmedAtISO?: string;
  }): Promise<FieldConfirmation> {
    return recordFieldConfirmation(this.store, input);
  }

  async listFieldConfirmations(tripId: string, itemId?: string): Promise<FieldConfirmation[]> {
    return listFieldConfirmations(this.store, tripId, itemId);
  }

  // ---------- Undoable writes ----------
  // The hand edit surfaces' writes: each snapshots the record as it
  // stood, writes the new state, and records an 'edit' entry in the
  // trip's unified undo history (services/apply-edit-undo.ts), so
  // one stack undoes trips, days, items, and checks beside the
  // reflow and disruption entries. A write whose record is state
  // identical to the stored one records nothing. The plain writes
  // above stay for the engine paths (reflow, disruption, sync, and
  // the undo appliers themselves), which carry their own undo
  // records or must never record.

  async getItem(id: string): Promise<Item | null> {
    return this.store.get<Item>('items', id);
  }

  async saveTripUndoable(trip: Trip, label: string): Promise<UnifiedUndoEntry | null> {
    const before = await this.getTrip(trip.id);
    await this.saveTrip(trip);
    return recordEditUndo(this.undoHistory(), {
      tripId: trip.id,
      dayId: '',
      label,
      changes: [
        editChange(
          'trips',
          before as unknown as Record<string, unknown> & { id: string } | null,
          trip as unknown as Record<string, unknown> & { id: string },
        ),
      ],
    });
  }

  async saveDayUndoable(day: Day, label: string): Promise<UnifiedUndoEntry | null> {
    const before = await this.store.get<Day>('days', day.id);
    await this.saveDay(day);
    return recordEditUndo(this.undoHistory(), {
      tripId: day.tripId,
      dayId: day.id,
      label,
      changes: [
        editChange(
          'days',
          before as unknown as Record<string, unknown> & { id: string } | null,
          day as unknown as Record<string, unknown> & { id: string },
        ),
      ],
    });
  }

  async removeDayUndoable(day: Day, label: string): Promise<UnifiedUndoEntry | null> {
    const before = await this.store.get<Day>('days', day.id);
    if (!before) return null;
    const checksBefore = await this.checksOfDay(before);
    await this.removeDay(day.id);
    return recordEditUndo(this.undoHistory(), {
      tripId: day.tripId,
      dayId: day.id,
      label,
      changes: [
        editChange('days', before as unknown as Record<string, unknown> & { id: string }, null),
        ...checksBefore.map((c) =>
          editChange('checks', c as unknown as Record<string, unknown> & { id: string }, { ...c, dayId: null } as unknown as Record<string, unknown> & { id: string }),
        ),
      ],
    });
  }

  async saveItemUndoable(item: Item, label: string): Promise<UnifiedUndoEntry | null> {
    const before = await this.getItem(item.id);
    await this.saveItem(item);
    return recordEditUndo(this.undoHistory(), {
      tripId: item.tripId,
      dayId: item.dayId,
      label,
      changes: [
        editChange(
          'items',
          before as unknown as Record<string, unknown> & { id: string } | null,
          item as unknown as Record<string, unknown> & { id: string },
        ),
      ],
    });
  }

  async saveCheckUndoable(check: Check, label: string): Promise<UnifiedUndoEntry | null> {
    const before = await this.store.get<Check>('checks', check.id);
    await this.saveCheck(check);
    return recordEditUndo(this.undoHistory(), {
      tripId: check.tripId,
      dayId: check.dayId ?? '',
      label,
      changes: [
        editChange(
          'checks',
          before as unknown as Record<string, unknown> & { id: string } | null,
          check as unknown as Record<string, unknown> & { id: string },
        ),
      ],
    });
  }

  async saveTrip(trip: Trip): Promise<void> {
    const before = await this.store.get<Trip>('trips', trip.id);
    await this.store.put('trips', trip);
    // Moving the trip's dates moves every open check anchored to them (S-375).
    if (before && (before.startDate !== trip.startDate || before.endDate !== trip.endDate)) {
      const checks = await this.store.allByTrip<Check>('checks', trip.id);
      for (const moved of rebaseAnchoredChecks(checks, trip)) await this.store.put('checks', moved);
    }
  }

  /** Removes a trip and everything that belongs to it on this device: its
   *  days, plans, branches, checks, photos (and their cached files), vault
   *  documents and every other trip scoped record. Settings are not trip
   *  scoped and stay, except this trip's fog of war track and opt in
   *  records, which are removed with it below. This is local only; a
   *  synced copy is not touched. */
  async deleteTrip(vault: VaultService, tripId: string): Promise<void> {
    // This trip's day ids, read before anything is removed: the fog
    // cell records in settings are keyed by day id, and the cleanup
    // at the end of this method needs the ids after the days are gone.
    const tripDayIds = new Set(
      (await this.store.allByTrip<{ id: string }>('days', tripId)).map((d) => d.id),
    );
    for (const photo of await listPhotosForTrip(this.store, tripId)) {
      try {
        await removePhoto(this.store, vault, photo.id);
      } catch {
        /* the record is removed below either way */
      }
    }
    try {
      for (const doc of await vault.list({ tripId })) await vault.delete(doc.id);
    } catch {
      /* a vault that cannot list leaves its blobs; the trip still goes */
    }
    for (const collection of COLLECTIONS) {
      if (collection === 'trips' || collection === 'settings') continue;
      for (const row of await this.store.allByTrip<{ id: string }>(collection, tripId)) {
        await this.store.remove(collection, row.id);
      }
    }
    // Clean up fog-of-war track and opt-in records for this trip.
    // These live in the settings collection, which the loop above
    // skips (settings holds device-wide records too). Track records
    // carry tripId, so only this trip's are removed. The fog upgrade
    // adds two more: the background recording state record (carries
    // tripId) and the per day fog cell records (keyed by day id, so
    // this trip's day ids decide). The device wide kept coverage
    // record (fog-kept) is not this trip's detail and stays: it is
    // written only when the traveler chose to keep the outline at
    // deletion time, and it carries no dates or points.
    const allSettings = await this.store.all<{ id: string; tripId?: string }>('settings');
    for (const record of allSettings) {
      if (
        (record.tripId === tripId &&
          (record.id.startsWith('day-track:') ||
            record.id.startsWith('track-recording:') ||
            record.id.startsWith('recording-background:'))) ||
        (record.id.startsWith('fog-cells:') &&
          tripDayIds.has(record.id.slice('fog-cells:'.length)))
      ) {
        await this.store.remove('settings', record.id);
      }
    }
    await this.store.remove('trips', tripId);
  }

  async getTrip(id: string): Promise<Trip | null> {
    return this.store.get<Trip>('trips', id);
  }

  async listTrips(): Promise<Trip[]> {
    const trips = await this.store.all<Trip>('trips');
    return trips.sort((a, b) => a.startDate.localeCompare(b.startDate));
  }

  async saveDay(day: Day): Promise<void> {
    await this.store.put('days', day);
  }

  /** The checks tied to a day: they would otherwise dangle and keep driving the Today split. */
  private async checksOfDay(day: Day): Promise<Check[]> {
    const checks = await this.store.allByTrip<Check>('checks', day.tripId);
    return checks.filter((c) => c.dayId === day.id);
  }

  async removeDay(id: string): Promise<void> {
    const day = await this.store.get<Day>('days', id);
    if (day) {
      // Unlink, never delete: the check and its deadline survive as a trip level to do.
      for (const check of await this.checksOfDay(day)) await this.store.put('checks', { ...check, dayId: null });
    }
    await this.store.remove('days', id);
  }

  async listDays(tripId: string): Promise<Day[]> {
    const days = await this.store.allByTrip<Day>('days', tripId);
    return days.sort((a, b) => a.date.localeCompare(b.date));
  }

  async saveItem(item: Item): Promise<void> {
    await this.store.put('items', item);
  }

  async removeItem(id: string): Promise<void> {
    await this.store.remove('items', id);
  }

  async listItems(dayId: string): Promise<Item[]> {
    const items = (await this.store.all<Item>('items')).filter((i) => i.dayId === dayId);
    return items.sort(
      (a, b) =>
        a.sortOrder - b.sortOrder ||
        (a.startMin ?? 9999) - (b.startMin ?? 9999) ||
        a.title.localeCompare(b.title),
    );
  }

  async listTripItems(tripId: string): Promise<Item[]> {
    return this.store.allByTrip<Item>('items', tripId);
  }

  async saveBranch(branch: Branch): Promise<void> {
    await this.store.put('branches', branch);
  }

  async listBranches(dayId: string): Promise<Branch[]> {
    return (await this.store.all<Branch>('branches')).filter((b) => b.dayId === dayId);
  }

  /** Every branch on one trip in a single store read, for callers
   * that need branches grouped across many days at once (the startup
   * span sync's removal pass) rather than one day at a time. */
  async listTripBranches(tripId: string): Promise<Branch[]> {
    return this.store.allByTrip<Branch>('branches', tripId);
  }

  async removeBranch(id: string): Promise<void> {
    await this.store.remove('branches', id);
  }

  async saveCheck(check: Check): Promise<void> {
    await this.store.put('checks', check);
    // A repeating check makes its other dates as real checks, once: an existing occurrence is kept as it is.
    if (check.recurrence && !check.recurrenceOf) {
      const trip = await this.store.get<Trip>('trips', check.tripId);
      if (trip) {
        for (const occurrence of recurrenceOccurrences(check, trip)) {
          if (!(await this.store.get<Check>('checks', occurrence.id))) await this.store.put('checks', occurrence);
        }
      }
    }
  }

  async removeCheck(id: string): Promise<void> {
    await this.store.remove('checks', id);
  }

  // Just in time card dismissals, per trip. A dismissed card's dedupeKey
  // is stored once and never resurfaces (see core/jit.ts).
  async listJitDismissed(tripId: string): Promise<string[]> {
    const record = await this.store.get<{ id: string; keys: string[] }>(
      'settings',
      'jit-dismissed:' + tripId,
    );
    return record && Array.isArray(record.keys) ? [...record.keys] : [];
  }

  async dismissJitCard(tripId: string, dedupeKey: string): Promise<void> {
    const keys = await this.listJitDismissed(tripId);
    if (keys.includes(dedupeKey)) return;
    await this.store.put('settings', {
      id: 'jit-dismissed:' + tripId,
      tripId,
      keys: [...keys, dedupeKey],
    });
  }

  // The chores notice dismissal, per trip, in the jit-dismissed style
  // above: a traveler who keeps to-dos in their days dismisses the
  // move-to-Checklist offer once and it stays dismissed for that trip.
  async isChoresNoticeDismissed(tripId: string): Promise<boolean> {
    const record = await this.store.get<{ id: string }>(
      'settings',
      'chores-notice-dismissed:' + tripId,
    );
    return record !== null && record !== undefined;
  }

  async dismissChoresNotice(tripId: string): Promise<void> {
    await this.store.put('settings', {
      id: 'chores-notice-dismissed:' + tripId,
      tripId,
    });
  }

  // Alert dedupeKeys already sent, per trip. Mirrors the jit-dismissed
  // record above exactly: a sent alert's dedupeKey is stored once and
  // never sent again (see core/alerts.ts, services/alert-dispatch.ts).
  async listAlertSent(tripId: string): Promise<string[]> {
    const record = await this.store.get<{ id: string; keys: string[] }>(
      'settings',
      'alert-sent:' + tripId,
    );
    return record && Array.isArray(record.keys) ? [...record.keys] : [];
  }

  async markAlertSent(tripId: string, dedupeKey: string): Promise<void> {
    const keys = await this.listAlertSent(tripId);
    if (keys.includes(dedupeKey)) return;
    await this.store.put('settings', {
      id: 'alert-sent:' + tripId,
      tripId,
      keys: [...keys, dedupeKey],
    });
  }

  async listChecks(tripId: string): Promise<Check[]> {
    const checks = await this.store.allByTrip<Check>('checks', tripId);
    return checks.sort((a, b) => a.deadline.localeCompare(b.deadline));
  }

  async saveShareLink(link: ShareLink): Promise<void> {
    await this.store.put('shareLinks', link);
  }

  async listShareLinks(tripId: string): Promise<ShareLink[]> {
    return this.store.allByTrip<ShareLink>('shareLinks', tripId);
  }

  async findShareLink(token: string): Promise<ShareLink | null> {
    const links = await this.store.all<ShareLink>('shareLinks');
    return links.find((s) => s.token === token && !s.revoked) ?? null;
  }

  async logEvent(
    tripId: string,
    itemId: string,
    type: ItemEvent['type'],
    detail: string,
  ): Promise<void> {
    const event: ItemEvent = {
      id: newId('evt'),
      tripId,
      itemId,
      type,
      atISO: new Date().toISOString(),
      detail,
    };
    await this.store.put('events', event);
  }

  async listEvents(tripId: string): Promise<ItemEvent[]> {
    const events = await this.store.allByTrip<ItemEvent>('events', tripId);
    return events.sort((a, b) => a.atISO.localeCompare(b.atISO));
  }

  // ---------- Group trips: companions, votes, cost splits ----------
  // All three collections are local records (see core/types.ts). Listing
  // orders are deterministic across stores: companions by name, votes by
  // cast time, splits by item, so split remainders and tallies do not
  // depend on the backing engine's row order.

  async saveCompanion(companion: Companion): Promise<void> {
    await this.store.put('companions', companion);
  }

  async listCompanions(tripId: string): Promise<Companion[]> {
    const companions = await this.store.allByTrip<Companion>('companions', tripId);
    return companions.sort(
      (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
    );
  }

  // Removing a companion also removes their votes on this trip and takes
  // them out of every cost split, so tallies and per person totals never
  // name someone who is no longer on the trip. A split left with nobody
  // in it is deleted.
  async removeCompanion(tripId: string, companionId: string): Promise<void> {
    // Dependents first, the companion row last (slice 06, Edge 11): the
    // cascade is a series of independent store calls with no transaction
    // spanning them, so an interruption mid cascade must leave at worst
    // a companion missing some votes, never talliable orphaned votes
    // whose companion is already gone.
    const votes = (await this.store.all<Vote>('votes')).filter(
      (v) => v.tripId === tripId && v.companionId === companionId,
    );
    for (const vote of votes) await this.store.remove('votes', vote.id);
    const splits = (await this.store.all<CostSplit>('costSplits')).filter(
      (sp) => sp.tripId === tripId && sp.companionIds.includes(companionId),
    );
    for (const split of splits) {
      const remaining = split.companionIds.filter((id) => id !== companionId);
      if (remaining.length === 0) {
        await this.store.remove('costSplits', split.id);
      } else {
        await this.store.put('costSplits', {
          ...split,
          companionIds: remaining,
          settledCompanionIds: (split.settledCompanionIds ?? []).filter(
            (id) => id !== companionId,
          ),
        });
      }
    }
    await this.store.remove('companions', companionId);
  }

  async saveVote(vote: Vote): Promise<void> {
    await this.store.put('votes', vote);
  }

  // Cast a vote: any earlier vote by the same companion on the same
  // subject is removed first, so each companion holds at most one stored
  // vote per subject and re-voting simply replaces it.
  async castVote(vote: Vote): Promise<void> {
    const existing = (await this.store.all<Vote>('votes')).filter(
      (v) =>
        v.tripId === vote.tripId &&
        v.subjectKind === vote.subjectKind &&
        v.subjectId === vote.subjectId &&
        v.companionId === vote.companionId,
    );
    for (const old of existing) await this.store.remove('votes', old.id);
    await this.store.put('votes', vote);
  }

  async clearVote(
    tripId: string,
    subjectKind: VoteSubjectKind,
    subjectId: string,
    companionId: string,
  ): Promise<void> {
    const existing = (await this.store.all<Vote>('votes')).filter(
      (v) =>
        v.tripId === tripId &&
        v.subjectKind === subjectKind &&
        v.subjectId === subjectId &&
        v.companionId === companionId,
    );
    for (const old of existing) await this.store.remove('votes', old.id);
  }

  async listVotes(tripId: string): Promise<Vote[]> {
    const votes = await this.store.allByTrip<Vote>('votes', tripId);
    return votes.sort((a, b) => a.atISO.localeCompare(b.atISO) || a.id.localeCompare(b.id));
  }

  async saveCostSplit(split: CostSplit): Promise<void> {
    await this.store.put('costSplits', split);
  }

  async listCostSplits(tripId: string): Promise<CostSplit[]> {
    const splits = await this.store.allByTrip<CostSplit>('costSplits', tripId);
    return splits.sort((a, b) => a.itemId.localeCompare(b.itemId) || a.id.localeCompare(b.id));
  }

  async removeCostSplit(id: string): Promise<void> {
    await this.store.remove('costSplits', id);
  }

  // ---------- Annotations (handwriting, stickers, stamps, tape) ----------
  // Sync with the trip; never part of a share view (the sanitizer reads trip, days and items only).
  async saveAnnotation(mark: Annotation): Promise<void> {
    await this.store.put('annotations', mark);
  }

  async listAnnotations(tripId: string): Promise<Annotation[]> {
    const rows = await this.store.allByTrip<Annotation>('annotations', tripId);
    return rows.sort((a, b) => a.createdAtISO.localeCompare(b.createdAtISO) || a.id.localeCompare(b.id));
  }

  async removeAnnotation(id: string): Promise<void> {
    await this.store.remove('annotations', id);
  }

  // ---------- Emergency contacts ----------
  // Local only records (see core/types.ts): the collection is absent
  // from SYNC_ORDER, so a contact never leaves this device except
  // inside an edition the traveler builds and shares on purpose.
  // Reads pass through the core shape check: a stored record that is
  // not well formed is dropped here rather than handed to an edition.

  async saveEmergencyContact(contact: EmergencyContact): Promise<void> {
    await this.store.put('emergencyContacts', contact);
  }

  async listEmergencyContacts(tripId: string): Promise<EmergencyContact[]> {
    const stored = await this.store.allByTrip<EmergencyContact>('emergencyContacts', tripId);
    const contacts: EmergencyContact[] = [];
    for (const record of stored) {
      const contact = emergencyContactFromRecord(record);
      if (contact && contact.tripId === tripId) contacts.push(contact);
    }
    return sortEmergencyContacts(contacts);
  }

  async removeEmergencyContact(id: string): Promise<void> {
    await this.store.remove('emergencyContacts', id);
  }

  // ---------- Packing checklist ----------
  // The trip level packing list lives in its own collection and never
  // writes into 'checks': packing is separate from To-dos by design
  // (see core/packing.ts). Listing order is the core display order.

  // The traveler's personal packing template: the labels of the list
  // they last edited, kept as one device local settings record (the
  // jit-dismissed pattern; settings never syncs). Null until the
  // traveler edits any trip's list; an edited down to nothing list is
  // a real template (an empty label list), not the absence of one.
  async getPackingTemplate(): Promise<string[] | null> {
    const record = await this.store.get<{ id: string; labels: string[] }>(
      'settings',
      'packing-template',
    );
    return record && Array.isArray(record.labels) ? [...record.labels] : null;
  }

  async savePackingTemplate(labels: readonly string[]): Promise<void> {
    await this.store.put('settings', { id: 'packing-template', labels: [...labels] });
  }

  // The traveler's offline currency conversion rates (core/fx.ts):
  // typed in by hand, never fetched. Kept as one device local
  // settings record, the packing template pattern above: settings
  // never syncs, and share and edition builders read trips and items,
  // never settings, so a converted amount can only ever appear as
  // display in the Money view.
  async getFxSettings(): Promise<FxSettings> {
    const record = await this.store.get<FxSettingsRecord>('settings', FX_SETTINGS_ID);
    return record ? fxSettingsFromRecord(record) : { ...EMPTY_FX_SETTINGS, rates: {} };
  }

  async saveFxSettings(settings: FxSettings): Promise<void> {
    await this.store.put('settings', fxSettingsToRecord(settings));
  }

  // Place enrichment cache (core/place-enrichment.ts): one device
  // local settings record per catalog place, the packing template
  // pattern. Settings never sync, and the record is reference data
  // fetched lazily from OpenStreetMap and Wikidata, so it belongs
  // on this device only: another device fetches its own copy.
  async getPlaceEnrichment(candidateId: string): Promise<PlaceEnrichment | null> {
    const record = await this.store.get<PlaceEnrichment & { id: string }>(
      'settings',
      'place-enrichment:' + candidateId,
    );
    return record && record.candidateId === candidateId ? record : null;
  }

  async savePlaceEnrichment(record: PlaceEnrichment): Promise<void> {
    const stored: PlaceEnrichment & { id: string } = {
      ...record,
      id: 'place-enrichment:' + record.candidateId,
    };
    await this.store.put('settings', stored);
  }

  // ---------- Shared expenses (money completion) ----------
  // The expense ledger is a local only collection like cost splits
  // (see core/types.ts). Listing order is deterministic: date, then
  // creation time, then id, so balances and exports never depend on
  // the backing engine's row order.

  async saveExpense(expense: Expense): Promise<void> {
    await this.store.put('expenses', expense);
  }

  async listExpenses(tripId: string): Promise<Expense[]> {
    const expenses = await this.store.allByTrip<Expense>('expenses', tripId);
    return expenses.sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.createdAtISO.localeCompare(b.createdAtISO) ||
        a.id.localeCompare(b.id),
    );
  }

  async removeExpense(id: string): Promise<void> {
    await this.store.remove('expenses', id);
  }

  // The cached ECB rate table (core/ecb.ts, services/ecb-rates.ts):
  // one device local settings record, the fx settings pattern above.
  // Settings never sync, so the cache never leaves the device.
  async getEcbRateCache(): Promise<EcbRateCacheRecord | null> {
    const record = await this.store.get<EcbRateCacheRecord>('settings', ECB_CACHE_ID);
    return record ? ecbTableFromRecord(record) : null;
  }

  async saveEcbRateCache(record: EcbRateCacheRecord): Promise<void> {
    await this.store.put('settings', record);
  }

  // Every edit to a trip's list (add, remove, rename) redefines the
  // template from that trip's list as it now stands. A pure check off
  // rewrites the same labels, so toggling never changes the template's
  // contents, only edits do in effect.
  private async syncPackingTemplate(tripId: string): Promise<void> {
    const items = await this.listPackingItems(tripId);
    await this.savePackingTemplate(templateLabelsFromItems(items));
  }

  // Guide notes (core/guide.ts): local only, trip scoped.
  async saveGuideNote(note: GuideNote): Promise<void> {
    await this.store.put('guideNotes', note);
  }

  async listGuideNotes(tripId: string): Promise<GuideNote[]> {
    const stored = await this.store.allByTrip<GuideNote>('guideNotes', tripId);
    const notes: GuideNote[] = [];
    for (const record of stored) {
      const note = guideNoteFromRecord(record);
      if (note) notes.push(note);
    }
    return sortGuideNotes(notes);
  }

  async removeGuideNote(id: string): Promise<void> {
    await this.store.remove('guideNotes', id);
  }

  async savePackingItem(item: PackingItem): Promise<void> {
    await this.store.put('packingItems', item);
    await this.syncPackingTemplate(item.tripId);
  }

  async listPackingItems(tripId: string): Promise<PackingItem[]> {
    const items = await this.store.allByTrip<PackingItem>('packingItems', tripId);
    return sortPackingItems(items);
  }

  async removePackingItem(id: string): Promise<void> {
    const item = await this.store.get<PackingItem>('packingItems', id);
    await this.store.remove('packingItems', id);
    if (item) await this.syncPackingTemplate(item.tripId);
  }

  // Open the packing list for a trip: the first open seeds it, and
  // only the first. The seed is the traveler's personal template when
  // one exists (their last edited list, all unpacked), else the
  // standard light list. A device local settings marker records that
  // seeding happened, so a traveler who removes every seeded item is
  // not greeted by the whole list again on the next open: removed
  // means removed.
  async ensurePackingList(tripId: string, createdBy: string): Promise<PackingItem[]> {
    const existing = await this.listPackingItems(tripId);
    const markerId = 'packing-seeded:' + tripId;
    const marker = await this.store.get<{ id: string }>('settings', markerId);
    if (marker) return existing;
    await this.store.put('settings', { id: markerId, tripId });
    if (existing.length > 0) return existing;
    const template = await this.getPackingTemplate();
    const trip = await this.getTrip(tripId);
    const atHome = trip !== null && isDomesticTrip(trip);
    const seeded =
      template !== null
        ? buildPackingItemsFromLabels(tripId, atHome ? domesticPackingLabels(template) : template, createdBy)
        : atHome
          ? buildPackingItemsFromLabels(tripId, domesticPackingLabels(DEFAULT_PACKING_LABELS), createdBy)
          : buildDefaultPackingItems(tripId, createdBy);
    for (const item of seeded) await this.store.put('packingItems', item);
    return sortPackingItems(seeded);
  }

  // ---------- Photos on items ----------
  // The bytes live in the vault's blob store; the records live in the
  // store's 'photos' collection (see services/photos.ts). The vault is
  // passed per call because the repo does not own it; the app shell
  // holds the one vault service and hands it in.

  async attachPhoto(
    vault: VaultService,
    itemId: string,
    blob: Blob,
    meta: PhotoMeta = {},
  ): Promise<PhotoRecord> {
    return attachPhoto(this.store, vault, itemId, blob, meta);
  }

  async pendingCommonsPhotos(tripId: string, items: readonly Item[]): Promise<{ item: Item; title: string }[]> {
    return pendingCommonsPhotos(this.store, tripId, items);
  }

  async addCommonsPhotos(
    tripId: string,
    items: readonly Item[],
    fetchFn: FetchLike,
    opts: { limit?: number; onProgress?: (done: number, total: number) => void } = {},
  ): Promise<CommonsRunResult> {
    return addCommonsPhotos({ store: this.store, fetchFn }, tripId, items, opts);
  }

  async findOpenPhotos(query: string, fetchFn: FetchLike): Promise<PhotoCandidate[] | 'network'> {
    return searchOpenversePhotos(query, fetchFn);
  }

  async addOpenPhoto(item: Item, candidate: PhotoCandidate, fetchFn: FetchLike) {
    return addOpenversePhoto({ store: this.store, fetchFn }, item, candidate);
  }

  async listPhotosForItem(itemId: string): Promise<PhotoRecord[]> {
    return listPhotosForItem(this.store, itemId);
  }

  async listPhotosForTrip(tripId: string): Promise<PhotoRecord[]> {
    return listPhotosForTrip(this.store, tripId);
  }

  async listPhotosForDay(dayId: string): Promise<PhotoRecord[]> {
    return listPhotosForDay(this.store, dayId);
  }

  // ---------- Evening recap records ----------
  // One DayRecapRecord per day (the traveler's journal line and recap
  // photo pick), in its own 'recaps' collection. Saving is an upsert by
  // trip and day: a record handed in for a day that already has one
  // replaces it under the existing record's id, so a day never grows
  // two recaps. The trip is part of the match (slice 15, claim 10):
  // two trips can hold a day with the same id, through duplicated or
  // imported data, and one trip's recap read or save must never
  // return or overwrite the other's record.

  async getRecap(tripId: string, dayId: string): Promise<DayRecapRecord | null> {
    const all = await this.store.allByTrip<DayRecapRecord>('recaps', tripId);
    return all.find((r) => r.dayId === dayId) ?? null;
  }

  async saveRecap(record: DayRecapRecord): Promise<DayRecapRecord> {
    const existing = await this.getRecap(record.tripId, record.dayId);
    const stored: DayRecapRecord = existing ? { ...record, id: existing.id } : { ...record };
    await this.store.put('recaps', stored);
    return { ...stored };
  }

  async listRecaps(tripId: string): Promise<DayRecapRecord[]> {
    const all = await this.store.allByTrip<DayRecapRecord>('recaps', tripId);
    return all.sort((a, b) => a.dayId.localeCompare(b.dayId) || a.id.localeCompare(b.id));
  }

  // Set (or clear, with '') the journal line on a day's recap record,
  // creating the record when the day has none yet. The photo pick is
  // preserved, and vice versa in setRecapPhoto below.
  async setRecapJournalLine(
    tripId: string,
    dayId: string,
    journalLine: string,
    createdBy: string,
    nowISO: string,
  ): Promise<DayRecapRecord> {
    const existing = await this.getRecap(tripId, dayId);
    return this.saveRecap({
      id: existing?.id ?? newId('recap'),
      tripId,
      dayId,
      journalLine,
      photoId: existing?.photoId ?? null,
      createdBy: existing?.createdBy ?? createdBy,
      createdAtISO: existing?.createdAtISO ?? nowISO,
      updatedAtISO: nowISO,
    });
  }

  async setRecapPhoto(
    tripId: string,
    dayId: string,
    photoId: string | null,
    createdBy: string,
    nowISO: string,
  ): Promise<DayRecapRecord> {
    const existing = await this.getRecap(tripId, dayId);
    return this.saveRecap({
      id: existing?.id ?? newId('recap'),
      tripId,
      dayId,
      journalLine: existing?.journalLine ?? '',
      photoId,
      createdBy: existing?.createdBy ?? createdBy,
      createdAtISO: existing?.createdAtISO ?? nowISO,
      updatedAtISO: nowISO,
    });
  }

  async removePhoto(vault: VaultService, photoId: string): Promise<void> {
    return removePhoto(this.store, vault, photoId);
  }

  async suggestItemsForPhotoMatch(
    tripId: string,
    meta: PhotoMeta,
  ): Promise<PhotoMatchSuggestion[]> {
    return suggestItemsForPhotoMatch(this.store, tripId, meta);
  }

  async attachPhotoToSuggestedItem(
    vault: VaultService,
    tripId: string,
    blob: Blob,
    meta: PhotoMeta = {},
    confirmation?: PhotoMatchConfirmation | null,
  ): Promise<PhotoRecord> {
    return attachPhotoToSuggestedItem(this.store, vault, tripId, blob, meta, confirmation);
  }

  async movePhoto(
    vault: VaultService,
    photoId: string,
    targetItemId: string,
    options: { confirmed?: boolean } = {},
  ): Promise<PhotoRecord> {
    return movePhoto(this.store, vault, photoId, targetItemId, options);
  }
  // Ghost Trails (core/trail-exchange.ts). Notes the traveler writes for their own route, and the
  // routes friends shared with them, are device local settings records: never synced, never read by
  // share or edition builders, and a received route never writes into a trip.
  async getTrailNotes(tripId: string): Promise<Record<string, string>> {
    const record = await this.store.get<{ id: string; notes: Record<string, string> }>('settings', 'trail-notes-' + tripId);
    return record && typeof record.notes === 'object' && record.notes ? { ...record.notes } : {};
  }

  async saveTrailNotes(tripId: string, notes: Record<string, string>): Promise<void> {
    await this.store.put('settings', { id: 'trail-notes-' + tripId, notes });
  }

  async listReceivedTrails(): Promise<{ id: string; trail: ReceivedTrail }[]> {
    const all = await this.store.all<{ id: string; trail?: ReceivedTrail }>('settings');
    return all
      .filter((r) => r.id.startsWith('ghost-trail-') && r.trail)
      .map((r) => ({ id: r.id, trail: r.trail as ReceivedTrail }));
  }

  async saveReceivedTrail(id: string, trail: ReceivedTrail): Promise<void> {
    await this.store.put('settings', { id: 'ghost-trail-' + id, trail });
  }

  async removeReceivedTrail(id: string): Promise<void> {
    await this.store.remove('settings', id.startsWith('ghost-trail-') ? id : 'ghost-trail-' + id);
  }
}
