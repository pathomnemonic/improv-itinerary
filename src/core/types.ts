// Core data model for Improv Itinerary.
// Four item kinds: anchor, bench, booking, and decision branch membership.
// A decision branch is a Branch record on a day; items join one of its options
// through branchId and branchOptionId. Day start and end times are never
// stored on the day. They are derived from items (see core/derive.ts).

export type ItemKind = 'anchor' | 'bench' | 'booking';
export type BookingSubtype = 'flight' | 'hotel' | 'tour' | 'transport' | 'other';
/** What a booking is, beyond its coarse subtype. Flights and stays are told apart by subtype. */
export type BookingKind = 'train' | 'bus' | 'ferry' | 'cruise' | 'car' | 'taxi' | 'transfer' | 'event' | 'restaurant' | 'activity';
// A loose time of day preference for a bench pick: the part of the day
// the traveler means to do it in, never an appointment. The windows
// themselves live in core/builder.ts (DAYPART_WINDOWS), the same ones
// the builder clusters picks by.
export type Daypart = 'morning' | 'afternoon' | 'evening';
export type ItemStatus = 'planned' | 'done' | 'dropped';

// How fixed an item's time is, and how much it matters. Two deliberate
// model fields (Dec 6 2026), read by "Adjust my day" (core/adjust-day.ts)
// to decide what slides, what stays and what is skipped first. Both are
// optional: absent means the default for the item's kind, so every record
// written before these existed behaves as it always did.
//   timeFlex  'fixed'   the time is set by someone else (a booking, a ticket);
//                       never moves
//             'movable' the time is the plan's own; it can slide later
//             'loose'   no real time; fits wherever there is room
//   importance 'must'   the day fails without it; never skipped for you
//              'want'   wanted, skipped only after the nice to haves
//              'nice'   if there is time; skipped first
export type TimeFlex = 'fixed' | 'movable' | 'loose';
export type Importance = 'must' | 'want' | 'nice';
/** What a stop is, for colour: set when the traveler's AI labels it, else read from the item (core/item-category.ts). A deliberate additive model change, Dec 20 2026. */
export type ItemCategory = 'transit' | 'food' | 'sight' | 'activity' | 'stay' | 'shopping' | 'rest' | 'other';
export type Visibility = 'private' | 'shared';
export type BranchScope = 'day' | 'evening' | 'block';
export type ItemEventType =
  | 'created'
  | 'moved'
  | 'promoted'
  | 'demoted'
  | 'dropped'
  | 'done'
  | 'restored'
  | 'missed';

export interface Trip {
  id: string;
  title: string;
  startDate: string; // ISO date, yyyy mm dd
  endDate: string; // ISO date
  destinations: string[];
  createdBy: string;
  createdAtISO: string;
  // Bundled fixture or sample trip (src/data/fixture-*.ts): authored
  // demo content carrying a fixed literal id, identical on every
  // install. Set only by the fixture builders. The sync store never
  // carries fixture trips or their records (see
  // services/fixture-trips.ts): the deterministic remote id of a fixed
  // literal id is the same for every account, so the first account to
  // sync one would own that remote id for everyone.
  fixture?: boolean;
}

export interface Day {
  id: string;
  tripId: string;
  date: string; // ISO date
  title: string;
  note: string;
  // Protected do nothing spans: free time the traveler has marked as
  // deliberately empty. Suggestions and reflows must never fill them.
  protectedGaps?: { startMin: number; endMin: number; label?: string }[];
  // The traveler's cut order for this day: item ids in the order they
  // are given up when a reflow must drop something, first entry dropped
  // first (see core/cut-order.ts). Only bench items are droppable, so
  // ids naming anything else are ignored when the order is applied.
  // Absent or empty means the plain bench order, the pre cut order
  // behavior. Stored on the day record itself, so it rides the normal
  // day sync (the day payload is carried verbatim) with no new
  // collection and no migration.
  cutOrder?: string[];
}

// Structured bench conditions. Free text lives in note; the structured fields
// are what a future weather provider reads.
export interface BenchConditions {
  weather?: 'rain' | 'dry' | 'any';
  energy?: 'low' | 'high' | 'any';
  dayOfWeek?: string;
  note?: string;
}

