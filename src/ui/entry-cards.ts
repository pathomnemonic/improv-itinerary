// Entry cards: one per country entry rule, for Essentials.
// Framework free. All text is written with textContent, never innerHTML,
// because form names and booking titles are user or reference content.
//
// The EntryRule shape is the canonical one in src/data/entry-rules.ts,
// shared with the readiness generator: the window opens windowDays
// before the arrival date, which is exactly the rule the generated
// check's deadline is drawn from. The generated check for a rule carries
// the rule's id as its sourceRef.

import { checkIsOpen } from '../core/checks';
import type { Check, Item } from '../core/types';
import type { EntryRule } from '../data/entry-rules';
import { addDays, dateLabel } from '../core/time';

export type { EntryRule };

export type EntryWindowState = 'closed' | 'open' | 'overdue';

export const ENTRY_CARDS_STRINGS = {
  heading: 'Entry requirements',
  empty: 'No entry requirements for this trip.',
  closedLine: (opensOn: string) => 'Opens ' + dateLabel(opensOn),
  openLine: 'Open now',
  overdueLine: 'Overdue: the window has passed',
  checkDone: 'Task done',
  checkPending: (deadline: string) => 'Task due ' + dateLabel(deadline),
  whyForBooking: (title: string, arrivalDate: string) =>
    'Because of ' + title + ', arriving ' + dateLabel(arrivalDate),
  whyForArrival: (country: string, arrivalDate: string) =>
    'For your arrival in ' + country + ' on ' + dateLabel(arrivalDate),
};

const S = ENTRY_CARDS_STRINGS;

/** The date the filing window opens: arrival minus the rule's window. */
export function windowOpensOn(rule: EntryRule, arrivalDate: string): string {
  return addDays(arrivalDate, -Math.max(0, rule.windowDays));
}

/**
 * Window state for one rule on one day. Dates are ISO dates and compare
 * lexicographically. The window is open from the open date through the
 * arrival day itself; after arrival day it is overdue.
 */
export function entryWindowState(
  rule: EntryRule,
  arrivalDate: string,
  today: string,
): EntryWindowState {
  if (today < windowOpensOn(rule, arrivalDate)) return 'closed';
  if (today > arrivalDate) return 'overdue';
  return 'open';
}

/**
 * The generated check a rule spawned for a specific arrival, when the
 * generator has run. Matches by sourceRef and deadline (the arrival
 * date), so each entry event's card finds only the check spawned for
 * that particular arrival.
 */
export function linkedCheckFor(
  rule: EntryRule,
  checks: readonly Check[],
  arrivalDate: string,
): Check | null {
  return (
    checks.find(
      (c) => c.generated === true && c.sourceRef === rule.id && c.deadline === arrivalDate && checkIsOpen(c),
    ) ??
    checks.find((c) => c.generated === true && c.sourceRef === rule.id && c.deadline === arrivalDate) ??
    null
  );
}

export interface EntryCardInput {
  rule: EntryRule;
  /** ISO date the traveler enters the rule's country. */
  arrivalDate: string;
  /** ISO date for "today". */
  today: string;
  /** The booking that causes this entry (the flight in), when known. */
  triggerItem?: Item | null;
  /** The linked generated check, when one exists. */
  check?: Check | null;
}

export interface EntryCardData {
  ruleId: string;
  country: string;
  formName: string;
  note: string | null;
  windowState: EntryWindowState;
  opensOn: string;
  arrivalDate: string;
  windowLine: string;
  checkState: 'done' | 'pending' | null;
  checkTitle: string | null;
  checkLine: string | null;
  why: string;
}

export function entryCardFor(input: EntryCardInput): EntryCardData {
  const { rule, arrivalDate, today } = input;
  const windowState = entryWindowState(rule, arrivalDate, today);
  const check = input.check ?? null;
  return {
    ruleId: rule.id,
    country: rule.country,
    formName: rule.formName,
    note: rule.notes.trim() ? rule.notes : null,
    windowState,
    opensOn: windowOpensOn(rule, arrivalDate),
    arrivalDate,
    // The window state is pure date arithmetic, but the line the
    // traveler reads must yield to a done check: a completed task
    // is never "Overdue" just because the window has passed. An
    // undone (or absent) check keeps the date arithmetic reading.
    windowLine:
      check?.done && windowState === 'overdue'
        ? S.checkDone
        : windowState === 'closed'
          ? S.closedLine(windowOpensOn(rule, arrivalDate))
          : windowState === 'open'
            ? S.openLine
            : S.overdueLine,
    checkState: check ? (check.done ? 'done' : 'pending') : null,
    checkTitle: check ? check.title : null,
    checkLine: check
      ? check.done
        ? S.checkDone
        : S.checkPending(check.deadline)
      : null,
    why: input.triggerItem
      ? S.whyForBooking(input.triggerItem.title, arrivalDate)
      : S.whyForArrival(rule.country, arrivalDate),
  };
}

export interface EntryCardsOptions {
  entries: readonly EntryCardInput[];
}

export interface EntryCardsHandle {
  update: (next: EntryCardsOptions) => void;
  destroy: () => void;
}

export function mount(
  container: HTMLElement,
  options: EntryCardsOptions,
): EntryCardsHandle {
  let state: EntryCardsOptions = { entries: options.entries };
  let destroyed = false;

  const root = document.createElement('section');
  root.className = 'entry-cards';
  root.setAttribute('aria-label', S.heading);
  container.appendChild(root);

  function renderCard(data: EntryCardData): HTMLElement {
    const card = document.createElement('article');
    // A done check also drops the overdue styling: the card must not
    // dress a completed task in the overdue treatment its line no
    // longer claims. windowState itself stays the pure date state.
    const stateClass =
      data.checkState === 'done' && data.windowState === 'overdue' ? 'done' : data.windowState;
    card.className = 'entry-card entry-card--' + stateClass;
    card.dataset.ruleId = data.ruleId;
    // The country pin's deep link target for countries with no
    // safety section (Vietnam, Cambodia): the shell scrolls the
    // named country's block into view, and for those countries this
    // card is the country's content on the Essentials page.
    card.dataset.country = data.country;

    const title = document.createElement('h3');
    title.className = 'entry-card__form';
    title.textContent = data.formName;
    card.appendChild(title);

    const country = document.createElement('p');
    country.className = 'entry-card__country';
    country.textContent = data.country;
    card.appendChild(country);

    const window = document.createElement('p');
    window.className = 'entry-card__window';
    window.textContent = data.windowLine;
    card.appendChild(window);

    if (data.checkLine) {
      const check = document.createElement('p');
      check.className = 'entry-card__check';
      check.textContent = data.checkLine;
      card.appendChild(check);
    }

    const why = document.createElement('p');
    why.className = 'entry-card__why';
    why.textContent = data.why;
    card.appendChild(why);

    if (data.note) {
      const note = document.createElement('p');
      note.className = 'entry-card__note';
      note.textContent = data.note;
      card.appendChild(note);
    }
    return card;
  }

  function render(): void {
    if (destroyed) return;
    root.replaceChildren();
    const heading = document.createElement('h2');
    heading.textContent = S.heading;
    root.appendChild(heading);
    if (state.entries.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'entry-cards__empty kit-empty';
      empty.textContent = S.empty;
      root.appendChild(empty);
      return;
    }
    for (const input of state.entries) {
      root.appendChild(renderCard(entryCardFor(input)));
    }
  }

  render();
  return {
    update(next) {
      if (destroyed) return;
      state = { entries: next.entries };
      render();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      root.remove();
    },
  };
}
