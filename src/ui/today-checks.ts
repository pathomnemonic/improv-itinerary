// Today view: the traveler's checks, split into Before you go and
// Today, plus cancellation deadline decisions whose day has arrived.
// Framework free. All check text is written with textContent, never
// innerHTML, because titles are user content on shared trips.

import { checkIsOpen } from '../core/checks';
import type { Check, Day, Item } from '../core/types';
import {
  cancellationDecisions,
  splitChecks,
  type CancellationDecision,
} from '../core/checks';
import { utcToLocalInZone } from '../core/tz';

function friendlyDate(key: string): string {
  const d = new Date(key + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) return key;
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export const TODAY_CHECKS_STRINGS = {
  heading: 'To do',
  overdueHeading: 'Overdue',
  dueTodayHeading: 'Due today',
  beforeYouGoHeading: 'Before you go',
  todayHeading: 'Do now',
  decisionHeading: 'Cancel now, or keep it',
  empty: 'Nothing due today.',
  doneForToday: 'Done for today.',
  completeLabel: 'Done',
  keepLabel: 'Keep it',
  cancelLabel: 'Cancel now',
  cancellingLabel: 'Saving…',
  cancelNote: 'Cancelling drops it from the trip. Cancel with the provider too.',
  completingLabel: 'Saving…',
  completeAria: (title: string) => 'Mark "' + title + '" as done',
  keepAria: (title: string) => 'Keep "' + title + '"',
  cancelAria: (title: string) => 'Cancel "' + title + '" now',
  dueOn: (date: string) => 'Due ' + friendlyDate(date),
  allTodos: (n: number) => 'All ' + n + ' to-dos',
  deadlineOn: (date: string) => 'Deadline ' + date,
  keepCostBalance: (amount: string) => 'Keeping it: ' + amount + ' still to pay',
  keepCostTotal: (amount: string) => 'Keeping it: ' + amount + ' total, as booked',
  keepCostUnknown: 'No cost was printed on the booking.',
  completeFailed: (title: string) => 'Could not mark "' + title + '" as done. Try again.',
  cancelFailed: (title: string) => 'Could not cancel "' + title + '". Try again.',
};

const S = TODAY_CHECKS_STRINGS;

function formatAmount(amount: number, currency: string | null): string {
  const num = amount.toFixed(2);
  return currency ? num + ' ' + currency : num;
}

export interface TodayChecksOptions {
  checks: readonly Check[];
  /** ISO instant with Z or an offset. */
  now: string;
  /** The trip's items, for cancellation decisions. Optional: without
   *  items no decision cards are derived. */
  items?: readonly Item[];
  /** The trip's days; the earliest date is the first travel day for
   *  the Before you go split. Optional. */
  days?: readonly Day[];
  /** First travel day (ISO date) when the caller already knows it;
   *  wins over `days`. */
  firstDayDate?: string | null;
  /** The trip's place zone (IANA), when the caller can resolve it:
   *  check deadlines then run on the place's calendar day instead of
   *  the UTC day. */
  zone?: string | null;
  /**
   * Called once per tap. It may return a promise. A rejection shows an
   * error and re-enables the button. Resolving hides the check until fresh
   * data arrives through update().
   */
  onComplete: (checkId: string) => void | Promise<void>;
  /** Show only the nearest N "Before you go" checks, then a link to the
   *  full list at `allHref`. Omit for the whole list. */
  limit?: number;
  allHref?: string;
  /**
   * Called when the traveler picks "Cancel now" on a cancellation
   * decision. Optional: without it, decision cards show only the
   * "Keep it" action. Resolving hides the decision until fresh data
   * arrives through update().
   */
  onCancelBooking?: (itemId: string, checkId: string) => void | Promise<void>;
}

export interface TodayChecksHandle {
  update: (next: {
    checks: readonly Check[];
    now: string;
    items?: readonly Item[];
    days?: readonly Day[];
    firstDayDate?: string | null;
    zone?: string | null;
  }) => void;
  destroy: () => void;
}

interface State {
  checks: readonly Check[];
  now: string;
  items: readonly Item[];
  days: readonly Day[];
  firstDayDate: string | null;
  zone: string | null;
}

function firstDayOf(days: readonly Day[]): string | null {
  let first: string | null = null;
  for (const d of days) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(d.date) && (first === null || d.date < first)) first = d.date;
  }
  return first;
}

// The core checks functions parse `now` strictly and throw on
// anything that is not an ISO instant, and the day key derivation
// in render does the same through toISOString. The interface types
// now as a plain string, so its validity is a runtime assumption:
// validate once, with the same contract the core enforces, and let
// render degrade instead of taking out the whole section.
const NOW_INSTANT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/i;

