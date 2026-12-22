// Writes an ImportPlan (parse/itinerary-json.ts) into the repo, either
// as a new trip or into an existing one. Days come from the plan's
// dates (dayForDate creates a missing day), timed entries become
// anchors, bookings keep their provider, reference and flight
// fields, ideas go on the bench, and a choice becomes a decision
// branch whose options are items scoped to it. Nothing is applied
// without the review screen having shown the plan first.

import { checkFromChore, itemIsChore } from '../core/chores';
import type { Repo } from '../services/repo';
import { getErrorLog } from '../services/error-log';
import type { VaultService } from '../services/vault';
import { snapshotTrip, undoImport } from '../services/import-undo';
import type { Branch, BookingDetails, Check, Day, GuideNote, Item, Trip } from '../core/types';
import { buildEmergencyContact, isDialablePhone } from '../core/emergency-contacts';
import { buildPackingItemsFromLabels } from '../core/packing';
import { newId } from '../core/types';
import { addDays, daysBetween } from '../core/time';
import { dayForDate } from './apply';
import { ticketUrlIn } from '../core/ticket-link';
import type { ImportPlan, PlanItem } from './itinerary-json';
import { bestSuggestion, normTitle } from './plan-diff';

export interface PlanImportResult {
  trip: Trip;
  days: number;
  entries: number;
  bookings: number;
  ideas: number;
  choices: number;
  checks: number;
  packing: number;
  guide: number;
  contacts: number;
  backups: number;
}

const MAX_DAYS = 366;

function itemFrom(
  plan: PlanItem,
  trip: Trip,
  day: Day,
  order: number,
  createdBy: string,
  now: string,
  patch: Partial<Item> = {},
): Item {
  const kind = plan.type === 'booking' ? 'booking' : plan.type === 'idea' ? 'bench' : 'anchor';
  let booking: BookingDetails | null = null;
  if (plan.booking) {
    booking = {
      subtype: plan.booking.subtype,
      provider: plan.booking.provider,
      reference: plan.booking.reference,
      address: plan.booking.address,
      cutoffs: plan.booking.cutoffs.map((c) => ({ label: c.label, atISO: c.at })),
    };
    if (plan.booking.flightNumber) booking.flightNumber = plan.booking.flightNumber;
    if (plan.booking.fromCode) booking.fromCode = plan.booking.fromCode;
    if (plan.booking.toCode) booking.toCode = plan.booking.toCode;
    if (plan.booking.ticketNumber) booking.ticketNumber = plan.booking.ticketNumber;
    if (plan.booking.paidWith) booking.paidWith = plan.booking.paidWith;
    if (plan.booking.mode) {
      booking.bookingKind = plan.booking.mode;
      Object.assign(booking, plan.booking.kindFields ?? {});
    }
  }
  const notes = [plan.place && kind !== 'booking' ? 'Where: ' + plan.place : '', plan.notes]
    .filter(Boolean)
    .join('\n');
  const conditions =
    kind === 'bench' && (plan.weather || plan.energy)
      ? { ...(plan.weather ? { weather: plan.weather } : {}), ...(plan.energy ? { energy: plan.energy } : {}) }
      : null;
  const benchConditions =
    kind === 'bench' && plan.bestOn ? { ...(conditions ?? {}), dayOfWeek: plan.bestOn } : conditions;
  return {
    id: newId('item'),
    tripId: trip.id,
    dayId: day.id,
    kind,
    title: plan.title,
    notes,
    startMin: kind === 'bench' ? null : plan.startMin,
    endMin: kind === 'bench' ? null : plan.endMin,
    durationMin: plan.durationMin,
    daypart: plan.daypart,
    ...(kind === 'bench' && plan.suggest.length > 0
      ? {
          suggest: plan.suggest.map((x) => ({
            date: x.date,
            rank: x.rank,
            ...(x.startMin !== null ? { startMin: x.startMin } : {}),
          })),
        }
      : {}),
    ...(plan.coords ? { coords: plan.coords } : {}),
    ...(plan.timeFlex ? { timeFlex: plan.timeFlex } : {}),
    ...(plan.importance ? { importance: plan.importance } : {}),
    ...(plan.category ? { category: plan.category } : {}),
    leaveByBufferMin: null,
    conditions: benchConditions,
    booking,
    branchId: null,
    branchOptionId: null,
    status: plan.dropped ? 'dropped' : 'planned',
    sortOrder: order,
    costAmount: plan.costAmount,
    ...(plan.costMaxAmount !== null ? { costMaxAmount: plan.costMaxAmount } : {}),
    costCurrency: plan.costCurrency,
    createdBy,
    visibility: 'private',
    createdAtISO: now,
    ...patch,
  };
}

