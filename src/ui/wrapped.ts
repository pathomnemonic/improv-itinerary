// Trip Wrapped view: the end of trip poster, precomputed by
// src/core/wrapped.ts. It is a shareable artifact, so it is composed
// like one: a masthead with the trip's own name, one hero number, a
// grid of stat tiles, the story lines, and the bookings as tiles in
// the same grid (never full bleed rows: the launch capture caught the
// booking rows running to the poster edge with clipped labels because
// they borrowed the stat tile markup without the stat grid).
// Framework free. All text is written with textContent, never
// innerHTML, because the lines are built from user content on shared
// trips.

import type { WrappedStats } from '../core/wrapped';
import { durationWords } from '../core/time';
import { BOOKING_SUBTYPES, wrappedSummaryLines } from '../core/wrapped';
import type { BookingSubtype } from '../core/types';

export const WRAPPED_STRINGS = {
  heading: 'Trip recap',
  kicker: 'Trip recap',
  summaryHeading: 'At a glance',
  empty: 'No recap lines yet.',
  totalDays: 'Days',
  countriesCount: 'Countries',
  // The label carries the denominator's meaning, per the spec: tried
  // out of the dishes the traveler picked, not dishes in general.
  dishes: 'Dishes tried of the ones picked',
  dishesValue: (tried: number, picked: number) => tried + ' of ' + picked,
  photosTaken: 'Photos taken',
  itemsDone: 'Things done',
  itemsPlanned: 'Things planned',
  completionRatio: 'Plan completed',
  heroDoneLabel: 'things done',
  // "Planned stops" names the population exactly: bench ideas are not
  // planned stops and are never in this count, and the label says so
  // instead of leaving the traveler to reconcile it against the bench.
  heroOfPlan: (done: number, planned: number) => done + ' of ' + planned + ' planned stops',
  // Fork decision changes are "Switches" (iteration 8): the word
  // swap belongs to the swap slot mechanism alone.
  swaps: 'Switches',
  benchPromotions: 'Ideas promoted',
  checks: 'Tasks done',
  // Shown on a poster for a trip that has not ended: the numbers are a
  // progress snapshot, not the keepsake.
  previewPill: 'Preview · this poster finishes when your trip does',
  checksValue: (completed: number, total: number) => completed + ' of ' + total,
  longestDay: 'Longest day',
  duration: (minutes: number) => durationWords(minutes),
  bookingsHeading: 'Bookings',
  bookingSubtype: (subtype: BookingSubtype) =>
    subtype.charAt(0).toUpperCase() + subtype.slice(1) + 's',
  // A non finite ratio has no percentage to report: it renders the
  // no plan line rather than "NaN%" on a shareable poster. (The core
  // nulls the only non finite case it can produce today; this guard
  // keeps the view honest if that ever changes.)
  percent: (ratio: number) =>
    Number.isFinite(ratio) ? Math.round(ratio * 100) + '%' : WRAPPED_STRINGS.noPlan,
  // Shown when nothing was planned: there is no ratio to report.
  noPlan: 'Nothing planned',
  subtitle: (days: number, countries: number, span: string | null) =>
    (days === 1 ? '1 day' : days + ' days') +
    (countries > 0 ? ' · ' + (countries === 1 ? '1 country' : countries + ' countries') : '') +
    (span ? ' · ' + span : ''),
};

const S = WRAPPED_STRINGS;

export interface WrappedOptions {
  stats: WrappedStats;
  /** Precomputed short lines, from wrappedLines in core/wrapped.ts. */
  lines: string[];
  /** The trip's own name, for the poster masthead. Falls back to the
   *  generic heading when the caller does not supply one. */
  tripTitle?: string | null;
  /** Preformatted date span for the masthead, e.g. "May 14 to May 17". */
  dateSpan?: string | null;
}

export interface WrappedHandle {
  update: (next: WrappedOptions) => void;
  destroy: () => void;
}

