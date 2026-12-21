// Running late reflow, version 2.
// Booking items are hard and never move.
// Planned, timed anchors that have not ended by nowMinutes are soft and
// shift later by the delay. An anchor whose shifted window would collide
// with a later fixed item stays at its original time and is reported as
// squeezed. Fixed items are hard bookings plus anchors already squeezed.
// Bench items drop only when the day as shifted no longer holds them
// (options.benchDrop 'as-needed', the default): a timed bench item
// whose window now clashes with a kept item, or an untimed bench item
// no free stretch of the day can hold, in the day's cut order when one
// is set (core/cut-order.ts), so the traveler's ranking decides who
// goes first when room runs out. Two guards hold in every mode: a
// timed bench item that has already started or ended by nowMinutes
// never drops, and a bench item on a branch option that is not the
// chosen side is an alternative, not a plan item, and never drops.
// Callers that explicitly need the old blanket rule (every planned
// bench item drops on any delay) pass options.benchDrop 'all'.
// The stay longer caller passes options.shiftFromMin (the stayed
// item's start): its delay begins at one stop, so anchors earlier in
// the day hold their times and count as fixed for collision checks.
// Note: types.ts has no 'squeezed' ItemEventType, so squeezes are returned
// in the result but not logged as ItemEvents.
// Purity: inputs are never mutated. Pass options.atISO and options.makeId
// for fully deterministic output (tests do this).
import type { BookingCutoff, Day, Item, ItemEvent, ItemKind, ItemStatus } from './types';
import { newId } from './types';
import { benchFitsGap, isTimed, normalizeProtectedSpans, visibleUnderBranch } from './derive';
import { effectiveCutOrder } from './cut-order';
import { durationWords, minutesToLabel } from './time';

export interface ReflowOptions {
  atISO?: string;
  makeId?: (prefix: string) => string;
  // When given, the reflow acts on the branch visible day only: hidden
  // branch items neither shift, nor drop, nor block as collisions, and
  // never produce a false squeeze. Without it, every item on the day is
  // treated as visible (the pre branch behavior).
  branchSelections?: Map<string, string | null>;
  // How bench items drop. 'as-needed' (the default) drops a bench item
  // only when it no longer fits in the day as shifted, with the actual
  // cause recorded on the drop. 'all' is the old blanket rule: every
  // eligible planned bench item drops on any delay. The started and
  // branch alternative guards apply in both modes.
  benchDrop?: 'all' | 'as-needed';
  // Stay longer only: the delay begins at the stayed item, so anchors
  // starting before this minute are not part of the day the delay acts
  // on. They hold their times and join the fixed list, so a later
  // anchor that would shift into one is reported as a squeeze instead
  // of passing silently. Whole day callers (running late, disruptions)
  // pass nothing and keep the whole day shift.
  shiftFromMin?: number;
}

export interface ReflowShift {
  itemId: string;
  title: string;
  fromStartMin: number;
  fromEndMin: number | null;
  toStartMin: number;
  toEndMin: number | null;
}

export interface ReflowDrop {
  itemId: string;
  title: string;
  previousStatus: ItemStatus;
  // Why this item drops, recorded at drop time from the test that
  // actually judged it (a clash with a named item, no free stretch
  // long enough, or the blanket rule under benchDrop 'all'). Optional
  // so drops constructed outside reflowDay (a cancellation records
  // its own) still satisfy the shape; the change review falls back
  // to its generic bench wording only for drops that carry none.
  reason?: string;
}

export interface ReflowCollision {
  itemId: string;
  title: string;
  kind: ItemKind;
  startMin: number;
  endMin: number;
}

/** A booking the delay did not move (bookings never move), flagged with its own cutoffs so
 *  the traveler sees what is still ahead and by when it must be met. */
export interface ReflowFlaggedBooking {
  itemId: string;
  title: string;
  startMin: number | null;
  endMin: number | null;
  /** The booking's own cutoffs, as recorded (check in, cancellation, ...). Empty when none. */
  cutoffs: BookingCutoff[];
}

export interface ReflowSqueeze {
  itemId: string;
  title: string;
  startMin: number;
  endMin: number | null;
  wantedStartMin: number;
  wantedEndMin: number | null;
  collision: ReflowCollision;
  message: string;
}

