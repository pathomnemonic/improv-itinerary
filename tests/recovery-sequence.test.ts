// Recovery sequence (ideal form round 2, item 3): Plan B as an
// ordered, executable recovery sequence. All data fictional.
import { describe, expect, it } from 'vitest';
import type { BookingDetails, Check, Day, Item } from '../src/core/types';
import { buildPlanB, type PlanB } from '../src/core/plan-b';
import { assembleRecovery, type RecoveryView } from '../src/core/recovery';
import {
  buildRecoverySequence,
  RESERVATION_PHRASE_SEAM,
  type RecoveryEntryPoint,
} from '../src/core/recovery-sequence';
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
const day2: Day = { id: 'day_2', tripId: 'trip_1', date: '2027-03-14', title: 'Lisbon', note: '' };
const days: Day[] = [day, day2];

// Train scene: a transport booking with a contact, a reference, an
// address, and a later transport alternative on the trip.
function trainScene(): { train: Item; items: Item[] } {
  const train = makeItem({
    id: 'train_1',
    kind: 'booking',
    title: 'Train to Porto',
    notes: 'Contact: +351 210 111 222',
    startMin: 600,
    endMin: 780,
    booking: makeBooking({
      subtype: 'transport',
      provider: 'Sample Rail',
      reference: 'SAMPLE-RAIL-001',
      address: 'Lisbon Central Station, Platform 2',
      toCity: 'Porto',
    }),
  });
  const laterTrain = makeItem({
    id: 'train_2',
    kind: 'booking',
    title: 'Later train to Porto',
    startMin: 840,
    endMin: 1020,
    booking: makeBooking({
      subtype: 'transport',
      provider: 'Sample Rail',
      reference: 'SAMPLE-RAIL-002',
      toCity: 'Porto',
    }),
  });
  return { train, items: [train, laterTrain] };
}

// Stay scene: a hotel booked through a platform, with the platform
// phone in its labeled notes, a confirmation number, and a bench
// alternative stay in the stay Plan B pool.
function stayScene(): { stay: Item; items: Item[]; checks: Check[] } {
  const stay = makeItem({
    id: 'stay_1',
    kind: 'booking',
    title: 'Harbor Lights Hotel',
    notes: 'Phone: +351 210 333 444',
    startMin: 900,
    endMin: 960,
    booking: makeBooking({
      subtype: 'hotel',
      provider: 'Sample Stays Platform',
      reference: 'SAMPLE-STAY-001',
      address: 'Rua Sample 10, Lisbon',
      checkInDate: '2027-03-13',
      checkOutDate: '2027-03-15',
      nights: 2,
    }),
  });
  const altStay = makeItem({
    id: 'alt_stay_1',
    kind: 'bench',
    dayId: 'day_2',
    title: 'Riverside Hostel',
    notes: 'Channel: online through the hostel app',
    startMin: 960,
  });
  return { stay, items: [stay, altStay], checks: [] };
}

function planFor(booking: Item, items: Item[], checks: Check[] = []): PlanB {
  const plan = buildPlanB({ booking, days, items, checks });
  if (!plan) throw new Error('expected a Plan B');
  return plan;
}

function recoveryFor(
  booking: Item,
  items: Item[],
  planB: PlanB,
  checks: Check[] = [],
): RecoveryView {
  const view = assembleRecovery({ booking, day, dayItems: items, checks, planB });
  if (!view) throw new Error('expected a recovery view');
  return view;
}

function sequenceFor(
  booking: Item,
  items: Item[],
  entry: RecoveryEntryPoint,
  extra: { selectedAlternativeId?: string | null; confirmedReplacement?: { title: string; reference?: string } | null } = {},
  checks: Check[] = [],
) {
  const planB = planFor(booking, items, checks);
  const recovery = recoveryFor(booking, items, planB, checks);
  const sequence = buildRecoverySequence({
    booking,
    planB,
    recovery,
    entry,
    items,
    ...extra,
  });
  if (!sequence) throw new Error('expected a sequence');
  return { planB, recovery, sequence };
}