export function mount(container: HTMLElement, options: WrappedOptions): WrappedHandle {
  let state: WrappedOptions = {
    stats: options.stats,
    lines: options.lines,
    tripTitle: options.tripTitle ?? null,
    dateSpan: options.dateSpan ?? null,
  };
  const root = document.createElement('section');
  root.className = 'wrapped';
  root.setAttribute('aria-label', S.heading);
  const body = document.createElement('div');
  root.appendChild(body);
  container.appendChild(root);
  let destroyed = false;

  function el<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className: string,
    text?: string,
  ): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function statTile(label: string, value: string): HTMLElement {
    const li = el('li', 'wrapped__stat');
    li.append(
      el('span', 'wrapped__stat-value', value),
      el('span', 'wrapped__stat-label', label),
    );
    return li;
  }

  function render(): void {
    if (destroyed) return;
    body.replaceChildren();
    const stats = state.stats;

    // Masthead: the poster names the trip, not itself. (The page
    // heading above the poster already says Trip Wrapped; the launch
    // capture caught the poster repeating it verbatim.)
    const masthead = el('div', 'wrapped__masthead');
    masthead.appendChild(el('p', 'wrapped__kicker', S.kicker));
    if (stats.preview) {
      masthead.appendChild(el('p', 'wrapped__preview-pill', S.previewPill));
    }
    masthead.appendChild(el('h2', 'wrapped__title', state.tripTitle ?? S.heading));
    masthead.appendChild(
      el(
        'p',
        'wrapped__subtitle',
        S.subtitle(stats.totalDays, stats.countriesCount, state.dateSpan ?? null),
      ),
    );
    body.appendChild(masthead);

    // Summary card: the headline counts first, before the full poster
    // document below. A zero day trip's card is the empty line alone,
    // so the poster never presents a grid of zeros as a finished trip.
    const summary = el('div', 'wrapped__summary');
    summary.appendChild(el('h3', 'wrapped__summary-heading', S.summaryHeading));
    const summaryLines = el('ul', 'wrapped__summary-lines');
    for (const text of wrappedSummaryLines(stats)) {
      summaryLines.appendChild(
        el(
          'li',
          stats.totalDays === 0 ? 'wrapped__summary-line wrapped__empty-trip' : 'wrapped__summary-line',
          text,
        ),
      );
    }
    summary.appendChild(summaryLines);
    body.appendChild(summary);

    // The hero number: how much of the plan actually happened.
    const hero = el('div', 'wrapped__hero');
    if (stats.completionRatio !== null) {
      hero.appendChild(el('span', 'wrapped__hero-value', S.percent(stats.completionRatio)));
      hero.appendChild(el('span', 'wrapped__hero-label', S.completionRatio));
      hero.appendChild(
        el('span', 'wrapped__hero-sub', S.heroOfPlan(stats.itemsDone, stats.itemsPlanned)),
      );
    } else {
      hero.appendChild(el('span', 'wrapped__hero-value', String(stats.itemsDone)));
      hero.appendChild(el('span', 'wrapped__hero-label', S.heroDoneLabel));
      hero.appendChild(el('span', 'wrapped__hero-sub', S.noPlan));
    }
    body.appendChild(hero);

    if (state.lines.length === 0) {
      body.appendChild(el('p', 'wrapped__empty', S.empty));
    } else {
      const lines = el('ul', 'wrapped__lines');
      for (const text of state.lines) {
        lines.appendChild(el('li', 'wrapped__line', text));
      }
      body.appendChild(lines);
    }

    const numbers = el('ul', 'wrapped__stats');
    numbers.appendChild(statTile(S.totalDays, String(stats.totalDays)));
    numbers.appendChild(statTile(S.countriesCount, String(stats.countriesCount)));
    // The dishes and checks tiles are omitted when their population
    // is zero: "0 of 0" on the finished poster reads as a feature the
    // traveler never used, not as a count.
    if (stats.dishesPicked > 0) {
      numbers.appendChild(
        statTile(S.dishes, S.dishesValue(stats.dishesTried, stats.dishesPicked)),
      );
    }
    numbers.appendChild(statTile(S.photosTaken, String(stats.photosTaken)));
    numbers.appendChild(statTile(S.swaps, String(stats.swaps)));
    numbers.appendChild(statTile(S.benchPromotions, String(stats.benchPromotions)));
    if (stats.checksTotal > 0) {
      numbers.appendChild(
        statTile(S.checks, S.checksValue(stats.checksCompleted, stats.checksTotal)),
      );
    }
    numbers.appendChild(statTile(S.longestDay, S.duration(stats.longestDayMinutes)));
    body.appendChild(numbers);

    body.appendChild(el('h3', 'wrapped__section', S.bookingsHeading));
    const bookings = el('ul', 'wrapped__stats wrapped__bookings');
    for (const subtype of BOOKING_SUBTYPES) {
      bookings.appendChild(
        statTile(S.bookingSubtype(subtype), String(stats.bookingsBySubtype[subtype])),
      );
    }
    body.appendChild(bookings);
  }

  render();
  return {
    update(next) {
      if (destroyed) return;
      state = {
        stats: next.stats,
        lines: next.lines,
        tripTitle: next.tripTitle ?? null,
        dateSpan: next.dateSpan ?? null,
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