export interface ReflowUndoEntry {
  itemId: string;
  startMin: number | null;
  endMin: number | null;
  status: ItemStatus;
  // The kind the item had before, when the change altered it (a bench idea
  // placed as an anchor). Optional: older entries never changed a kind.
  kind?: Item['kind'];
  // The state the reflow left this item in. undoReflow restores the
  // pre reflow state only while the item still matches it; an item the
  // traveler edited after the reflow is skipped, never clobbered.
  // Optional so undo entries written before this field existed still
  // restore unconditionally.
  after?: { startMin: number | null; endMin: number | null; status: ItemStatus };
}

export type ReflowUndoKind = 'delay' | 'cancel' | 'missed' | 'reflow';

export interface ReflowUndo {
  dayId: string;
  delayMinutes: number;
  entries: ReflowUndoEntry[];
  // What the recorded change actually was, so the undo's event text can
  // name it honestly. Optional: undo records written before this field
  // existed carry none, and undoReflow infers from the entries then.
  kind?: ReflowUndoKind;
}

export interface ReflowResult {
  dayId: string;
  delayMinutes: number;
  nowMinutes: number;
  // Full input list with changes applied (new objects only for changed items).
  items: Item[];
  shifts: ReflowShift[];
  drops: ReflowDrop[];
  squeezes: ReflowSqueeze[];
  /** Every booking still ahead on the day, unmoved, with its cutoffs. */
  flaggedBookings: ReflowFlaggedBooking[];
  events: ItemEvent[];
  undo: ReflowUndo;
}

function endOf(item: Item): number {
  // An item with a start and a duration but no end ends when its
  // duration runs out; treating it as a point would let other items
  // collide into the span it actually occupies.
  if (item.endMin != null) return item.endMin;
  if (item.startMin != null && item.durationMin != null) return item.startMin + item.durationMin;
  return item.startMin ?? 0;
}

// Half open overlap in whole minutes. Zero length items occupy one minute
// so a point anchor landing on a booking start still counts as a collision.
function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  const aStop = Math.max(aEnd, aStart + 1);
  const bStop = Math.max(bEnd, bStart + 1);
  return aStart < bStop && bStart < aStop;
}

function makeEvent(
  item: Item,
  type: ItemEvent['type'],
  detail: string,
  atISO: string,
  makeId: (prefix: string) => string,
): ItemEvent {
  return { id: makeId('evt'), tripId: item.tripId, itemId: item.id, type, atISO, detail };
}