describe('buildRecoverySequence: entry points', () => {
  it('missed opens with the fallback step, then the call', () => {
    const { train, items } = trainScene();
    const { sequence } = sequenceFor(train, items, 'missed');
    expect(sequence.steps[0].type).toBe('fallback');
    expect(sequence.steps[0].instruction).toContain('Later train to Porto');
    expect(sequence.steps[1].type).toBe('call');
    expect(sequence.steps[1].instruction).toContain('+351 210 111 222');
  });

  it('no-reservation opens by showing the confirmation, then the call', () => {
    const { stay, items } = stayScene();
    const { sequence } = sequenceFor(stay, items, 'no-reservation');
    expect(sequence.steps[0].type).toBe('show');
    expect(sequence.steps[0].instruction).toContain('SAMPLE-STAY-001');
    expect(sequence.steps[1].type).toBe('call');
  });

  it('cant-find opens by going to the stored address', () => {
    const { train, items } = trainScene();
    const { sequence } = sequenceFor(train, items, 'cant-find');
    expect(sequence.steps[0].type).toBe('go');
    expect(sequence.steps[0].instruction).toContain('Lisbon Central Station, Platform 2');
    // Asking where the entrance is comes after arriving there.
    const ask = sequence.steps.findIndex((s) => s.instruction.includes('where the entrance is'));
    expect(ask).toBeGreaterThan(0);
  });

  it('lost opens with the call, then showing the address, then going to it', () => {
    const { train, items } = trainScene();
    const { sequence } = sequenceFor(train, items, 'lost');
    expect(sequence.steps[0].type).toBe('call');
    expect(sequence.steps[1].type).toBe('show');
    expect(sequence.steps[1].instruction).toContain('Lisbon Central Station, Platform 2');
    expect(sequence.steps[2].type).toBe('go');
  });

  it('every entry point produces a different first step', () => {
    const { train, items } = trainScene();
    const entries: RecoveryEntryPoint[] = ['missed', 'no-reservation', 'cant-find', 'lost'];
    const firsts = entries.map((e) => sequenceFor(train, items, e).sequence.steps[0]);
    const instructions = firsts.map((s) => s.instruction);
    expect(new Set(instructions).size).toBe(4);
    expect(new Set(firsts.map((s) => s.type)).size).toBe(4);
    // And the orderings differ beyond the first step too.
    const orderings = entries.map((e) =>
      sequenceFor(train, items, e)
        .sequence.steps.map((s) => s.type)
        .join(','),
    );
    expect(new Set(orderings).size).toBe(4);
  });

  it('numbers its steps in order, one plain instruction each', () => {
    const { train, items } = trainScene();
    const { sequence } = sequenceFor(train, items, 'missed');
    expect(sequence.steps.map((s) => s.n)).toEqual(sequence.steps.map((_, i) => i + 1));
    for (const step of sequence.steps) {
      expect(['call', 'go', 'show', 'fallback']).toContain(step.type);
      expect(step.instruction.length).toBeGreaterThan(0);
      expect(step.instruction.endsWith('.')).toBe(true);
    }
    expect(sequence.lines).toEqual(
      sequence.steps.map((s) => s.n + '. ' + s.instruction),
    );
  });

  it('returns null for a non booking and for a mismatched Plan B', () => {
    const { train, items } = trainScene();
    const planB = planFor(train, items);
    const anchor = makeItem({ id: 'anchor_x', title: 'Some anchor' });
    expect(
      buildRecoverySequence({ booking: anchor, planB, recovery: null, entry: 'lost' }),
    ).toBeNull();
    const other = makeItem({
      id: 'other_booking',
      kind: 'booking',
      title: 'Other',
      booking: makeBooking({ subtype: 'tour' }),
    });
    expect(
      buildRecoverySequence({ booking: other, planB, recovery: null, entry: 'lost' }),
    ).toBeNull();
  });

  it('does not mutate its inputs', () => {
    const { train, items } = trainScene();
    const planB = planFor(train, items);
    const recovery = recoveryFor(train, items, planB);
    const snapshot = JSON.stringify({ items, planB, recovery });
    buildRecoverySequence({ booking: train, planB, recovery, entry: 'missed', items });
    expect(JSON.stringify({ items, planB, recovery })).toBe(snapshot);
  });
});

