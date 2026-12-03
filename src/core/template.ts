// Private day and trip templates for Improv Itinerary.
//
// Templates are built from an explicit allowlist. A template item carries
// only: kind, title, startMin, endMin, durationMin, leaveByBufferMin,
// conditions (bench only, deep copied), sortOrder, branchKey, branchOptionKey.
// Booking items are excluded entirely. Notes, costs, booking details, status,
// visibility, creators, timestamps, day notes, and all source ids are never
// copied. Branches and options are referenced by local keys ('b0', 'b0o1').
// Instantiation builds complete records with fresh ids from an injected
// factory. Items start 'planned' and 'private'. Branches start with no
// selection. All functions are pure: no input mutation, no clock reads.

import type { BenchConditions, Branch, BranchScope, Day, Item, ItemKind, Trip } from './types';

export type TemplateItemKind = Exclude<ItemKind, 'booking'>;

export interface TemplateBranchOption {
  key: string;
  label: string;
}

export interface TemplateBranch {
  key: string;
  label: string;
  scope: BranchScope;
  options: TemplateBranchOption[];
}

export interface TemplateItem {
  kind: TemplateItemKind;
  title: string;
  startMin: number | null;
  endMin: number | null;
  durationMin: number | null;
  leaveByBufferMin: number | null;
  conditions: BenchConditions | null; // bench only
  sortOrder: number;
  branchKey: string | null;
  branchOptionKey: string | null;
}

export interface DayTemplate {
  title: string;
  items: TemplateItem[];
  branches: TemplateBranch[];
}

export interface TripDayTemplate extends DayTemplate {
  offset: number; // days after trip startDate; 0 is the first day
}

export interface TripTemplate {
  title: string;
  destinations: string[];
  lengthDays: number;
  days: TripDayTemplate[];
}

// Same shape as newId in types.ts, so newId can be passed directly.
export type IdFactory = (prefix: string) => string;

export interface DayTarget {
  tripId: string;
  createdBy: string;
  nowISO: string;
}

export interface TripTarget {
  createdBy: string;
  nowISO: string;
  title?: string;
}

export interface InstantiatedDay {
  day: Day;
  items: Item[];
  branches: Branch[];
}

export interface InstantiatedTrip {
  trip: Trip;
  days: Day[];
  items: Item[];
  branches: Branch[];
}

type BranchOptionRecord = Branch['options'][number];

// ---------------------------------------------------------------------------
// Allowlist helpers
// ---------------------------------------------------------------------------

function isTemplateKind(kind: string): kind is TemplateItemKind {
  return kind === 'anchor' || kind === 'bench';
}

// Deep copy of the known condition fields only. Unknown keys are dropped.
function copyConditions(c: BenchConditions | null | undefined): BenchConditions | null {
  if (!c) return null;
  const out: BenchConditions = {};
  if (c.weather !== undefined) out.weather = c.weather;
  if (c.energy !== undefined) out.energy = c.energy;
  if (c.dayOfWeek !== undefined) out.dayOfWeek = c.dayOfWeek;
  if (c.note !== undefined) out.note = c.note;
  return out;
}

function numOrNull(v: number | null | undefined): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

// ---------------------------------------------------------------------------
// ISO date helpers (yyyy-mm-dd, computed in UTC to avoid DST drift)
// ---------------------------------------------------------------------------

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

function parseIsoDate(iso: string): number {
  const m = ISO_DATE.exec(iso);
  if (!m) throw new RangeError('Expected an ISO date (yyyy-mm-dd), got: ' + iso);
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const t = Date.UTC(y, mo - 1, d);
  const check = new Date(t);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
    throw new RangeError('Not a real calendar date: ' + iso);
  }
  return t;
}

function addDaysIso(iso: string, n: number): string {
  return new Date(parseIsoDate(iso) + n * DAY_MS).toISOString().slice(0, 10);
}

function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((parseIsoDate(toIso) - parseIsoDate(fromIso)) / DAY_MS);
}