export function reflowDay(
  day: Day,
  items: Item[],
  delayMinutes: number,
  nowMinutes: number,
  options: ReflowOptions = {},
): ReflowResult {
  const atISO = options.atISO ?? new Date().toISOString();
  const makeId = options.makeId ?? newId;
  const result: ReflowResult = {
    dayId: day.id,
    delayMinutes,
    nowMinutes,
    items: items.slice(),
    shifts: [],
    drops: [],
    squeezes: [],
    flaggedBookings: [],
    events: [],
    undo: { dayId: day.id, delayMinutes, entries: [], kind: 'delay' },
  };
  // A sub minute delay rounds to zero: it must change nothing, drop
  // nothing, and log nothing. A non finite now is rejected the same way.
  if (!Number.isFinite(delayMinutes) || !Number.isFinite(nowMinutes)) return result;
  const delay = Math.round(delayMinutes);
  if (delay <= 0) return result;
  result.delayMinutes = delay;
  result.undo.delayMinutes = delay;
  const allDayItems = items.filter((i) => i.dayId === day.id);
  const dayItems = options.branchSelections
    ? visibleUnderBranch(allDayItems, options.branchSelections)
    : allDayItems;
  const updates = new Map<string, Partial<Item>>();
  const moveEvents: ItemEvent[] = [];
  const dropEvents: ItemEvent[] = [];
  // Hard items: timed bookings. They never move.
  const fixed: ReflowCollision[] = dayItems
    .filter((i) => i.kind === 'booking' && i.status !== 'dropped' && isTimed(i))
    .map((i) => ({
      itemId: i.id,
      title: i.title,
      kind: i.kind,
      startMin: i.startMin as number,
      endMin: endOf(i),
    }));
  // Protected do nothing spans are hard too: an anchor may never shift
  // into one. They ride in the same fixed list with a 'protected' itemId
  // prefix so the squeeze message can name the protected time.
  for (const [idx, span] of normalizeProtectedSpans(day.protectedGaps).entries()) {
    fixed.push({
      itemId: 'protected_' + idx,
      title: span.label ?? 'Protected time',
      kind: 'anchor',
      startMin: span.startMin,
      endMin: span.endMin,
    });
  }
  // Anchors before a shiftFromMin threshold are hard for this call too:
  // the delay has not happened yet at their time, so they hold their
  // places and later anchors must not shift into them unnoticed.
  if (options.shiftFromMin !== undefined) {
    for (const i of dayItems) {
      if (
        i.kind === 'anchor' &&
        i.status === 'planned' &&
        i.startMin !== null &&
        i.startMin < options.shiftFromMin
      ) {
        fixed.push({ itemId: i.id, title: i.title, kind: i.kind, startMin: i.startMin, endMin: endOf(i) });
      }
    }
  }
  // Soft items, processed latest first so a squeezed later anchor becomes
  // fixed before earlier anchors try to shift into it.
  const soft = dayItems
    .filter(
      (i) =>
        i.kind === 'anchor' &&
        i.status === 'planned' &&
        i.startMin !== null &&
        (options.shiftFromMin === undefined || i.startMin >= options.shiftFromMin) &&
        endOf(i) > nowMinutes,
    )
    .sort((a, b) => (b.startMin as number) - (a.startMin as number) || b.sortOrder - a.sortOrder);
  for (const a of soft) {
    const start = a.startMin as number;
    const end = endOf(a);
    const toStart = start + delay;
    const toEnd = end + delay;
    const toEndMin = a.endMin === null ? null : a.endMin + delay;
    const hit = fixed
      .filter(
        (o) =>
          o.itemId !== a.id &&
          // A fixed item counts when it starts at or after the anchor, or
          // started earlier but is still running at the anchor's start.
          // Without the second clause, an anchor sitting inside a long
          // booking (hotel window, train ride) shifts silently inside it.
          (o.startMin >= start || o.endMin > start) &&
          overlaps(toStart, toEnd, o.startMin, o.endMin),
      )
      .sort((x, y) => x.startMin - y.startMin)[0];
    if (hit) {
      const isProtected = hit.itemId.startsWith('protected_');
      const what = isProtected ? 'protected time' : hit.kind === 'booking' ? 'booking' : 'squeezed anchor';
      result.squeezes.push({
        itemId: a.id,
        title: a.title,
        startMin: start,
        endMin: a.endMin,
        wantedStartMin: toStart,
        wantedEndMin: toEndMin,
        collision: hit,
        message:
          '"' +
          a.title +
          '" cannot shift to ' +
          minutesToLabel(toStart) +
          ': it would ' +
          (isProtected ? 'fill' : 'collide with') +
          ' ' +
          (isProtected ? 'your ' : '') +
          what +
          ' "' +
          hit.title +
          '" at ' +
          minutesToLabel(hit.startMin) +
          '. It stays at ' +
          minutesToLabel(start) +
          '.',
      });
      fixed.push({ itemId: a.id, title: a.title, kind: a.kind, startMin: start, endMin: end });
      continue;
    }
    updates.set(a.id, { startMin: toStart, endMin: toEndMin });
    result.undo.entries.push({
      itemId: a.id,
      startMin: a.startMin,
      endMin: a.endMin,
      status: a.status,
      after: { startMin: toStart, endMin: toEndMin, status: a.status },
    });
    result.shifts.push({
      itemId: a.id,
      title: a.title,
      fromStartMin: start,
      fromEndMin: a.endMin,
      toStartMin: toStart,
      toEndMin,
    });
    moveEvents.push(
      makeEvent(
        a,
        'moved',
        'Running late by ' + durationWords(delay) + ': ' + minutesToLabel(start) + ' to ' + minutesToLabel(toStart),
        atISO,
        makeId,
      ),
    );
  }
  // Bench drops, decided in the day's cut order: the traveler's
  // explicit ranking first, then plain bench order for anything
  // unranked (see core/cut-order.ts). The stay longer path and
  // disruption plans share this function, so they inherit the same
  // guards, the same fit gate, and the same drop priority.
  const candidates = effectiveCutOrder(day, dayItems);
  // Guard 1, every caller, every mode: a timed bench item that has
  // already started, or already ended, by nowMinutes is not part of
  // the rest of the day, so there is nothing left of it to fall away.
  const startedOrEnded = (b: Item): boolean =>
    b.startMin !== null && (b.startMin <= nowMinutes || endOf(b) <= nowMinutes);
  // Guard 2, every caller, every mode: a bench item on a branch
  // option that is not the chosen side is an alternative, not a plan
  // item, and never drops. When the branch has no selection yet, or
  // the caller passed no selections at all, no side is known to be
  // chosen, so every option stays an alternative. An item on the
  // chosen side is a plan item and faces the same tests as any other.
  const selections = options.branchSelections;
  const isAlternative = (b: Item): boolean => {
    if (!b.branchId || !b.branchOptionId) return false;
    if (!selections || !selections.has(b.branchId)) return true;
    return selections.get(b.branchId) !== b.branchOptionId;
  };
  const eligible = candidates.filter((b) => !startedOrEnded(b) && !isAlternative(b));
  const dropReasons = new Map<string, string>();
  if ((options.benchDrop ?? 'as-needed') === 'all') {
    for (const b of eligible) {
      dropReasons.set(
        b.id,
        'Ideas fall away first when the day runs late, so bookings and timed stops keep their places.',
      );
    }
  } else {
    // The day as shifted, as blocking windows: every timed non bench
    // item at its post reflow position, the day's protected spans,
    // and timed bench items that are kept (guarded ones hold the
    // time they are actually using; kept eligible ones join as they
    // pass). Branch alternatives are not plan items and block nothing.
    interface Blocker {
      itemId: string;
      title: string;
      startMin: number;
      endMin: number;
      protectedSpan: boolean;
    }
    const blockers: Blocker[] = [];
    for (const i of dayItems) {
      if (i.kind === 'bench' || i.status === 'dropped' || i.startMin === null) continue;
      const u = updates.get(i.id);
      const start = u ? (u.startMin as number) : i.startMin;
      const end = (u ? (u.endMin ?? null) : i.endMin) ?? start;
      blockers.push({ itemId: i.id, title: i.title, startMin: start, endMin: end, protectedSpan: false });
    }
    for (const [idx, span] of normalizeProtectedSpans(day.protectedGaps).entries()) {
      blockers.push({
        itemId: 'protected_' + idx,
        title: span.label ?? 'Protected time',
        startMin: span.startMin,
        endMin: span.endMin,
        protectedSpan: true,
      });
    }
    const benchWindowEnd = (b: Item): number => {
      if (b.endMin !== null) return b.endMin;
      if (b.durationMin !== null) return (b.startMin as number) + b.durationMin;
      return b.startMin as number;
    };
    for (const b of candidates) {
      if (!startedOrEnded(b) || b.startMin === null || isAlternative(b)) continue;
      blockers.push({
        itemId: b.id,
        title: b.title,
        startMin: b.startMin,
        endMin: benchWindowEnd(b),
        protectedSpan: false,
      });
    }
    // Fitting is decided from the protected end of the cut order.
    // The cut order is a sacrifice order (first entry drops first),
    // so the most protected items claim their space first and the
    // least protected are left competing for what remains. Walking
    // the list front to back here would invert the contract: the
    // first listed item would be kept, become a blocker, and make
    // the last listed one drop instead.
    const byProtection = eligible.slice().reverse();
    // Timed bench items, most protected first: one drops only when
    // its own window now clashes with a blocking window. A kept one
    // holds its window, so it blocks the free time measured below.
    for (const b of byProtection) {
      if (b.startMin === null) continue;
      const start = b.startMin;
      const end = benchWindowEnd(b);
      const hit = blockers
        .filter((o) => overlaps(start, end, o.startMin, o.endMin))
        .sort((x, y) => x.startMin - y.startMin || x.endMin - y.endMin)[0];
      if (hit) {
        dropReasons.set(
          b.id,
          hit.protectedSpan
            ? 'Its time runs into protected time at ' + minutesToLabel(hit.startMin) + '.'
            : 'Its time clashes with ' + hit.title + ' at ' + minutesToLabel(hit.startMin) + '.',
        );
      } else {
        blockers.push({ itemId: b.id, title: b.title, startMin: start, endMin: end, protectedSpan: false });
      }
    }
    // Untimed bench items, most protected first: the free stretches
    // between the blocking windows, with time already past cut
    // away. Each kept item takes its minutes out of the first
    // stretch that can hold it; one drops only when no stretch
    // left can hold it.
    const sortedBlockers = blockers
      .map((o) => ({ startMin: o.startMin, endMin: Math.max(o.endMin, o.startMin) }))
      .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
    const windows: { startMin: number; endMin: number; remaining: number }[] = [];
    let cursor: number | null = null;
    for (const w of sortedBlockers) {
      if (cursor !== null && w.startMin > cursor) {
        windows.push({ startMin: cursor, endMin: w.startMin, remaining: w.startMin - cursor });
      }
      if (cursor === null || w.endMin > cursor) cursor = w.endMin;
    }
    for (const w of windows) {
      if (w.endMin <= nowMinutes) {
        w.remaining = 0;
      } else if (w.startMin < nowMinutes) {
        w.remaining = w.endMin - nowMinutes;
      }
    }
    for (const b of byProtection) {
      if (b.startMin !== null) continue;
      const win = windows.find((w) =>
        benchFitsGap(b, { startMin: w.startMin, endMin: w.endMin, minutes: w.remaining }),
      );
      if (win) {
        win.remaining -= b.durationMin ?? 60;
      } else {
        dropReasons.set(b.id, 'No free stretch of the day is long enough for it any more.');
      }
    }
  }
  for (const b of candidates) {
    const reason = dropReasons.get(b.id);
    if (reason === undefined) continue;
    updates.set(b.id, { status: 'dropped' });
    result.undo.entries.push({
      itemId: b.id,
      startMin: b.startMin,
      endMin: b.endMin,
      status: b.status,
      after: { startMin: b.startMin, endMin: b.endMin, status: 'dropped' },
    });
    result.drops.push({ itemId: b.id, title: b.title, previousStatus: b.status, reason });
    dropEvents.push(makeEvent(b, 'dropped', 'Running late by ' + durationWords(delay) + ': bench dropped for the day', atISO, makeId));
  }

  result.shifts.sort((x, y) => x.fromStartMin - y.fromStartMin);
  result.squeezes.sort((x, y) => x.startMin - y.startMin);
  moveEvents.reverse(); // back to time order
  result.flaggedBookings = dayItems
    .filter((i) => i.kind === 'booking' && i.status !== 'dropped' && (i.startMin !== null || i.endMin !== null) && endOf(i) > nowMinutes)
    .sort((a, b) => (a.startMin ?? 0) - (b.startMin ?? 0))
    .map((i) => ({
      itemId: i.id,
      title: i.title,
      startMin: i.startMin,
      endMin: i.endMin,
      cutoffs: (i.booking?.cutoffs ?? []).map((c) => ({ label: c.label, atISO: c.atISO })),
    }));
  result.events = [...moveEvents, ...dropEvents];
  result.items = items.map((i) => {
    const u = updates.get(i.id);
    return u ? { ...i, ...u } : i;
  });
  return result;
}

