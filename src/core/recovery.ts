// Recovery view: the assembled "if this falls through" view for one
// booking (ideal form round 1, proposal 4). Plan B on its own is a
// text block; this module assembles what a traveler standing in a
// station actually needs, in the order they need it, entirely from
// records the trip already carries:
//
//   * first action: the single most immediate step, taken verbatim
//     from the Plan B the existing builder produced (its first
//     alternative's line, or its honest no alternative instruction
//     line). Never newly invented advice: when the Plan B carries
//     neither, the first action is null and the view omits it.
//   * resources ready to use: the provider contact (the labeled
//     contact line the type expansions already read), the booking
//     reference, and the stored address, each present only when
//     the data carries it. Resource strings are presented as the
//     Plan B presents them: surrounding whitespace trimmed, as
//     plan-b.ts itself trims them, not byte exact from storage.
//   * money: the Plan B money line (present only when the booking
//     carries a cancellation deadline or policy) plus the generated
//     cancellation Check linked to this booking, so the deadline
//     also appears as a date the traveler can act on. Never a
//     refund eligibility verdict; the data supports none.
//   * affected downstream: the same day items whose derived
//     times or feasibility change if this booking is removed or
//     slips, stated as plain facts (name and start), never as a
//     predicted new plan.
//   * the disruption kinds that apply to this booking, matching
//     what the existing disruption flow offers today. The actions
//     themselves stay in that flow (preview, confirm, exact undo);
//     this view only names them and changes nothing.
//
// Affected items, and where they come from: the disruption engine
// (core/disruption.ts) is asked first. A disruption plan already
// computed for this booking (the preview flow's plan, passed in),
// or the cancellation plan computed here, supplies affected items
// from its shifts, squeezes, and drops when it names any; a
// supplied plan counts only when its own target identity names
// this booking, and the items it names are filtered to those
// starting at or after the booking's start. Today the engine's
// cancellation plan is deliberately an identity reflow plus the
// removal itself ("a cancellation moves nothing later; it only
// removes the item"), so it supplies none, and the computation
// falls back to derive's day model: timed items whose span
// overlaps the freed span (wherever on the day they start), later
// timed items carrying their own leave by buffer whose leave by
// (derive's leaveByMin) falls before the booking's end, and the
// next fixed item after the booking, whose preceding gap the
// booking bounds. The source is recorded on the view so a reader
// can tell which engine answered.
//
// Branch visibility follows the app's rule, applied by the
// caller: the day items passed in are the branch visible day
// (the caller's visibleUnderBranch), so anchors on an unchosen
// branch option are already hidden. Unchosen bookings remain,
// here as everywhere in the app, because bookings are
// commitments a branch choice never hides.
//
// Bookings never move here: assembly reads only, and disruption
// still applies solely through its existing preview and confirm
// path. Purity: inputs are never mutated.

import type { Check, Day, Item } from './types';
import type { PlanB } from './plan-b';
import { planDisruption, type DisruptionKind, type DisruptionPlan } from './disruption';
import { leaveByMin, timedItems } from './derive';
import { dateLabel, minutesToLabel } from './time';

export type { DisruptionKind };

export interface RecoveryAffectedItem {
  itemId: string;
  title: string;
  startMin: number | null;
  /** The plain fact as rendered: the item's name and its start. */
  fact: string;
}

export interface RecoveryCancellationCheck {
  checkId: string;
  title: string;
  /** The check's deadline as stored: a whole calendar day. */
  deadline: string; // ISO date
  /** The deadline as a date the traveler can act on. */
  deadlineLabel: string;
  done: boolean;
}

