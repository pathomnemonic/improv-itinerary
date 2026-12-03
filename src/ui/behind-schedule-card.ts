// Behind schedule card for the Today view. One line when the
// traveler is behind, per core/behind-schedule.ts: how far behind,
// which later bookings are at risk, and which bench ideas no longer
// fit, with one tap into the existing running late reflow flow for
// the rest of the day. When the assessment says the traveler is not
// behind, the card renders nothing at all: no section is appended.
//
// Assessment only: this card never moves, drops, or saves anything
// itself. The reflow tap is the host's existing flow (the Today
// view's Running late action), reached through onReflow.
//
// Framework free. All text is written with textContent, never
// innerHTML, because titles are user content on shared trips.

import {
  assessBehindSchedule,
  type BehindScheduleAssessment,
} from '../core/behind-schedule';
import type { Branch, Day, Item } from '../core/types';

export const BEHIND_SCHEDULE_STRINGS = {
  heading: 'Behind schedule',
  reflowLabel: 'Reflow the rest of today',
  dayDone: 'That was the last thing on today, so the day is done.',
  atRiskHeading: 'At risk',
  noLongerFitHeading: 'No longer fits',
};

const S = BEHIND_SCHEDULE_STRINGS;

export interface BehindScheduleCardOptions {
  day: Day;
  items: readonly Item[];
  branches?: readonly Branch[];
  /** The now instant, or minutes after local midnight (the core's
   *  input shapes, passed straight through). */
  now?: Date | string;
  nowMin?: number;
  /** The day's place zone (IANA), passed through to the core's date
   *  honesty check. */
  zone?: string | null;
  /** One tap into the host's existing disruption / reflow flow for
   *  the rest of the day. Without it, no button is rendered. */
  onReflow?: () => void;
}

export interface BehindScheduleCardHandle {
  update: (next: BehindScheduleCardOptions) => void;
  destroy: () => void;
}

/** The assessment this card would show, for hosts and tests that
 *  need the verdict without the DOM. */
export function assessForCard(options: BehindScheduleCardOptions): BehindScheduleAssessment {
  return assessBehindSchedule({
    day: options.day,
    items: options.items,
    branches: options.branches,
    now: options.now,
    nowMin: options.nowMin,
    zone: options.zone,
  });
}

export function mount(
  container: HTMLElement,
  options: BehindScheduleCardOptions,
): BehindScheduleCardHandle {
  let state = options;
  let destroyed = false;
  let root: HTMLElement | null = null;

  function clearRoot(): void {
    if (root) {
      root.remove();
      root = null;
    }
  }

  function render(): void {
    clearRoot();
    if (destroyed) return;
    const assessment = assessForCard(state);
    // Not behind: render nothing.
    if (!assessment.behind) return;

    const section = document.createElement('section');
    section.className = 'behind-schedule';
    section.setAttribute('aria-label', S.heading);

    const heading = document.createElement('h3');
    heading.textContent = S.heading;
    section.appendChild(heading);

    const summary = document.createElement('p');
    summary.className = 'behind-schedule__summary';
    summary.textContent = assessment.summary ?? '';
    section.appendChild(summary);

    if (assessment.bookingsAtRisk.length > 0) {
      const label = document.createElement('p');
      label.className = 'behind-schedule__group';
      label.textContent = S.atRiskHeading;
      section.appendChild(label);
      const list = document.createElement('ul');
      list.className = 'behind-schedule__list';
      for (const verdict of assessment.bookingsAtRisk) {
        const li = document.createElement('li');
        li.textContent = verdict.line;
        list.appendChild(li);
      }
      section.appendChild(list);
    }

    if (assessment.benchNoLongerFit.length > 0) {
      const label = document.createElement('p');
      label.className = 'behind-schedule__group';
      label.textContent = S.noLongerFitHeading;
      section.appendChild(label);
      const list = document.createElement('ul');
      list.className = 'behind-schedule__list';
      for (const idea of assessment.benchNoLongerFit) {
        const li = document.createElement('li');
        li.textContent = idea.line;
        list.appendChild(li);
      }
      section.appendChild(list);
    }

    // Nothing left today to reflow: say the day is done instead of
    // offering a reflow with nothing to act on (the core's
    // reflowable flag is the one verdict every surface reads).
    if (!assessment.reflowable) {
      const done = document.createElement('p');
      done.className = 'behind-schedule__done';
      done.textContent = S.dayDone;
      section.appendChild(done);
    }

    if (state.onReflow && assessment.reflowable) {
      const onReflow = state.onReflow;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'behind-schedule__reflow btn-primary';
      button.dataset.action = 'behind-schedule-reflow';
      button.textContent = S.reflowLabel;
      button.addEventListener('click', () => {
        if (!destroyed) onReflow();
      });
      section.appendChild(button);
    }

    root = section;
    container.appendChild(section);
  }

  render();
  return {
    update(next) {
      if (destroyed) return;
      state = next;
      render();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      clearRoot();
    },
  };
}
