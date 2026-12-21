// Trip export: reads every record for a trip from the repo and
// produces a JSON file in the app's own import format — the same
// shape parseItineraryJson reads and the AI prompt documents.
// The file shape differs from the internal ImportPlan structure:
// bare item objects (not wrapped {item}), time strings (not
// startMin numbers), booking "kind"/"from"/"to" (not subtype/
// fromCode/toCode), cost as {amount, currency} (not flat fields),
// "flex"/"matters" (not timeFlex/importance), and rest spans with
// string times. This module emits the file shape directly so the
// exported file round-trips through parseItineraryJson without a
// second translation layer.

import { writeKindFields } from './booking-fields';
import type { Repo } from '../services/repo';
import type { Item, Branch, Day } from '../core/types';

// ---------------------------------------------------------------------------
// Place extraction (the reverse of itemFrom's "Where: " folding)
// ---------------------------------------------------------------------------

export function extractPlace(notes: string, kind: string): { place: string; notes: string } {
  if (kind === 'booking' || !notes.startsWith('Where: ')) return { place: '', notes };
  const newline = notes.indexOf('\n');
  if (newline < 0) return { place: notes.slice('Where: '.length).trim(), notes: '' };
  return {
    place: notes.slice('Where: '.length, newline).trim(),
    notes: notes.slice(newline + 1),
  };
}

// ---------------------------------------------------------------------------
// Time conversion: startMin → "HH:MM" string for the file shape
// ---------------------------------------------------------------------------

function minToTimeStr(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}

// ---------------------------------------------------------------------------
// Item → file shape object (bare, not wrapped in {item})
// ---------------------------------------------------------------------------

function exportItemToFileShape(
  item: Item,
  allItems: readonly Item[],
  dayById: ReadonlyMap<string, Day>,
): Record<string, unknown> {
  const type =
    item.kind === 'booking' ? 'booking' : item.kind === 'bench' ? 'idea' : 'anchor';

  const { place, notes } = extractPlace(item.notes, item.kind);

  const out: Record<string, unknown> = { type, title: item.title };

  // Times as strings, the file shape
  if (item.startMin !== null) out.start = minToTimeStr(item.startMin);
  if (item.endMin !== null) out.end = minToTimeStr(item.endMin);
  if (item.durationMin !== null) out.durationMin = item.durationMin;

  // flex and matters (file names, not timeFlex/importance)
  if (item.timeFlex) out.flex = item.timeFlex;
  if (item.importance) out.matters = item.importance;

  if (place) out.place = place;
  if (notes) out.notes = notes;

  // Cost as {amount, max?, currency}
  if (item.costAmount !== null) {
    const cost: Record<string, unknown> = { amount: item.costAmount };
    const maxAmount = item.costMaxAmount;
    if (maxAmount !== null && maxAmount !== undefined) cost.max = maxAmount;
    if (item.costCurrency) cost.currency = item.costCurrency;
    out.cost = cost;
  }

  // Status
  if (item.status === 'dropped') out.status = 'dropped';

  // Booking: file shape uses kind/from/to, not subtype/fromCode/toCode
  if (item.booking) {
    const b: Record<string, unknown> = {
      kind: item.booking.subtype ?? 'other',
      provider: item.booking.provider ?? '',
      reference: item.booking.reference ?? '',
      address: item.booking.address ?? '',
    };
    if (item.booking.flightNumber) b.flightNumber = item.booking.flightNumber;
    if (item.booking.fromCode) b.from = item.booking.fromCode;
    if (item.booking.toCode) b.to = item.booking.toCode;
    if (item.booking.ticketNumber) b.ticketNumber = item.booking.ticketNumber;
    if (item.booking.paidWith) b.paidWith = item.booking.paidWith;
    Object.assign(b, writeKindFields(item.booking));
    if (item.booking.cutoffs && item.booking.cutoffs.length > 0) {
      b.cutoffs = item.booking.cutoffs.map((c) => ({
        label: c.label,
        at: c.atISO,
      }));
    }
    out.booking = b;
  }

  // Idea fields go inside an "idea" subobject (the file shape)
  if (type === 'idea') {
    const idea: Record<string, unknown> = {};
    if (item.conditions?.weather) idea.weather = item.conditions.weather;
    if (item.conditions?.energy) idea.energy = item.conditions.energy;
    const bestOn = item.conditions?.dayOfWeek;
    if (bestOn) idea.bestOn = bestOn;
    if (item.daypart) idea.daypart = item.daypart;

    // substituteFor: resolve IDs back to {title, date} or "title (date)"
    if (item.substituteForIds && item.substituteForIds.length > 0) {
      const refs: string[] = [];
      for (const targetId of item.substituteForIds) {
        const target = allItems.find((i) => i.id === targetId);
        if (target) {
          const targetDay = dayById.get(target.dayId);
          refs.push(
            targetDay ? target.title + ' (' + targetDay.date + ')' : target.title,
          );
        }
      }
      if (refs.length > 0) idea.substituteFor = refs.length === 1 ? refs[0] : refs;
    }

    if (Object.keys(idea).length > 0) out.idea = idea;
  }

  // Suggest list (top level on the item, the file shape)
  if (item.suggest && item.suggest.length > 0) {
    out.suggest = item.suggest.map((s) => {
      const entry: Record<string, unknown> = { day: s.date, rank: s.rank };
      if (s.startMin !== null && s.startMin !== undefined) entry.time = minToTimeStr(s.startMin);
      return entry;
    });
  }

  // Coordinates at top level (lat/lng, the file shape)
  if (item.coords) {
    out.lat = item.coords.lat;
    out.lng = item.coords.lng;
  }

  return out;
}

