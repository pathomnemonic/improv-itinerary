// Change summary, completed (iteration 11, leg A): the applied
// review states its trigger, names the Fixed commitments it
// protected, and links back to the changed item's card on the
// day. Three parts, each pinned:
//   1. The trigger line: a traveler's own action names the
//      action; an automatic fork pick names the forecast fact
//      from the pivot engine's own assessment record; where no
//      cause is recorded separately from the summary's head,
//      the line is absent rather than invented.
//   2. The protected line: the day's Fixed items (timed anchors
//      and bookings) the change left standing, named in day
//      order; absent where a change protected nothing.
//   3. The recap link: a quiet "See it on the day" control in
//      the applied review hands the changed item's id to the
//      caller; following it marks that item's Journey card (or
//      plain list row) with the changed-card class and the
//      data-changed attribute, and only that one.
// All data fictional.
import { describe, expect, it, vi } from 'vitest';
import type { BookingDetails, Day, Item } from '../src/core/types';
import { reflowDay } from '../src/core/reflow';
import { planDisruption } from '../src/core/disruption';
import { visibleUnderBranch } from '../src/core/derive';
import {
  buildDisruptionChangeReview,
  buildStayChangeReview,
  buildWeatherSwapReview,
} from '../src/core/change-review';
import type { WeatherSwapProposal } from '../src/core/weather-swap';
import {
  initialPivotState,
  pivotSides,
  pivotWindow,
  resolvePivotNow,
  type ForecastAssessment,
  type PivotState,
} from '../src/core/pivot';
import type { Branch } from '../src/core/types';
import { pivotCardHtml, pivotOptionSummaries, type PivotCardView } from '../src/ui/pivot-card';
import {
  CHANGE_REVIEW_SEE_ON_DAY_LABEL,
  renderChangeReview,
} from '../src/ui/change-review';
import { CHANGED_CARD_CLASS, markChangedItem } from '../src/ui/changed-mark';
import { mount as mountJourney } from '../src/ui/journey';
import { mount as mountDayList } from '../src/ui/day-list';
import { buildSampleLisbonPorto } from '../src/data/fixture-samples';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

function installFakeDom(): void {
  installFakeDocument();
  const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
}

const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-05-10', title: 'Lisbon', note: '' };
const opts = { atISO: '2027-05-10T08:00:00.000Z', makeId: (p: string) => p + '_x' };

function item(over: Partial<Item> & Pick<Item, 'id' | 'kind' | 'title'>): Item {
  return {
    tripId: 'trip_1',
    dayId: 'day_1',
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2027-05-01T00:00:00.000Z',
    ...over,
  };
}

function booking(over: Partial<BookingDetails> = {}): BookingDetails {
  return { subtype: 'transport', provider: 'Sample Rail', reference: 'SAMPLE-1', address: '', cutoffs: [], ...over };
}

// The caller's construction, as in the stay longer confirmation
// tests: the extension as the delay, the stayed item's start as
// the point the delay begins.
function stayReview(items: Item[], ext: number) {
  const stayed = items[0];
  const result = reflowDay(day, items, ext, 560, {
    ...opts,
    shiftFromMin: stayed.startMin ?? undefined,
  });
  const newEndMin = (stayed.endMin as number) + ext;
  return buildStayChangeReview({ item: stayed, extMin: ext, newEndMin, result, items });
}