describe('buildRecoverySequence: honest state', () => {
  it('is action still required when alternatives merely exist, unselected', () => {
    const { train, items } = trainScene();
    const { sequence } = sequenceFor(train, items, 'missed');
    expect(sequence.alternatives.length).toBeGreaterThan(0);
    expect(sequence.state).toBe('action-still-required');
    expect(sequence.stateLabel).toBe('Action still required');
    expect(sequence.confirmedReplacement).toBeNull();
  });

  it('a selected bench alternative is alternative selected, never replacement confirmed', () => {
    const { stay, items } = stayScene();
    const { sequence } = sequenceFor(stay, items, 'no-reservation', {
      selectedAlternativeId: 'alt_stay_1',
    });
    expect(sequence.state).toBe('alternative-selected');
    expect(sequence.stateLabel).toBe('Alternative selected');
    expect(sequence.confirmedReplacement).toBeNull();
    const allText = sequence.lines.join(' ');
    expect(allText).not.toContain('Replacement confirmed');
  });

  it('a selected held booking alternative is a confirmed replacement', () => {
    const { train, items } = trainScene();
    const { sequence } = sequenceFor(train, items, 'missed', {
      selectedAlternativeId: 'train_2',
    });
    // train_2 is a booking on the trip carrying its own reference:
    // a held replacement, stated as confirmed with its reference.
    expect(sequence.state).toBe('replacement-confirmed');
    expect(sequence.confirmedReplacement).toEqual({
      title: 'Later train to Porto',
      reference: 'SAMPLE-RAIL-002',
    });
    expect(sequence.lines.join(' ')).toContain('SAMPLE-RAIL-002');
  });

  it('a selected booking alternative with no reference is only alternative selected', () => {
    const train = makeItem({
      id: 'train_noref',
      kind: 'booking',
      title: 'Train to Porto',
      startMin: 600,
      endMin: 780,
      booking: makeBooking({ subtype: 'transport', provider: 'Sample Rail', toCity: 'Porto' }),
    });
    const later = makeItem({
      id: 'train_later_noref',
      kind: 'booking',
      title: 'Later train to Porto',
      startMin: 840,
      endMin: 1020,
      booking: makeBooking({ subtype: 'transport', provider: 'Sample Rail', toCity: 'Porto' }),
    });
    const items = [train, later];
    const { sequence } = sequenceFor(train, items, 'missed', {
      selectedAlternativeId: 'train_later_noref',
    });
    expect(sequence.state).toBe('alternative-selected');
    expect(sequence.confirmedReplacement).toBeNull();
  });

  it('a caller supplied confirmed replacement is stated, and replaces the fallback step', () => {
    const { stay, items } = stayScene();
    const { sequence } = sequenceFor(stay, items, 'no-reservation', {
      confirmedReplacement: { title: 'Replacement Rooms', reference: 'SAMPLE-REPL-001' },
    });
    expect(sequence.state).toBe('replacement-confirmed');
    expect(sequence.stateLabel).toBe('Replacement confirmed');
    expect(sequence.steps.some((s) => s.type === 'fallback')).toBe(false);
    expect(sequence.lines.join(' ')).toContain('SAMPLE-REPL-001');
  });

  it('a bare caller supplied title with no reference and no booking record never confirms', () => {
    const { stay, items } = stayScene();
    const { sequence } = sequenceFor(stay, items, 'no-reservation', {
      confirmedReplacement: { title: 'Made Up Rooms' },
    });
    expect(sequence.state).toBe('action-still-required');
    expect(sequence.confirmedReplacement).toBeNull();
    expect(sequence.lines.join(' ')).not.toContain('Replacement confirmed');
    expect(sequence.steps.some((s) => s.type === 'fallback')).toBe(true);
  });

  it('a bare title degrades to alternative selected when an alternative is selected', () => {
    const { stay, items } = stayScene();
    const { sequence } = sequenceFor(stay, items, 'no-reservation', {
      selectedAlternativeId: 'alt_stay_1',
      confirmedReplacement: { title: 'Made Up Rooms' },
    });
    expect(sequence.state).toBe('alternative-selected');
    expect(sequence.confirmedReplacement).toBeNull();
  });

  it('a bare title backed only by a dropped booking item never confirms', () => {
    const { stay, items } = stayScene();
    const backing = makeItem({
      id: 'backing_dropped',
      kind: 'booking',
      title: 'Replacement Rooms',
      status: 'dropped',
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'Sample Stays Platform',
        reference: 'SAMPLE-BACKING-002',
      }),
    });
    const { sequence } = sequenceFor(stay, [...items, backing], 'no-reservation', {
      confirmedReplacement: { title: 'Replacement Rooms' },
    });
    expect(sequence.state).toBe('action-still-required');
    expect(sequence.confirmedReplacement).toBeNull();
  });

  it('a bare title backed by a booking item on the trip confirms, with that booking reference', () => {
    const { stay, items } = stayScene();
    const backing = makeItem({
      id: 'backing_1',
      kind: 'booking',
      title: 'Replacement Rooms',
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'Sample Stays Platform',
        reference: 'SAMPLE-BACKING-001',
      }),
    });
    const { sequence } = sequenceFor(stay, [...items, backing], 'no-reservation', {
      confirmedReplacement: { title: 'Replacement Rooms' },
    });
    expect(sequence.state).toBe('replacement-confirmed');
    expect(sequence.confirmedReplacement).toEqual({
      title: 'Replacement Rooms',
      reference: 'SAMPLE-BACKING-001',
    });
  });
});