export interface BookingCutoff {
  label: string;
  atISO: string; // ISO datetime or ISO date
}

// Last 200 metres arrival details: how the traveler actually gets in
// once they reach the booking, as distinct from the postal address on
// BookingDetails. Every field is optional and is set only when a
// source states it: a labeled segment of the confirmation text (tier
// 1 extraction, see parse/tier1.ts) or the traveler's own entry.
// These are never inferred: no entrance is guessed from the address,
// no check in window from a cutoff, no instruction written on the
// traveler's behalf. Deliberately NOT part of any share or edition
// allowlist: like the address itself, these fields can carry where
// the traveler will be and when, so the sanitizer and the edition
// builders (which build their booking records field by field) never
// read them (see core/share.ts and core/editions.ts).
export interface ArrivalDetails {
  // The way in, distinct from the postal address: a side gate, a
  // courtyard door, a named entrance, as stated.
  entrance?: string;
  // The building's name as printed locally, in the local script when
  // the source gives one, so the traveler can match it on the street.
  // Traveler entry only: confirmations do not label this, so tier 1
  // never sets it.
  buildingName?: string;
  // Where reception is, when the source says: a floor, a desk, a
  // separate building.
  reception?: string;
  // The check in window as written ("3:00 PM - 11:00 PM"), not a
  // derived time: the traveler reads the confirmation's own words.
  checkInWindow?: string;
  // What to do on a late arrival, in the source's own words.
  lateArrival?: string;
  // Where to meet, when the booking is met rather than entered: a
  // driver, a host, a transfer desk.
  meetingPoint?: string;
}

export interface BookingDetails {
  subtype: BookingSubtype;
  provider: string;
  reference: string;
  address: string;
  cutoffs: BookingCutoff[];
  // Flight fields. departureUtc is the departure instant in UTC, kept from
  // day one so flight status and check in alerts can land later as additions.
  carrier?: string;
  carrierName?: string;
  flightNumber?: string;
  fromCode?: string;
  toCode?: string;
  fromCity?: string;
  toCity?: string;
  terminal?: string;
  // The departure gate, its own field: disruption messages report gate
  // changes, and writing them into terminal corrupted the terminal for
  // every surface that renders it. Records stored before this field
  // existed simply have no gate (reads as empty).
  gate?: string;
  departureUtc?: string; // ISO datetime in UTC
  arrivalUtc?: string; // ISO datetime in UTC
  // Ground transport and tour fields (trains, ferries, coaches,
  // transfers, hires, guided activities), set by tier 1 for the
  // transport and tour subtypes. Deliberately NOT part of any share
  // or edition allowlist, like the flight fields above: the edition
  // builders construct their booking records field by field and
  // never read these.
  serviceNumber?: string; // NF061, N804, CD310
  fromName?: string; // station, port, city, or pickup place as printed
  toName?: string;
  venue?: string; // tour and event meeting place as printed
  coach?: string;
  seat?: string;
  section?: string;
  row?: string;
  // Structured detail for every booking type (Dec 21, 2026, one deliberate
  // additive model change, table driven by core/booking-fields.ts).
  // bookingKind says which kind of thing this is beyond the coarse subtype
  // (a train, a ferry, a rental car, an event, a table); the fields below
  // appear only for the kinds that use them. Like the ground transport
  // fields above they are the traveler's own booking data and are NOT part
  // of any share or edition allowlist.
  bookingKind?: BookingKind;
  vessel?: string; // the ship or ferry as printed
  cabin?: string;
  deck?: string;
  platform?: string; // platform, bay or stop
  vehicle?: string; // the car or vehicle class booked
  fareClass?: string; // "2nd class", "Economy"
  entrance?: string; // gate or door for an event
  ticketType?: string; // "General admission", "Adult"
  partySize?: number; // seats, tickets, passengers or guests
  language?: string; // the language a tour is given in
  // Stay fields.
  checkInDate?: string; // ISO date
  checkOutDate?: string; // ISO date
  nights?: number;
  roomType?: string;
  // Amount still to pay at the property, in balanceDueCurrency. Distinct
  // from the item's costAmount, which is the stay's total cost: a booking
  // can be partly paid in advance with the rest owed on arrival. Set only
  // when a confirmation prints the amount (tier 1 extraction); absent
  // when the confirmation does not say, never estimated or derived from
  // the total.
  balanceDueAmount?: number;
  balanceDueCurrency?: string;
  // Cancellation deadline extracted at parse time from the
  // confirmation's own policy wording (tier 1, see
  // extractCancellationDeadline): an ISO date, or an ISO datetime when
  // the text prints a time. cancellationPolicy is the short policy
  // snippet the deadline was read from, as written. Both are set only
  // when the confirmation states a deadline; a relative wording
  // ("within 48 hours of booking") sets neither, and neither field
  // ever carries a refund eligibility verdict. Deliberately NOT part
  // of any share or edition allowlist: this is the traveler's own
  // booking data (see core/share.ts and core/editions.ts, which build
  // their booking records field by field and never read these). The
  // policy snippet and these field names appear in no payload, print
  // included. The generated check derived from the deadline is a
  // separate Check record, not one of these fields: its title and
  // deadline date appear only in print essentials, the traveler's
  // own complete paper backup, which by design already carries
  // booking references, costs, and open checks.
  cancellationDeadlineISO?: string;
  cancellationPolicy?: string;
  // Last 200 metres arrival details (see ArrivalDetails above). Set
  // only when a confirmation states them (tier 1) or the traveler
  // enters them; absent when neither does, never inferred.
  arrival?: ArrivalDetails;
  // The airline's ticket number (flights), as printed. Private: bookings
  // never reach a share or an edition, and this field is no exception.
  ticketNumber?: string;
  // How it was paid, as a label the traveler would recognize ("Wise
  // debit", "Amex ending 1234"). Never a full card number.
  paidWith?: string;
}