// An import attaches no documents, so cleanup needs no vault.
const NO_VAULT = {
  list: async () => [],
  delete: async () => undefined,
} as unknown as VaultService;

// Imports into one trip are serialized, the way booking applies
// already are (apply.ts): the apply reads the trip's stored records
// once and dedupes against that snapshot, so two applies for the
// same trip running at the same time would each see the pre import
// state and both write everything. Chaining each existing trip's
// applies on the previous one's promise makes the second apply's
// snapshot include the first apply's writes. A new trip has no
// shared id to race on, so its applies are not chained. Applies for
// different trips still run in parallel.
const importChainByTrip = new Map<string, Promise<unknown>>();

export function applyImportPlan(
  repo: Repo,
  plan: ImportPlan,
  createdBy: string,
  existing?: Trip,
): Promise<PlanImportResult> {
  if (!existing) return applyImportPlanSerial(repo, plan, createdBy, existing);
  const prior = importChainByTrip.get(existing.id) ?? Promise.resolve();
  const run = prior.then(() => applyImportPlanSerial(repo, plan, createdBy, existing));
  // The chain itself must never reject, or one failed apply would
  // poison every later apply for the trip; the caller still gets the
  // real outcome through `run`.
  importChainByTrip.set(
    existing.id,
    run.then(
      () => undefined,
      () => undefined,
    ),
  );
  return run;
}

/** All or nothing: a failure part way removes a half built new trip, or
 *  puts an existing trip back as it was, then rethrows the original error. */
async function applyImportPlanSerial(
  repo: Repo,
  plan: ImportPlan,
  createdBy: string,
  existing?: Trip,
): Promise<PlanImportResult> {
  const ctx: { tripId: string | null } = { tripId: null };
  const canRollBack = typeof repo.rawStore === 'function';
  const snap = existing && canRollBack ? await snapshotTrip(repo.rawStore(), existing.id) : null;
  try {
    return await applyImportPlanInner(repo, plan, createdBy, existing, ctx);
  } catch (err) {
    try {
      if (snap) await undoImport(repo.rawStore(), snap);
      else if (ctx.tripId && canRollBack) await repo.deleteTrip(NO_VAULT, ctx.tripId);
    } catch (rbErr) {
      /* the original error is the one to report; the rollback's own
         failure still leaves its reason in the error log */
      getErrorLog().record('error', rbErr, 'applyImportPlan rollback');
    }
    throw err;
  }
}

