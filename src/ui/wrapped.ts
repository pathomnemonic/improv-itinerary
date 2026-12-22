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
  storyLabel: 'Your trip story',
  storyPrev: 'Previous card',
  storyNext: 'Next card',
  storyCard: (n: number, total: number) => 'Card ' + n + ' of ' + total,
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

export interface StoryCard {
  kicker: string;
  big: string;
  line: string;
}

/** The story deck, card by card, from the stats alone. Cards with nothing to say are left out. */
export function storyCards(stats: WrappedStats, tripTitle: string | null, span: string | null): StoryCard[] {
  const cards: StoryCard[] = [];
  cards.push({ kicker: S.kicker, big: tripTitle ?? S.heading, line: S.subtitle(stats.totalDays, stats.countriesCount, span) });
  if (stats.completionRatio !== null) {
    cards.push({ kicker: 'The plan', big: S.percent(stats.completionRatio), line: S.heroOfPlan(stats.itemsDone, stats.itemsPlanned) });
  } else if (stats.itemsDone > 0) {
    cards.push({ kicker: 'You did', big: String(stats.itemsDone), line: 'things, with no plan to hold you to' });
  }
  if (stats.totalDays > 0) {
    cards.push({
      kicker: 'Far from home',
      big: String(stats.totalDays),
      line: (stats.totalDays === 1 ? 'day' : 'days') + (stats.countriesCount > 0 ? ' across ' + (stats.countriesCount === 1 ? '1 country' : stats.countriesCount + ' countries') : ''),
    });
  }
  if (stats.dishesPicked > 0) {
    cards.push({ kicker: 'Appetite', big: S.dishesValue(stats.dishesTried, stats.dishesPicked), line: 'dishes tried, of the ones you picked' });
  }
  if (stats.photosTaken > 0) {
    cards.push({ kicker: 'Memories', big: String(stats.photosTaken), line: stats.photosTaken === 1 ? 'photo taken' : 'photos taken' });
  }
  if (stats.longestDayMinutes > 0) {
    cards.push({ kicker: 'Longest day', big: S.duration(stats.longestDayMinutes), line: 'on the go, your biggest day' });
  }
  const booked = BOOKING_SUBTYPES.reduce((n, t) => n + stats.bookingsBySubtype[t], 0);
  if (booked > 0) {
    cards.push({ kicker: 'Booked', big: String(booked), line: booked === 1 ? 'booking kept the trip together' : 'bookings kept the trip together' });
  }
  return cards;
}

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

  // The story: big cards you swipe, tap through, or arrow through.
  function storyDeck(cards: StoryCard[]): HTMLElement {
    const wrap = el('div', 'wrapped__story');
    wrap.setAttribute('role', 'region');
    wrap.setAttribute('aria-label', S.storyLabel);
    const track = el('ul', 'wrapped__story-track');
    track.tabIndex = 0;
    cards.forEach((c, i) => {
      const li = el('li', 'wrapped__story-card wrapped__story-card--' + (i % 5));
      li.setAttribute('aria-label', S.storyCard(i + 1, cards.length));
      li.append(el('span', 'wrapped__story-kicker', c.kicker), el('span', 'wrapped__story-big' + storyBigSize(c.big), c.big), el('span', 'wrapped__story-line', c.line));
      track.appendChild(li);
    });
    wrap.appendChild(track);
    if (cards.length < 2) return wrap;
    const nav = el('div', 'wrapped__story-nav');
    const prev = el('button', 'btn-tertiary', '\u2039');
    prev.type = 'button';
    prev.setAttribute('aria-label', S.storyPrev);
    const next = el('button', 'btn-tertiary', '\u203A');
    next.type = 'button';
    next.setAttribute('aria-label', S.storyNext);
    const dots = el('span', 'wrapped__story-dots');
    dots.setAttribute('aria-hidden', 'true');
    const dotEls = cards.map(() => el('i', 'wrapped__story-dot'));
    dotEls.forEach((d) => dots.appendChild(d));
    nav.append(prev, dots, next);
    wrap.appendChild(nav);
    const width = (): number => track.clientWidth || 1;
    const index = (): number => Math.max(0, Math.min(cards.length - 1, Math.round(track.scrollLeft / width())));
    const paint = (): void => dotEls.forEach((d, i) => { d.className = 'wrapped__story-dot' + (i === index() ? ' is-on' : ''); });
    const go = (i: number): void => {
      const n = Math.max(0, Math.min(cards.length - 1, i));
      // An explicit 'smooth' behavior argument is not a stylesheet
      // value, so the stylesheet's reduced motion rules for this
      // track cannot dispose of it: the deck reads the traveler's
      // preference itself, the way window-seat.ts does, and passes
      // 'auto' when it matches.
      const reducedMotion =
        typeof matchMedia === 'function' &&
        matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (typeof track.scrollTo === 'function') {
        track.scrollTo({ left: n * width(), behavior: reducedMotion ? 'auto' : 'smooth' });
      } else track.scrollLeft = n * width();
    };
    prev.addEventListener('click', () => go(index() - 1));
    next.addEventListener('click', () => go(index() + 1));
    track.addEventListener('scroll', paint);
    track.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowRight') { ev.preventDefault(); go(index() + 1); }
      if (ev.key === 'ArrowLeft') { ev.preventDefault(); go(index() - 1); }
    });
    paint();
    return wrap;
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
    body.appendChild(storyDeck(storyCards(stats, state.tripTitle ?? null, state.dateSpan ?? null)));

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

    // The bookings tiles follow the same omission rule as the
    // dishes and checks tiles above: a subtype with no bookings
    // gets no tile, and a trip with no bookings at all gets no
    // Bookings section, so the poster never shows tiles of zeros
    // for bookings that were never made.
    const bookedTotal = BOOKING_SUBTYPES.reduce((n, t) => n + stats.bookingsBySubtype[t], 0);
    if (bookedTotal > 0) {
      body.appendChild(el('h3', 'wrapped__section', S.bookingsHeading));
      const bookings = el('ul', 'wrapped__stats wrapped__bookings');
      for (const subtype of BOOKING_SUBTYPES) {
        if (stats.bookingsBySubtype[subtype] > 0) {
          bookings.appendChild(
            statTile(S.bookingSubtype(subtype), String(stats.bookingsBySubtype[subtype])),
          );
        }
      }
      body.appendChild(bookings);
    }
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

/** A modifier class so a long big line (a trip name, "12 hours 50 minutes")
 * scales down instead of breaking mid word at the number size meant for "4"
 * or "0%". Short values keep the full size. Exported for the test. */
export function storyBigSize(text: string): string {
  const n = text.trim().length;
  if (n > 22) return ' wrapped__story-big--long';
  if (n > 9) return ' wrapped__story-big--medium';
  return '';
}