describe('the trigger line', () => {
  it('stay longer: the traveler asked, in the review plain register', () => {
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
    ];
    const review = stayReview(items, 30);
    expect(review.triggerLine).toBe('You asked to stay longer.');
    expect(review.changedItemId).toBe('museum');
  });

  it('disruption cancel: the traveler cancelled, as the core itself records', () => {
    const items = [
      item({ id: 'train', kind: 'booking', title: 'Train to Porto', startMin: 870, endMin: 960, sortOrder: 1, booking: booking() }),
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 1020, endMin: 1080, sortOrder: 2 }),
    ];
    const plan = planDisruption(day, items, { kind: 'cancel', itemId: 'train' }, opts);
    const review = buildDisruptionChangeReview({ plan, target: items[0], items });
    expect(review.triggerLine).toBe('You cancelled Train to Porto.');
    expect(review.changedItemId).toBe('train');
  });

  it('disruption delay and missed: no separate line, the summary head is the cause', () => {
    const items = [
      item({ id: 'train', kind: 'booking', title: 'Train to Porto', startMin: 870, endMin: 960, sortOrder: 1, booking: booking() }),
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 1020, endMin: 1080, sortOrder: 2 }),
    ];
    const delayPlan = planDisruption(day, items, { kind: 'delay', itemId: 'train', delayMin: 30 }, { ...opts, nowMinutes: 800 });
    const delayReview = buildDisruptionChangeReview({ plan: delayPlan, target: items[0], items });
    expect(delayReview.triggerLine).toBeUndefined();
    expect(delayReview.summaryLine).toContain('Train to Porto is running 30 minutes late.');
    const missedPlan = planDisruption(day, items, { kind: 'missed', itemId: 'train', delayMin: 30 }, opts);
    const missedReview = buildDisruptionChangeReview({ plan: missedPlan, target: items[0], items });
    expect(missedReview.triggerLine).toBeUndefined();
    expect(missedReview.summaryLine).toContain('You missed Train to Porto.');
  });

  it('weather swap: no separate line, the summary head states the forecast; the swapped in item is the target', () => {
    const proposal: WeatherSwapProposal = {
      dayId: day.id,
      outdoorItemId: 'garden',
      outdoorTitle: 'Hill Garden',
      alternativeItemId: 'gallery',
      alternativeTitle: 'City Gallery',
      startMin: 600,
      endMin: 660,
      forecastLabel: 'Rain',
      line: 'Rain is forecast: swap Hill Garden for City Gallery, 10:00 AM to 11:00 AM.',
    };
    const review = buildWeatherSwapReview({ proposal });
    expect(review.triggerLine).toBeUndefined();
    expect(review.summaryLine).toContain('Rain is forecast');
    expect(review.changedItemId).toBe('gallery');
  });
});

describe('the automatic fork pick states its forecast fact', () => {
  const forkItems = [
    item({
      id: 'walk',
      kind: 'anchor',
      title: 'Old town walk',
      startMin: 840,
      endMin: 960,
      branchId: 'fork',
      branchOptionId: 'opt-walk',
      conditions: { weather: 'dry', energy: 'any', note: '' },
    }),
    item({
      id: 'museum',
      kind: 'bench',
      title: 'Maritime museum',
      startMin: 840,
      endMin: 960,
      branchId: 'fork',
      branchOptionId: 'opt-museum',
      conditions: { weather: 'rain', energy: 'any', note: '' },
    }),
  ];
  const branch: Branch = {
    id: 'fork',
    tripId: 'trip_1',
    dayId: 'day_1',
    label: 'Good weather or rain',
    options: [
      { id: 'opt-walk', label: 'Walk the old town' },
      { id: 'opt-museum', label: 'Maritime museum' },
    ],
    scope: 'day',
    selectedOptionId: null,
    createdBy: 'user_1',
  };
  const sides = pivotSides(branch, forkItems)!;
  const settledRain: ForecastAssessment = {
    recommendation: 'wet',
    settled: true,
    unknownReason: null,
    phrase: 'rain, and the forecast has settled',
  };
  function view(state: PivotState, assessment: ForecastAssessment): PivotCardView {
    return {
      branch,
      sides,
      state,
      summaries: pivotOptionSummaries(branch, forkItems),
      assessment,
      window: pivotWindow(branch, forkItems, sides),
      warning: null,
      undoAvailable: true,
      undoReason: null,
      flaggedTitles: [],
      conditionsChanged: false,
      notice: null,
    };
  }

  it('a forecast resolution carries the settled forecast fact as its own line', () => {
    const state = resolvePivotNow(
      initialPivotState(branch, sides),
      'opt-museum',
      'forecast',
      '2027-05-10T12:35:00Z',
      755,
    );
    const html = pivotCardHtml(view(state, settledRain));
    expect(html).toContain('Weather settled — switched to Maritime museum.');
    expect(html).toContain(
      '<p class="pivot-card__forecast">Forecast: rain, and the forecast has settled.</p>',
    );
  });

  it('a traveler pick carries no forecast line, and an unsettled record states nothing', () => {
    const manual = resolvePivotNow(
      initialPivotState(branch, sides),
      'opt-walk',
      'traveler',
      '2027-05-10T12:35:00Z',
      755,
    );
    expect(pivotCardHtml(view(manual, settledRain))).not.toContain('pivot-card__forecast');
    const auto = resolvePivotNow(
      initialPivotState(branch, sides),
      'opt-museum',
      'forecast',
      '2027-05-10T12:35:00Z',
      755,
    );
    const unsettled: ForecastAssessment = {
      recommendation: 'unsettled',
      settled: false,
      unknownReason: null,
      phrase: 'still uncertain',
    };
    expect(pivotCardHtml(view(auto, unsettled))).not.toContain('pivot-card__forecast');
  });
});

