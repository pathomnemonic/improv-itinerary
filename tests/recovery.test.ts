// Recovery view (ideal form round 1, proposal 4): the assembled
// "if this falls through" view over Plan B. All data fictional.
import { describe, expect, it } from 'vitest';
import type { BookingDetails, Check, Day, Item } from '../src/core/types';
import { buildPlanB, PLAN_B_NO_ALTERNATIVE_LINE, type PlanB } from '../src/core/plan-b';
import { assembleRecovery } from '../src/core/recovery';
import { planDisruption, type DisruptionPlan } from '../src/core/disruption';
import { dateLabel, minutesToLabel } from '../src/core/time';
import { mount } from '../src/ui/expansion';
import { FakeElement, findAll } from './fake-dom';

function installFakeDom(): void {
  const doc = {
    createElement: (tag: string) => new FakeElement(tag),
    createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
    // Mirrors the shared fake in fake-dom.ts: the change review
    // renderer joins its recap lines with real text nodes
    // (iteration 8), so this local document needs the same verb.
    createTextNode: (text: string) => {
      const node = new FakeElement('#text');
      node.textContent = text;
      return node;
    },
    activeElement: null,
  };
  (globalThis as { document?: unknown }).document = doc;
  const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
}

let seq = 0;

function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Untitled',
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
    sortOrder: seq,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: '2027-03-01T00:00:00Z',
    ...overrides,
  };
}

function makeBooking(overrides: Partial<BookingDetails> = {}): BookingDetails {
  return { subtype: 'other', provider: '', reference: '', address: '', cutoffs: [], ...overrides };
}

function makeCheck(overrides: Partial<Check> = {}): Check {
  seq += 1;
  return {
    id: 'check_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    itemId: null,
    title: 'Untitled check',
    deadline: '2027-03-09',
    done: false,
    createdBy: 'user_1',
    createdAtISO: '2027-03-01T00:00:00Z',
    ...overrides,
  };
}

const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-03-13', title: 'Lisbon', note: '' };
const days: Day[] = [day];

// The full flight: contact, reference, address, a cancellation
// deadline and policy, its generated check, a transport alternative
// for the Plan B, and later same day items.
function flightScene(): { flight: Item; items: Item[]; checks: Check[] } {
  const flight = makeItem({
    id: 'flight_1',
    kind: 'booking',
    title: 'Flight to Porto',
    notes: 'Contact: +351 210 000 000',
    startMin: 780,
    endMin: 900,
    booking: makeBooking({
      subtype: 'flight',
      provider: 'Sample Air',
      reference: 'SAMPLE-LIS-001',
      address: 'Lisbon Airport, Terminal 1',
      fromCity: 'Lisbon',
      toCity: 'Porto',
      cancellationDeadlineISO: '2027-03-09T23:59',
      cancellationPolicy: 'Free cancellation until Mar 9, 2027',
    }),
  });
  const train = makeItem({
    id: 'train_1',
    kind: 'booking',
    title: 'Sample Rail train to Porto',
    startMin: 1020,
    endMin: 1140,
    booking: makeBooking({ subtype: 'transport', provider: 'Sample Rail', toCity: 'Porto' }),
  });
  const tour = makeItem({
    id: 'tour_1',
    kind: 'anchor',
    title: 'Porto walking tour',
    startMin: 840,
    endMin: 960,
  });
  const dinner = makeItem({
    id: 'dinner_1',
    kind: 'anchor',
    title: 'Dinner reservation',
    startMin: 1200,
    endMin: 1290,
  });
  const bench = makeItem({
    id: 'bench_1',
    kind: 'bench',
    title: 'Riverside stroll',
    startMin: 1000,
    endMin: 1060,
  });
  const checks = [
    makeCheck({
      id: 'check_cancel_flight',
      title: 'Cancellation deadline: Flight to Porto',
      itemId: flight.id,
      sourceRef: flight.id,
      generated: true,
      deadline: '2027-03-09',
    }),
  ];
  return { flight, items: [flight, train, tour, dinner, bench], checks };
}

function planFor(booking: Item, items: Item[], checks: Check[]): PlanB {
  const plan = buildPlanB({ booking, days, items, checks });
  if (!plan) throw new Error('expected a Plan B');
  return plan;
}