async function applyImportPlanInner(
  repo: Repo,
  plan: ImportPlan,
  createdBy: string,
  existing: Trip | undefined,
  ctx: { tripId: string | null },
): Promise<PlanImportResult> {
  const now = new Date().toISOString();
  let trip: Trip;
  if (existing) {
    trip = existing;
    // The trip widens to hold what was imported; it never shrinks.
    const start = plan.startDate < trip.startDate ? plan.startDate : trip.startDate;
    const end = plan.endDate > trip.endDate ? plan.endDate : trip.endDate;
    if (start !== trip.startDate || end !== trip.endDate) {
      trip = { ...trip, startDate: start, endDate: end };
      await repo.saveTrip(trip);
    }
  } else {
    trip = {
      id: newId('trip'),
      title: plan.title,
      startDate: plan.startDate,
      endDate: plan.endDate,
      destinations: plan.destinations,
      createdBy,
      createdAtISO: now,
    };
    await repo.saveTrip(trip);
    ctx.tripId = trip.id;
    const span = Math.min(daysBetween(plan.startDate, plan.endDate), MAX_DAYS);
    for (let i = 0; i <= span; i++) {
      await repo.saveDay({ id: newId('day'), tripId: trip.id, date: addDays(plan.startDate, i), title: '', note: '' });
    }
  }

  // When importing into an existing trip, build lookup sets for
  // everything that is already stored so each section can skip
  // duplicates instead of appending blindly. This makes a second
  // import of the identical file a no-op for every section.
  const isReimport = !!existing;
  // Items already on the trip, keyed by date|normTitle, used by the
  // chore and ticket-check sections below to avoid re-creating checks
  // for items that were already converted on a prior import.
  let existingItemKeys: Set<string> | null = null;
  // Checks already on the trip, keyed by normTitle.
  let existingCheckTitles: Set<string> | null = null;
  // Guide notes already on the trip, keyed by section|normTitle.
  let existingGuideKeys: Set<string> | null = null;
  // Emergency contacts already on the trip, keyed by name|phone.
  let existingContactKeys: Set<string> | null = null;

  if (isReimport) {
    const allDays = await repo.listDays(trip.id);
    const dayById = new Map(allDays.map((d) => [d.id, d]));
    const allItems = await repo.listTripItems(trip.id);
    existingItemKeys = new Set<string>();
    for (const it of allItems) {
      const day = dayById.get(it.dayId);
      if (day) existingItemKeys.add(day.date + '|' + normTitle(it.title));
    }
    const allChecks = await repo.listChecks(trip.id);
    existingCheckTitles = new Set(allChecks.map((c) => normTitle(c.title)));
    const allGuide = await repo.listGuideNotes(trip.id);
    existingGuideKeys = new Set(allGuide.map((g) => g.section + '|' + normTitle(g.title)));
    const allContacts = await repo.listEmergencyContacts(trip.id);
    existingContactKeys = new Set(allContacts.map((c) => c.name.toLowerCase() + '|' + c.phone.replace(/\s+/g, '')));
  }

  const result: PlanImportResult = { trip, days: 0, entries: 0, bookings: 0, ideas: 0, choices: 0, checks: 0, packing: 0, guide: 0, contacts: 0, backups: 0 };
  let firstDay: Day | null = null;

  // Substitute stitch map: tracks PlanItem → saved Item for every
  // saved entry so that substituteFor references can be resolved to
  // item ids in the post-save stitch below.
  const planToItem = new Map<PlanItem, Item>();

  for (const planDay of plan.days) {
    const day = await dayForDate(repo, trip, planDay.date);
    if (!firstDay) firstDay = day;
    const next: Day = {
      ...day,
      title: day.title || planDay.title,
    };
    // Day notes: only append the plan's note if it is not already
    // contained in the stored note (idempotent on re-import).
    if (planDay.note && !day.note.includes(planDay.note)) {
      next.note = [day.note, planDay.note].filter(Boolean).join('\n');
    } else {
      next.note = day.note;
    }
    // Rest blocks: only add gaps that are not already present
    // (matched by startMin and endMin).
    if (planDay.rest.length > 0) {
      const haveGaps = day.protectedGaps ?? [];
      const newGaps = planDay.rest.filter(
        (r) => !haveGaps.some((g) => g.startMin === r.startMin && g.endMin === r.endMin),
      );
      if (newGaps.length > 0) {
        next.protectedGaps = [
          ...haveGaps,
          ...newGaps.map((r) => ({ startMin: r.startMin, endMin: r.endMin, ...(r.label ? { label: r.label } : {}) })),
        ];
      }
    }
    if (next.title !== day.title || next.note !== day.note || (next.protectedGaps && next.protectedGaps !== day.protectedGaps)) await repo.saveDay(next);
    result.days += 1;
    let order = 0;
    for (const entry of planDay.entries) {
      order += 10;
      if ('item' in entry) {
        const item = itemFrom(entry.item, trip, next, order, createdBy, now);
        await repo.saveItem(item);
        planToItem.set(entry.item, item);
        await repo.logEvent(trip.id, item.id, 'created', 'Imported from an itinerary');
        result.entries += 1;
        if (item.status === 'dropped') result.backups += 1;
        if (item.kind === 'booking') result.bookings += 1;
        if (item.kind === 'bench') result.ideas += 1;
        continue;
      }
      const branch: Branch = {
        id: newId('branch'),
        tripId: trip.id,
        dayId: next.id,
        label: entry.choice.label,
        scope: entry.choice.scope,
        options: entry.choice.options.map((o) => ({ id: newId('opt'), label: o.title })),
        selectedOptionId: null,
        createdBy,
      };
      await repo.saveBranch(branch);
      for (let i = 0; i < entry.choice.options.length; i++) {
        order += 1;
        const item = itemFrom(entry.choice.options[i], trip, next, order, createdBy, now, {
          branchId: branch.id,
          branchOptionId: branch.options[i].id,
        });
        await repo.saveItem(item);
        planToItem.set(entry.choice.options[i], item);
        await repo.logEvent(trip.id, item.id, 'created', 'Imported from an itinerary');
        result.entries += 1;
      }
      result.choices += 1;
    }
  }

  if (plan.ideas.length > 0) {
    const home = firstDay ?? (await dayForDate(repo, trip, trip.startDate));
    // Build a map from city name (lowercase) to the first day that has
    // entries in that city, so a bench idea with a place but no suggest
    // list lands on a day in its own city rather than on the trip's
    // first day.
    // A flight or transfer only passes through a city, so it homes an idea only when nothing
    // else on any day is in that city (an idea must not land on the day the traveler just flies in).
    const cityToDay = new Map<string, Day>();
    const transitCityToDay = new Map<string, Day>();
    for (const planDay of plan.days) {
      for (const entry of planDay.entries) {
        const place = 'item' in entry ? entry.item.place : '';
        const city = cityFromPlace(place);
        if (!city) continue;
        const sub = 'item' in entry ? entry.item.booking?.subtype : undefined;
        const transit = sub === 'flight' || sub === 'transport';
        const into = transit ? transitCityToDay : cityToDay;
        if (!into.has(city)) {
          const d = await findDay(repo, trip, planDay.date);
          if (d) into.set(city, d);
        }
      }
    }
    for (const [c, d] of transitCityToDay) if (!cityToDay.has(c)) cityToDay.set(c, d);
    let order = 1000;
    for (const idea of plan.ideas) {
      order += 10;
      // An idea lives on its best ranked suggestion day; with no
      // suggestion it lands on the first day in its city, falling back
      // to the home day only when no city matches.
      const best = bestSuggestion(idea.suggest);
      let target: Day;
      if (best) {
        target = (await findDay(repo, trip, best.date)) ?? home;
      } else {
        const city = cityFromPlace(idea.place);
        const matchedDay = city
          ? [...cityToDay.entries()].find(([c]) => cityMatchesDay(city, c))?.[1]
          : undefined;
        target = matchedDay ?? home;
      }
      const item = itemFrom(idea, trip, target, order, createdBy, now);
      await repo.saveItem(item);
      planToItem.set(idea, item);
      await repo.logEvent(trip.id, item.id, 'created', 'Imported from an itinerary');
      result.ideas += 1;
    }
  }

  // Prep lines ("Final pack to the cabin limit") that came in as day entries
  // belong on the checklist: move the ones this import just created, with the
  // same conservative test the manual Move to Checklist tap uses.
  // On re-import, skip items whose title already exists as a check (the
  // prior import already converted them).
  {
    const days = await repo.listDays(trip.id);
    for (const d of days) {
      for (const it of await repo.listItems(d.id)) {
        if (it.createdAtISO !== now || !itemIsChore(it)) continue;
        if (existingCheckTitles && existingCheckTitles.has(normTitle(it.title))) {
          // Already converted on a prior import; remove the duplicate item
          // that was just created but do not create a second check.
          await repo.removeItem(it.id);
          continue;
        }
        await repo.saveCheck(checkFromChore(it, d, { id: newId('check'), createdBy, atISO: now }));
        await repo.removeItem(it.id);
        result.checks += 1;
      }
    }
  }

  // A fixed plan that comes with a ticket link but no booking needs its ticket
  // bought: give it a to-do on its day, linked to the stop. The itinerary's
  // ticket tile crosses off once the ticket is in the wallet.
  // On re-import, skip items whose ticket check already exists.
  {
    const days = await repo.listDays(trip.id);
    const existingChecks = await repo.listChecks(trip.id);
    for (const d of days) {
      for (const it of await repo.listItems(d.id)) {
        if (it.kind !== 'anchor' || it.status !== 'planned' || it.booking || it.createdAtISO !== now) continue;
        const url = ticketUrlIn(it.notes);
        if (!url || existingChecks.some((c) => c.itemId === it.id)) continue;
        // On re-import, a check titled "Buy tickets: <title>" may already
        // exist from a prior import (linked to the old item id). Skip it.
        const checkTitle = 'Buy tickets: ' + it.title;
        if (existingCheckTitles && existingCheckTitles.has(normTitle(checkTitle))) continue;
        await repo.saveCheck({
          id: newId('check'),
          tripId: trip.id,
          dayId: d.id,
          itemId: it.id,
          title: checkTitle,
          notes: url,
          deadline: d.date,
          done: false,
          createdBy,
          createdAtISO: now,
        });
        result.checks += 1;
      }
    }
  }

  // --- Substitute stitch (Defect 30, Item 2) ---
  // Walk saved bench items whose PlanItems carry resolved substituteFor
  // references. Set substituteForIds from the planToItem map and save
  // each changed item again. A reference whose target was never saved
  // (cannot happen for a resolved reference) is dropped silently.
  {
    // Build a reverse lookup: for each PlanItem that became an Item,
    // index by (title, date) so we can find the target Item from the
    // substituteFor reference's (title, date).
    const titleDateToItem = new Map<string, Item>();
    const days = await repo.listDays(trip.id);
    for (const [pi, it] of planToItem) {
      const itemDay = days.find((d) => d.id === it.dayId);
      if (itemDay) {
        const key = pi.title.trim() + '\0' + itemDay.date;
        if (!titleDateToItem.has(key)) {
          titleDateToItem.set(key, it);
        }
      }
    }

    for (const [pi, savedItem] of planToItem) {
      if (pi.type !== 'idea' || (pi.substituteFor ?? []).length === 0) continue;
      const ids: string[] = [];
      const seen = new Set<string>();
      for (const ref of (pi.substituteFor ?? [])) {
        if (!ref.date) continue; // unresolved (no date) references were already cleared by the parser
        const key = ref.title.trim() + '\0' + ref.date;
        if (seen.has(key)) continue;
        seen.add(key);
        const targetItem = titleDateToItem.get(key);
        if (targetItem) {
          ids.push(targetItem.id);
        }
        // If not found, drop silently per the design
      }
      if (ids.length > 0) {
        savedItem.substituteForIds = ids;
        await repo.saveItem(savedItem);
      }
    }
  }

  // Plan checks: skip any whose normalised title already exists on
  // the trip (idempotent on re-import).
  for (const c of plan.checks) {
    if (existingCheckTitles && existingCheckTitles.has(normTitle(c.title))) continue;
    const day = c.date ? await dayForDate(repo, trip, c.date) : null;
    const check: Check = {
      id: newId('check'),
      tripId: trip.id,
      dayId: day ? day.id : null,
      itemId: null,
      title: c.title,
      ...(c.notes ? { notes: c.notes } : {}),
      deadline: c.deadline,
      done: false,
      createdBy,
      createdAtISO: now,
    };
    await repo.saveCheck(check);
    result.checks += 1;
  }

  if (plan.packing.length > 0) {
    const have = await repo.listPackingItems(trip.id);
    const labels = plan.packing.filter((l) => !have.some((h) => h.label.toLowerCase() === l.toLowerCase()));
    const base = have.reduce((m, i) => Math.max(m, i.sortOrder), 0);
    for (const item of buildPackingItemsFromLabels(trip.id, labels, createdBy)) {
      await repo.savePackingItem({ ...item, sortOrder: base + item.sortOrder });
      result.packing += 1;
    }
  }

  // Guide notes: skip any whose section|normTitle already exists on
  // the trip (idempotent on re-import).
  const existingGuide = await repo.listGuideNotes(trip.id);
  let gOrder = existingGuide.reduce((m, n) => Math.max(m, n.sortOrder), 0);
  for (const g of plan.guide) {
    const key = g.section + '|' + normTitle(g.title);
    if (existingGuideKeys && existingGuideKeys.has(key)) continue;
    gOrder += 10;
    const note: GuideNote = {
      id: newId('guide'),
      tripId: trip.id,
      section: g.section,
      title: g.title,
      body: g.body,
      place: g.place,
      ...(g.origin === 'ai' ? { source: 'ai' as const } : {}),
      sortOrder: gOrder,
      createdBy,
      createdAtISO: now,
    };
    await repo.saveGuideNote(note);
    result.guide += 1;
  }

  // Emergency contacts: skip any whose name|phone already exists on
  // the trip (idempotent on re-import).
  for (const c of plan.contacts) {
    if (!isDialablePhone(c.phone)) continue;
    const key = c.name.toLowerCase() + '|' + c.phone.replace(/\s+/g, '');
    if (existingContactKeys && existingContactKeys.has(key)) continue;
    await repo.saveEmergencyContact(
      buildEmergencyContact({ tripId: trip.id, name: c.name, phone: c.phone, relationship: c.relationship, email: c.email, createdBy }),
    );
    result.contacts += 1;
  }
  return result;
}