describe('buildRecoverySequence: missed entry confirmed navigation', () => {
  it('missed with a confirmed replacement backed by a trip item navigates to the replacement address, not the alternative or booking', () => {
    const { train, items } = trainScene();
    const replacement = makeItem({
      id: 'replacement_1',
      kind: 'booking',
      title: 'Express train to Porto',
      startMin: 900,
      endMin: 1020,
      booking: makeBooking({
        subtype: 'transport',
        provider: 'Sample Rail',
        reference: 'SAMPLE-REPL-001',
        address: 'Lisbon Oriente Station, Platform 5',
        toCity: 'Porto',
      }),
    });
    const allItems = [...items, replacement];
    const { sequence } = sequenceFor(train, allItems, 'missed', {
      confirmedReplacement: { title: 'Express train to Porto', reference: 'SAMPLE-REPL-001' },
    });
    expect(sequence.state).toBe('replacement-confirmed');
    // The go step targets the replacement's own address.
    const goStep = sequence.steps.find((s) => s.type === 'go');
    expect(goStep).toBeDefined();
    expect(goStep!.instruction).toContain('Lisbon Oriente Station, Platform 5');
    expect(goStep!.instruction).toContain('Express train to Porto');
    // Never the original booking's address.
    expect(goStep!.instruction).not.toContain('Lisbon Central Station');
    // Never the primary alternative.
    expect(goStep!.instruction).not.toContain('Later train to Porto');
  });

  it('missed with a confirmed replacement backed only by a dropped booking item omits the go step', () => {
    const { train, items } = trainScene();
    // The replacement was booked and then dropped; the caller
    // supplied confirmation still carries its reference, so the
    // sequence confirms on the reference. But the dropped record
    // must never be the go step's backing: a dropped booking
    // confirms or holds nothing, so there is nowhere to navigate.
    const replacement = makeItem({
      id: 'replacement_dropped',
      kind: 'booking',
      title: 'Express train to Porto',
      status: 'dropped',
      startMin: 900,
      endMin: 1020,
      booking: makeBooking({
        subtype: 'transport',
        provider: 'Sample Rail',
        reference: 'SAMPLE-REPL-001',
        address: 'Lisbon Oriente Station, Platform 5',
        toCity: 'Porto',
      }),
    });
    const allItems = [...items, replacement];
    const { sequence } = sequenceFor(train, allItems, 'missed', {
      confirmedReplacement: { title: 'Express train to Porto', reference: 'SAMPLE-REPL-001' },
    });
    expect(sequence.state).toBe('replacement-confirmed');
    // No go step at all: the only backing item is dropped.
    const goStep = sequence.steps.find((s) => s.type === 'go');
    expect(goStep).toBeUndefined();
    // The dropped booking's address appears in no step.
    const allText = sequence.lines.join(' ');
    expect(allText).not.toContain('Lisbon Oriente Station, Platform 5');
  });

  it('missed with a confirmed replacement that has no address in the data omits the go step entirely', () => {
    const { train, items } = trainScene();
    const replacement = makeItem({
      id: 'replacement_noaddr',
      kind: 'booking',
      title: 'Bus to Porto',
      startMin: 900,
      endMin: 1080,
      booking: makeBooking({
        subtype: 'transport',
        provider: 'Sample Bus',
        reference: 'SAMPLE-BUS-001',
        address: '',
        toCity: 'Porto',
      }),
    });
    const allItems = [...items, replacement];
    const { sequence } = sequenceFor(train, allItems, 'missed', {
      confirmedReplacement: { title: 'Bus to Porto', reference: 'SAMPLE-BUS-001' },
    });
    expect(sequence.state).toBe('replacement-confirmed');
    // No go step at all: the replacement has no stored address.
    const goStep = sequence.steps.find((s) => s.type === 'go');
    expect(goStep).toBeUndefined();
    // The original booking's go step is also absent.
    const allText = sequence.lines.join(' ');
    expect(allText).not.toContain('Lisbon Central Station');
    // 'Later train to Porto' still appears in the affected step,
    // which names the day's affected items; that is not navigation.
  });

  it('missed with a confirmed replacement by reference only (no backing item) omits the go step', () => {
    const { train, items } = trainScene();
    const { sequence } = sequenceFor(train, items, 'missed', {
      confirmedReplacement: { title: 'Mystery Ride', reference: 'SAMPLE-MYSTERY-001' },
    });
    expect(sequence.state).toBe('replacement-confirmed');
    // No backing item on the trip for 'Mystery Ride', so no go step.
    const goStep = sequence.steps.find((s) => s.type === 'go');
    expect(goStep).toBeUndefined();
  });

  it('missed with a held selected alternative navigates to the replacement, not the primary or booking', () => {
    const { train, items } = trainScene();
    // train_2 is held (booking with reference SAMPLE-RAIL-002);
    // selecting it makes it the confirmed replacement via the
    // selected-held path. But train_2 has no address, so the go
    // step is omitted.
    const { sequence } = sequenceFor(train, items, 'missed', {
      selectedAlternativeId: 'train_2',
    });
    expect(sequence.state).toBe('replacement-confirmed');
    // train_2 has no address in the test fixture, so the go step
    // is omitted entirely.
    const goStep = sequence.steps.find((s) => s.type === 'go');
    expect(goStep).toBeUndefined();
  });

  it('missed with a held selected alternative that has an address navigates there', () => {
    const train = makeItem({
      id: 'train_addr_1',
      kind: 'booking',
      title: 'Train to Porto',
      notes: 'Contact: +351 210 111 222',
      startMin: 600,
      endMin: 780,
      booking: makeBooking({
        subtype: 'transport',
        provider: 'Sample Rail',
        reference: 'SAMPLE-RAIL-001',
        address: 'Lisbon Central Station, Platform 2',
        toCity: 'Porto',
      }),
    });
    const laterTrain = makeItem({
      id: 'train_addr_2',
      kind: 'booking',
      title: 'Later train to Porto',
      startMin: 840,
      endMin: 1020,
      booking: makeBooking({
        subtype: 'transport',
        provider: 'Sample Rail',
        reference: 'SAMPLE-RAIL-002',
        address: 'Lisbon Oriente, Platform 3',
        toCity: 'Porto',
      }),
    });
    const allItems = [train, laterTrain];
    const { sequence } = sequenceFor(train, allItems, 'missed', {
      selectedAlternativeId: 'train_addr_2',
    });
    expect(sequence.state).toBe('replacement-confirmed');
    const goStep = sequence.steps.find((s) => s.type === 'go');
    expect(goStep).toBeDefined();
    expect(goStep!.instruction).toContain('Lisbon Oriente, Platform 3');
    // Never the original booking's address.
    expect(goStep!.instruction).not.toContain('Lisbon Central Station');
  });

  it('missed without a confirmed replacement still navigates to the alternative or booking as before', () => {
    const { train, items } = trainScene();
    const { sequence } = sequenceFor(train, items, 'missed');
    expect(sequence.state).toBe('action-still-required');
    // The go step targets the alternative (the primary).
    const goStep = sequence.steps.find((s) => s.type === 'go');
    expect(goStep).toBeDefined();
    expect(goStep!.instruction).toContain('Later train to Porto');
  });
});

