// The AI replan card on Today's Adjust my day panel (decisions 0002 and 0003).
// State and presentation only: the service does the asking, core/replan-apply
// builds the request and the changes. Nothing is applied until the traveler
// taps Apply, and a rate limit shows quick options, never an error.

import type { Day, Item } from '../core/types';
import { minutesToLabel } from '../core/time';
import { applyReplan, buildReplanRequest, changesFor, type ReplanApplied, type WireProposal } from '../core/replan-apply';
import type { ReplanReason, ReplanRequest, QuickTap } from '../core/replan-engine';
import { ReplanService, detectReplanAnswer, type HandoffPackage } from '../services/replan';
import type { Check } from '../core/types';
import { buildReadinessContext } from '../core/replan-readiness-context';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const TAP_LABEL: Record<QuickTap, string> = {
  'shift-later': 'Shift the rest of today later',
  'drop-optional': 'Skip the optional stops',
  'keep-bookings-only': 'Keep only what is booked',
};

export type AiReplanState =
  | { phase: 'working'; dayId: string }
  | { phase: 'review'; dayId: string; source: string; proposal: WireProposal }
  | { phase: 'waiting'; dayId: string; queueId: string | null; quickTaps: QuickTap[]; handoff: HandoffPackage; note?: string }
  | { phase: 'applied'; dayId: string; count: number };

export function aiReplanButtonHtml(dayId: string): string {
  return (
    '<button type="button" class="btn-secondary" data-action="adjust-ai-replan" data-day="' + esc(dayId) + '">Replan with AI</button>'
  );
}

export function aiReplanHtml(state: AiReplanState, items: readonly Item[]): string {
  if (state.phase === 'working') {
    return '<section class="adjust ai-replan" aria-live="polite"><h2>Replanning</h2><p class="muted">Checking a few ways to fit the day. Your bookings will not move.</p></section>';
  }
  if (state.phase === 'applied') {
    return (
      '<section class="adjust ai-replan"><h2>Day replanned</h2><p>' + state.count + (state.count === 1 ? ' change' : ' changes') +
      ' made.</p><button type="button" class="btn-tertiary" data-action="ai-replan-undo">Undo</button> ' +
      '<button type="button" class="btn-tertiary" data-action="ai-replan-close">Done</button></section>'
    );
  }
  if (state.phase === 'review') {
    const changes = changesFor(items, state.proposal);
    const rows = changes
      .map((c) =>
        '<li class="adjust-row"><b>' + esc(c.title) + '</b><span class="adjust-row__what">' +
        (c.kind === 'drop' ? 'Skipped, kept in Backup plans' : esc(minutesToLabel(c.fromStartMin ?? 0)) + ' to ' + esc(minutesToLabel(c.toStartMin ?? 0))) +
        '</span></li>',
      )
      .join('');
    return (
      '<section class="adjust ai-replan"><h2>A way to fit the day</h2>' +
      (changes.length
        ? '<ul class="plain adjust-list">' + rows + '</ul><p class="muted">Bookings stay exactly where they are.</p>'
        : '<p>The day already fits. Nothing needs to change.</p>') +
      '<p class="adjust-actions">' +
      (changes.length ? '<button type="button" class="btn-primary" data-action="ai-replan-apply">Apply</button> ' : '') +
      '<button type="button" class="btn-tertiary" data-action="ai-replan-close">Not now</button></p></section>'
    );
  }
  const taps = state.quickTaps
    .map((t) => '<button type="button" class="adjust-chip" data-action="ai-replan-tap" data-tap="' + t + '">' + esc(TAP_LABEL[t]) + '</button>')
    .join('');
  return (
    '<section class="adjust ai-replan" aria-live="polite"><h2>' + (state.queueId === null && state.note ? 'The helper is out of reach' : 'Still working on it') + '</h2>' +
    '<p class="muted">' + esc(state.note ?? 'The helper is busy. Your request is saved and will be tried again. Meanwhile:') + '</p>' +
    '<div class="adjust-chips">' + taps + '</div>' +
    '<p class="adjust-ai"><button type="button" class="btn-tertiary" data-action="ai-replan-copy">Copy for my own AI</button> ' +
    '<button type="button" class="btn-tertiary" data-action="ai-replan-paste">I have its answer</button> ' +
    '<button type="button" class="btn-tertiary" data-action="ai-replan-close">Cancel</button></p></section>'
  );
}