describe('protected commitments, named', () => {
  it('names the Fixed booking the stay was checked against and left standing', () => {
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({ id: 'train', kind: 'booking', title: 'Train to Porto', startMin: 750, endMin: 840, sortOrder: 2, booking: booking() }),
    ];
    const review = stayReview(items, 30);
    expect(review.protectedLine).toBe('Train to Porto stays as planned.');
    // The sentence it evidences stays, word for word.
    expect(review.summaryLine).toContain('Nothing else moves and nothing leaves the plan.');
  });

  it('a moved Fixed item is not named as protected; the one left standing is', () => {
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({ id: 'market', kind: 'anchor', title: 'Harbor Market', startMin: 690, endMin: 750, sortOrder: 2 }),
      item({ id: 'garden', kind: 'anchor', title: 'Hill Garden', startMin: 780, endMin: 840, sortOrder: 3 }),
      item({ id: 'cafe', kind: 'bench', title: 'Cafe Alba', durationMin: 300, sortOrder: 4 }),
      item({ id: 'train', kind: 'booking', title: 'Train to Porto', startMin: 1140, endMin: 1230, sortOrder: 5, booking: booking() }),
    ];
    const result = reflowDay(day, items, 30, 600, opts);
    const review = buildStayChangeReview({ item: items[0], extMin: 30, newEndMin: 690, result, items });
    expect(review.moves.map((m) => m.title)).toEqual(['Harbor Market', 'Hill Garden']);
    expect(review.protectedLine).toBe('Train to Porto stays as planned.');
  });

  it('an empty day protects nothing: the line is absent, not empty', () => {
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
    ];
    const review = stayReview(items, 30);
    expect(review.protectedLine).toBeUndefined();
  });

  it('a cancellation names the Fixed stops it left standing', () => {
    const items = [
      item({ id: 'train', kind: 'booking', title: 'Train to Porto', startMin: 870, endMin: 960, sortOrder: 1, booking: booking() }),
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 1020, endMin: 1080, sortOrder: 2 }),
      item({ id: 'dinner', kind: 'anchor', title: 'Dinner', startMin: 1140, endMin: 1200, sortOrder: 3 }),
    ];
    const plan = planDisruption(day, items, { kind: 'cancel', itemId: 'train' }, opts);
    const review = buildDisruptionChangeReview({ plan, target: items[0], items });
    expect(review.protectedLine).toBe('Museum and Dinner stay as planned.');
  });

  it('the sample day, pinned word for word', () => {
    const fixture = buildSampleLisbonPorto();
    const day2 = fixture.days.find((d) => d.date === '2027-05-15') as Day;
    const dayItems = fixture.items.filter((i) => i.dayId === day2.id);
    const selections = new Map(fixture.branches.map((b) => [b.id, b.selectedOptionId] as const));
    const visible = visibleUnderBranch(dayItems, selections);
    const monastery = visible.find((i) => i.id === 'item-lisporto-jeronimos') as Item;
    const result = reflowDay(day2, visible, 30, 560, {
      ...opts,
      branchSelections: selections,
      shiftFromMin: monastery.startMin ?? undefined,
    });
    const review = buildStayChangeReview({
      item: monastery,
      extMin: 30,
      newEndMin: (monastery.endMin as number) + 30,
      result,
      items: visible,
    });
    expect(review.triggerLine).toBe('You asked to stay longer.');
    expect(review.protectedLine).toBe(
      'Tram or train to Belém and Fado dinner in Alfama stay as planned.',
    );
    expect(review.changedItemId).toBe('item-lisporto-jeronimos');
    expect(review.summaryLine).toContain('Nothing else moves and nothing leaves the plan.');
  });
});