// ---------------------------------------------------------------------------
// The exporter: produces the file shape directly
// ---------------------------------------------------------------------------

export interface ExportedTrip {
  format: string;
  version: number;
  trip: {
    title: string;
    startDate: string;
    endDate: string;
    destinations: string[];
  };
  days: Record<string, unknown>[];
  ideas: Record<string, unknown>[];
  checks: Record<string, unknown>[];
  packing: string[];
  guide: Record<string, unknown>[];
  contacts: Record<string, unknown>[];
}

export async function exportTrip(repo: Repo, tripId: string): Promise<ExportedTrip> {
  const trip = await repo.getTrip(tripId);
  if (!trip) throw new Error('Trip not found: ' + tripId);

  const days = await repo.listDays(tripId);
  const allItems = await repo.listTripItems(tripId);
  const allBranches = await repo.listTripBranches(tripId);
  const checks = await repo.listChecks(tripId);
  const packing = await repo.listPackingItems(tripId);
  const guide = await repo.listGuideNotes(tripId);
  const contacts = await repo.listEmergencyContacts(tripId);

  const dayById = new Map(days.map((d) => [d.id, d] as const));
  const branchesByDay = new Map<string, Branch[]>();
  for (const b of allBranches) {
    const list = branchesByDay.get(b.dayId) ?? [];
    list.push(b);
    branchesByDay.set(b.dayId, list);
  }

  const itemsByDay = new Map<string, Item[]>();
  const topLevelIdeas: Item[] = [];
  for (const item of allItems) {
    const list = itemsByDay.get(item.dayId) ?? [];
    list.push(item);
    itemsByDay.set(item.dayId, list);
  }

  const exportDays: Record<string, unknown>[] = [];

  for (const day of days) {
    const dayItems = (itemsByDay.get(day.id) ?? []).sort(
      (a, b) => a.sortOrder - b.sortOrder,
    );
    const dayBranches = branchesByDay.get(day.id) ?? [];

    const items: Record<string, unknown>[] = [];
    const processedBranches = new Set<string>();

    for (const item of dayItems) {
      // Bench ideas with suggest lists are top-level ideas
      if (item.kind === 'bench' && item.suggest && item.suggest.length > 0) {
        topLevelIdeas.push(item);
        continue;
      }

      if (item.branchId && !processedBranches.has(item.branchId)) {
        const branch = dayBranches.find((b) => b.id === item.branchId);
        if (branch) {
          processedBranches.add(branch.id);
          const options = dayItems
            .filter((i) => i.branchId === branch.id)
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map((i) => exportItemToFileShape(i, allItems, dayById));
          if (options.length >= 2) {
            // File shape: { type: "choice", label, scope, options }
            items.push({
              type: 'choice',
              label: branch.label ?? '',
              scope: branch.scope ?? 'block',
              options,
            });
            continue;
          }
          for (const opt of options) items.push(opt);
          continue;
        }
      }

      if (item.branchId && processedBranches.has(item.branchId)) continue;

      items.push(exportItemToFileShape(item, allItems, dayById));
    }

    // Rest spans: file shape uses start/end as time strings
    const rest = (day.protectedGaps ?? []).map((g) => ({
      start: minToTimeStr(g.startMin),
      end: minToTimeStr(g.endMin),
      ...(g.label ? { label: g.label } : {}),
    }));

    const dayObj: Record<string, unknown> = {
      date: day.date,
      title: day.title,
    };
    if (day.note) dayObj.note = day.note;
    dayObj.items = items;
    if (rest.length > 0) dayObj.rest = rest;

    exportDays.push(dayObj);
  }

  // Top-level ideas
  const ideas = topLevelIdeas.map((item) =>
    exportItemToFileShape(item, allItems, dayById),
  );

  // Checks (file shape is compatible with the parser's readers)
  const exportChecks = checks.map((c) => {
    const obj: Record<string, unknown> = {
      title: c.title,
      deadline: c.deadline,
    };
    if (c.dayId) {
      const checkDay = dayById.get(c.dayId);
      if (checkDay) obj.day = checkDay.date;
    }
    if (c.notes) obj.notes = c.notes;
    return obj;
  });

  // Packing
  const packingLabels = packing.map((p) => p.label);

  // Guide notes
  const exportGuide = guide.map((g) => {
    const obj: Record<string, unknown> = {
      section: g.section,
      title: g.title,
      body: g.body,
    };
    if (g.place) obj.place = g.place;
    // Guide origin: 'traveler' when the stored source is not 'ai'
    // (the probed correction from the held settlement: stored
    // traveler notes carry no source, and the parser defaults a
    // missing origin to 'ai', so the origin must be stated).
    if (g.source !== 'ai') obj.origin = 'traveler';
    return obj;
  });

  // Emergency contacts
  const exportContacts = contacts.map((c) => ({
    name: c.name,
    phone: c.phone,
    ...(c.relationship ? { relationship: c.relationship } : {}),
    ...(c.email ? { email: c.email } : {}),
  }));

  return {
    format: 'improv-itinerary',
    version: 1,
    trip: {
      title: trip.title,
      startDate: trip.startDate,
      endDate: trip.endDate,
      destinations: trip.destinations ?? [],
    },
    days: exportDays,
    ideas,
    checks: exportChecks,
    packing: packingLabels,
    guide: exportGuide,
    contacts: exportContacts,
  };
}