function isUsableNow(now: string): boolean {
  return typeof now === 'string' && NOW_INSTANT_RE.test(now) && !Number.isNaN(Date.parse(now));
}

export function mount(container: HTMLElement, options: TodayChecksOptions): TodayChecksHandle {
  let state: State = {
    checks: options.checks,
    now: options.now,
    items: options.items ?? [],
    days: options.days ?? [],
    firstDayDate: options.firstDayDate ?? null,
    zone: options.zone ?? null,
  };
  const root = document.createElement('section');
  root.className = 'today-checks';
  root.setAttribute('aria-label', S.heading);
  const heading = document.createElement('h2');
  heading.id = 'today-checks-heading';
  if (options.allHref) {
    // The word itself opens the whole list.
    const link = document.createElement('a');
    link.href = options.allHref;
    link.textContent = S.heading;
    heading.appendChild(link);
  } else {
    heading.textContent = S.heading;
  }
  heading.tabIndex = -1;
  const body = document.createElement('div');
  const status = document.createElement('p');
  status.className = 'today-checks__status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  // Focus parks here while an action is pending: the pending
  // button is disabled, and a disabled button cannot hold focus.
  status.tabIndex = -1;
  root.append(heading, body, status);
  container.appendChild(root);
  const completed = new Set<string>();
  const cancelled = new Set<string>();
  const pending = new Set<string>();
  let destroyed = false;

  // Focus is remembered as an intent: the check id PLUS the action.
  // Keep and Cancel are two buttons answering one decision for the
  // same check, so an id alone cannot tell them apart, and focus
  // left on Cancel used to come back on Keep. While an action is in
  // flight its intent is held here, independent of the live DOM, so
  // the renders it triggers can park and then return focus.
  type FocusIntent = { id: string; action: 'complete' | 'cancel' };
  let pendingFocus: FocusIntent | null = null;

  function visible(list: Check[]): Check[] {
    return list.filter((c) => !completed.has(c.id) && !cancelled.has(c.id));
  }

  function completeButton(check: Check, label: string, aria: string): HTMLButtonElement {
    const isPending = pending.has(check.id);
    // Keep and Cancel are two answers to one decision, so each
    // pends against the other as well as itself: while either is
    // in flight, both buttons are disabled.
    const otherPending = pending.has('cancel:' + check.id);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'today-checks__complete btn-secondary';
    button.dataset.checkId = check.id;
    button.disabled = isPending || otherPending;
    button.setAttribute('aria-label', aria);
    if (isPending) button.setAttribute('aria-busy', 'true');
    button.textContent = isPending ? S.completingLabel : label;
    return button;
  }

  function renderCheckItem(check: Check, showDue: boolean): HTMLElement {
    const li = document.createElement('li');
    li.className = 'today-checks__item';
    const label = document.createElement('span');
    label.className = 'today-checks__title';
    label.textContent = check.title;
    li.appendChild(label);
    if (showDue) {
      const meta = document.createElement('span');
      meta.className = 'today-checks__meta';
      meta.textContent = S.dueOn(check.deadline);
      li.appendChild(meta);
    }
    li.appendChild(completeButton(check, S.completeLabel, S.completeAria(check.title)));
    return li;
  }

  function renderGroup(
    title: string,
    list: Check[],
    opts: { overdue?: boolean; showDue?: (c: Check) => boolean } = {},
  ): HTMLElement {
    const group = document.createElement('div');
    group.className = 'today-checks__group' + (opts.overdue ? ' today-checks__group--overdue' : '');
    const h = document.createElement('h3');
    h.textContent = title;
    const ul = document.createElement('ul');
    ul.className = 'today-checks__list';
    for (const check of list) {
      ul.appendChild(renderCheckItem(check, opts.showDue ? opts.showDue(check) : false));
    }
    group.append(h, ul);
    return group;
  }

  function renderDecision(decision: CancellationDecision): HTMLElement {
    const { check, item } = decision;
    const group = document.createElement('div');
    group.className = 'today-checks__group today-checks__group--decision';
    const h = document.createElement('h3');
    h.textContent = S.decisionHeading;
    const ul = document.createElement('ul');
    ul.className = 'today-checks__list';
    const li = document.createElement('li');
    li.className = 'today-checks__item today-checks__item--decision';
    const main = document.createElement('span');
    main.className = 'today-checks__title';
    main.textContent = item.title;
    const meta = document.createElement('span');
    meta.className = 'today-checks__meta';
    meta.textContent = S.deadlineOn(check.deadline);
    const cost = document.createElement('span');
    cost.className = 'today-checks__meta';
    cost.textContent =
      decision.keepCost === null
        ? S.keepCostUnknown
        : decision.keepCost.basis === 'balance-due'
          ? S.keepCostBalance(formatAmount(decision.keepCost.amount, decision.keepCost.currency))
          : S.keepCostTotal(formatAmount(decision.keepCost.amount, decision.keepCost.currency));
    main.append(document.createElement('br'), meta, document.createElement('br'), cost);
    li.appendChild(main);
    li.appendChild(completeButton(check, S.keepLabel, S.keepAria(item.title)));
    if (options.onCancelBooking) {
      const isPending = pending.has('cancel:' + check.id);
      const otherPending = pending.has(check.id);
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'today-checks__cancel btn-secondary';
      cancel.dataset.cancelCheckId = check.id;
      cancel.dataset.itemId = item.id;
      cancel.disabled = isPending || otherPending;
      cancel.setAttribute('aria-label', S.cancelAria(item.title));
      if (isPending) cancel.setAttribute('aria-busy', 'true');
      cancel.textContent = isPending ? S.cancellingLabel : S.cancelLabel;
      li.appendChild(cancel);
    }
    ul.appendChild(li);
    group.append(h, ul);
    if (options.onCancelBooking) {
      const note = document.createElement('p');
      note.className = 'today-checks__meta';
      note.textContent = S.cancelNote;
      group.appendChild(note);
    }
    return group;
  }

  function render(): void {
    if (destroyed) return;
    // Remember which action button had focus, so a re-render keeps
    // it: the intent carries the action as well as the check id,
    // and an in flight action's held intent stands when the live
    // focus has already been parked on the status line.
    const active = document.activeElement;
    let intent: FocusIntent | null = null;
    if (active instanceof HTMLButtonElement && body.contains(active)) {
      if (active.dataset.cancelCheckId) {
        intent = { id: active.dataset.cancelCheckId, action: 'cancel' };
      } else if (active.dataset.checkId) {
        intent = { id: active.dataset.checkId, action: 'complete' };
      }
    }
    if (intent === null) intent = pendingFocus;
    body.replaceChildren();
    // With an unusable clock nothing time dependent can be stated:
    // no decisions, no Before you go / Today split, no due labels.
    // The checks themselves still render, as one plain list, so a
    // bad instant degrades the section instead of emptying it.
    const nowUsable = isUsableNow(state.now);
    const decisions = (
      nowUsable ? cancellationDecisions(state.checks, state.items, state.now, state.zone) : []
    ).filter((d) => !completed.has(d.check.id) && !cancelled.has(d.check.id));
    const decisionIds = new Set(decisions.map((d) => d.check.id));
    const rest = state.checks.filter((c) => !decisionIds.has(c.id));
    const firstDay = state.firstDayDate ?? firstDayOf(state.days);
    // Locally settled checks count as done for the split. Without
    // this, splitChecks sees a locally completed check as still open,
    // doneForToday stays false, and completing the last check due
    // today hides it without the done line ever appearing (the
    // traveler waits for fresh data to learn the day is settled).
    const effective = rest.map((c) =>
      completed.has(c.id) || cancelled.has(c.id) ? { ...c, done: true } : c,
    );
    const split = nowUsable ? splitChecks(effective, state.now, firstDay, state.zone) : null;
    const before = split ? visible(split.beforeYouGo) : [];
    const todayList = split ? visible(split.today) : [];
    // The place's own calendar day when a zone is known, so the due
    // labels agree with the split above; the UTC day otherwise.
    // Null when the clock is unusable; no due labels are shown then.
    const todayKey = nowUsable
      ? ((state.zone ? utcToLocalInZone(state.zone, state.now)?.dateIso : undefined) ??
        new Date(Date.parse(state.now)).toISOString().slice(0, 10))
      : null;
    for (const d of decisions) body.appendChild(renderDecision(d));
    if (before.length > 0) {
      const cap = options.limit && options.allHref ? options.limit : before.length;
      const shown = [...before].sort((a, b) => a.deadline.localeCompare(b.deadline)).slice(0, cap);
      body.appendChild(renderGroup(S.beforeYouGoHeading, shown, { showDue: () => true }));
      if (before.length > cap && options.allHref) {
        const more = document.createElement('a');
        more.className = 'today-checks__all';
        more.href = options.allHref;
        more.textContent = S.allTodos(before.length) + ' ›';
        body.appendChild(more);
      }
    }
    if (todayList.length > 0) {
      body.appendChild(
        renderGroup(S.todayHeading, todayList, {
          showDue: (c) => c.deadline !== todayKey,
        }),
      );
    }
    if (split === null) {
      const all = visible(effective.filter((c) => checkIsOpen(c)));
      if (all.length > 0) {
        body.appendChild(renderGroup(S.todayHeading, all, { showDue: () => false }));
      }
    }
    if (split !== null && split.doneForToday && todayList.length === 0 && decisions.length === 0) {
      const p = document.createElement('p');
      // A section holding no checks at all is empty, not done: the
      // two states read differently, so they stay distinct. (With no
      // decisions showing, rest covers every check in state.)
      if (rest.length === 0) {
        p.className = 'today-checks__empty';
        p.textContent = S.empty;
      } else {
        p.className = 'today-checks__done';
        p.textContent = S.doneForToday;
      }
      body.appendChild(p);
    }
    if (intent !== null) {
      const selector =
        intent.action === 'cancel' ? 'button[data-cancel-check-id]' : 'button[data-check-id]';
      const match = Array.from(body.querySelectorAll<HTMLButtonElement>(selector)).find(
        (b) =>
          (intent.action === 'cancel' ? b.dataset.cancelCheckId : b.dataset.checkId) ===
          intent.id,
      );
      if (match && !match.disabled) {
        match.focus();
      } else if (match) {
        // The action is still in flight and its button is disabled:
        // park focus on the status line rather than calling focus
        // on a button that cannot take it and losing the place.
        status.focus();
      } else {
        heading.focus();
      }
    }
  }

  async function complete(id: string): Promise<void> {
    if (destroyed || pending.has(id) || pending.has('cancel:' + id) || completed.has(id)) return;
    const title = state.checks.find((c) => c.id === id)?.title ?? '';
    pending.add(id);
    pendingFocus = { id, action: 'complete' };
    status.textContent = '';
    render();
    try {
      await options.onComplete(id);
      if (!destroyed) completed.add(id);
    } catch {
      if (!destroyed) status.textContent = S.completeFailed(title);
    } finally {
      pending.delete(id);
      if (!destroyed) render();
      pendingFocus = null;
    }
  }

  async function cancelBooking(itemId: string, checkId: string): Promise<void> {
    if (!options.onCancelBooking || destroyed) return;
    const key = 'cancel:' + checkId;
    if (pending.has(key) || pending.has(checkId) || cancelled.has(checkId) || completed.has(checkId))
      return;
    const title =
      state.items.find((i) => i.id === itemId)?.title ??
      state.checks.find((c) => c.id === checkId)?.title ??
      '';
    pending.add(key);
    pendingFocus = { id: checkId, action: 'cancel' };
    status.textContent = '';
    render();
    try {
      await options.onCancelBooking(itemId, checkId);
      if (!destroyed) cancelled.add(checkId);
    } catch {
      if (!destroyed) status.textContent = S.cancelFailed(title);
    } finally {
      pending.delete(key);
      if (!destroyed) render();
      pendingFocus = null;
    }
  }

  function onClick(event: Event): void {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const cancelButton = target.closest<HTMLButtonElement>('button[data-cancel-check-id]');
    if (cancelButton && body.contains(cancelButton) && !cancelButton.disabled) {
      const checkId = cancelButton.dataset.cancelCheckId;
      const itemId = cancelButton.dataset.itemId;
      if (checkId && itemId) void cancelBooking(itemId, checkId);
      return;
    }
    const button = target.closest<HTMLButtonElement>('button[data-check-id]');
    if (!button || !body.contains(button) || button.disabled) return;
    const id = button.dataset.checkId;
    if (id) void complete(id);
  }

  body.addEventListener('click', onClick);
  render();
  return {
    update(next) {
      if (destroyed) return;
      state = {
        checks: next.checks,
        now: next.now,
        items: next.items ?? state.items,
        days: next.days ?? state.days,
        firstDayDate: next.firstDayDate !== undefined ? next.firstDayDate : state.firstDayDate,
        zone: next.zone !== undefined ? next.zone : state.zone,
      };
      // Once fresh data shows a locally completed check as done or gone,
      // stop tracking it.
      for (const id of Array.from(completed)) {
        const c = next.checks.find((x) => x.id === id);
        if (!c || c.done) completed.delete(id);
      }
      for (const id of Array.from(cancelled)) {
        const c = next.checks.find((x) => x.id === id);
        if (!c || c.done) cancelled.delete(id);
      }
      render();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      body.removeEventListener('click', onClick);
      pending.clear();
      completed.clear();
      cancelled.clear();
      root.remove();
    },
  };
}