describe('the lines at renderer level', () => {
  // Iteration 15, scope item 2b/2d: the summary no longer lives
  // inside the disclosure (it is the receipt line above the fold).
  // The trigger and protected lines remain inside the disclosure,
  // in their headed steps, in the same relative order. The test
  // verifies trigger before protected inside the disclosure, and
  // that the summary element does not appear inside the disclosure
  // (it is the receipt line above the fold, tested in ui-iter14).
  it('trigger ahead of the protected line inside the disclosure; summary is above the fold', () => {
    installFakeDom();
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({ id: 'train', kind: 'booking', title: 'Train to Porto', startMin: 750, endMin: 840, sortOrder: 2, booking: booking() }),
    ];
    const review = stayReview(items, 30);
    const el = renderChangeReview(review, { applied: true }) as unknown as FakeElement;
    // Iteration 12: in the applied receipt the explanation stands
    // inside the "How the plan changed" disclosure.
    const details = findAll(el, 'details')[0];
    expect(details).toBeDefined();
    // Walk the disclosure's children to find the trigger and
    // protected lines in document order.
    const ordered: string[] = [];
    const walk = (node: FakeElement): void => {
      ordered.push(node.className);
      for (const child of node.children as FakeElement[]) walk(child);
    };
    for (const child of details.children as FakeElement[]) walk(child);
    const triggerAt = ordered.indexOf('change-review__trigger');
    const protectedAt = ordered.indexOf('change-review__protected');
    expect(triggerAt).toBeGreaterThanOrEqual(0);
    expect(protectedAt).toBeGreaterThan(triggerAt);
    // Iteration 15: the summary element is NOT inside the
    // disclosure; it was moved to the receipt line above the fold.
    const summaryAt = ordered.indexOf('change-review__summary');
    expect(summaryAt).toBe(-1);
    const trigger = findAll(el, 'p').find((p) => p.className === 'change-review__trigger');
    expect(trigger?.textContent).toBe('You asked to stay longer.');
    const protectedEl = findAll(el, 'p').find((p) => p.className === 'change-review__protected');
    expect(protectedEl?.textContent).toBe('Train to Porto stays as planned.');
    // The banner sentence does not change.
    const state = findAll(el, 'p').find((p) => p.className === 'change-review__state');
    expect(state?.textContent).toBe('Applied. Undo takes it back exactly.');
  });

  it('no protected element renders when the core withheld the line', () => {
    installFakeDom();
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
    ];
    const review = stayReview(items, 30);
    const el = renderChangeReview(review) as unknown as FakeElement;
    expect(
      findAll(el, 'p').filter((p) => p.className === 'change-review__protected'),
    ).toEqual([]);
  });
});