export interface IdeaSuggestion {
  date: string; // ISO date the idea is recommended for
  rank: number; // 1 is the best fit for that day
  startMin?: number | null; // a suggested start, minutes after midnight
}

export interface Item {
  id: string;
  tripId: string;
  dayId: string;
  kind: ItemKind;
  title: string;
  notes: string;
  // Back reference: this item is time reserved for the check with this id (Check.reservedItemId).
  forCheckId?: string;
  /** IDs of the items this bench idea substitutes for. */
  substituteForIds?: string[];
  // The gloss: a one or two line, model written and human editable
  // line saying what this thing is, for someone who may not remember
  // booking it (UI-SPEC.md, "Expansion: tap any block"). Optional:
  // absent means the expansion falls back to the first sentence of
  // the notes, exactly the pre gloss behavior. Seeded from the
  // builder catalog candidate's gloss when an item is built from a
  // candidate (core/builder.ts, core/startup.ts); after that it is
  // the item's own field and round trips through the store verbatim
  // like every other item field.
  gloss?: string;
  // Minutes after local midnight on the day. endMin may pass 1440 for items
  // that run past midnight (an interview ending at 1:30 AM is 1530).
  startMin: number | null;
  endMin: number | null;
  // Bench items usually carry a duration instead of fixed clock times.
  durationMin: number | null;
  // Bench only: the loose part of day the traveler picked for this
  // Idea (see core/daypart.ts). A preference, never a fabricated clock
  // time: the item keeps startMin null and the journey seats it inside
  // its window's free time as a flexible band. Absent or null means
  // Anytime, exactly the pre daypart behavior.
  daypart?: Daypart | null;
  // Bench only: the days this Idea is recommended for, each with its
  // rank among that day's ideas (1 is the best fit) and, optionally, a
  // suggested start. An Idea can be suggested for several days and stays
  // on each until the traveler schedules it on one (a deliberate model
  // change, Dec 6 2026; see core/idea-suggest.ts). Written by the AI's
  // import or by the traveler; never a fabricated clock time.
  suggest?: IdeaSuggestion[];
  // Where the place is, when a source stated it (the AI's import writes it
  // for every place it is sure of, or the traveler pins it). Drives the map,
  // closest to me and travel time; never guessed from the title. A
  // deliberate model change, Dec 6 2026 (core/item-coords.ts).
  coords?: { lat: number; lng: number };
  // How fixed the time is and how much the item matters (see TimeFlex and
  // Importance above). Absent means the default for the kind.
  timeFlex?: TimeFlex;
  importance?: Importance;
  category?: ItemCategory;
  // Minutes before startMin the traveler should leave. Null uses the app
  // default in the today view.
  leaveByBufferMin: number | null;
  conditions: BenchConditions | null; // bench only
  booking: BookingDetails | null; // booking only
  branchId: string | null;
  branchOptionId: string | null;
  status: ItemStatus;
  sortOrder: number;
  costAmount: number | null;
  // The top of a price range when the cost is a range (a transfer that
  // costs 8 to 12, a day's food). costAmount is then the low end. Absent
  // or null for an exact price.
  costMaxAmount?: number | null;
  costCurrency: string | null;
  createdBy: string;
  visibility: Visibility;
  createdAtISO: string;
}

