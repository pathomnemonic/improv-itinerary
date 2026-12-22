// Recovery sequence: Plan B as an ordered, executable recovery
// sequence (ideal form round 2, item 3). Plan B (core/plan-b.ts) is
// a text block and the recovery view (core/recovery.ts) assembles
// the resources around it; this module turns a booking plus those
// two into numbered steps a traveler can work through in order,
// one plain instruction per step, each step typed by the kind of
// action it is: call, go, show, or fallback.
//
// Entry points are failure specific. The same booking entered four
// ways produces four different sequences, because the failures need
// different first moves:
//   * missed (missed the train or departure): the fallback is time
//     critical, so the sequence opens with the fallback step, then
//     the call to the provider, then what to show and where to go.
//   * no-reservation (the hotel has no reservation): the sequence
//     opens by showing the confirmation, then the call, then the
//     fallback stay.
//   * cant-find (cannot find the entrance): the sequence opens by
//     going to the stored address, then showing the booking to ask
//     where the entrance is, then the call, then the fallback.
//   * lost (I am lost): the sequence opens with the call to the
//     booking's contact or provider, then showing the address,
//     then going to it, then the fallback.
// Those first steps hold for stays too: a stay's missed sequence
// still opens with the fallback, its cant-find with going to the
// stored address, and its lost with the call. Only no-reservation
// (and the rehearsal below) lead with the confirmation and the
// phone, because that failure is met at the desk.
// A fifth entry, stay-rehearsal, is the stay booking's rehearsal of
// the no-reservation failure, stated under its own name (see the
// stay rule below).
//
// Honest recovery state, derived from what the data actually
// shows, never from what the traveler hopes:
//   * replacement-confirmed: a replacement booking actually
//     exists. That is true only when the caller supplies a
//     confirmed replacement that carries a reference, or whose
//     title is backed by a booking item on the trip (a separate
//     booking record), or when the selected alternative is itself
//     a booking item on the trip carrying a booking reference: a
//     held booking, not an idea. A bare caller supplied title with
//     no reference and no booking record behind it confirms
//     nothing: it degrades to alternative-selected when an
//     alternative is selected, else action-still-required.
//   * alternative-selected: the traveler selected one of the Plan
//     B alternatives and it is not a confirmed replacement above.
//     A bench Idea selected is still only an alternative.
//   * action-still-required: neither of the above. Alternatives
//     merely existing on the Plan B never select themselves, and
//     an alternative is never described as a confirmed
//     replacement.
// The state label is rendered in the traveler's words on the
// sequence itself so the honesty is on the face of the output.
//
// Constraint labels on alternatives, each carried only where the
// data makes it true:
//   * availability-not-confirmed: the alternative is not a held
//     booking with a reference. A bench Idea is unbooked by
//     definition, and a booking record with no reference proves
//     no hold either. When the alternative's item is not supplied,
//     the Plan B alone proves no hold, so the label applies.
//   * requires-a-purchase: the alternative is a bench item (not
//     yet booked, so taking it means buying it). Held bookings
//     carry no such label. When no items are supplied, a non
//     transport booking's Plan B alternatives are bench picks by
//     construction (buildPlanB builds them from its bench pool),
//     so the label still applies; a transport booking's are not,
//     so it does not.
//   * requires-internet: the alternative's own title, its provider
//     name, or a labeled channel segment of its notes (Channel:,
//     Booking channel:, Book via:, Book through:, Via:, Website:,
//     Booking:) names an online channel (online, app, website,
//     web, internet) in words. Unlabelled notes prose is never
//     scanned: a passing mention, even a negating one, is not
//     channel data. Nothing else is read as requiring internet; a
//     guess would be a label the data does not support.
//
// Stay rehearsal: for a stay booking the no-reservation and
// stay-rehearsal sequences lead with the confirmation number and
// the provider (platform) phone, both from the booking's own data
// (the reference on BookingDetails, the phone the recovery view
// read from the booking's labeled notes), and they include the
// nearest alternative stay from the existing stay Plan B pool
// when one exists: the Plan B's first alternative, which
// buildPlanB already ordered nearest first for a stay (its own
// nights first, timed before untimed). The other entries on a
// stay keep their own first steps (see the entry list above).
// Rehearsal choice: the rehearsal is NOT the live no-reservation
// sequence plus an extra step. In the live failure the traveler
// is already at the desk, so no go step to the hotel is needed;
// in a rehearsal they are not there yet, so the rehearsal walks
// to the booked hotel's own address BEFORE going to the
// alternative. Returning to the alternative first and the hotel
// second would send them away from the place that can still fix
// it, so the hotel step precedes the alternative step.
//
// Phrase seam: the "I have a reservation" phrase text is
// deliberately NOT in this module. The panel translations have
// landed in the phrase packs, and the renderer resolves the
// phrase at the seam (see core/phrase-show.ts
// resolveReservationPhrase and the Plan B block in
// ui/expansion.ts). RESERVATION_PHRASE_SEAM names the slot where
// that phrase renders (after the show step of a no-reservation
// or stay rehearsal sequence). The sequence carries the seam
// name and no phrase text of any language.
//
// Privacy: this module is a local, pure derivation like Plan B and
// the recovery view. Nothing here enters a share or edition
// payload: those builders are field by field allowlists that never
// read Plan B, recovery, or this sequence, and the cancellation
// policy snippet stays barred from payloads exactly as before. It
// never enters this sequence's own output either: the money step
// states only the deadline portion of the recovery view's money
// line, stripped of the "Policy as written" snippet, which lives
// only in the Plan B money line inside the traveler's own
// expansion.
//
// Bookings never move here: assembly reads only. Purity: inputs
// are never mutated.