// ---------------------------------------------------------------------------
// Id helper: wraps the injected factory and rejects blank or duplicate ids
// within one instantiation, so a faulty factory fails loudly.
// ---------------------------------------------------------------------------

type IdSource = (prefix: string) => string;

function freshIds(factory: IdFactory): IdSource {
  const seen = new Set<string>();
  return (prefix: string) => {
    const id = factory(prefix);
    if (typeof id !== 'string' || id.length === 0) {
      throw new Error('Id factory returned an empty id for prefix ' + prefix);
    }
    if (seen.has(id)) {
      throw new Error('Id factory returned a duplicate id: ' + id);
    }
    seen.add(id);
    return id;
  };
}

// ---------------------------------------------------------------------------
// Day -> template
// ---------------------------------------------------------------------------

export function dayToTemplate(day: Day, items: Item[], branches: Branch[] = []): DayTemplate {
  const branchKeyById = new Map<string, string>();
  const optionKeysByBranchId = new Map<string, Map<string, string>>();
  const tBranches: TemplateBranch[] = branches
    .filter((b) => b.dayId === day.id)
    .map((b, bi) => {
      const key = 'b' + bi;
      branchKeyById.set(b.id, key);
      const optionKeys = new Map<string, string>();
      const options: TemplateBranchOption[] = b.options.map((o, oi) => {
        const okey = key + 'o' + oi;
        optionKeys.set(o.id, okey);
        return { key: okey, label: o.label };
      });
      optionKeysByBranchId.set(b.id, optionKeys);
      return { key, label: b.label, scope: b.scope, options };
    });
  const kept = items
    .filter((i) => i.dayId === day.id && isTemplateKind(i.kind) && i.status !== 'dropped')
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const tItems: TemplateItem[] = kept.map((i, idx) => {
    let branchKey: string | null = null;
    let branchOptionKey: string | null = null;
    if (i.branchId && i.branchOptionId) {
      const bk = branchKeyById.get(i.branchId);
      const ok = optionKeysByBranchId.get(i.branchId)?.get(i.branchOptionId);
      if (bk !== undefined && ok !== undefined) {
        branchKey = bk;
        branchOptionKey = ok;
      }
    }
    const kind = i.kind as TemplateItemKind;
    return {
      kind,
      title: i.title,
      startMin: numOrNull(i.startMin),
      endMin: numOrNull(i.endMin),
      durationMin: numOrNull(i.durationMin),
      leaveByBufferMin: numOrNull(i.leaveByBufferMin),
      conditions: kind === 'bench' ? copyConditions(i.conditions) : null,
      sortOrder: idx,
      branchKey,
      branchOptionKey,
    };
  });
  return { title: day.title, items: tItems, branches: tBranches };
}

// ---------------------------------------------------------------------------
// Day template -> day
// ---------------------------------------------------------------------------

function instantiateDay(
  template: DayTemplate,
  dateIso: string,
  ids: IdSource,
  tripId: string,
  createdBy: string,
  nowISO: string,
): InstantiatedDay {
  parseIsoDate(dateIso);
  const dayId = ids('day');
  const day: Day = {
    id: dayId,
    tripId,
    date: dateIso,
    title: template.title,
    note: '',
  };
  const branchIdByKey = new Map<string, string>();
  const optionIdByKey = new Map<string, Map<string, string>>();
  const branches: Branch[] = template.branches.map((tb) => {
    const id = ids('branch');
    branchIdByKey.set(tb.key, id);
    const optionIds = new Map<string, string>();
    const options: BranchOptionRecord[] = tb.options.map((o) => {
      const oid = ids('opt');
      optionIds.set(o.key, oid);
      return { id: oid, label: o.label };
    });
    optionIdByKey.set(tb.key, optionIds);
    return {
      id,
      tripId,
      dayId,
      label: tb.label,
      scope: tb.scope,
      options,
      selectedOptionId: null,
      createdBy,
    };
  });
  const items: Item[] = template.items
    .filter((ti) => isTemplateKind(ti.kind))
    .map((ti) => {
      let branchId: string | null = null;
      let branchOptionId: string | null = null;
      if (ti.branchKey && ti.branchOptionKey) {
        const bid = branchIdByKey.get(ti.branchKey);
        const oid = optionIdByKey.get(ti.branchKey)?.get(ti.branchOptionKey);
        if (bid !== undefined && oid !== undefined) {
          branchId = bid;
          branchOptionId = oid;
        }
      }
      const item: Item = {
        id: ids('item'),
        tripId,
        dayId,
        kind: ti.kind,
        title: ti.title,
        notes: '',
        startMin: numOrNull(ti.startMin),
        endMin: numOrNull(ti.endMin),
        durationMin: numOrNull(ti.durationMin),
        leaveByBufferMin: numOrNull(ti.leaveByBufferMin),
        conditions: ti.kind === 'bench' ? copyConditions(ti.conditions) : null,
        booking: null,
        branchId,
        branchOptionId,
        status: 'planned',
        sortOrder: ti.sortOrder,
        costAmount: null,
        costCurrency: null,
        createdBy,
        visibility: 'private',
        createdAtISO: nowISO,
      };
      return item;
    });
  return { day, items, branches };
}

