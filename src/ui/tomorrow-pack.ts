// Tomorrow pack view: tomorrow's offline pack manifest, precomputed by
// src/core/tomorrow-pack.ts. Framework free. All text is written with
// textContent, never innerHTML, because entry labels and reasons are built
// from user content on shared trips.

import type { PackEntry, PackEntryKind, PackSummary, TomorrowPack } from '../core/tomorrow-pack';
import { PACK_ENTRY_KINDS } from '../core/tomorrow-pack';
import type { BranchDecision } from '../core/branch-decisions';
import type { TomorrowBundle } from '../services/tomorrow-bundle';

export const TOMORROW_PACK_STRINGS = {
  heading: 'Tomorrow, packed for offline',
  empty: 'Nothing to pack for tomorrow.',
  decisionsHeading: 'Decide for tomorrow',
  decideBy: (label: string) => 'Decide by ' + label,
  suggested: (optionLabel: string, reason: string) =>
    'Suggested: ' + optionLabel + '. ' + reason,
  commits: (titles: string[], totalMembers: number) => {
    if (totalMembers === 0) {
      return 'Commits you to: nothing timed or booked';
    }
    const unnamed = totalMembers - titles.length;
    if (titles.length > 0 && unnamed > 0) {
      return (
        'Commits you to: ' +
        titles.join(', ') +
        ' + ' +
        unnamed +
        ' unnamed ' +
        (unnamed === 1 ? 'member' : 'members')
      );
    }
    if (titles.length > 0) {
      return 'Commits you to: ' + titles.join(', ');
    }
    // All members are unnamed
    return (
      'Commits you to: ' +
      unnamed +
      ' unnamed ' +
      (unnamed === 1 ? 'member' : 'members')
    );
  },
  resolve: (optionLabel: string) => 'Resolve: go with ' + optionLabel,
  resolveConsequence:
    "Resolving settles the choice: the other option's ideas move to Ideas, and a booking on the losing side stays and is flagged.",
  overdue: 'This decision is overdue.',
  total: (count: number) => count + (count === 1 ? ' entry' : ' entries') + ' to cache',
  kindHeading: (kind: PackEntryKind) => {
    switch (kind) {
      case 'item':
        return 'Items';
      case 'ticket':
        return 'Tickets';
      case 'check':
        return 'Checks';
      case 'document':
        return 'Documents';
      case 'phrase':
        return 'Key phrases';
    }
  },
};

const S = TOMORROW_PACK_STRINGS;

export interface TomorrowPackOptions {
  pack: TomorrowPack;
  /** Precomputed counts, from packSummary in core/tomorrow-pack.ts. */
  summary: PackSummary;
  /**
   * The verified offline bundle for this pack (services/tomorrow-bundle),
   * when the shell prepared one. Its manifest line states only what
   * actually verified as saved on device. Absent, no line is shown.
   */
  bundle?: TomorrowBundle | null;
  /**
   * Resolves one of the pack's branch decisions to the named option.
   * This is a commit, distinct from the Plan view's branch select,
   * which is a reversible selection that writes selectedOptionId
   * only. The shell wires this to core resolveBranch applied through
   * the repo: the pack settles the choice, the losing option's
   * anchors are demoted to the bench (Ideas) with duration preserved,
   * and a booking on the losing side is never demoted: it stays and
   * is flagged. Absent, the decisions are listed without resolve
   * buttons.
   */
  onResolveBranch?: (branchId: string, optionId: string) => void;
  /**
   * A transient notice naming bookings a pack resolve kept and
   * flagged, composed by the shell (core flaggedBookingsNotice).
   * Rendered in the pack area until the shell replaces it on a later
   * render. Absent or null, no line is shown.
   */
  flaggedNotice?: string | null;
}

export interface TomorrowPackHandle {
  update: (next: TomorrowPackOptions) => void;
  destroy: () => void;
}