export interface RecoveryView {
  bookingId: string;
  /** The Plan B's first actionable line, verbatim, or null. */
  firstAction: string | null;
  /** Provider contact as presented (surrounding whitespace
   *  trimmed, as plan-b.ts presents its strings), or null. */
  contact: string | null;
  /** Booking reference as presented (whitespace trimmed), or null. */
  reference: string | null;
  /** Stored address as presented (whitespace trimmed), or null. */
  address: string | null;
  /** The Plan B money line, or null when the booking carries no
   *  cancellation deadline or policy. */
  moneyLine: string | null;
  /** The generated cancellation Check linked to this booking. */
  cancellationCheck: RecoveryCancellationCheck | null;
  affected: RecoveryAffectedItem[];
  /** Which computation produced `affected`. */
  affectedSource: 'disruption' | 'derive';
  /** Disruption kinds the existing flow offers for this booking. */
  disruptionKinds: DisruptionKind[];
}

// --- Labeled contact lines --------------------------------------------------
// Read exactly the way the type expansions read them
// (ui/expansion.ts phoneInText): a phone number counts only inside
// a labeled notes segment (Driver:, Contact:, Phone:, Tel:), read
// through the same segment splitting, with the same conservative
// shape (at least seven digits in one run of digits and phone
// punctuation) and the same rejection of an ISO date shape. Core
// cannot import the UI module, so the reader is kept here in the
// same words, as core/now-mode.ts already does for its labels.

function labeledNoteValue(notes: string, labels: readonly string[]): string | null {
  const wanted = labels.map((l) => l.trim().toLowerCase());
  const segments = notes
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[.!?])\s+/));
  for (const segment of segments) {
    const match = segment.match(/^\s*([^:]{1,40}):\s*(.+)$/);
    if (!match) continue;
    if (!wanted.includes(match[1].trim().toLowerCase())) continue;
    const value = match[2].trim().replace(/[.!?]+$/, '').trim();
    if (value) return value;
  }
  return null;
}

function contactInNotes(notes: string): string | null {
  const labeled = labeledNoteValue(notes, ['Driver', 'Contact', 'Phone', 'Tel']);
  if (labeled === null) return null;
  // A segment of the labeled value that names itself a reference
  // is never the phone (now-mode finding 4, same discipline there):
  // "Contact: reference 12345678 only" carries a reference, not a
  // number to call. Clean segments are preferred in order.
  for (const segment of labeled.split(/[,;]+/)) {
    if (/\b(?:reference|ref|confirmation|conf|pnr|record\s+locator|booking\s+(?:code|no|number|ref))\b/i.test(segment)) continue;
    const matches = segment.match(/\+?\d[\d\s().-]{5,}\d/g) ?? [];
    for (const raw of matches) {
      const candidate = raw.trim();
      if (/^\d{4}-\d{2}-\d{2}/.test(candidate)) continue;
      const digits = candidate.replace(/\D/g, '');
      if (digits.length < 7) continue;
      return candidate;
    }
  }
  return null;
}

// --- Assembly pieces --------------------------------------------------------

function firstActionOf(planB: PlanB): string | null {
  // The first action is an element of planB.lines, located from the
  // lines themselves, never a string rebuilt from the alternatives:
  // the alternative line when alternatives exist, else the no
  // alternative instruction line when it is among the lines. When
  // the lines carry no such line, there is no first action.
  if (planB.alternatives.length > 0) {
    return planB.lines.find((l) => l.startsWith('Instead: ')) ?? null;
  }
  if (planB.noAlternativeLine) {
    return planB.lines.includes(planB.noAlternativeLine) ? planB.noAlternativeLine : null;
  }
  return null;
}

function cancellationCheckOf(booking: Item, checks: readonly Check[]): RecoveryCancellationCheck | null {
  // The generated check the cancel deadline leg raises at parse
  // time (src/parse/apply.ts): generated, titled "Cancellation
  // deadline: ...", and linked to the booking by itemId and
  // sourceRef alike. Readiness generated checks share the generated
  // flag, so the title is part of the identity, exactly as the
  // dedupe there reads it.
  const identity = (c: Check): boolean =>
    c.generated === true &&
    c.title.startsWith('Cancellation deadline:') &&
    (c.itemId === booking.id || c.sourceRef === booking.id);
  // When the booking carries a cancellation deadline, the check
  // whose deadline date equals it wins over a merely identity
  // matching check at another deadline; the identity match is the
  // fallback when no deadline matching check exists.
  const deadlineISO = booking.booking?.cancellationDeadlineISO?.trim() ?? '';
  const deadlineDate = /^\d{4}-\d{2}-\d{2}/.test(deadlineISO) ? deadlineISO.slice(0, 10) : '';
  const check =
    (deadlineDate ? checks.find((c) => identity(c) && c.deadline === deadlineDate) : undefined) ??
    checks.find(identity);
  if (!check) return null;
  return {
    checkId: check.id,
    title: check.title,
    deadline: check.deadline,
    deadlineLabel: dateLabel(check.deadline),
    done: check.done,
  };
}