export interface BranchOption {
  id: string;
  label: string;
}

export interface Branch {
  id: string;
  tripId: string;
  dayId: string;
  label: string;
  scope: BranchScope;
  options: BranchOption[];
  selectedOptionId: string | null;
  createdBy: string;
  // Set only on a fork the traveler made from their own bench picks
  // (core/daypart.ts buildForkFromPicks). Plan offers those forks an
  // undo back into ordinary picks; authored branches carry no origin
  // and no undo.
  origin?: 'picks';
}

/**
 * How a check was closed or whether it is still open (a deliberate model
 * change, Dec 7, 2026). `done` stays the completion truth, so every record
 * written before this field reads exactly as before. A status other than
 * 'open' or 'done' means the check was closed WITHOUT being done: it no
 * longer counts or shows as open. See core/checks.ts checkIsOpen.
 */
export type CheckStatus = 'open' | 'done' | 'skipped' | 'cancelled' | 'not-applicable';

export interface CheckDeadlineAnchor {
  to: 'trip-start' | 'trip-end';
  /** Days from the anchor; negative is before it. */
  offsetDays: number;
}

export interface Check {
  id: string;
  tripId: string;
  dayId: string | null;
  itemId: string | null;
  title: string;
  // The how-to behind the title (what to weigh, which site, what to keep).
  notes?: string;
  deadline: string; // ISO date
  // Optional anchor: the deadline is this many days from the trip's first or last day,
  // so it moves when the trip's dates move. deadline stays the stored truth that every
  // reader uses; core/checks.ts rebases it. Absent means a fixed date.
  deadlineAnchor?: CheckDeadlineAnchor;
  // Repeats: this check recurs every N days from its deadline until a date (the trip's
  // last day when absent). Occurrences are real checks (recurrenceOf names this one), made by
  // core/checks.ts recurrenceOccurrences, so each can be done or closed on its own.
  recurrence?: { everyDays: number; until?: string };
  recurrenceOf?: string;
  // Lossless two way conversion with a plan item: when a plan item becomes this check, the
  // item's own fields ride here so putting it back on the plan restores them (core/transition-items.ts).
  itemSnapshot?: Omit<Item, 'tripId' | 'dayId'>;
  // Time reserved to do this check: the plan item that holds it. The item points back with forCheckId.
  reservedItemId?: string;
  // Optional time of day for the deadline, minutes after midnight in the trip's zone.
  deadlineTimeMin?: number;
  done: boolean;
  // Closed without being done (skipped, cancelled, not applicable). Absent
  // reads as open when done is false, done when done is true.
  status?: CheckStatus;
  // Who this check is for, and who finished it and when (shared trips).
  // Plain strings like createdBy; absent means not assigned or unrecorded.
  assignee?: string;
  completedBy?: string;
  completedAtISO?: string;
  createdBy: string;
  createdAtISO: string;
  // Set by the readiness generator: this check was derived from the
  // itinerary itself. sourceRef names what caused it (an entry rule id or
  // an item id); country scopes the country readiness count. Generated
  // checks that are done or dismissed are never resurrected.
  generated?: boolean;
  sourceRef?: string;
  country?: string;
}

export interface ShareLink {
  id: string;
  tripId: string;
  token: string;
  createdAtISO: string;
  revoked: boolean;
  createdBy: string;
}

// Group trips. A Companion is a local record naming one person travelling
// on the trip. Companions carry no account: joining by link already exists
// through share links and stays view only, so companions exist so the
// group can vote and split costs on this device. When account sync grows
// real membership, companions map onto the server trip_members table (see
// supabase/schema.sql); until then this collection is the seam.
export interface Companion {
  id: string;
  tripId: string;
  name: string;
  createdBy: string;
}