describe('assembleRecovery', () => {
  it('assembles a flight with contact, reference, deadline, and affected downstream items', () => {
    const { flight, items, checks } = flightScene();
    const planB = planFor(flight, items, checks);
    const view = assembleRecovery({ booking: flight, day, dayItems: items, checks, planB });
    expect(view).not.toBeNull();
    if (!view) return;

    // First action is the Plan B's own first alternative line,
    // verbatim, never new advice.
    expect(planB.alternatives[0]?.itemId).toBe('train_1');
    expect(view.firstAction).toBe(planB.lines[1]);
    expect(view.firstAction).toContain('Instead: Sample Rail train to Porto');

    // Resources exactly as stored.
    expect(view.contact).toBe('+351 210 000 000');
    expect(view.reference).toBe('SAMPLE-LIS-001');
    expect(view.address).toBe('Lisbon Airport, Terminal 1');

    // Money: the Plan B money line and the generated check as a
    // date, with no refund verdict anywhere.
    expect(view.moneyLine).toBe(planB.moneyLine);
    expect(view.moneyLine).toContain(
      'Cancellation deadline: ' + dateLabel('2027-03-09') + ', 11:59 PM',
    );
    expect(view.moneyLine).not.toMatch(/refundable|you will (get|be refunded)/i);
    expect(view.cancellationCheck?.checkId).toBe('check_cancel_flight');
    expect(view.cancellationCheck?.deadline).toBe('2027-03-09');
    expect(view.cancellationCheck?.deadlineLabel).toBe(dateLabel('2027-03-09'));

    // Affected: the tour overlaps the freed span; the train is the
    // next fixed item, whose gap the flight bounds. The dinner is
    // untouched by either rule and the bench never counts.
    expect(view.affectedSource).toBe('derive');
    expect(view.affected.map((a) => a.itemId)).toEqual(['tour_1', 'train_1']);
    expect(view.affected[0].fact).toBe('Porto walking tour at ' + minutesToLabel(840));
    expect(view.affected[1].fact).toBe('Sample Rail train to Porto at ' + minutesToLabel(1020));

    expect(view.disruptionKinds).toEqual(['delay', 'cancel', 'missed']);
  });

  it('leaves every absent section absent for a stay with no contact and no deadline', () => {
    const stay = makeItem({
      id: 'stay_1',
      kind: 'booking',
      title: 'Harbor Lights Hotel',
      startMin: 900,
      endMin: 960,
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'Harbor Lights',
        checkInDate: '2027-03-13',
        checkOutDate: '2027-03-15',
        nights: 2,
      }),
    });
    // A generated readiness check linked to the stay is not a
    // cancellation check: the title is part of the identity.
    const checks = [
      makeCheck({
        title: 'Entry requirement: sample visa',
        itemId: stay.id,
        sourceRef: stay.id,
        generated: true,
      }),
    ];
    const planB = planFor(stay, [stay], checks);
    const view = assembleRecovery({ booking: stay, day, dayItems: [stay], checks, planB });
    expect(view).not.toBeNull();
    if (!view) return;
    expect(view.contact).toBeNull();
    expect(view.reference).toBeNull();
    expect(view.address).toBeNull();
    expect(view.moneyLine).toBeNull();
    expect(view.cancellationCheck).toBeNull();
    // The first action is still the builder's own line: its honest
    // no alternative instruction, not invented advice.
    expect(view.firstAction).toBe(PLAN_B_NO_ALTERNATIVE_LINE);
  });

  it('reports nothing downstream when removing the booking affects nothing', () => {
    const museum = makeItem({ id: 'museum_1', title: 'City museum', startMin: 540, endMin: 660 });
    const flight = makeItem({
      id: 'flight_late',
      kind: 'booking',
      title: 'Evening flight home',
      startMin: 1200,
      endMin: 1320,
      booking: makeBooking({ subtype: 'flight', provider: 'Sample Air', reference: 'SAMPLE-HOME-002' }),
    });
    const bench = makeItem({
      id: 'bench_late',
      kind: 'bench',
      title: 'Night market',
      startMin: 1260,
      endMin: 1380,
    });
    const items = [museum, flight, bench];
    const planB = planFor(flight, items, []);
    const view = assembleRecovery({ booking: flight, day, dayItems: items, checks: [], planB });
    expect(view?.affected).toEqual([]);
    expect(view?.affectedSource).toBe('derive');
  });

  it('reuses a computed disruption plan verbatim when the engine supplies affected items', () => {
    const flight = makeItem({
      id: 'flight_missed',
      kind: 'booking',
      title: 'Morning flight',
      startMin: 600,
      endMin: 700,
      booking: makeBooking({ subtype: 'flight', provider: 'Sample Air' }),
    });
    const museum = makeItem({ id: 'museum_2', title: 'Museum visit', startMin: 720, endMin: 800 });
    const items = [flight, museum];
    const plan = planDisruption(
      day,
      items,
      { kind: 'missed', itemId: flight.id, delayMin: 30 },
      { atISO: '2027-03-13T10:00:00Z', nowMinutes: 600 },
    );
    // The engine's own word: the museum shifts by the knock on delay.
    expect(plan.result.shifts.map((s) => s.itemId)).toEqual(['museum_2']);
    const planB = planFor(flight, items, []);
    const view = assembleRecovery({
      booking: flight,
      day,
      dayItems: items,
      checks: [],
      planB,
      disruptionPlan: plan,
    });
    expect(view?.affectedSource).toBe('disruption');
    expect(view?.affected).toEqual([
      {
        itemId: 'museum_2',
        title: 'Museum visit',
        startMin: 720,
        fact: 'Museum visit at ' + minutesToLabel(720),
      },
    ]);
  });

  it('ignores a supplied disruption plan that is about another booking', () => {
    const { flight, items, checks } = flightScene();
    const other = makeItem({
      id: 'other_booking',
      kind: 'booking',
      title: 'Unrelated tour booking',
      startMin: 480,
      endMin: 540,
      booking: makeBooking({ subtype: 'tour', provider: 'Sample Tours' }),
    });
    const plan = planDisruption(
      day,
      [other, ...items],
      { kind: 'cancel', itemId: other.id },
      { atISO: '2027-03-13T08:00:00Z' },
    );
    const planB = planFor(flight, items, checks);
    const view = assembleRecovery({
      booking: flight,
      day,
      dayItems: items,
      checks,
      planB,
      disruptionPlan: plan,
    });
    expect(view?.affectedSource).toBe('derive');
    expect(view?.affected.map((a) => a.itemId)).toEqual(['tour_1', 'train_1']);
  });

  it('has a null first action when the Plan B carries no actionable line', () => {
    const { flight, items, checks } = flightScene();
    const emptyPlan: PlanB = {
      bookingId: flight.id,
      intro: 'If this flight falls through:',
      alternatives: [],
      noAlternativeLine: null,
      delayIdeas: [],
      checks: [],
      cutoffs: [],
      moneyLine: null,
      providerLine: null,
      lines: ['If this flight falls through:'],
    };
    const view = assembleRecovery({ booking: flight, day, dayItems: items, checks, planB: emptyPlan });
    expect(view?.firstAction).toBeNull();
  });

  it('offers no disruption kinds for a booking that is not planned', () => {
    const { flight, items, checks } = flightScene();
    const done = { ...flight, status: 'done' as const };
    const planB = planFor(done, items, checks);
    const view = assembleRecovery({ booking: done, day, dayItems: items, checks, planB });
    expect(view?.disruptionKinds).toEqual([]);
  });

  it('returns null for a non booking and for a mismatched Plan B', () => {
    const anchor = makeItem({ id: 'anchor_1', title: 'Some anchor' });
    const { flight, items, checks } = flightScene();
    const planB = planFor(flight, items, checks);
    expect(
      assembleRecovery({ booking: anchor, day, dayItems: items, checks, planB }),
    ).toBeNull();
    const other = makeItem({
      id: 'other_flight',
      kind: 'booking',
      title: 'Other flight',
      booking: makeBooking({ subtype: 'flight' }),
    });
    expect(
      assembleRecovery({ booking: other, day, dayItems: items, checks, planB }),
    ).toBeNull();
  });

  it('does not mutate its inputs', () => {
    const { flight, items, checks } = flightScene();
    const planB = planFor(flight, items, checks);
    const snapshot = JSON.stringify({ items, checks, planB });
    assembleRecovery({ booking: flight, day, dayItems: items, checks, planB });
    expect(JSON.stringify({ items, checks, planB })).toBe(snapshot);
  });
});