describe('buildRecoverySequence: constraint labels', () => {
  it('labels a bench alternative with purchase and availability, and internet only where its own words name an online channel', () => {
    const { stay, items } = stayScene();
    const { sequence } = sequenceFor(stay, items, 'no-reservation');
    const alt = sequence.alternatives.find((a) => a.itemId === 'alt_stay_1');
    // Bench pick: unbooked, so a purchase and unconfirmed
    // availability; its notes name booking online through an app.
    expect(alt?.constraints).toEqual([
      'requires-internet',
      'requires-a-purchase',
      'availability-not-confirmed',
    ]);
    expect(alt?.constraintLabels).toEqual([
      'Requires internet',
      'Requires a purchase',
      'Availability not confirmed',
    ]);
    expect(alt?.held).toBe(false);
  });

  it('a held booking alternative carries no constraint labels', () => {
    const { train, items } = trainScene();
    const { sequence } = sequenceFor(train, items, 'missed');
    const alt = sequence.alternatives.find((a) => a.itemId === 'train_2');
    expect(alt?.held).toBe(true);
    expect(alt?.constraints).toEqual([]);
    expect(alt?.constraintLabels).toEqual([]);
  });

  it('a dropped booking alternative with a reference is not held', () => {
    const { train, items } = trainScene();
    // The Plan B was built while the later train was still planned;
    // it was dropped afterwards, so the sequence resolves the stale
    // alternative against the current items.
    const planB = planFor(train, items);
    const recovery = recoveryFor(train, items, planB);
    const dropped = items.map((i) => (i.id === 'train_2' ? { ...i, status: 'dropped' as const } : i));
    const sequence = buildRecoverySequence({
      booking: train,
      planB,
      recovery,
      entry: 'missed',
      items: dropped,
    });
    const alt = sequence?.alternatives.find((a) => a.itemId === 'train_2');
    expect(alt?.held).toBe(false);
    expect(alt?.constraints).toContain('availability-not-confirmed');
  });

  it('with no items supplied, an alternative proves no hold and is labelled availability not confirmed only', () => {
    const { train, items } = trainScene();
    const planB = planFor(train, items);
    const recovery = recoveryFor(train, items, planB);
    const sequence = buildRecoverySequence({
      booking: train,
      planB,
      recovery,
      entry: 'missed',
    });
    expect(sequence?.alternatives[0].constraints).toEqual(['availability-not-confirmed']);
  });

  it('an unlabelled negating notes mention never labels a bench alternative as requiring internet', () => {
    const { stay, items } = stayScene();
    const alt = items.find((i) => i.id === 'alt_stay_1')!;
    const edited = items.map((i) =>
      i.id === alt.id ? { ...i, notes: 'I read online reviews, cash only' } : i,
    );
    const { sequence } = sequenceFor(stay, edited, 'no-reservation');
    const found = sequence.alternatives.find((a) => a.itemId === 'alt_stay_1');
    expect(found?.constraints).not.toContain('requires-internet');
  });

  it('a labelled non channel note mentioning online reviews still does not require internet', () => {
    const { stay, items } = stayScene();
    const edited = items.map((i) =>
      i.id === 'alt_stay_1' ? { ...i, notes: 'Note: I read online reviews, cash only' } : i,
    );
    const { sequence } = sequenceFor(stay, edited, 'no-reservation');
    const found = sequence.alternatives.find((a) => a.itemId === 'alt_stay_1');
    expect(found?.constraints).not.toContain('requires-internet');
  });

  it('with no items supplied, a bench pool alternative still carries requires a purchase', () => {
    const { stay, items } = stayScene();
    const planB = planFor(stay, items);
    const recovery = recoveryFor(stay, items, planB);
    const sequence = buildRecoverySequence({
      booking: stay,
      planB,
      recovery,
      entry: 'no-reservation',
    });
    expect(sequence?.alternatives[0].constraints).toContain('requires-a-purchase');
    expect(sequence?.alternatives[0].constraints).toContain('availability-not-confirmed');
  });

  it('the fallback step carries the primary alternative’s constraint labels', () => {
    const { stay, items } = stayScene();
    const { sequence } = sequenceFor(stay, items, 'missed');
    const fallback = sequence.steps.find((s) => s.type === 'fallback');
    expect(fallback?.instruction).toContain('availability not confirmed');
    expect(fallback?.instruction).toContain('requires a purchase');
  });
});