// Emergency contacts for one trip: the people a trusted contact should
// reach if something goes wrong. A contact is third party personal
// data (someone else's name, phone, and email), so the collection is
// local only, out of SYNC_ORDER like companions (see
// services/supabase-store.ts), and the records reach exactly two
// places: the entry card on the Exports view and the editions whose
// builders take contacts by design (the safety buddy edition, print
// essentials, and the configurable share when its Emergency contacts
// section is on). No search index, Wrapped, recap, album, or lifeline
// reads this collection (see core/emergency-contacts.ts).
export interface EmergencyContact {
  id: string;
  tripId: string;
  name: string;
  // The relationship or a short note ("Sister", "Travel companion"),
  // in the traveler's own words. '' when they write nothing.
  relationship: string;
  phone: string;
  email?: string;
  createdBy: string;
  createdAtISO: string;
}

// A mark the traveler places over a stop, a ticket or a day: handwriting, a
// sticker, a stamp or a strip of tape. Marks sync with the trip like the rest of
// its content (owner ruling Dec 21, 2026) and ride in the envelope payload. They
// are never part of the share view: the sanitizer builds from trip, days and
// items only, so a mark can never reach a shared link. Positions are fractions of
// the surface (0 to 1). `data` is the ink path for 'ink' (flat x,y fractions) and
// a sticker key from core/annotations.ts for the rest.
export type AnnotationKind = 'ink' | 'sticker' | 'stamp' | 'tape';
export type AnnotationSubjectKind = 'item' | 'day';
export interface Annotation {
  id: string;
  tripId: string;
  subjectKind: AnnotationSubjectKind;
  subjectId: string;
  kind: AnnotationKind;
  x: number;
  y: number;
  /** Quarter turns are not enough for tape; degrees, -180 to 180. */
  rotation: number;
  /** Ink: flat list x0,y0,x1,y1,... as fractions. Others: the sticker key. */
  ink?: number[];
  key?: string;
  /** Ink color role, never a raw color: 'ink' | 'accent' | 'muted'. */
  tone?: string;
  createdBy: string;
  createdAtISO: string;
}

export type VoteSubjectKind = 'branchOption' | 'item';
export type VoteChoice = 'up' | 'down';

// One companion's vote on one subject. For subjectKind 'branchOption' the
// subjectId names the option inside its branch (see
// core/votes.ts branchOptionSubjectId); for 'item' it is the item id.
// A companion has at most one effective vote per subject: casting again
// replaces the earlier vote (see Repo.castVote and core/votes.ts).
export interface Vote {
  id: string;
  tripId: string;
  subjectKind: VoteSubjectKind;
  subjectId: string;
  companionId: string;
  choice: VoteChoice;
  atISO: string;
}

// A cost split: the companions who share one item's cost, divided evenly
// by core/money.ts splitCost. The split stores only who shares; the
// amounts are always derived from the item's current cost. Settled state
// is stored per companion in settledCompanionIds (a companion's share is
// settled when their id is listed there); amounts stay derived, never
// stored, so a cost edit re-derives both the settled and the outstanding
// shares from the current cost.
export interface CostSplit {
  id: string;
  tripId: string;
  itemId: string;
  companionIds: string[];
  settledCompanionIds: string[];
}

// Money categories, shared by the expense ledger and the budget view:
// an item's category is derived from its kind and booking subtype (see
// core/budget.ts categoryForItem), an expense's category is chosen when
// the expense is recorded, and both sides use this one list so planned
// and spent line up category by category.
export type ExpenseCategory =
  | 'lodging'
  | 'food'
  | 'transport'
  | 'activities'
  | 'shopping'
  | 'other';

export type ExpenseShareMode = 'equal' | 'custom' | 'percent';