export function templateToDay(
  template: DayTemplate,
  targetDateIso: string,
  idFactory: IdFactory,
  target: DayTarget,
): InstantiatedDay {
  return instantiateDay(
    template,
    targetDateIso,
    freshIds(idFactory),
    target.tripId,
    target.createdBy,
    target.nowISO,
  );
}

// ---------------------------------------------------------------------------
// Trip <-> template
// Offsets count from trip.startDate. Days that fall outside
// [startDate, endDate] are left out, so every offset is in range.
// ---------------------------------------------------------------------------

export function tripToTemplate(
  trip: Trip,
  days: Day[],
  items: Item[],
  branches: Branch[] = [],
): TripTemplate {
  const lengthDays = daysBetween(trip.startDate, trip.endDate) + 1;
  if (lengthDays < 1) {
    throw new RangeError('Trip endDate is before startDate');
  }
  const dayTemplates: TripDayTemplate[] = days
    .filter((d) => d.tripId === trip.id)
    .map((d) => ({ d, offset: daysBetween(trip.startDate, d.date) }))
    .filter(({ offset }) => offset >= 0 && offset < lengthDays)
    .sort((a, b) => a.offset - b.offset)
    .map(({ d, offset }) => ({ ...dayToTemplate(d, items, branches), offset }));
  return {
    title: trip.title,
    destinations: [...trip.destinations],
    lengthDays,
    days: dayTemplates,
  };
}

export function templateToTrip(
  template: TripTemplate,
  startDateIso: string,
  idFactory: IdFactory,
  target: TripTarget,
): InstantiatedTrip {
  parseIsoDate(startDateIso);
  const { lengthDays } = template;
  if (!Number.isInteger(lengthDays) || lengthDays < 1) {
    throw new RangeError('Template lengthDays must be a positive integer');
  }
  for (const dt of template.days) {
    if (!Number.isInteger(dt.offset) || dt.offset < 0 || dt.offset >= lengthDays) {
      throw new RangeError('Template day offset out of range: ' + dt.offset);
    }
  }
  const ids = freshIds(idFactory);
  const tripId = ids('trip');
  const trip: Trip = {
    id: tripId,
    title: target.title ?? template.title,
    startDate: startDateIso,
    endDate: addDaysIso(startDateIso, lengthDays - 1),
    destinations: [...template.destinations],
    createdBy: target.createdBy,
    createdAtISO: target.nowISO,
  };
  const out: InstantiatedTrip = { trip, days: [], items: [], branches: [] };
  for (const dt of template.days) {
    const inst = instantiateDay(
      dt,
      addDaysIso(startDateIso, dt.offset),
      ids,
      tripId,
      target.createdBy,
      target.nowISO,
    );
    out.days.push(inst.day);
    out.items.push(...inst.items);
    out.branches.push(...inst.branches);
  }
  return out;
}