describe('buildRecoverySequence: stay rehearsal', () => {
  it('leads with the confirmation number and the platform phone from the booking’s own data', () => {
    const { stay, items } = stayScene();
    const { sequence } = sequenceFor(stay, items, 'stay-rehearsal');
    expect(sequence.steps[0].type).toBe('show');
    expect(sequence.steps[0].instruction).toContain('SAMPLE-STAY-001');
    expect(sequence.steps[1].type).toBe('call');
    expect(sequence.steps[1].instruction).toContain('Sample Stays Platform');
    expect(sequence.steps[1].instruction).toContain('+351 210 333 444');
  });

  it('a stay no-reservation sequence follows the same lead', () => {
    const { stay, items } = stayScene();
    const { sequence } = sequenceFor(stay, items, 'no-reservation');
    expect(sequence.steps[0].instruction).toContain('SAMPLE-STAY-001');
    expect(sequence.steps[1].instruction).toContain('+351 210 333 444');
  });

  it('includes the nearest alternative stay from the stay Plan B pool', () => {
    const { stay, items } = stayScene();
    const { planB, sequence } = sequenceFor(stay, items, 'stay-rehearsal');
    expect(planB.alternatives.map((a) => a.itemId)).toEqual(['alt_stay_1']);
    expect(sequence.nearestAlternativeStay?.itemId).toBe('alt_stay_1');
    expect(sequence.nearestAlternativeStay?.title).toBe('Riverside Hostel');
    const fallback = sequence.steps.find((s) => s.type === 'fallback');
    expect(fallback?.alternativeId).toBe('alt_stay_1');
    expect(fallback?.instruction).toContain('Riverside Hostel');
  });

  it('a stay with no alternative in the pool says so and names no nearest stay', () => {
    const { stay } = stayScene();
    const { sequence } = sequenceFor(stay, [stay], 'stay-rehearsal');
    expect(sequence.nearestAlternativeStay).toBeNull();
    const fallback = sequence.steps.find((s) => s.type === 'fallback');
    expect(fallback?.instruction).toContain('No bench alternative is saved');
  });

  it('non stay bookings have no nearest alternative stay', () => {
    const { train, items } = trainScene();
    const { sequence } = sequenceFor(train, items, 'missed');
    expect(sequence.nearestAlternativeStay).toBeNull();
  });
});