describe('assembleRecovery: cross review fixes', () => {
  function delayScene(): { flight: Item; museum: Item; items: Item[] } {
    const flight = makeItem({
      id: 'flight_delay',
      kind: 'booking',
      title: 'Morning flight',
      startMin: 600,
      endMin: 700,
      booking: makeBooking({ subtype: 'flight', provider: 'Sample Air' }),
    });
    const museum = makeItem({ id: 'museum_delay', title: 'Museum visit', startMin: 720, endMin: 800 });
    return { flight, museum, items: [flight, museum] };
  }

  function delayPlanFor(flight: Item, items: Item[]) {
    return planDisruption(
      day,
      items,
      { kind: 'delay', itemId: flight.id, delayMin: 30 },
      { atISO: '2027-03-13T09:00:00Z', nowMinutes: 600 },
    );
  }

  it('uses a real delay plan for the booking, stating the shifted anchor at its plan start', () => {
    const { flight, items } = delayScene();
    const plan = delayPlanFor(flight, items);
    // The engine shifts the museum to 750; the booking itself never
    // moves, so nothing in the plan's shifts, drops, or events names
    // the booking. The plan's own target identity is what counts.
    expect(plan.result.shifts.map((s) => s.itemId)).toEqual(['museum_delay']);
    expect(plan.result.shifts[0].toStartMin).toBe(750);
    const planB = planFor(flight, items, []);
    const view = assembleRecovery({
      booking: flight,
      day,
      dayItems: items,
      checks: [],
      planB,
      disruptionPlan: plan,
    });
    expect(view?.affectedSource).toBe('disruption');
    // The fact states the start the plan records (the shift's from
    // start), the build's existing convention, not the shifted to
    // start.
    expect(view?.affected).toEqual([
      {
        itemId: 'museum_delay',
        title: 'Museum visit',
        startMin: 720,
        fact: 'Museum visit at ' + minutesToLabel(720),
      },
    ]);
  });

  it('ignores a supplied plan whose target is another booking, even when it names this booking', () => {
    const { flight, items } = delayScene();
    const real = delayPlanFor(flight, items);
    const foreign = {
      ...real,
      targetItemId: 'some_other_booking',
      result: {
        ...real.result,
        events: [
          ...real.result.events,
          {
            id: 'evt_foreign',
            tripId: 'trip_1',
            itemId: flight.id,
            type: 'moved' as const,
            atISO: '2027-03-13T09:00:00Z',
            detail: 'Synthetic mention of this booking',
          },
        ],
      },
    } as DisruptionPlan;
    const planB = planFor(flight, items, []);
    const view = assembleRecovery({
      booking: flight,
      day,
      dayItems: items,
      checks: [],
      planB,
      disruptionPlan: foreign,
    });
    // Ignored: the view falls back, and neither the cancellation
    // plan nor derive names anything for this scene.
    expect(view?.affectedSource).toBe('derive');
    expect(view?.affected).toEqual([]);
  });

  it('filters a supplied plan’s affected items to those starting at or after the booking', () => {
    const { flight, items } = delayScene();
    const upstream = makeItem({ id: 'upstream_1', title: 'Early anchor', startMin: 500, endMin: 560 });
    const real = delayPlanFor(flight, items);
    const plan: DisruptionPlan = {
      ...real,
      result: {
        ...real.result,
        shifts: [
          ...real.result.shifts,
          {
            itemId: 'upstream_1',
            title: 'Early anchor',
            fromStartMin: 500,
            fromEndMin: 560,
            toStartMin: 530,
            toEndMin: 590,
          },
        ],
      },
    };
    const planB = planFor(flight, items, []);
    const view = assembleRecovery({
      booking: flight,
      day,
      dayItems: [upstream, ...items],
      checks: [],
      planB,
      disruptionPlan: plan,
    });
    expect(view?.affectedSource).toBe('disruption');
    expect(view?.affected.map((a) => a.itemId)).toEqual(['museum_delay']);
  });

  it('names a later item by the leave by rule only when it carries its own buffer', () => {
    const booking = makeItem({
      id: 'booking_lb',
      kind: 'booking',
      title: 'Harbor ferry',
      startMin: 600,
      endMin: 700,
      booking: makeBooking({ subtype: 'transport', provider: 'Sample Ferries' }),
    });
    // Leave by 660 (720 minus its own 60) falls before the booking's
    // end: named. The unbuffered anchor's leave by at the old
    // hardcoded 30 minute default (685) would also fall before the
    // end, but it states no buffer of its own: never named.
    const buffered = makeItem({
      id: 'buffered_1',
      title: 'Buffered anchor',
      startMin: 720,
      endMin: 780,
      leaveByBufferMin: 60,
    });
    const unbuffered = makeItem({
      id: 'unbuffered_1',
      title: 'Unbuffered anchor',
      startMin: 715,
      endMin: 760,
    });
    const items = [booking, buffered, unbuffered];
    const planB = planFor(booking, items, []);
    const view = assembleRecovery({ booking, day, dayItems: items, checks: [], planB });
    expect(view?.affectedSource).toBe('derive');
    expect(view?.affected.map((a) => a.itemId)).toEqual(['buffered_1']);
  });

  it('names a long item that starts before the booking and overlaps its whole span', () => {
    const booking = makeItem({
      id: 'booking_span',
      kind: 'booking',
      title: 'Midday tour booking',
      startMin: 800,
      endMin: 900,
      booking: makeBooking({ subtype: 'tour', provider: 'Sample Tours' }),
    });
    const anchor = makeItem({ id: 'long_anchor', title: 'Long anchor', startMin: 700, endMin: 1000 });
    const items = [anchor, booking];
    const planB = planFor(booking, items, []);
    const view = assembleRecovery({ booking, day, dayItems: items, checks: [], planB });
    expect(view?.affected.map((a) => a.itemId)).toEqual(['long_anchor']);
    expect(view?.affected[0].fact).toBe('Long anchor at ' + minutesToLabel(700));
  });

  function syntheticPlanB(overrides: Partial<PlanB>): PlanB {
    return {
      bookingId: '',
      intro: 'If this booking falls through:',
      alternatives: [],
      noAlternativeLine: null,
      delayIdeas: [],
      checks: [],
      cutoffs: [],
      moneyLine: null,
      providerLine: null,
      lines: [],
      ...overrides,
    };
  }

  it('takes the first action from the Plan B lines themselves, not a rebuilt string', () => {
    const { flight, items, checks } = flightScene();
    const planB = syntheticPlanB({
      bookingId: flight.id,
      alternatives: [{ itemId: 'decoy', title: 'Decoy tour', when: 'Morning' }],
      lines: ['If this flight falls through:', 'Instead: Real fallback (Afternoon).'],
    });
    const view = assembleRecovery({ booking: flight, day, dayItems: items, checks, planB });
    expect(view?.firstAction).toBe('Instead: Real fallback (Afternoon).');
  });

  it('has a null first action when the lines carry no alternative line', () => {
    const { flight, items, checks } = flightScene();
    const planB = syntheticPlanB({
      bookingId: flight.id,
      alternatives: [{ itemId: 'decoy', title: 'Decoy tour', when: 'Morning' }],
      lines: ['If this flight falls through:'],
    });
    const view = assembleRecovery({ booking: flight, day, dayItems: items, checks, planB });
    expect(view?.firstAction).toBeNull();
  });

  it('has a null first action when the no alternative line is not among the lines', () => {
    const { flight, items, checks } = flightScene();
    const planB = syntheticPlanB({
      bookingId: flight.id,
      noAlternativeLine: PLAN_B_NO_ALTERNATIVE_LINE,
      lines: ['If this flight falls through:'],
    });
    const view = assembleRecovery({ booking: flight, day, dayItems: items, checks, planB });
    expect(view?.firstAction).toBeNull();
  });

  it('prefers the cancellation check whose deadline matches the booking deadline', () => {
    const { flight, items } = flightScene();
    // The booking's deadline is 2027-03-09; the matching check is
    // second in the array, behind a same booking check at another
    // deadline.
    const checks = [
      makeCheck({
        id: 'check_cancel_early',
        title: 'Cancellation deadline: Flight to Porto',
        itemId: flight.id,
        sourceRef: flight.id,
        generated: true,
        deadline: '2027-03-05',
      }),
      makeCheck({
        id: 'check_cancel_match',
        title: 'Cancellation deadline: Flight to Porto',
        itemId: flight.id,
        sourceRef: flight.id,
        generated: true,
        deadline: '2027-03-09',
      }),
    ];
    const planB = planFor(flight, items, checks);
    const view = assembleRecovery({ booking: flight, day, dayItems: items, checks, planB });
    expect(view?.cancellationCheck?.checkId).toBe('check_cancel_match');
    expect(view?.cancellationCheck?.deadline).toBe('2027-03-09');
  });

  it('falls back to the identity match when no check deadline matches the booking deadline', () => {
    const { flight, items } = flightScene();
    const checks = [
      makeCheck({
        id: 'check_cancel_only',
        title: 'Cancellation deadline: Flight to Porto',
        itemId: flight.id,
        sourceRef: flight.id,
        generated: true,
        deadline: '2027-03-05',
      }),
    ];
    const planB = planFor(flight, items, checks);
    const view = assembleRecovery({ booking: flight, day, dayItems: items, checks, planB });
    expect(view?.cancellationCheck?.checkId).toBe('check_cancel_only');
  });
});