import type { Item } from './types';
import type { PlanB, PlanBAlternative } from './plan-b';
import type { RecoveryView } from './recovery';

export type RecoveryEntryPoint =
  | 'missed'
  | 'no-reservation'
  | 'cant-find'
  | 'lost'
  | 'stay-rehearsal';

export type RecoveryStepType = 'call' | 'go' | 'show' | 'fallback';

export interface RecoveryStep {
  /** 1 based position in the sequence. */
  n: number;
  type: RecoveryStepType;
  /** One plain instruction. */
  instruction: string;
  /** The Plan B alternative this step acts on, when it acts on one. */
  alternativeId?: string;
}

export type RecoveryState =
  | 'replacement-confirmed'
  | 'alternative-selected'
  | 'action-still-required';

export const RECOVERY_STATE_LABEL: Record<RecoveryState, string> = {
  'replacement-confirmed': 'Replacement confirmed',
  'alternative-selected': 'Alternative selected',
  'action-still-required': 'Action still required',
};

export type RecoveryConstraint =
  | 'requires-internet'
  | 'requires-a-purchase'
  | 'availability-not-confirmed';

export const RECOVERY_CONSTRAINT_LABEL: Record<RecoveryConstraint, string> = {
  'requires-internet': 'Requires internet',
  'requires-a-purchase': 'Requires a purchase',
  'availability-not-confirmed': 'Availability not confirmed',
};

export interface RecoveryAlternative extends PlanBAlternative {
  constraints: RecoveryConstraint[];
  constraintLabels: string[];
  /** True only for a held booking alternative: a booking item on
   *  the trip carrying a booking reference. */
  held: boolean;
}

export interface ConfirmedReplacement {
  title: string;
  reference?: string;
}

/**
 * The named seam for the "I have a reservation" phrase.
 * The phrase text itself is omitted on purpose: the core sequence
 * carries the seam name only. The translations have landed in the
 * phrase packs, and the renderer resolves the phrase at this seam
 * (core/phrase-show.ts resolveReservationPhrase); where no pack
 * or phrase resolves, the seam renders nothing.
 */
export const RESERVATION_PHRASE_SEAM = 'reservation-phrase' as const;

export interface RecoverySequence {
  bookingId: string;
  entry: RecoveryEntryPoint;
  state: RecoveryState;
  stateLabel: string;
  steps: RecoveryStep[];
  /** Every step as a numbered line, in order. */
  lines: string[];
  alternatives: RecoveryAlternative[];
  /** Stay bookings only: the nearest alternative stay from the
   *  stay Plan B pool (its first alternative), or null. */
  nearestAlternativeStay: RecoveryAlternative | null;
  /** The confirmed replacement the state rests on, when there is one. */
  confirmedReplacement: ConfirmedReplacement | null;
  /** The phrase seam for this sequence, or null where no phrase
   *  slot applies. Carries the seam name only, never phrase text. */
  reservationPhraseSeam: typeof RESERVATION_PHRASE_SEAM | null;
}