/**
 * The undo entries for a stay longer change (ui/app.ts builds the
 * applied list by keeping the stayed item's start and extending its
 * end over the reflowed day). Every changed item contributes an
 * entry carrying both its before state and the after state the stay
 * left it in, like every other undo producer: without the after
 * snapshot, undoReflow restores unconditionally and clobbers any
 * edit the traveler made after the stay.
 */
export function stayLongerUndoEntries(
  before: readonly Item[],
  applied: readonly Item[],
): ReflowUndoEntry[] {
  const origById = new Map(before.map((i) => [i.id, i] as const));
  const entries: ReflowUndoEntry[] = [];
  for (const a of applied) {
    const o = origById.get(a.id);
    if (o && (o.startMin !== a.startMin || o.endMin !== a.endMin || o.status !== a.status)) {
      entries.push({
        itemId: o.id,
        startMin: o.startMin,
        endMin: o.endMin,
        status: o.status,
        after: { startMin: a.startMin, endMin: a.endMin, status: a.status },
      });
    }
  }
  return entries;
}

// Restores the exact pre reflow startMin, endMin, and status of every item
// the reflow touched, and returns 'restored' events to log. An entry that
// carries an 'after' snapshot restores only while the item still matches
// it: an item edited since the reflow is reported in skipped and left
// alone, so an undo can never clobber a later edit.
// The event text for an undo, naming what is actually being undone.
// The recorded kind wins. Without one (records written before the kind
// existed), infer from the recorded change itself: a positive delay is
// a running late reflow; entries that only un drop items at unchanged
// times, with no delay, are a cancellation coming back; anything else
// is a generic reflow.
export function undoReflowDetail(undo: ReflowUndo, items: Item[]): string {
  const kind = undo.kind ?? inferUndoKind(undo, items);
  switch (kind) {
    case 'cancel':
      return 'Undo cancellation';
    case 'missed':
      return 'Undo missed booking reflow';
    case 'delay':
      return 'Undo running late by ' + durationWords(undo.delayMinutes);
    default:
      return 'Undo reflow';
  }
}