export function mount(container: HTMLElement, options: TomorrowPackOptions): TomorrowPackHandle {
  let state: TomorrowPackOptions = {
    pack: options.pack,
    summary: options.summary,
    bundle: options.bundle ?? null,
    onResolveBranch: options.onResolveBranch,
    flaggedNotice: options.flaggedNotice ?? null,
  };
  const root = document.createElement('section');
  root.className = 'tomorrow-pack';
  root.setAttribute('aria-label', S.heading);
  const heading = document.createElement('h2');
  heading.textContent = S.heading;
  const body = document.createElement('div');
  root.append(heading, body);
  container.appendChild(root);
  let destroyed = false;

  function renderGroup(kind: PackEntryKind, entries: PackEntry[]): HTMLElement {
    const group = document.createElement('div');
    group.className = 'tomorrow-pack__group';
    const h = document.createElement('h3');
    h.textContent = S.kindHeading(kind);
    const ul = document.createElement('ul');
    ul.className = 'tomorrow-pack__list';
    for (const entry of entries) {
      const li = document.createElement('li');
      li.className = 'tomorrow-pack__item';
      const label = document.createElement('span');
      label.className = 'tomorrow-pack__label';
      label.textContent = entry.label;
      const reason = document.createElement('span');
      reason.className = 'tomorrow-pack__reason';
      reason.textContent = entry.reason;
      li.append(label, reason);
      ul.appendChild(li);
    }
    group.append(h, ul);
    return group;
  }

  function renderDecision(decision: BranchDecision): HTMLElement {
    const box = document.createElement('div');
    box.className = 'tomorrow-pack__decision';
    const label = document.createElement('p');
    label.className = 'tomorrow-pack__decision-label';
    label.textContent = decision.label;
    box.appendChild(label);
    if (decision.decideByLabel !== null) {
      const decideBy = document.createElement('p');
      decideBy.className = 'tomorrow-pack__decision-decide-by';
      decideBy.textContent = S.decideBy(decision.decideByLabel);
      box.appendChild(decideBy);
    }
    if (decision.decideByOverdue) {
      const overdue = document.createElement('p');
      overdue.className = 'tomorrow-pack__decision-overdue';
      overdue.textContent = S.overdue;
      box.appendChild(overdue);
    }
    if (decision.suggestion) {
      const suggestedOption = decision.options.find(
        (o) => o.optionId === decision.suggestion?.optionId,
      );
      const line = document.createElement('p');
      line.className = 'tomorrow-pack__decision-suggestion';
      line.textContent = S.suggested(
        suggestedOption ? suggestedOption.label : '',
        decision.suggestion.reason,
      );
      box.appendChild(line);
    }
    const ul = document.createElement('ul');
    ul.className = 'tomorrow-pack__decision-options';
    for (const option of decision.options) {
      const li = document.createElement('li');
      li.className = 'tomorrow-pack__decision-option';
      const name = document.createElement('span');
      name.className = 'tomorrow-pack__decision-option-label';
      name.textContent = option.label;
      const totalMembers = option.members.length;
      const namedTitles = option.members.map((m) => m.title.trim()).filter((t) => t.length > 0);
      const commits = document.createElement('span');
      commits.className = 'tomorrow-pack__decision-commits';
      commits.textContent = S.commits(namedTitles, totalMembers);
      li.append(name, commits);
      if (state.onResolveBranch) {
        const onResolveBranch = state.onResolveBranch;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'tomorrow-pack__decision-resolve';
        button.textContent = S.resolve(option.label);
        button.dataset.branch = decision.branchId;
        button.dataset.option = option.optionId;
        button.addEventListener('click', () =>
          onResolveBranch(decision.branchId, option.optionId),
        );
        li.appendChild(button);
      }
      ul.appendChild(li);
    }
    box.appendChild(ul);
    if (state.onResolveBranch) {
      const consequence = document.createElement('p');
      consequence.className = 'tomorrow-pack__decision-consequence';
      consequence.textContent = S.resolveConsequence;
      box.appendChild(consequence);
    }
    return box;
  }

  function renderDecisions(): void {
    const decisions = state.pack.branchDecisions ?? [];
    if (decisions.length === 0) return;
    const section = document.createElement('div');
    section.className = 'tomorrow-pack__decisions';
    const h = document.createElement('h3');
    h.textContent = S.decisionsHeading;
    section.appendChild(h);
    for (const decision of decisions) section.appendChild(renderDecision(decision));
    body.appendChild(section);
  }

  function render(): void {
    if (destroyed) return;
    body.replaceChildren();
    const total = document.createElement('p');
    total.className = 'tomorrow-pack__total';
    total.textContent = S.total(state.summary.total);
    body.appendChild(total);
    if (state.bundle) {
      const bundleLine = document.createElement('p');
      bundleLine.className = 'tomorrow-pack__bundle';
      bundleLine.textContent = state.bundle.manifestLine;
      body.appendChild(bundleLine);
    }
    if (state.flaggedNotice) {
      const notice = document.createElement('p');
      notice.className = 'tomorrow-pack__flagged-notice';
      notice.textContent = state.flaggedNotice;
      body.appendChild(notice);
    }
    renderDecisions();
    if (state.pack.entries.length === 0) {
      const p = document.createElement('p');
      p.textContent = S.empty;
      body.appendChild(p);
      return;
    }
    for (const kind of PACK_ENTRY_KINDS) {
      const entries = state.pack.entries.filter((e) => e.kind === kind);
      if (entries.length > 0) body.appendChild(renderGroup(kind, entries));
    }
  }

  render();
  return {
    update(next) {
      if (destroyed) return;
      state = {
        pack: next.pack,
        summary: next.summary,
        bundle: next.bundle ?? null,
        onResolveBranch: next.onResolveBranch,
        flaggedNotice: next.flaggedNotice ?? null,
      };
      render();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      root.remove();
    },
  };
}