export interface AiReplanHost {
  service: ReplanService;
  listItems(dayId: string): Promise<Item[]>;
  listChecks(tripId: string): Promise<Check[]>;
  saveItems(items: Item[]): Promise<void>;
  copy(text: string): Promise<boolean>;
  readClipboard(): Promise<string | null>;
  rerender(): Promise<void>;
  notice(text: string): void;
}

/** Holds one replan at a time for the day it was started on. */
export class AiReplanController {
  state: AiReplanState | null = null;
  private request: ReplanRequest | null = null;
  private day: Day | null = null;
  private before: Item[] = [];
  private applied: ReplanApplied | null = null;

  constructor(private host: AiReplanHost) {}

  async start(day: Day, nowMin: number, reason: ReplanReason = 'free-form', delayMin?: number): Promise<void> {
    const items = await this.host.listItems(day.id);
    this.day = day;
    this.request = buildReplanRequest({ day, items, nowMin, reason, delayMin });
    this.state = { phase: 'working', dayId: day.id };
    await this.host.rerender();
    let readinessCtx: string[] | undefined;
    try {
      const tripId = this.day?.tripId ?? '';
      if (tripId) {
        const checks = await this.host.listChecks(tripId);
        const ctx = buildReadinessContext(checks, tripId);
        if (ctx.lines.length > 0) readinessCtx = ctx.lines;
      }
    } catch { /* readiness context is best-effort */ }
    const res = await this.host.service.replan(this.request, readinessCtx);
    if (!this.state || this.state.phase !== 'working') return; // cancelled meanwhile
    this.state =
      res.kind === 'proposal'
        ? { phase: 'review', dayId: day.id, source: res.source, proposal: res.proposal }
        : {
            phase: 'waiting',
            dayId: day.id,
            queueId: res.kind === 'waiting' ? res.queueId : null,
            quickTaps: res.quickTaps,
            handoff: res.handoff,
            ...(res.kind === 'handoff' ? { note: 'The cloud helper is off or out of reach, so nothing is waiting. You can still fix the day yourself or ask your own AI:' } : {}),
          };
    await this.host.rerender();
  }

  /** Re-ask a queued request (called on a timer and when the app comes back online). */
  async retryWaiting(): Promise<void> {
    const st = this.state;
    if (!st || st.phase !== 'waiting' || !st.queueId || !this.request) return;
    const res = await this.host.service.poll(st.queueId, this.request);
    if (res && res.kind === 'proposal' && this.state === st) {
      this.state = { phase: 'review', dayId: st.dayId, source: res.source, proposal: res.proposal };
      await this.host.rerender();
    }
  }

  async handle(action: string): Promise<boolean> {
    const st = this.state;
    if (action === 'ai-replan-close') {
      this.state = null;
      await this.host.rerender();
      return true;
    }
    if (action === 'ai-replan-copy' && st?.phase === 'waiting') {
      const ok = await this.host.copy(st.handoff.prompt);
      this.host.notice(ok ? 'Copied. Paste it into your AI chat, then tap I have its answer.' : 'Could not copy. Try again.');
      return true;
    }
    if (action === 'ai-replan-paste' && st?.phase === 'waiting' && this.request) {
      const text = await this.host.readClipboard();
      const wire = text ? detectReplanAnswer(text, this.request) : null;
      if (!wire) {
        this.host.notice('That answer does not fit the day yet. Ask your AI to keep bookings where they are and not overlap anything.');
        return true;
      }
      this.state = { phase: 'review', dayId: st.dayId, source: 'your AI', proposal: wire };
      await this.host.rerender();
      return true;
    }
    if (action === 'ai-replan-apply' && st?.phase === 'review' && this.day) {
      const current = await this.host.listItems(this.day.id);
      const applied = applyReplan(this.day, current, st.proposal, new Date().toISOString());
      this.before = current;
      this.applied = applied;
      const changedIds = new Set(applied.undo.entries.map((e) => e.itemId));
      await this.host.saveItems(applied.items.filter((i) => changedIds.has(i.id)));
      this.state = { phase: 'applied', dayId: this.day.id, count: changedIds.size };
      await this.host.rerender();
      return true;
    }
    if (action === 'ai-replan-undo' && st?.phase === 'applied' && this.applied) {
      const ids = new Set(this.applied.undo.entries.map((e) => e.itemId));
      await this.host.saveItems(this.before.filter((i) => ids.has(i.id)));
      this.applied = null;
      this.state = null;
      await this.host.rerender();
      return true;
    }
    return false;
  }
}