// Inference limit: this can never return 'missed'. A missed booking's
// own times and status are untouched by its reflow, so a legacy missed
// record (written before undo.kind existed) carries nothing that
// distinguishes it: with a knock on delay it reads as 'delay', without
// one as 'cancel' or 'reflow'. The pinned known behavior is that the
// undo event text for such a record names the inferred kind, not the
// miss. The restore itself is unaffected and stays exact: undoReflow
// restores from the entries, and the kind only names the event text.
function inferUndoKind(undo: ReflowUndo, items: Item[]): ReflowUndoKind {
  if (undo.delayMinutes > 0) return 'delay';
  const byId = new Map(items.map((i) => [i.id, i] as const));
  const touched = undo.entries
    .map((e) => ({ entry: e, item: byId.get(e.itemId) }))
    .filter((x) => x.item !== undefined);
  if (
    // 'cancel' only when every entry the undo recorded is still here
    // and reads as dropped by the reflow: when an entry's item has
    // since been deleted, the survivors alone cannot prove the whole
    // reflow was a cancellation.
    touched.length > 0 &&
    touched.length === undo.entries.length &&
    touched.every(
      ({ entry, item }) =>
        item !== undefined &&
        item.status === 'dropped' &&
        entry.status !== 'dropped' &&
        entry.startMin === item.startMin &&
        entry.endMin === item.endMin,
    )
  ) {
    return 'cancel';
  }
  return 'reflow';
}