// One member's part of a shared expense, as recorded. What the field
// means depends on the expense's shareMode: 'equal' ignores both fields
// (the share is derived by even division), 'custom' reads amountCents
// (the member's exact share in the expense's minor units), and
// 'percent' reads percentBps (the member's share in basis points,
// 10000 = 100%). Member ids are companion ids, or OWNER_COMPANION_ID
// (core/votes.ts) for the trip owner; guests need no account because
// companions never had one. The resolved cent shares are always
// derived by core/expenses.ts, never stored, so an edit to the amount
// or the split re-derives every share from the current record.
export interface ExpenseShare {
  memberId: string;
  amountCents?: number;
  percentBps?: number;
}

// A shared expense in the trip's ledger (money completion). Amounts
// are integer minor units in the expense's own currency: no float
// ever represents money here. paidById is the member who paid (a
// companion id or OWNER_COMPANION_ID). Local only, in its own
// 'expenses' collection, out of SYNC_ORDER like companions and cost
// splits (see services/supabase-store.ts): the ledger is group data
// kept on this device until membership sync lands, the same seam
// CostSplit already uses.
export interface Expense {
  id: string;
  tripId: string;
  // The trip day the expense belongs to, when it falls on one; the
  // date below is authoritative for the budget view's per day rows.
  dayId: string | null;
  date: string; // ISO date, yyyy mm dd
  title: string;
  category: ExpenseCategory;
  amountCents: number;
  currency: string;
  paidById: string;
  shareMode: ExpenseShareMode;
  shares: ExpenseShare[];
  createdBy: string;
  createdAtISO: string;
}

// The trip level packing checklist. Packing is its own record, in its
// own collection, deliberately separate from Check: a To-do has a
// deadline and belongs to the readiness system, while a packing item is
// packed once, checked off by hand, and reused across trips as a
// template (see UI-SPEC.md, "Homes for the handbook content"). Packing
// records are local only (out of the sync order, like companions).
// A trip level guide note: practical knowledge the traveler keeps with
// the trip that is not a plan item. Sections: how money works here,
// getting connected, health and insurance, stay life, getting around,
// people, and anything else. Local only (never synced, never in a share
// or an edition), because it can hold policy numbers and phone numbers.
export type GuideSection =
  | 'emergency'
  | 'safety'
  | 'customs'
  | 'practical'
  | 'money'
  | 'connectivity'
  | 'health'
  | 'stay'
  | 'getting-around'
  | 'arrival'
  | 'people'
  | 'other';

export interface GuideNote {
  id: string;
  tripId: string;
  section: GuideSection;
  title: string;
  body: string;
  // The place the note is about ('' for the whole trip): a country or city.
  place: string;
  // 'ai' marks a note an AI wrote from general knowledge during an import:
  // the Guide labels it so it is checked before it is relied on. Editing
  // the note clears it (the traveler has now read it).
  source?: 'ai';
  sortOrder: number;
  createdBy: string;
  createdAtISO: string;
}

export interface PackingItem {
  id: string;
  tripId: string;
  label: string;
  done: boolean;
  sortOrder: number;
  createdBy: string;
  createdAtISO: string;
}

// The traveler's own additions to one day's evening recap: one optional
// journal line and the one photo they picked as the day's recap photo.
// One record per day, in its own 'recaps' collection (see
// services/repo.ts). The derived half of the recap (counts, the recap
// sentence) is never stored; it is rebuilt by core/recap.ts from the
// day's items, events, and checks, and this record is handed in beside
// them. photoId names a PhotoRecord (services/photos.ts) for the same
// day; journalLine is '' when the traveler has written nothing.
export interface DayRecapRecord {
  id: string;
  tripId: string;
  dayId: string;
  journalLine: string;
  photoId: string | null;
  createdBy: string;
  createdAtISO: string;
  updatedAtISO: string;
}

export interface ItemEvent {
  id: string;
  tripId: string;
  itemId: string;
  type: ItemEventType;
  atISO: string;
  detail: string;
}

/**
 * A share link token: 32 random bytes as 64 lowercase hex characters, the shape the server's
 * get_shared_trip demands. The token in the address is the whole authorization, so it comes from the
 * platform's secure random source only; with none available this throws instead of minting a weak one.
 */
export function newShareToken(): string {
  const c = typeof crypto !== 'undefined' ? crypto : undefined;
  if (!c || typeof c.getRandomValues !== 'function') throw new Error('No secure random source is available to make a share link.');
  const bytes = c.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function newId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2) + Date.now().toString(36);
  return prefix + '_' + rand;
}