describe('buildRecoverySequence: stay entry distinctness', () => {
  it('the four entries are genuinely distinct for a stay too', () => {
    const { stay, items } = stayScene();
    const entries: RecoveryEntryPoint[] = ['missed', 'no-reservation', 'cant-find', 'lost'];
    const seqs = entries.map((e) => sequenceFor(stay, items, e).sequence);
    expect(seqs.map((s) => s.steps[0].type)).toEqual(['fallback', 'show', 'go', 'call']);
    const orderings = seqs.map((s) => s.steps.map((x) => x.type + ':' + x.instruction).join('|'));
    expect(new Set(orderings).size).toBe(4);
  });

  it('cant-find for a stay opens by going to the stored address', () => {
    const { stay, items } = stayScene();
    const { sequence } = sequenceFor(stay, items, 'cant-find');
    expect(sequence.steps[0].type).toBe('go');
    expect(sequence.steps[0].instruction).toContain('Rua Sample 10, Lisbon');
  });

  it('stay rehearsal returns to the booked hotel before going to the alternative, unlike no-reservation', () => {
    const { stay, items } = stayScene();
    const rehearsal = sequenceFor(stay, items, 'stay-rehearsal').sequence;
    const live = sequenceFor(stay, items, 'no-reservation').sequence;
    const ownIdx = rehearsal.steps.findIndex((s) =>
      s.instruction.includes('Go to Rua Sample 10, Lisbon'),
    );
    const altIdx = rehearsal.steps.findIndex((s) =>
      s.instruction.includes('Go to Riverside Hostel'),
    );
    expect(ownIdx).toBeGreaterThanOrEqual(0);
    expect(altIdx).toBeGreaterThan(ownIdx);
    expect(live.steps.map((s) => s.instruction)).not.toEqual(
      rehearsal.steps.map((s) => s.instruction),
    );
    expect(live.steps.some((s) => s.instruction.includes('Go to Rua Sample 10'))).toBe(false);
  });
});

describe('buildRecoverySequence: policy snippet stays out of sequence lines', () => {
  it('lines state the deadline but never the cancellation policy snippet', () => {
    const snippet = 'Full stay charged after the deadline, no exceptions';
    const stay = makeItem({
      id: 'policy_stay',
      kind: 'booking',
      title: 'Policy Hotel',
      notes: 'Phone: +351 210 333 444',
      startMin: 900,
      endMin: 960,
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'Sample Stays Platform',
        reference: 'SAMPLE-POLICY-001',
        address: 'Rua Sample 20, Lisbon',
        cancellationDeadlineISO: '2027-03-09T23:59',
        cancellationPolicy: snippet,
      }),
    });
    const { planB, sequence } = sequenceFor(stay, [stay], 'missed');
    // The snippet still lives in the Plan B money line itself.
    expect(planB.moneyLine).toContain(snippet);
    const all = sequence.lines.join(' ') + sequence.steps.map((s) => s.instruction).join(' ');
    expect(all).not.toContain(snippet);
    expect(all).not.toContain('Policy as written');
    expect(all).toContain('Cancellation deadline');
  });
});

describe('buildRecoverySequence: phrase seam', () => {
  it('names the seam and carries no phrase text', () => {
    const { stay, items } = stayScene();
    const { sequence } = sequenceFor(stay, items, 'no-reservation');
    expect(sequence.reservationPhraseSeam).toBe(RESERVATION_PHRASE_SEAM);
    // No step is a phrase: every step is one of the four action
    // types, and no instruction quotes a phrase in any language.
    for (const step of sequence.steps) {
      expect(['call', 'go', 'show', 'fallback']).toContain(step.type);
    }
    const allText = sequence.lines.join(' ');
    expect(allText).not.toMatch(/i have a reservation/i);
    expect(allText).not.toContain(RESERVATION_PHRASE_SEAM);
  });

  it('entries with no phrase slot carry no seam', () => {
    const { train, items } = trainScene();
    const { sequence } = sequenceFor(train, items, 'lost');
    expect(sequence.reservationPhraseSeam).toBeNull();
  });
});