export function undoReflow(
  items: Item[],
  undo: ReflowUndo,
  options: ReflowOptions = {},
): { items: Item[]; events: ItemEvent[]; skipped: string[] } {
  const atISO = options.atISO ?? new Date().toISOString();
  const makeId = options.makeId ?? newId;
  const detail = undoReflowDetail(undo, items);
  const byId = new Map(undo.entries.map((e) => [e.itemId, e]));
  const events: ItemEvent[] = [];
  const skipped: string[] = [];
  const restored = items.map((i) => {
    const e = byId.get(i.id);
    if (!e) return i;
    if (
      e.after &&
      (i.startMin !== e.after.startMin || i.endMin !== e.after.endMin || i.status !== e.after.status)
    ) {
      skipped.push(i.id);
      return i;
    }
    const next: Item = {
      ...i,
      startMin: e.startMin,
      endMin: e.endMin,
      status: e.status,
      ...(e.kind ? { kind: e.kind } : {}),
    };
    events.push(makeEvent(next, 'restored', detail, atISO, makeId));
    return next;
  });
  // Entries whose item no longer exists were not restored either:
  // report them as skipped instead of silently dropping them, so a
  // partial restore never reads as a complete one.
  const presentIds = new Set(items.map((i) => i.id));
  for (const e of undo.entries) {
    if (!presentIds.has(e.itemId) && !skipped.includes(e.itemId)) skipped.push(e.itemId);
  }
  return { items: restored, events, skipped };
}