// --- Constraint derivation --------------------------------------------------

const ONLINE_WORDS = /\b(online|app|website|web|internet)\b/i;

// Labeled channel data only: the values of the notes segments that
// label a booking channel, read with the same segment discipline
// the phone sourcing uses (ui/expansion.ts phoneInText, kept in
// core/recovery.ts): notes split into lines and sentences, a label
// at a segment's start, its value after the colon. Unlabelled prose
// and labels that are not channel labels contribute nothing.
const CHANNEL_LABELS: readonly string[] = [
  'channel',
  'booking channel',
  'book via',
  'book through',
  'via',
  'website',
  'booking',
];

function labeledChannelText(notes: string): string {
  const segments = notes
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[.!?])\s+/));
  const values: string[] = [];
  for (const segment of segments) {
    const match = segment.match(/^\s*([^:]{1,40}):\s*(.+)$/);
    if (!match) continue;
    if (!CHANNEL_LABELS.includes(match[1].trim().toLowerCase())) continue;
    const value = match[2].trim().replace(/[.!?]+$/, '').trim();
    if (value) values.push(value);
  }
  return values.join(' ');
}

function constraintsFor(
  alt: PlanBAlternative,
  item: Item | undefined,
  benchPool: boolean,
): { constraints: RecoveryConstraint[]; held: boolean } {
  const constraints: RecoveryConstraint[] = [];
  const held =
    item !== undefined &&
    item.kind === 'booking' &&
    item.status === 'planned' &&
    item.booking !== null &&
    item.booking.reference.trim() !== '';
  if (!held) constraints.push('availability-not-confirmed');
  // A bench pick is not booked yet: taking it means buying it. A
  // held booking is already paid for or reserved on the record, so
  // it carries no purchase label. With no item record, a bench
  // pool alternative (a non transport booking's Plan B) is still a
  // bench pick by construction, so the label still applies.
  if ((item !== undefined && item.kind === 'bench') || (item === undefined && benchPool)) {
    constraints.push('requires-a-purchase');
  }
  const channelText = item
    ? [item.title, labeledChannelText(item.notes), item.booking?.provider ?? ''].join(' ')
    : alt.title;
  if (ONLINE_WORDS.test(channelText)) constraints.push('requires-internet');
  // Stable label order: internet, purchase, availability.
  const order: RecoveryConstraint[] = [
    'requires-internet',
    'requires-a-purchase',
    'availability-not-confirmed',
  ];
  constraints.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return { constraints, held };
}

function toRecoveryAlternative(
  alt: PlanBAlternative,
  itemsById: ReadonlyMap<string, Item>,
  benchPool: boolean,
): RecoveryAlternative {
  const { constraints, held } = constraintsFor(alt, itemsById.get(alt.itemId), benchPool);
  return {
    ...alt,
    constraints,
    constraintLabels: constraints.map((c) => RECOVERY_CONSTRAINT_LABEL[c]),
    held,
  };
}

// --- Step wording -----------------------------------------------------------

function providerName(booking: Item): string {
  return booking.booking?.provider.trim() ?? '';
}

function callInstruction(booking: Item, recovery: RecoveryView | null): string {
  const provider = providerName(booking);
  const contact = recovery?.contact ?? null;
  if (contact && provider) return 'Call ' + provider + ' on ' + contact + '.';
  if (contact) return 'Call ' + contact + '.';
  if (provider) return 'Call ' + provider + '.';
  return 'Call the provider for this booking.';
}

function showConfirmationInstruction(
  booking: Item,
  recovery: RecoveryView | null,
): string {
  const reference = recovery?.reference ?? (booking.booking?.reference.trim() || null);
  if (reference) {
    return 'Show confirmation ' + reference + ' for ' + booking.title + '.';
  }
  return 'Show the booking details for ' + booking.title + '.';
}