describe('expansion recovery sequence presentation', () => {
  it('renders the numbered sequence inside the recovery block for a stay', () => {
    installFakeDom();
    const { stay, items } = stayScene();
    const planB = planFor(stay, items);
    const recovery = recoveryFor(stay, items, planB);
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: stay,
      planB,
      recovery,
      items,
    });
    const lists = findAll(container, 'ol').filter(
      (o) => o.className === 'expansion__recovery-sequence',
    );
    expect(lists).toHaveLength(1);
    expect(lists[0].textContent).toContain('SAMPLE-STAY-001');
    expect(lists[0].textContent).toContain('+351 210 333 444');
    expect(lists[0].textContent).toContain('Riverside Hostel');
    handle.destroy();
  });

  it('asserts constraint labels and state on the mounted surface, not only titles', () => {
    installFakeDom();
    const { stay, items } = stayScene();
    const planB = planFor(stay, items);
    const recovery = recoveryFor(stay, items, planB);
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: stay,
      planB,
      recovery,
      items,
    });
    const lists = findAll(container, 'ol').filter(
      (o) => o.className === 'expansion__recovery-sequence',
    );
    expect(lists).toHaveLength(1);
    // The bench alternative's labels reach the mounted surface
    // through the sequence the mount builds from the trip items.
    expect(lists[0].textContent).toContain('requires a purchase');
    expect(lists[0].textContent).toContain('availability not confirmed');
    expect(lists[0].textContent).toContain('requires internet');
    const states = findAll(container, 'p').filter(
      (p) => p.className === 'expansion__recovery-sequence-state',
    );
    expect(states[0]?.textContent).toBe('Action still required');
    handle.destroy();
  });

  it('a held booking alternative shows no availability label on the mounted surface', () => {
    installFakeDom();
    const { train, items } = trainScene();
    const planB = planFor(train, items);
    const recovery = recoveryFor(train, items, planB);
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: train,
      planB,
      recovery,
      items,
    });
    const lists = findAll(container, 'ol').filter(
      (o) => o.className === 'expansion__recovery-sequence',
    );
    expect(lists[0].textContent).not.toContain('availability not confirmed');
    expect(lists[0].textContent).not.toContain('requires a purchase');
    handle.destroy();
  });

  it('renders the missed sequence for a transport booking', () => {
    installFakeDom();
    const { train, items } = trainScene();
    const planB = planFor(train, items);
    const recovery = recoveryFor(train, items, planB);
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: train,
      planB,
      recovery,
      items,
    });
    const lists = findAll(container, 'ol').filter(
      (o) => o.className === 'expansion__recovery-sequence',
    );
    expect(lists).toHaveLength(1);
    // Missed opens with the fallback step.
    const first = findAll(lists[0], 'li')[0];
    expect(first?.textContent).toContain('Later train to Porto');
    handle.destroy();
  });

  it('renders the reservation phrase at the seam for a stay in a pack country', () => {
    installFakeDom();
    const { stay, items } = stayScene();
    const bangkokStay: Item = {
      ...stay,
      booking: { ...stay.booking!, address: 'Soi Sample 5, Bangkok' },
    };
    const planB = planFor(bangkokStay, items);
    const recovery = recoveryFor(bangkokStay, items, planB);
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: bangkokStay,
      planB,
      recovery,
      items,
    });
    const boxes = findAll(container, 'div').filter(
      (d) => d.className === 'expansion__reservation-phrase',
    );
    expect(boxes).toHaveLength(1);
    expect(boxes[0].getAttribute('data-seam') ?? boxes[0].dataset.seam).toBeDefined();
    expect(boxes[0].textContent).toContain('จองไว้ในชื่อนี้ครับ/ค่ะ');
    expect(boxes[0].textContent).toContain('jong wai nai chue nee khrap/kha');
    expect(boxes[0].textContent).toContain('I have a reservation under this name');
    handle.destroy();
  });

  it('renders the Arabic reservation phrase right to left for a stay in Cairo', () => {
    installFakeDom();
    const { stay, items } = stayScene();
    const cairoStay: Item = {
      ...stay,
      booking: { ...stay.booking!, address: 'Nile Sample Road 3, Cairo' },
    };
    const planB = planFor(cairoStay, items);
    const recovery = recoveryFor(cairoStay, items, planB);
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: cairoStay,
      planB,
      recovery,
      items,
    });
    const locals = findAll(container, 'p').filter(
      (p) => p.className === 'expansion__reservation-phrase-local',
    );
    expect(locals).toHaveLength(1);
    expect(locals[0].textContent).toBe('لدي حجز بهذا الاسم.');
    expect(locals[0].getAttribute('dir')).toBe('rtl');
    handle.destroy();
  });

  it('renders nothing at the seam for a stay whose place has no pack', () => {
    installFakeDom();
    // The stock stay scene is in Lisbon: Portugal has no pack, so
    // the seam stays silent exactly as before the phrases landed.
    const { stay, items } = stayScene();
    const planB = planFor(stay, items);
    const recovery = recoveryFor(stay, items, planB);
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: stay,
      planB,
      recovery,
      items,
    });
    const boxes = findAll(container, 'div').filter(
      (d) => d.className === 'expansion__reservation-phrase',
    );
    expect(boxes).toHaveLength(0);
    handle.destroy();
  });
});