function factFor(itemId: string, title: string, startMin: number | null): RecoveryAffectedItem {
  return {
    itemId,
    title,
    startMin,
    fact: startMin !== null ? title + ' at ' + minutesToLabel(startMin) : title,
  };
}

// The affected items a computed disruption plan names: its shifts,
// its squeezes, and its drops other than the disrupted booking
// itself, each stated with the start the plan itself records (a
// shift's recorded from start, a squeeze's pinned start, a drop's
// start read off the day's items). Only items starting at or after
// the booking's own start are named: a plan from the real engine
// never names upstream items for this booking, and the filter
// keeps the view's "Later that day" statement true regardless of
// caller.
function affectedFromPlan(
  plan: DisruptionPlan,
  booking: Item,
  dayItemsById: ReadonlyMap<string, Item>,
): RecoveryAffectedItem[] {
  const seen = new Set<string>([booking.id]);
  const out: RecoveryAffectedItem[] = [];
  const push = (itemId: string, title: string, startMin: number | null): void => {
    if (seen.has(itemId)) return;
    if (booking.startMin !== null && (startMin === null || startMin < booking.startMin)) return;
    seen.add(itemId);
    out.push(factFor(itemId, title, startMin));
  };
  for (const s of plan.result.shifts) push(s.itemId, s.title, s.fromStartMin);
  for (const s of plan.result.squeezes) push(s.itemId, s.title, s.startMin);
  for (const d of plan.result.drops) {
    push(d.itemId, d.title, dayItemsById.get(d.itemId)?.startMin ?? null);
  }
  out.sort(
    (a, b) =>
      (a.startMin ?? Number.POSITIVE_INFINITY) - (b.startMin ?? Number.POSITIVE_INFINITY) ||
      (a.title < b.title ? -1 : a.title > b.title ? 1 : 0),
  );
  return out;
}

// A supplied plan counts only when it is a plan for this booking:
// the plan's own target identity (DisruptionPlan.targetItemId, set
// by planDisruption for every plan it computes) equals the
// booking's id. What the plan's shifts, drops, or events happen to
// mention is not identity: a genuine delay plan for a booking may
// name the booking nowhere (bookings never move), and a plan for
// another booking may mention this one in passing.
function planConcernsBooking(plan: DisruptionPlan, booking: Item): boolean {
  return plan.targetItemId === booking.id;
}