describe('expansion recovery presentation', () => {
  function hrefOf(el: FakeElement | undefined): string | undefined {
    return (el as unknown as { href?: string } | undefined)?.href;
  }

  it('renders the sections in order and ahead of the Plan B text', () => {
    installFakeDom();
    const { flight, items, checks } = flightScene();
    const planB = planFor(flight, items, checks);
    const recovery = assembleRecovery({ booking: flight, day, dayItems: items, checks, planB });
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: flight,
      planB,
      recovery,
    });
    const blocks = findAll(container, 'div').filter((d) => d.className === 'expansion__plan-b');
    expect(blocks).toHaveLength(1);
    const text = blocks[0].textContent;
    const order = [
      'If this falls through',
      'Instead: Sample Rail train to Porto',
      '+351 210 000 000',
      'SAMPLE-LIS-001',
      'Lisbon Airport, Terminal 1',
      'Cancellation deadline: ' + dateLabel('2027-03-09') + ', 11:59 PM',
      'Cancellation deadline: ' + dateLabel('2027-03-09') + '.',
      'Later that day',
      'Porto walking tour at ' + minutesToLabel(840),
      'If this flight is missed or cancelled:',
    ];
    let at = -1;
    for (const needle of order) {
      const next = text.indexOf(needle, at + 1);
      expect(next, needle).toBeGreaterThan(at);
      at = next;
    }
    // The contact is a tappable tel: link, as the expansions render
    // contacts today.
    const telLinks = findAll(blocks[0], 'a').filter((a) => hrefOf(a)?.startsWith('tel:'));
    expect(telLinks.map((a) => hrefOf(a))).toEqual(['tel:+351210000000']);
    // The reference stands in large type, ready to read aloud.
    const refs = findAll(blocks[0], 'span').filter(
      (s) => s.className === 'expansion__recovery-reference',
    );
    expect(refs).toHaveLength(1);
    expect(refs[0].textContent).toBe('SAMPLE-LIS-001');
    handle.destroy();
  });

  it('omits the absent sections for a stay with no contact and no deadline', () => {
    installFakeDom();
    const stay = makeItem({
      id: 'stay_view',
      kind: 'booking',
      title: 'Harbor Lights Hotel',
      startMin: 900,
      endMin: 960,
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'Harbor Lights',
        checkInDate: '2027-03-13',
        checkOutDate: '2027-03-15',
        nights: 2,
      }),
    });
    const planB = planFor(stay, [stay], []);
    const recovery = assembleRecovery({ booking: stay, day, dayItems: [stay], checks: [], planB });
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: stay,
      planB,
      recovery,
    });
    const blocks = findAll(container, 'div').filter((d) => d.className === 'expansion__plan-b');
    expect(blocks).toHaveLength(1);
    const text = blocks[0].textContent;
    // The section and its first action render; nothing else is
    // invented to fill the space.
    expect(text).toContain('If this falls through');
    expect(text).toContain(PLAN_B_NO_ALTERNATIVE_LINE);
    expect(text).not.toContain('Contact');
    expect(text).not.toContain('Cancellation deadline');
    expect(text).not.toContain('Later that day');
    expect(
      findAll(blocks[0], 'ul').filter((u) => u.className === 'expansion__recovery-money'),
    ).toHaveLength(0);
    expect(
      findAll(blocks[0], 'ul').filter((u) => u.className === 'expansion__recovery-affected'),
    ).toHaveLength(0);
    expect(
      findAll(blocks[0], 'dl').filter((d) => d.className.includes('expansion__recovery-resources')),
    ).toHaveLength(0);
    handle.destroy();
  });

  it('renders no recovery section when none is supplied', () => {
    installFakeDom();
    const { flight, items, checks } = flightScene();
    const planB = planFor(flight, items, checks);
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, { item: flight, planB });
    const sections = findAll(container, 'div').filter(
      (d) => d.className === 'expansion__recovery',
    );
    expect(sections).toHaveLength(0);
    handle.destroy();
  });
});