function goToBookingInstruction(booking: Item, recovery: RecoveryView | null): string {
  const address = recovery?.address ?? (booking.booking?.address.trim() || null);
  if (address) return 'Go to ' + address + '.';
  return 'Go to ' + booking.title + '.';
}

function fallbackInstruction(
  booking: Item,
  planB: PlanB,
  primary: RecoveryAlternative | null,
): string {
  if (primary) {
    const labels =
      primary.constraintLabels.length > 0
        ? ' (' + primary.constraintLabels.join(', ').toLowerCase() + ')'
        : '';
    return 'Take the fallback instead: ' + primary.title + ' (' + primary.when + ')' + labels + '.';
  }
  if (planB.noAlternativeLine) return planB.noAlternativeLine;
  const provider = providerName(booking);
  return provider
    ? 'Fall back to rebooking with ' + provider + '.'
    : 'Fall back to rebooking with the provider.';
}

// --- Assembly ---------------------------------------------------------------

export function buildRecoverySequence(input: {
  booking: Item;
  planB: PlanB;
  recovery: RecoveryView | null;
  entry: RecoveryEntryPoint;
  /** The trip's items, used only to read the alternatives' own
   *  records for constraint labels and held state. Optional: with
   *  no items, an alternative proves no hold and is labelled
   *  availability not confirmed. */
  items?: readonly Item[];
  /** The alternative the traveler selected, when they selected one. */
  selectedAlternativeId?: string | null;
  /** A replacement booking that actually exists outside the Plan B
   *  alternatives, supplied by the caller only when one was really
   *  booked. It confirms only when it carries a reference or is
   *  backed by a booking item on the trip; a bare title degrades
   *  to alternative-selected or action-still-required. */
  confirmedReplacement?: ConfirmedReplacement | null;
}): RecoverySequence | null {
  const { booking, planB, recovery, entry } = input;
  if (booking.kind !== 'booking' || !booking.booking) return null;
  if (planB.bookingId !== booking.id) return null;
  if (recovery !== null && recovery.bookingId !== booking.id) return null;

  const itemsById = new Map((input.items ?? []).map((i) => [i.id, i] as const));
  // A transport booking's Plan B pool is other transport, not the
  // bench pool; every other booking's pool is bench picks.
  const benchPool =
    booking.booking.subtype !== 'flight' && booking.booking.subtype !== 'transport';
  const alternatives = planB.alternatives.map((a) =>
    toRecoveryAlternative(a, itemsById, benchPool),
  );
  const isStay = booking.booking.subtype === 'hotel';
  const nearestAlternativeStay = isStay ? (alternatives[0] ?? null) : null;

  const selected =
    input.selectedAlternativeId != null
      ? (alternatives.find((a) => a.itemId === input.selectedAlternativeId) ?? null)
      : null;
  // The primary alternative the fallback step acts on: the selected
  // one when there is a selection, else the Plan B's first (for a
  // stay, the nearest alternative stay from its pool).
  const primary = selected ?? alternatives[0] ?? null;

  // Honest state: confirmed only on a real held replacement. A
  // caller supplied confirmation must carry a reference, or be
  // backed by a booking item on the trip (a different booking
  // record whose title matches); a bare title confirms nothing.
  let confirmedReplacement: ConfirmedReplacement | null = null;
  if (input.confirmedReplacement && input.confirmedReplacement.title.trim() !== '') {
    const title = input.confirmedReplacement.title.trim();
    const suppliedRef = input.confirmedReplacement.reference?.trim() ?? '';
    const backing = [...itemsById.values()].find(
      (i) =>
        i.id !== booking.id &&
        i.kind === 'booking' &&
        i.status === 'planned' &&
        i.booking !== null &&
        i.title.trim() === title,
    );
    if (suppliedRef !== '' || backing) {
      const reference = suppliedRef || (backing?.booking?.reference ?? '').trim();
      confirmedReplacement = {
        title,
        ...(reference ? { reference } : {}),
      };
    }
  }
  if (!confirmedReplacement && selected && selected.held) {
    const item = itemsById.get(selected.itemId);
    confirmedReplacement = {
      title: selected.title,
      ...((item?.booking?.reference ?? '').trim()
        ? { reference: (item?.booking?.reference ?? '').trim() }
        : {}),
    };
  }
  const state: RecoveryState = confirmedReplacement
    ? 'replacement-confirmed'
    : selected
      ? 'alternative-selected'
      : 'action-still-required';

  // Step builders, one per type, shared across entries; the entry
  // decides the order and the failure specific first step.
  const callStep = (): RecoveryStep => ({
    n: 0,
    type: 'call',
    instruction: callInstruction(booking, recovery),
  });
  const showConfirmationStep = (): RecoveryStep => ({
    n: 0,
    type: 'show',
    instruction: showConfirmationInstruction(booking, recovery),
  });
  const showAddressStep = (): RecoveryStep => {
    const address = recovery?.address ?? (booking.booking?.address.trim() || null);
    return {
      n: 0,
      type: 'show',
      instruction: address
        ? 'Show the address ' + address + ' and ask the way to ' + booking.title + '.'
        : 'Show the booking for ' + booking.title + ' and ask the way there.',
    };
  };
  const goToBookingStep = (): RecoveryStep => ({
    n: 0,
    type: 'go',
    instruction: goToBookingInstruction(booking, recovery),
  });
  const fallbackStep = (): RecoveryStep => ({
    n: 0,
    type: 'fallback',
    instruction: fallbackInstruction(booking, planB, primary),
    ...(primary ? { alternativeId: primary.itemId } : {}),
  });
  const goToAlternativeStep = (): RecoveryStep | null => {
    if (!primary) return null;
    const item = itemsById.get(primary.itemId);
    const address = item?.booking?.address.trim() ?? '';
    return {
      n: 0,
      type: 'go',
      instruction: address
        ? 'Go to ' + primary.title + ' at ' + address + '.'
        : 'Go to ' + primary.title + ' (' + primary.when + ').',
      alternativeId: primary.itemId,
    };
  };
  const confirmedStep = (): RecoveryStep | null => {
    if (!confirmedReplacement) return null;
    return {
      n: 0,
      type: 'show',
      instruction: confirmedReplacement.reference
        ? 'Show confirmation ' +
          confirmedReplacement.reference +
          ' for your replacement, ' +
          confirmedReplacement.title +
          '.'
        : 'Show the booking for your replacement, ' + confirmedReplacement.title + '.',
    };
  };
  // fix/recovery-confirmed-navigation: in the missed entry, when a
  // replacement is confirmed, the go step targets the replacement's
  // own record when it is backed by an item on the trip (its stored
  // address), and is omitted when the replacement's destination is
  // not in the data, never the unconfirmed primary alternative and
  // never the missed booking.
  const goToReplacementStep = (): RecoveryStep | null => {
    if (!confirmedReplacement) return null;
    const title = confirmedReplacement.title.trim();
    const backing = [...itemsById.values()].find(
      (i) =>
        i.id !== booking.id &&
        i.kind === 'booking' &&
        i.status === 'planned' &&
        i.booking !== null &&
        i.title.trim() === title,
    );
    if (!backing) return null;
    const address = backing.booking?.address.trim() ?? '';
    if (!address) return null;
    return {
      n: 0,
      type: 'go',
      instruction: 'Go to ' + backing.title + ' at ' + address + '.',
    };
  };
  const moneyStep = (): RecoveryStep | null => {
    if (!recovery?.moneyLine) return null;
    // Only the deadline portion may enter a sequence line: the
    // policy snippet after "Policy as written:" is stripped here,
    // and a money line that is snippet only states nothing.
    const deadlinePart = recovery.moneyLine
      .split(/\s*Policy as written:/)[0]
      .trim()
      .replace(/\.+$/, '');
    if (!deadlinePart || !/deadline/i.test(deadlinePart)) return null;
    const amount =
      typeof booking.costAmount === 'number' && Number.isFinite(booking.costAmount)
        ? ' Amount at stake: ' +
          booking.costAmount.toFixed(2) +
          (booking.costCurrency?.trim() ? ' ' + booking.costCurrency.trim().toUpperCase() : '') +
          '.'
        : '';
    return {
      n: 0,
      type: 'show',
      instruction: 'Check the money line: ' + deadlinePart + '.' + amount,
    };
  };
  const affectedStep = (): RecoveryStep | null => {
    if (!recovery || recovery.affected.length === 0) return null;
    const facts = recovery.affected.map((a) => a.fact).join('; ');
    return {
      n: 0,
      type: 'show',
      instruction: 'Allow for later that day: ' + facts + '.',
    };
  };
  const openCheckStep = (): RecoveryStep | null => {
    const open = planB.checks.find((c) => !c.done);
    if (!open) return null;
    return {
      n: 0,
      type: 'show',
      instruction: 'Check still open: ' + open.title + ', by ' + open.deadline + '.',
    };
  };

  const raw: RecoveryStep[] = [];
  const push = (step: RecoveryStep | null): void => {
    if (step) raw.push(step);
  };

  // Stay lead: only the no-reservation entry and the stay
  // rehearsal open with the confirmation number and the provider
  // (platform) phone, because that failure is met at the desk.
  // The other entries keep their own first steps for stays too
  // (missed: fallback, cant-find: go, lost: call), so the four
  // entries stay genuinely distinct for a stay.
  switch (entry) {
    case 'missed': {
      // The fallback is time critical: it goes first, ahead of the
      // call. A confirmed replacement replaces the fallback step:
      // there is nothing left to fall back to.
      if (confirmedReplacement) push(confirmedStep());
      else push(fallbackStep());
      push(callStep());
      push(showConfirmationStep());
      // fix/recovery-confirmed-navigation: when a replacement is
      // confirmed, the go step targets the replacement's own record
      // (its stored address) when it is backed by an item on the
      // trip, and is omitted when the replacement's destination is
      // not in the data. Never the unconfirmed primary alternative
      // and never the missed booking.
      if (confirmedReplacement) push(goToReplacementStep());
      else push(goToAlternativeStep() ?? goToBookingStep());
      push(moneyStep());
      push(affectedStep());
      break;
    }
    case 'no-reservation': {
      push(showConfirmationStep());
      push(callStep());
      if (confirmedReplacement) push(confirmedStep());
      else {
        push(fallbackStep());
        push(goToAlternativeStep());
      }
      push(moneyStep());
      push(openCheckStep());
      break;
    }
    case 'stay-rehearsal': {
      // Rehearsal choice (documented in the header): not the live
      // sequence rehearsed verbatim. The traveler is not at the
      // desk yet, so after the confirmation and the call they walk
      // to the booked hotel's own address first, and only then to
      // the alternative.
      push(showConfirmationStep());
      push(callStep());
      push(goToBookingStep());
      if (confirmedReplacement) push(confirmedStep());
      else {
        push(fallbackStep());
        push(goToAlternativeStep());
      }
      push(moneyStep());
      break;
    }
    case 'cant-find': {
      push(goToBookingStep());
      push({
        n: 0,
        type: 'show',
        instruction:
          'Show the booking for ' +
          booking.title +
          ' and ask where the entrance is.',
      });
      push(callStep());
      if (confirmedReplacement) push(confirmedStep());
      else push(fallbackStep());
      break;
    }
    case 'lost': {
      push(callStep());
      push(showAddressStep());
      push(goToBookingStep());
      if (confirmedReplacement) push(confirmedStep());
      else push(fallbackStep());
      push(moneyStep());
      break;
    }
  }

  // Dedupe identical instructions (the stay lead and an entry's own
  // opening can coincide), keeping the first occurrence, then
  // number the steps in order.
  const seen = new Set<string>();
  const steps: RecoveryStep[] = [];
  for (const step of raw) {
    if (seen.has(step.instruction)) continue;
    seen.add(step.instruction);
    steps.push({ ...step, n: steps.length + 1 });
  }

  const phraseSeamApplies =
    entry === 'no-reservation' || entry === 'stay-rehearsal' || (isStay && entry === 'cant-find');

  return {
    bookingId: booking.id,
    entry,
    state,
    stateLabel: RECOVERY_STATE_LABEL[state],
    steps,
    lines: steps.map((s) => s.n + '. ' + s.instruction),
    alternatives,
    nearestAlternativeStay,
    confirmedReplacement,
    reservationPhraseSeam: phraseSeamApplies ? RESERVATION_PHRASE_SEAM : null,
  };
}