describe('the recap link to the timeline', () => {
  function appliedStay() {
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({ id: 'train', kind: 'booking', title: 'Train to Porto', startMin: 750, endMin: 840, sortOrder: 2, booking: booking() }),
    ];
    return stayReview(items, 30);
  }

  it('renders one quiet control beside exactly one undo, and hands back the changed id', () => {
    installFakeDom();
    const onSeeOnDay = vi.fn();
    const onUndo = vi.fn();
    const el = renderChangeReview(appliedStay(), {
      applied: true,
      onUndo,
      undoLabel: 'Undo stay longer',
      onSeeOnDay,
    }) as unknown as FakeElement;
    const buttons = findAll(el, 'button');
    const seeButtons = buttons.filter((b) => b.className.includes('change-review__see-button'));
    expect(seeButtons).toHaveLength(1);
    expect(seeButtons[0].textContent).toBe(CHANGE_REVIEW_SEE_ON_DAY_LABEL);
    expect(seeButtons[0].textContent).toBe('See it on the day');
    const undoButtons = buttons.filter((b) => b.className.includes('change-review__undo'));
    expect(undoButtons).toHaveLength(1);
    expect(buttons).toHaveLength(2);
    seeButtons[0].dispatch('click', {});
    expect(onSeeOnDay).toHaveBeenCalledTimes(1);
    expect(onSeeOnDay).toHaveBeenCalledWith('museum');
    expect(onUndo).not.toHaveBeenCalled();
  });

  it('no control without a handler, and none for a review with no single target', () => {
    installFakeDom();
    const noHandler = renderChangeReview(appliedStay(), {
      applied: true,
      onUndo: () => {},
    }) as unknown as FakeElement;
    expect(
      findAll(noHandler, 'button').filter((b) => b.className.includes('change-review__see-button')),
    ).toEqual([]);
    const noTarget = renderChangeReview(
      { ...appliedStay(), changedItemId: null },
      { applied: true, onUndo: () => {}, onSeeOnDay: () => {} },
    ) as unknown as FakeElement;
    expect(
      findAll(noTarget, 'button').filter((b) => b.className.includes('change-review__see-button')),
    ).toEqual([]);
  });
});

describe('the changed mark on the day forms', () => {
  function twoStopDay(): Item[] {
    return [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({ id: 'garden', kind: 'anchor', title: 'Hill Garden', startMin: 780, endMin: 840, sortOrder: 2 }),
    ];
  }

  it('marks the Journey card for the item, class and attribute, and only that card', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const handle = mountJourney(container as unknown as HTMLElement, {
      day,
      items: twoStopDay(),
      branches: [],
      nowMin: 480,
    });
    const marked = markChangedItem(container as unknown as HTMLElement, 'garden');
    expect(marked).not.toBeNull();
    expect(marked!.className.split(/\s+/)).toContain(CHANGED_CARD_CLASS);
    expect(marked!.className.split(/\s+/)).toContain('changed-card');
    expect(marked!.getAttribute('data-changed')).toBe('true');
    expect(marked!.dataset.changed).toBe('true');
    expect(marked!.dataset.itemId).toBe('garden');
    // The card's own select button carries the same item id and
    // is not the marked element.
    const cards = findAll(container, 'article').filter((a) =>
      a.className.split(/\s+/).includes(CHANGED_CARD_CLASS),
    );
    expect(cards).toHaveLength(1);
    // A later mark replaces the first: the reader moved on.
    const remark = markChangedItem(container as unknown as HTMLElement, 'museum');
    expect(remark!.dataset.itemId).toBe('museum');
    const stillMarked = findAll(container, 'article').filter((a) =>
      a.className.split(/\s+/).includes(CHANGED_CARD_CLASS),
    );
    expect(stillMarked).toHaveLength(1);
    expect(stillMarked[0].dataset.itemId).toBe('museum');
    handle.destroy();
  });

  it('marks the plain list row for the same item', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const handle = mountDayList(container as unknown as HTMLElement, {
      day,
      items: twoStopDay(),
      branches: [],
      nowMin: 480,
    });
    const marked = markChangedItem(container as unknown as HTMLElement, 'museum');
    expect(marked).not.toBeNull();
    expect(marked!.tagName).toBe('LI');
    expect(marked!.className.split(/\s+/)).toContain('day-list__row');
    expect(marked!.className.split(/\s+/)).toContain(CHANGED_CARD_CLASS);
    expect(marked!.getAttribute('data-changed')).toBe('true');
    handle.destroy();
  });

  it('a missing target is a quiet no-op', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const handle = mountJourney(container as unknown as HTMLElement, {
      day,
      items: twoStopDay(),
      branches: [],
      nowMin: 480,
    });
    expect(markChangedItem(container as unknown as HTMLElement, 'nope')).toBeNull();
    handle.destroy();
  });
});