// The derive fallback: items on the booking's own day, from
// derive's timed day model (timedItems: timed, not bench, not
// dropped, in time order), whose derived times or feasibility
// change if this booking is removed or slips:
//   * an item whose span overlaps the span the booking frees,
//     wherever on the day it starts: a long item that starts
//     before the booking and runs through its whole span is
//     affected exactly as one that starts inside it;
//   * a later item whose leave by falls before the booking's end:
//     the traveler must leave for it while this booking still
//     holds them, so the booking feeds that leave by. The rule
//     fires only when the item carries its own leaveByBufferMin,
//     a dependency the data itself states; an item with no buffer
//     of its own is never named by this rule;
//   * the next booking after this one: the gap before a fixed item
//     is bounded by this booking's end, so the booking feeds it.
// Bench items never set a day's shape and are never listed. The
// list is in start order, as the model itself is.
function affectedFromDerive(booking: Item, dayItems: readonly Item[]): RecoveryAffectedItem[] {
  if (booking.startMin === null) return [];
  const model = timedItems(dayItems.slice());
  const idx = model.findIndex((i) => i.id === booking.id);
  if (idx < 0) return [];
  const spanStart = booking.startMin;
  // A point booking occupies its start minute, as reflow counts it.
  const spanEnd = Math.max(booking.endMin ?? booking.startMin, booking.startMin + 1);
  const out: RecoveryAffectedItem[] = [];
  let nextFixedSeen = false;
  for (let n = 0; n < model.length; n++) {
    if (n === idx) continue;
    const item = model[n];
    const start = item.startMin as number;
    const end = Math.max(item.endMin ?? start, start + 1);
    const overlaps = start < spanEnd && end > spanStart;
    // The leave by and next fixed rules look downstream only; the
    // overlap rule considers every timed item on the day.
    let leaveByFed = false;
    let isNextFixed = false;
    if (n > idx) {
      const buffer = item.leaveByBufferMin;
      if (buffer !== null && buffer !== undefined) {
        const leaveBy = leaveByMin(item, buffer);
        leaveByFed = leaveBy !== null && leaveBy < spanEnd;
      }
      isNextFixed = item.kind === 'booking' && !nextFixedSeen;
      if (item.kind === 'booking') nextFixedSeen = true;
    }
    if (overlaps || leaveByFed || isNextFixed) {
      out.push(factFor(item.id, item.title, start));
    }
  }
  return out;
}

export function assembleRecovery(input: {
  booking: Item;
  day: Day;
  /** The day's items, the booking included or not. */
  dayItems: readonly Item[];
  checks: readonly Check[];
  planB: PlanB;
  /** A disruption plan already computed for this booking (the
   *  preview flow's), when one exists. */
  disruptionPlan?: DisruptionPlan | null;
}): RecoveryView | null {
  const { booking, day, checks, planB } = input;
  if (booking.kind !== 'booking' || !booking.booking) return null;
  if (planB.bookingId !== booking.id) return null;
  const details = booking.booking;

  const dayItems: Item[] = [
    booking,
    ...input.dayItems.filter((i) => i.id !== booking.id && i.dayId === day.id),
  ];
  const dayItemsById = new Map(dayItems.map((i) => [i.id, i] as const));

  // Affected downstream: the disruption engine first, derive's day
  // model when the engine names nothing (see the header).
  let affected: RecoveryAffectedItem[] = [];
  let affectedSource: RecoveryView['affectedSource'] = 'derive';
  const supplied = input.disruptionPlan ?? null;
  if (supplied && planConcernsBooking(supplied, booking)) {
    affected = affectedFromPlan(supplied, booking, dayItemsById);
  }
  if (affected.length === 0 && booking.dayId === day.id) {
    // The engine's own word on a cancellation of this booking. Its
    // atISO only stamps the removal event, which this view never
    // reads, so the booking's own creation stamp keeps the call
    // deterministic.
    const cancelPlan = planDisruption(day, dayItems, { kind: 'cancel', itemId: booking.id }, {
      atISO: booking.createdAtISO,
    });
    affected = affectedFromPlan(cancelPlan, booking, dayItemsById);
  }
  if (affected.length > 0) {
    affectedSource = 'disruption';
  } else {
    affected = affectedFromDerive(booking, dayItems);
  }

  const reference = (details.reference ?? '').trim();
  const address = (details.address ?? '').trim();

  return {
    bookingId: booking.id,
    firstAction: firstActionOf(planB),
    contact: contactInNotes(booking.notes),
    reference: reference === '' ? null : reference,
    address: address === '' ? null : address,
    moneyLine: planB.moneyLine,
    cancellationCheck: cancellationCheckOf(booking, checks),
    affected,
    affectedSource,
    // The disruption flow (ui/app.ts renderDisruption, over
    // services/apply-disruption.ts) offers delay, cancel, and
    // missed for a planned booking, and nothing for any other
    // status. The view names exactly that set.
    disruptionKinds: booking.status === 'planned' ? ['delay', 'cancel', 'missed'] : [],
  };
}
