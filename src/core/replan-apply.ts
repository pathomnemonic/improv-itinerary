// Bridge between a day's items and the replan engine (decision 0003):
// build the request the engine strips and sends, and turn a validated
// proposal back into changed items plus an undo record. Pure. Nothing is
// applied here; the caller shows the review and saves only on a tap.

import type { Day, Item, ItemEvent } from './types';
import { newId } from './types';
import type { ReflowUndo, ReflowUndoEntry } from './reflow';
import type { Proposal, ReplanBlockInput, ReplanReason, ReplanRequest } from './replan-engine';
import { timeFlexOf } from './adjust-day';

/** The day's live items as engine blocks: planned, not dropped, with a time or a length. */
export function buildReplanRequest(input: {
  day: Day;
  items: readonly Item[];
  nowMin: number;
  reason: ReplanReason;
  delayMin?: number;
}): ReplanRequest {
  const blocks: ReplanBlockInput[] = [];
  for (const i of input.items) {
    if (i.dayId !== input.day.id || i.status !== 'planned') continue;
    const timed = i.startMin !== null;
    if (!timed && i.durationMin === null) continue;
    // Bench ideas only count when they are on the day's plan with a time.
    if (i.kind === 'bench' && !timed) continue;
    // A locked block with no time has nothing to hold still and nothing a
    // proposal could match, so it stays out of the request (debug pass M8).
    if (!timed && (i.kind === 'booking' || timeFlexOf(i) === 'fixed')) continue;
    blocks.push({
      id: i.id,
      kind: i.kind === 'booking' ? 'booking' : i.kind === 'bench' ? 'bench' : 'anchor',
      title: i.title,
      startMin: i.startMin,
      endMin: i.endMin ?? (i.startMin !== null && i.durationMin !== null ? i.startMin + i.durationMin : null),
      durationMin: i.durationMin,
      place: null,
      // A fixed time the traveler set stays put like a booking does.
      locked: i.kind === 'booking' || timeFlexOf(i) === 'fixed',
    });
  }
  return { reason: input.reason, nowMin: input.nowMin, delayMin: input.delayMin, blocks };
}

export interface ReplanChange {
  itemId: string;
  title: string;
  kind: 'move' | 'drop';
  fromStartMin: number | null;
  toStartMin: number | null;
  toEndMin: number | null;
}

export interface WireProposal {
  blocks: { id: string; startMin: number; endMin: number }[];
  dropped: string[];
}

/** Map the engine's ref proposal to item ids (the server already does this for the wire form). */
export function wireFromProposal(p: Proposal, refToId: ReadonlyMap<string, string>): WireProposal {
  return {
    blocks: p.blocks.map((b) => ({ id: refToId.get(b.ref) ?? b.ref, startMin: b.startMin, endMin: b.endMin })),
    dropped: p.dropped.map((d) => refToId.get(d) ?? d),
  };
}

/** What a wire proposal would change, in item order. Bookings are never in it. */
export function changesFor(items: readonly Item[], p: WireProposal): ReplanChange[] {
  const byId = new Map(items.map((i) => [i.id, i] as const));
  const out: ReplanChange[] = [];
  for (const b of p.blocks) {
    const it = byId.get(b.id);
    if (!it || it.kind === 'booking') continue;
    if (it.startMin === b.startMin && it.endMin === b.endMin) continue;
    out.push({ itemId: it.id, title: it.title, kind: 'move', fromStartMin: it.startMin, toStartMin: b.startMin, toEndMin: b.endMin });
  }
  for (const id of p.dropped) {
    const it = byId.get(id);
    if (!it || it.kind === 'booking') continue;
    out.push({ itemId: it.id, title: it.title, kind: 'drop', fromStartMin: it.startMin, toStartMin: null, toEndMin: null });
  }
  return out;
}

export interface ReplanApplied {
  items: Item[];
  events: ItemEvent[];
  undo: ReflowUndo;
}

/** Apply a wire proposal to the day's items. Booked items are skipped even if named. */
export function applyReplan(day: Day, items: readonly Item[], p: WireProposal, atISO: string): ReplanApplied {
  const changes = new Map(changesFor(items, p).map((c) => [c.itemId, c] as const));
  const events: ItemEvent[] = [];
  const entries: ReflowUndoEntry[] = [];
  const next = items.map((i) => {
    const c = changes.get(i.id);
    if (!c) return i;
    const after =
      c.kind === 'drop'
        ? { startMin: i.startMin, endMin: i.endMin, status: 'dropped' as const }
        : { startMin: c.toStartMin, endMin: c.toEndMin, status: i.status };
    entries.push({ itemId: i.id, startMin: i.startMin, endMin: i.endMin, status: i.status, after });
    events.push({
      id: newId('evt'),
      tripId: i.tripId,
      itemId: i.id,
      type: c.kind === 'drop' ? 'dropped' : 'moved',
      atISO,
      detail: c.kind === 'drop' ? 'Dropped by the AI replan.' : 'Moved by the AI replan.',
    });
    return { ...i, ...after };
  });
  return { items: next, events, undo: { dayId: day.id, delayMinutes: 0, entries, kind: 'reflow' } };
}