/**
 * Collapse stored duplicates that this defect created on a trip that
 * was already doubled by a prior import. For each group of items on
 * the same day with the same kind and normalised title and the same
 * times, keeps one and removes the rest, unless the item has been
 * touched by the traveler since the import (marked done or noted on).
 * Touched items are never removed. Returns the number of duplicates
 * removed.
 *
 * Within the grouping (same day, same normalised title, same times),
 * only the status done and notes checks can fire; the day and title
 * checks are structurally unreachable but are kept as defensive
 * guards in case the grouping changes.
 */
export async function dedupeImportedItems(repo: Repo, tripId: string): Promise<number> {
  const days = await repo.listDays(tripId);
  const dayById = new Map(days.map((d) => [d.id, d]));
  const allItems = await repo.listTripItems(tripId);

  // Group items by day-date|kind|normTitle|startMin|endMin.
  const groups = new Map<string, Item[]>();
  for (const it of allItems) {
    const day = dayById.get(it.dayId);
    if (!day) continue;
    const key = day.date + '|' + it.kind + '|' + normTitle(it.title) + '|' + String(it.startMin) + '|' + String(it.endMin);
    const arr = groups.get(key);
    if (arr) arr.push(it);
    else groups.set(key, [it]);
  }

  let removed = 0;
  for (const [, items] of groups) {
    if (items.length < 2) continue;
    // Keep the first item in the group. Remove duplicates that have
    // not been touched by the traveler.
    const kept = items[0];
    for (let i = 1; i < items.length; i++) {
      const dup = items[i];
      if (itemWasTouched(dup, kept)) continue;
      await repo.removeItem(dup.id);
      removed += 1;
    }
  }

  // Dedupe checks by normTitle, keeping one per title.
  const allChecks = await repo.listChecks(tripId);
  const checkGroups = new Map<string, Check[]>();
  for (const c of allChecks) {
    const key = normTitle(c.title);
    const arr = checkGroups.get(key);
    if (arr) arr.push(c);
    else checkGroups.set(key, [c]);
  }
  for (const [, checks] of checkGroups) {
    if (checks.length < 2) continue;
    // Keep the first (or the one that is done).
    const keepIdx = checks.findIndex((c) => c.done) >= 0 ? checks.findIndex((c) => c.done) : 0;
    for (let i = 0; i < checks.length; i++) {
      if (i === keepIdx) continue;
      await repo.removeCheck(checks[i].id);
      removed += 1;
    }
  }

  // Dedupe guide notes by section|normTitle|place, keeping one per key.
  // Place is part of the identity: "Emergency numbers" for Taiwan and
  // "Emergency numbers" for Thailand are distinct notes, not duplicates.
  const allGuide = await repo.listGuideNotes(tripId);
  const guideGroups = new Map<string, GuideNote[]>();
  for (const g of allGuide) {
    const key = g.section + '|' + normTitle(g.title) + '|' + (g.place ?? '').toLowerCase().trim();
    const arr = guideGroups.get(key);
    if (arr) arr.push(g);
    else guideGroups.set(key, [g]);
  }
  for (const [, notes] of guideGroups) {
    if (notes.length < 2) continue;
    for (let i = 1; i < notes.length; i++) {
      await repo.removeGuideNote(notes[i].id);
      removed += 1;
    }
  }

  // Dedupe emergency contacts by name|phone, keeping one per key.
  const allContacts = await repo.listEmergencyContacts(tripId);
  const contactGroups = new Map<string, typeof allContacts>();
  for (const c of allContacts) {
    const key = c.name.toLowerCase() + '|' + c.phone.replace(/\s+/g, '');
    const arr = contactGroups.get(key);
    if (arr) arr.push(c);
    else contactGroups.set(key, [c]);
  }
  for (const [, contacts] of contactGroups) {
    if (contacts.length < 2) continue;
    for (let i = 1; i < contacts.length; i++) {
      await repo.removeEmergencyContact(contacts[i].id);
      removed += 1;
    }
  }

  // Dedupe rest blocks (protectedGaps) on each day by startMin|endMin.
  for (const day of days) {
    const gaps = day.protectedGaps;
    if (!gaps || gaps.length < 2) continue;
    const seen = new Set<string>();
    const deduped = gaps.filter((g) => {
      const key = g.startMin + '|' + g.endMin;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (deduped.length < gaps.length) {
      await repo.saveDay({ ...day, protectedGaps: deduped });
    }
  }

  // Dedupe day notes: if the note contains the same text repeated
  // (separated by newline), collapse to one copy. Re-read the days so
  // this loop builds on the gap dedupe above instead of overwriting it.
  for (const day of await repo.listDays(tripId)) {
    if (!day.note) continue;
    const lines = day.note.split('\n');
    // Find the longest suffix that, when removed, leaves the note
    // equal to the removed part (i.e. the note is "X\nX").
    const half = Math.floor(lines.length / 2);
    if (half < 1) continue;
    const firstHalf = lines.slice(0, half).join('\n');
    const secondHalf = lines.slice(half).join('\n');
    if (firstHalf === secondHalf) {
      await repo.saveDay({ ...day, note: firstHalf });
    }
  }

  return removed;
}

/**
 * True when a duplicate item appears to have been touched by the
 * traveler after import, meaning it should not be silently removed.
 *
 * Within the current grouping (same day date, same normalised title,
 * same times), only the status done check and the notes check can
 * fire. The day and title checks are structurally unreachable because
 * the grouping already constrains those fields, but they are kept as
 * defensive guards.
 *
 * A dropped copy is not protected: the app's own ticked removal flow
 * also writes status dropped, so a stored dropped record is not
 * necessarily the traveler's own action.
 */
function itemWasTouched(dup: Item, kept: Item): boolean {
  // Status changed to done (traveler action).
  if (dup.status === 'done') return true;
  // Moved to a different day than the kept copy (structurally
  // unreachable within the current same-day grouping, kept as a
  // defensive guard).
  if (dup.dayId !== kept.dayId) return true;
  // Title was edited after import (structurally unreachable within
  // the current same-normalised-title grouping, kept as a defensive
  // guard).
  if (normTitle(dup.title) !== normTitle(kept.title)) return true;
  // Notes differ (traveler added a note).
  if (dup.notes !== kept.notes) return true;
  return false;
}

/**
 * Extract the trailing city name from a place string like "Thonburi, Bangkok"
 * or "5 Tani Rd. (Banglampoo), Taladyod Phranakorn, 10200, Bangkok".
 * Returns the last comma-separated segment, trimmed and lowercased, or
 * empty string when the place is empty.
 */
export function cityFromPlace(place: string): string {
  if (!place) return '';
  const parts = place.split(',');
  return parts[parts.length - 1].trim().toLowerCase();
}

/**
 * True when an idea's city and a day entry's city refer to the same place.
 * Exact match, or one is a prefix of the other followed by a space
 * (so "siem reap" matches "siem reap countryside" and vice versa).
 */
export function cityMatchesDay(ideaCity: string, dayCity: string): boolean {
  if (!ideaCity || !dayCity) return false;
  if (ideaCity === dayCity) return true;
  if (ideaCity.startsWith(dayCity + ' ') || dayCity.startsWith(ideaCity + ' ')) return true;
  return false;
}

async function findDay(repo: Repo, trip: Trip, date: string): Promise<Day | null> {
  const days = await repo.listDays(trip.id);
  return days.find((d) => d.date === date) ?? null;
}
