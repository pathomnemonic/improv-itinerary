import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { TieredParseService } from '../src/services/parse';
import type { Day, Item, Trip } from '../src/core/types';
import { candidatesForCity } from '../src/data/places';
import {
  ANCHOR_STATUS_LABEL,
  anchorCategoryLabel,
  anchorTimeLabel,
  anchorsByDay,
  benchItemForCandidate,
  dayCityLabel,
  firstDayView,
  manualBookingItem,
  openLabel,
  openSummary,
  primaryCity,
  startupFlowActive,
  startupNeeded,
  startupStepNumber,
  totalOpenMin,
  tripDateRangeLabel,
  STARTUP_STEP_LABELS,
  STARTUP_STEPS,
  STARTUP_TOTAL_STEPS,
  type StartupStep,
} from '../src/core/startup';
import {
  addStartupManualBooking,
  applyStartupPaste,
  completeStartup,
  ensureStartupTrip,
} from '../src/services/startup-flow';
import { mount as mountStartup, type StartupViewOptions } from '../src/ui/startup';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Startup flow: five screens, three real decisions, zero required
// typed fields. All sample data here is fictional: an invented
// traveler, an invented carrier code, and a TEST booking reference.

const TODAY = '2027-05-01';

const FLIGHT_AND_STAY = [
  'Lisboa Air booking confirmation',
  'Booking reference: TESTL1',
  'Passenger: Alex Rivera',
  'LA100 Porto (OPO) to Lisbon (LIS)',
  'Sat, May 15, 2027 8:00 AM - 9:40 AM, Terminal 1',
  'Total paid USD 84.00',
  '',
  'Hostelworld booking confirmation',
  'Booking reference: 00000-000000099',
  'Harbor Light Guesthouse',
  'Check-in: Sat, May 15, 2027',
  'Check-out: Mon, May 17, 2027',
  '2 nights',
  'Double Room, River View',
].join('\n');

let store: MemoryStore;
let repo: Repo;
const parser = new TieredParseService({ cloudFunctions: null });

beforeEach(async () => {
  store = new MemoryStore();
  await store.init();
  repo = new Repo(store);
});

function trip(partial: Partial<Trip> = {}): Trip {
  return {
    id: 'trip_1',
    title: 'Lisbon trip',
    startDate: '2027-05-15',
    endDate: '2027-05-17',
    destinations: ['Lisbon'],
    createdBy: 'user_1',
    createdAtISO: '2027-05-01T00:00:00.000Z',
    ...partial,
  };
}

function day(id: string, date: string): Day {
  return { id, tripId: 'trip_1', date, title: '', note: '' };
}

function booking(id: string, dayId: string, startMin: number, endMin: number): Item {
  return {
    id,
    tripId: 'trip_1',
    dayId,
    kind: 'booking',
    title: 'Booking ' + id,
    notes: '',
    startMin,
    endMin,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: { subtype: 'flight', provider: '', reference: '', address: '', cutoffs: [], toCity: 'Lisbon' },
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2027-05-01T00:00:00.000Z',
  };
}

describe('startup core', () => {
  it('anchor labels: category and status are separate, and a flight time says what it is', () => {
    // Iteration 6, set G judging. The category names what the
    // booking is; the status is its own label, paired with a lock
    // marker in the view. A flight's badge names departure and
    // arrival, each on its own city's clock, from the cities the
    // booking record carries.
    const flight = booking('a', 'd1', 520, 680);
    flight.booking = { ...flight.booking!, fromCity: 'London', toCity: 'Lisbon' };
    expect(anchorCategoryLabel(flight)).toBe('Flight');
    expect(ANCHOR_STATUS_LABEL).toBe('Fixed');
    expect(anchorTimeLabel(flight)).toBe(
      'Departs 8:40 AM, London time · Arrives 11:20 AM, Lisbon time',
    );

    // A flight with no cities recorded still says departure (and
    // arrival when an end exists), never a bare clock time.
    const noCities = booking('b', 'd1', 520, 680);
    noCities.booking = { ...noCities.booking!, toCity: undefined };
    expect(anchorTimeLabel(noCities)).toBe('Departs 8:40 AM · Arrives 11:20 AM');

    // A departure only flight (no end recorded) names just that.
    const depOnly = booking('c', 'd1', 520, 520);
    depOnly.endMin = null;
    depOnly.booking = { ...depOnly.booking!, fromCity: 'London', toCity: undefined };
    expect(anchorTimeLabel(depOnly)).toBe('Departs 8:40 AM, London time');

    // Hotels and other bookings keep the plain clock label, and an
    // untimed anchor still reads No set time.
    const hotel = booking('d', 'd1', 900, 960);
    hotel.booking = { ...hotel.booking!, subtype: 'hotel' };
    expect(anchorCategoryLabel(hotel)).toBe('Hotel');
    expect(anchorTimeLabel(hotel)).toBe('3:00 PM');
    const untimed = booking('e', 'd1', 0, 0);
    untimed.startMin = null;
    expect(anchorTimeLabel(untimed)).toBe('No set time');
  });

  it('day city label: a transit day names both cities in travel order', () => {
    // Iteration 7, shell leg (set H judging): the frame 06 day
    // starts with a flight out of London Heathrow into Lisbon, and
    // a header naming only Lisbon hides where the day starts.
    const flight = booking('a', 'd1', 520, 680);
    flight.booking = { ...flight.booking!, fromCity: 'London Heathrow', toCity: 'Lisbon' };
    expect(dayCityLabel([flight], 'Lisbon')).toBe('London Heathrow → Lisbon');

    // Codes stand in when a booking records no city names.
    const coded = booking('b', 'd1', 520, 680);
    coded.booking = { ...coded.booking!, fromCity: undefined, toCity: undefined, fromCode: 'LHR', toCode: 'LIS' };
    expect(dayCityLabel([coded], 'Lisbon')).toBe('LHR → LIS');

    // A day that stays in one city keeps the single label, as does
    // a day whose first plan carries no route at all.
    const hotel = booking('c', 'd1', 900, 960);
    hotel.booking = { ...hotel.booking!, subtype: 'hotel', toCity: undefined };
    expect(dayCityLabel([hotel], 'Lisbon')).toBe('Lisbon');
    expect(dayCityLabel([], 'Lisbon')).toBe('Lisbon');
    expect(dayCityLabel([], null)).toBe('');

    // Only the first booked plan decides: a later flight does not
    // rename a day that starts with a stay.
    expect(dayCityLabel([hotel, flight], 'Lisbon')).toBe('Lisbon');
  });

  it('runs only when no trip exists yet', () => {
    expect(startupNeeded(0)).toBe(true);
    expect(startupNeeded(1)).toBe(false);
    expect(startupNeeded(3)).toBe(false);
  });

  it('numbers the four screens as steps 1 to 4 of 5, with a label each', () => {
    // Step 5 is the Today landing the flow finishes onto; it is not
    // a startup screen, so STARTUP_STEPS holds four entries while
    // the total the screens report is five.
    expect(STARTUP_TOTAL_STEPS).toBe(5);
    expect(STARTUP_STEPS.map((s) => startupStepNumber(s))).toEqual([1, 2, 3, 4]);
    expect(STARTUP_STEPS.map((s) => STARTUP_STEP_LABELS[s])).toEqual([
      'Start',
      'Plan or add your bookings',
      'Booked plans',
      'Pick your places',
    ]);
  });

  it('stays active after step 2 creates the trip: no exit bounces home', () => {
    // The bounce regression: step 2's paste, manual add, See my
    // anchors, and Skip paths all create the trip, so tripCount
    // becomes 1 while the flow is mid flight. App routing asks this
    // predicate (renderHome / renderStartup in ui/app.ts); on trip
    // count alone every one of those exits landed on the trip list.
    // Before any trip exists the flow is active at the start screen.
    expect(startupFlowActive(0, 'start')).toBe(true);
    // Paste and manual adds stay on step 2 with the trip now created:
    // still the flow's screen, not Home.
    expect(startupFlowActive(1, 'add')).toBe(true);
    // See my anchors and Skip for now advance to step 3: still the
    // flow's screen, not Home.
    expect(startupFlowActive(1, 'anchors')).toBe(true);
    // Step 4 likewise, and only finishing (step reset to 'start',
    // landing on Today) hands the screen back.
    expect(startupFlowActive(1, 'pick')).toBe(true);
    expect(startupFlowActive(1, 'start')).toBe(false);
    expect(startupFlowActive(3, 'start')).toBe(false);
  });

  it('derives anchors and open time per day from real items', () => {
    const days = [day('d1', '2027-05-15'), day('d2', '2027-05-16')];
    const items = [booking('a', 'd1', 580, 580), booking('b', 'd1', 900, 960)];
    const rows = anchorsByDay(days, items);
    expect(rows[0].anchors.map((i) => i.id)).toEqual(['a', 'b']);
    expect(rows[0].openMin).toBe(320);
    expect(rows[1].anchors).toEqual([]);
    expect(totalOpenMin(rows)).toBe(320);
    expect(openLabel(320)).toBe('5 hours 20 minutes');
    expect(openLabel(45)).toBe('45 minutes');
  });

  it('labels a one day trip with one date, and a span with two', () => {
    expect(tripDateRangeLabel('2027-05-14', '2027-05-14')).toBe('Fri, May 14');
    expect(tripDateRangeLabel('2027-05-14', '2027-05-17')).toBe('Fri, May 14 to Mon, May 17');
  });

  it('summarizes open time truthfully for each shape of trip', () => {
    const d1 = day('d1', '2027-05-15');
    const d2 = day('d2', '2027-05-16');
    // No bookings yet: every day is open, not zero open time.
    expect(openSummary(anchorsByDay([d1], []))).toEqual({
      value: 'All open',
      caption: 'Nothing booked yet',
    });
    // One Booked plan: there is no "between" to measure, and the
    // rest of the day is open around it.
    expect(openSummary(anchorsByDay([d1], [booking('a', 'd1', 520, 680)]))).toEqual({
      value: 'One Booked plan',
      caption: 'The rest of the day is open around it',
    });
    // Two plans with a real gap: the measured open time, as before.
    expect(
      openSummary(anchorsByDay([d1], [booking('a', 'd1', 580, 580), booking('b', 'd1', 900, 960)])),
    ).toEqual({ value: '5 hours 20 minutes', caption: 'Nothing scheduled' });
    // Two plans back to back: no open time between them, said so.
    expect(
      openSummary(anchorsByDay([d1, d2], [booking('a', 'd1', 580, 640), booking('b', 'd1', 640, 700)])),
    ).toEqual({ value: 'None', caption: 'No open time between your Booked plans' });
  });

  it('picks the arrival city of the last flight as the primary city', () => {
    expect(primaryCity(['Porto'], [booking('a', 'd1', 1, 2)])).toBe('Lisbon');
    expect(primaryCity(['Kyoto'], [])).toBe('Kyoto');
    expect(primaryCity([], [])).toBeNull();
  });

  it('builds a bench item from a catalog candidate with no clock time', () => {
    const candidate = candidatesForCity('Lisbon')[0];
    const item = benchItemForCandidate(candidate, {
      tripId: 'trip_1',
      dayId: 'd1',
      createdBy: 'user_1',
      sortOrder: 3,
    });
    expect(item.kind).toBe('bench');
    expect(item.title).toBe(candidate.name);
    expect(item.startMin).toBeNull();
    expect(item.endMin).toBeNull();
    expect(item.durationMin).toBe(candidate.estimatedDurationMin);
    expect(item.status).toBe('planned');
  });

  it('builds a manual booking from only a subtype and a date: nothing else required', () => {
    const flight = manualBookingItem(
      { subtype: 'flight', date: '2027-05-15' },
      { tripId: 'trip_1', dayId: 'd1', createdBy: 'user_1', sortOrder: 0 },
    );
    expect(flight.kind).toBe('booking');
    expect(flight.booking?.subtype).toBe('flight');
    expect(flight.startMin).not.toBeNull();
    const hotel = manualBookingItem(
      { subtype: 'hotel', date: '2027-05-15' },
      { tripId: 'trip_1', dayId: 'd1', createdBy: 'user_1', sortOrder: 1 },
    );
    expect(hotel.booking?.checkInDate).toBe('2027-05-15');
  });

  it('first day view hands Today the timed items, next anchor, gaps, and bench', () => {
    const days = [day('d1', '2027-05-15')];
    const bench = benchItemForCandidate(candidatesForCity('Lisbon')[0], {
      tripId: 'trip_1',
      dayId: 'd1',
      createdBy: 'user_1',
      sortOrder: 9,
    });
    const view = firstDayView(days, [booking('a', 'd1', 580, 580), bench]);
    expect(view?.day.id).toBe('d1');
    expect(view?.next?.id).toBe('a');
    expect(view?.bench.map((i) => i.id)).toEqual([bench.id]);
    expect(firstDayView([], [])).toBeNull();
  });
});

describe('startup flow service', () => {
  it('skip path: an empty trip with one untimed day and no items', async () => {
    const created = await ensureStartupTrip(repo, 'user_1', TODAY);
    expect(created.title).toBe('My trip');
    const days = await repo.listDays(created.id);
    expect(days).toHaveLength(1);
    expect(await repo.listTripItems(created.id)).toEqual([]);
    // Idempotent: a second call returns the same trip.
    const again = await ensureStartupTrip(repo, 'user_1', TODAY);
    expect(again.id).toBe(created.id);
    expect(await repo.listTrips()).toHaveLength(1);
  });

  it('paste path: fictional confirmations become real bookings and stretch the trip', async () => {
    const result = await applyStartupPaste(repo, parser, FLIGHT_AND_STAY, 'user_1', TODAY);
    expect(result.applied.items.length).toBe(2);
    expect(result.applied.skippedDuplicates).toEqual([]);
    const items = await repo.listTripItems(result.trip.id);
    const kinds = items.map((i) => i.booking?.subtype).sort();
    expect(kinds).toEqual(['flight', 'hotel']);
    const flight = items.find((i) => i.booking?.subtype === 'flight');
    expect(flight?.startMin).toBe(8 * 60);
    expect(flight?.endMin).toBe(9 * 60 + 40);
    // The trip spans the whole stay, with a Day for the blank middle
    // day the anchors screen draws as all open.
    expect(result.trip.startDate).toBe('2027-05-15');
    expect(result.trip.endDate).toBe('2027-05-17');
    expect(result.trip.destinations).toContain('Lisbon');
    expect(result.trip.title).toBe('Lisbon trip');
    const days = await repo.listDays(result.trip.id);
    expect(days.map((d) => d.date)).toEqual(['2027-05-15', '2027-05-16', '2027-05-17']);
  });

  it('paste with no bookings in it writes no items and does not throw', async () => {
    const result = await applyStartupPaste(repo, parser, 'just a note about a trip', 'user_1', TODAY);
    expect(result.applied.items).toEqual([]);
    expect(await repo.listTripItems(result.trip.id)).toEqual([]);
  });

  it('paste path: the same text pasted twice adds nothing the second time', async () => {
    const first = await applyStartupPaste(repo, parser, FLIGHT_AND_STAY, 'user_1', TODAY);
    const second = await applyStartupPaste(repo, parser, FLIGHT_AND_STAY, 'user_1', TODAY);
    expect(second.applied.items).toEqual([]);
    expect(second.applied.skippedDuplicates).toHaveLength(2);
    expect(await repo.listTripItems(first.trip.id)).toHaveLength(2);
  });

  it('span sync removes only unreferenced out of span days: branches and checks keep theirs', async () => {
    const created = await ensureStartupTrip(repo, 'user_1', TODAY);
    // Three stray days outside the booking span: one bare, one holding
    // a branch, one named by a check. Only the bare one may go; the
    // other two carry records that would be orphaned by the removal.
    await repo.saveDay({ id: 'day_bare', tripId: created.id, date: '2027-06-01', title: '', note: '' });
    await repo.saveDay({ id: 'day_branch', tripId: created.id, date: '2027-06-02', title: '', note: '' });
    await repo.saveDay({ id: 'day_check', tripId: created.id, date: '2027-06-03', title: '', note: '' });
    await repo.saveBranch({
      id: 'branch_1',
      tripId: created.id,
      dayId: 'day_branch',
      label: 'Rain plan',
      scope: 'day',
      options: [{ id: 'opt_1', label: 'Museum' }],
      selectedOptionId: null,
      createdBy: 'user_1',
    });
    await repo.saveCheck({
      id: 'check_1',
      tripId: created.id,
      dayId: 'day_check',
      itemId: null,
      title: 'Book the museum tickets',
      deadline: '2027-05-20',
      done: false,
      createdBy: 'user_1',
      createdAtISO: '2027-05-01T00:00:00.000Z',
    });
    const { trip: t } = await applyStartupPaste(repo, parser, FLIGHT_AND_STAY, 'user_1', TODAY);
    const dates = (await repo.listDays(t.id)).map((d) => d.date);
    expect(dates).not.toContain('2027-06-01');
    expect(dates).toContain('2027-06-02');
    expect(dates).toContain('2027-06-03');
    expect(await repo.listBranches('day_branch')).toHaveLength(1);
    expect((await repo.listChecks(t.id)).map((c) => c.id)).toContain('check_1');
  });

  it('manual path: one tap per booking, defaults for everything else', async () => {
    const { trip: t, item } = await addStartupManualBooking(repo, { subtype: 'flight' }, 'user_1', TODAY);
    expect(item.kind).toBe('booking');
    expect(item.dayId).toBe((await repo.listDays(t.id))[0].id);
    const stored = await repo.listTripItems(t.id);
    expect(stored.map((i) => i.id)).toEqual([item.id]);
  });

  it('completion: picks land on the bench of the first day, unscheduled', async () => {
    const { trip: t } = await applyStartupPaste(repo, parser, FLIGHT_AND_STAY, 'user_1', TODAY);
    const candidates = candidatesForCity('Lisbon').slice(0, 2);
    const done = await completeStartup(repo, t.id, candidates.map((c) => c.id), 'user_1');
    expect(done.firstDay?.date).toBe('2027-05-15');
    expect(done.benchItems.map((i) => i.title)).toEqual(candidates.map((c) => c.name));
    for (const item of done.benchItems) {
      expect(item.kind).toBe('bench');
      expect(item.dayId).toBe(done.firstDay?.id);
      expect(item.startMin).toBeNull();
    }
    // The first day view (what Today renders) now carries the bench.
    const days = await repo.listDays(t.id);
    const items = await repo.listTripItems(t.id);
    const view = firstDayView(days, items);
    expect(view?.bench).toHaveLength(2);
    // Completing again with the same picks adds no duplicates.
    const again = await completeStartup(repo, t.id, candidates.map((c) => c.id), 'user_1');
    expect(again.benchItems).toEqual([]);
  });

  it('completion with no picks is the skip path: bench stays empty, first day exists', async () => {
    const created = await ensureStartupTrip(repo, 'user_1', TODAY);
    const done = await completeStartup(repo, created.id, [], 'user_1');
    expect(done.benchItems).toEqual([]);
    expect(done.firstDay?.date).toBe(TODAY);
    expect(await repo.listTripItems(created.id)).toEqual([]);
  });

  it('completion ignores pick ids that are not in the catalog for the city', async () => {
    const { trip: t } = await applyStartupPaste(repo, parser, FLIGHT_AND_STAY, 'user_1', TODAY);
    const done = await completeStartup(repo, t.id, ['not-a-place', 'kyo-kiyomizu'], 'user_1');
    expect(done.benchItems).toEqual([]);
  });
});

describe('startup view', () => {
  function viewOptions(overrides: Partial<StartupViewOptions> = {}): StartupViewOptions {
    return {
      step: 'start',
      trip: null,
      days: [],
      items: [],
      city: null,
      candidates: [],
      pickedIds: new Set<string>(),
      foundCount: 0,
      note: '',
      onStart: () => {},
      onSignIn: () => {},
      onAiImport: () => {},
      onPaste: () => {},
      onManual: () => {},
      onSeeAnchors: () => {},
      onSkipBookings: () => {},
      onPickPlaces: () => {},
      onAddLater: () => {},
      onTogglePick: () => {},
      onBuildFirstDay: () => {},
      onSkipPicks: () => {},
      ...overrides,
    };
  }

  function renderView(overrides: Partial<StartupViewOptions> = {}): FakeElement {
    installFakeDocument();
    const container = new FakeElement('div');
    mountStartup(container as unknown as HTMLElement, viewOptions(overrides));
    return container;
  }

  function buttonsWith(root: FakeElement, text: string): FakeElement[] {
    return findAll(root, 'button').filter((b) => b.textContent.includes(text));
  }

  it('screen 1 shows the promise and its start button fires', () => {
    let started = 0;
    const root = renderView({ onStart: () => started++ });
    expect(root.textContent).toContain('Your trip, improvised around what is already booked.');
    buttonsWith(root, 'Start a trip')[0].dispatch('click', {});
    expect(started).toBe(1);
  });

  it('no screen renders a required field', () => {
    for (const step of ['start', 'add', 'anchors', 'pick'] as const) {
      const root = renderView({
        step,
        trip: trip(),
        days: [day('d1', '2027-05-15')],
        city: 'Lisbon',
        candidates: candidatesForCity('Lisbon').slice(0, 2),
      });
      const all: FakeElement[] = [];
      const walk = (el: FakeElement): void => {
        all.push(el);
        el.children.forEach(walk);
      };
      walk(root);
      for (const el of all) {
        expect(el.getAttribute('required')).toBeNull();
      }
      // The paste box exists on the add screen and is a plain textarea.
      if (step === 'add') expect(findAll(root, 'textarea')).toHaveLength(1);
    }
  });

  it('screen 2 forward card never reports finds: its badge stays Not set up', () => {
    // foundCount is the paste card's count. Even after a paste found
    // bookings, the forward card (no inbound receiver in this build)
    // must still say Not set up; only the paste card may say Found.
    const root = renderView({ step: 'add', foundCount: 2 });
    expect(root.textContent).toContain('Not set up');
    expect(root.textContent).toContain('Found 2');
    expect(root.textContent).toContain('Forwarding is not connected in this build yet.');
  });

  it('screen 2 paste badge states: untouched, pasted with nothing recognized, found (slice 12, claim 3)', () => {
    const untouched = renderView({ step: 'add' });
    expect(untouched.textContent).toContain('Empty');
    expect(untouched.textContent).not.toContain('Nothing found');

    const noneFound = renderView({ step: 'add', pasteAttempted: true, foundCount: 0 });
    expect(noneFound.textContent).toContain('Nothing found');
    expect(noneFound.textContent).toContain('Try another format');
    expect(noneFound.textContent).not.toContain('Empty');

    const found = renderView({ step: 'add', pasteAttempted: true, foundCount: 2 });
    expect(found.textContent).toContain('Found 2');
    expect(found.textContent).not.toContain('Nothing found');
  });

  it('screen 2 skip and manual buttons fire with no typing anywhere', () => {
    let skipped = 0;
    const manual: string[] = [];
    const root = renderView({
      step: 'add',
      onSkipBookings: () => skipped++,
      onManual: (k) => manual.push(k),
    });
    buttonsWith(root, 'Skip for now')[0].dispatch('click', {});
    buttonsWith(root, '+ Flight')[0].dispatch('click', {});
    buttonsWith(root, '+ Hotel')[0].dispatch('click', {});
    expect(skipped).toBe(1);
    expect(manual).toEqual(['flight', 'hotel']);
  });

  it('screen 3 renders real anchors and open time from state', () => {
    const root = renderView({
      step: 'anchors',
      trip: trip(),
      days: [day('d1', '2027-05-15'), day('d2', '2027-05-16')],
      items: [booking('a', 'd1', 580, 580), booking('b', 'd1', 900, 960)],
      city: 'Lisbon',
    });
    expect(root.textContent).toContain('Here is what is fixed');
    expect(root.textContent).toContain('5 hours 20 minutes');
    expect(root.textContent).toContain('Nothing booked');
  });

  it('screen 3 summary: a one day, one flight trip gets one date and a calm open line', () => {
    // The set F frame 06 case: a single flight on a one day trip.
    // The summary printed the same date twice around "to", and
    // "No open time between Booked plans" over "Nothing scheduled",
    // which reads as a contradiction: there is no between yet, and
    // the rest of the day is open around the one plan.
    const root = renderView({
      step: 'anchors',
      trip: trip({ startDate: '2027-05-14', endDate: '2027-05-14' }),
      days: [day('d1', '2027-05-14')],
      items: [booking('a', 'd1', 520, 680)],
      city: 'Lisbon',
    });
    expect(root.textContent).toContain('1 fixed day');
    expect(root.textContent).toContain('Fri, May 14');
    expect(root.textContent).not.toContain('Fri, May 14 to Fri, May 14');
    expect(root.textContent).toContain('One Booked plan');
    expect(root.textContent).toContain('The rest of the day is open around it');
    expect(root.textContent).not.toContain('No open time between Booked plans');
  });

  it('screen 3 summary: the day count names the days holding booked plans', () => {
    // Iteration 10, set K judging: the strip's count names its
    // subject. A three day trip with booked plans on one day reads
    // "1 fixed day", not the trip's whole length; the date range
    // beneath still spans the trip.
    const root = renderView({
      step: 'anchors',
      trip: trip({ startDate: '2027-05-14', endDate: '2027-05-16' }),
      days: [day('d1', '2027-05-14'), day('d2', '2027-05-15'), day('d3', '2027-05-16')],
      items: [booking('a', 'd2', 520, 680)],
      city: 'Lisbon',
    });
    expect(root.textContent).toContain('1 fixed day');
    expect(root.textContent).not.toContain('3 fixed days');
    expect(root.textContent).toContain('Fri, May 14 to Sun, May 16');
  });

  it('screen 3 day header names both cities on a transit day, one on a stay day', () => {
    const flight = booking('a', 'd1', 520, 680);
    flight.booking = { ...flight.booking!, fromCity: 'London Heathrow', toCity: 'Lisbon' };
    const root = renderView({
      step: 'anchors',
      trip: trip({ startDate: '2027-05-14', endDate: '2027-05-15' }),
      days: [day('d1', '2027-05-14'), day('d2', '2027-05-15')],
      items: [flight, booking('b', 'd2', 900, 960)],
      city: 'Lisbon',
    });
    expect(root.textContent).toContain('Fri, May 14 · London Heathrow → Lisbon');
    expect(root.textContent).toContain('Sat, May 15 · Lisbon');
    expect(root.textContent).not.toContain('Sat, May 15 · London Heathrow');
  });

  it('screen 3 intro leads to the next action, not a defense of the design', () => {
    // Iteration 6, set G judging: "Look how much is not filled"
    // defended the emptiness the summary card already states
    // better. The intro now sets up picking places.
    const root = renderView({
      step: 'anchors',
      trip: trip(),
      days: [day('d1', '2027-05-15')],
      items: [booking('a', 'd1', 520, 680)],
      city: 'Lisbon',
    });
    expect(root.textContent).toContain(
      'One booking is enough to build a day around; everything else is yours to fill or leave open.',
    );
    expect(root.textContent).not.toContain('That is the design');
    expect(root.textContent).not.toContain('Look how much is not filled');
  });

  it('screen 3 flight card: category and status stand apart, the status with its lock', () => {
    // Iteration 6: no fused "Flight · Fixed" label. The category
    // tag and the Fixed status (with a lock marker) are separate
    // elements in the meta row.
    const root = renderView({
      step: 'anchors',
      trip: trip(),
      days: [day('d1', '2027-05-15')],
      items: [booking('a', 'd1', 520, 680)],
      city: 'Lisbon',
    });
    const byClass = (cls: string): FakeElement[] => {
      const found: FakeElement[] = [];
      const walk = (el: FakeElement): void => {
        if (el.className.split(/\s+/).includes(cls)) found.push(el);
        el.children.forEach(walk);
      };
      walk(root);
      return found;
    };
    expect(byClass('startup__kind')[0].textContent).toBe('Flight');
    const status = byClass('startup__status')[0];
    expect(status.textContent).toContain(ANCHOR_STATUS_LABEL);
    expect(
      status.children.some((c) =>
        (c.getAttribute('class') ?? '').split(/\s+/).includes('startup__lock'),
      ),
    ).toBe(true);
    expect(root.textContent).not.toContain('Flight · Fixed');
    // The time badge carries its meaning: this booking records a
    // Lisbon arrival, so the badge names both ends it knows.
    expect(byClass('startup__time')[0].textContent).toBe(
      'Departs 8:40 AM · Arrives 11:20 AM, Lisbon time',
    );
  });

  it('screen 3 flight card prints the flight number once', () => {
    // Parsed flights are titled with the number first; the card's
    // subline used to repeat it underneath (set F frame 06).
    const titled = booking('a', 'd1', 520, 680);
    titled.title = 'ZZ214 London Heathrow to Lisbon';
    titled.booking = { ...titled.booking!, flightNumber: 'ZZ214' };
    const root = renderView({
      step: 'anchors',
      trip: trip(),
      days: [day('d1', '2027-05-15')],
      items: [titled],
      city: 'Lisbon',
    });
    expect(root.textContent.split('ZZ214')).toHaveLength(2);

    // A title without the number still gets it from the subline.
    const untitled = booking('a', 'd1', 520, 680);
    untitled.title = 'London Heathrow to Lisbon';
    untitled.booking = { ...untitled.booking!, flightNumber: 'ZZ214' };
    const root2 = renderView({
      step: 'anchors',
      trip: trip(),
      days: [day('d1', '2027-05-15')],
      items: [untitled],
      city: 'Lisbon',
    });
    expect(root2.textContent.split('ZZ214')).toHaveLength(2);
  });

  it('user facing copy uses plain words: Ideas and Fixed, never bench or anchor', () => {
    for (const step of ['start', 'add', 'anchors', 'pick'] as const) {
      const root = renderView({
        step,
        trip: trip(),
        days: [day('d1', '2027-05-15'), day('d2', '2027-05-16')],
        items: [booking('a', 'd1', 580, 640)],
        city: 'Lisbon',
        candidates: candidatesForCity('Lisbon').slice(0, 2),
      });
      expect(root.textContent.toLowerCase()).not.toContain('bench');
      expect(root.textContent.toLowerCase()).not.toContain('anchor');
      expect(root.textContent.toLowerCase()).not.toContain('fixed point');
    }
  });

  it('screen 3 empty state says what goes here and keeps a way forward', () => {
    const root = renderView({
      step: 'anchors',
      trip: trip(),
      days: [day('d1', '2027-05-15')],
      items: [],
      city: 'Lisbon',
    });
    const empties = findAll(root, 'div').filter((el) =>
      el.className.includes('startup__empty'),
    );
    expect(empties).toHaveLength(1);
    expect(empties[0].textContent).toContain('Nothing booked yet');
    expect(empties[0].textContent).toContain('Bookings you add show here');
    // The way forward is still on the screen below the empty state.
    expect(buttonsWith(root, 'Now pick your places')).toHaveLength(1);
  });

  it('screen 4 with no city explains the empty Ideas in plain words', () => {
    const root = renderView({ step: 'pick', trip: trip(), days: [], city: null });
    expect(root.textContent).toContain('your Ideas stay empty');
    expect(root.textContent).toContain('add places later from Plan');
    expect(buttonsWith(root, 'Build my first day')).toHaveLength(1);
  });

  it('every screen shows its step of 5 with its label and one primary action', () => {
    const expected: Record<StartupStep, { head: string; dots: string; primary: string }> = {
      start: { head: 'Step 1 of 5 · Start', dots: '●○○○○', primary: 'Start a trip' },
      add: { head: 'Step 2 of 5 · Plan or add your bookings', dots: '●●○○○', primary: 'Use my AI' },
      anchors: { head: 'Step 3 of 5 · Booked plans', dots: '●●●○○', primary: 'Now pick your places' },
      pick: { head: 'Step 4 of 5 · Pick your places', dots: '●●●●○', primary: 'Build my first day' },
    };
    for (const step of STARTUP_STEPS) {
      const root = renderView({
        step,
        trip: trip(),
        days: [day('d1', '2027-05-15')],
        city: 'Lisbon',
        candidates: candidatesForCity('Lisbon').slice(0, 2),
      });
      expect(root.textContent).toContain(expected[step].head);
      expect(root.textContent).toContain(expected[step].dots);
      // The old conflicting "Step N of 2" kicks are gone.
      expect(root.textContent).not.toContain('of 2');
      // One clear primary continuation action per step, no more.
      const primaries = findAll(root, 'button').filter((b) =>
        b.className.includes('startup__btn-primary'),
      );
      expect(primaries).toHaveLength(1);
      expect(primaries[0].textContent).toBe(expected[step].primary);
    }
  });

  it('walks all five steps end to end through the real callbacks', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const candidates = candidatesForCity('Lisbon').slice(0, 2);
    let step: StartupStep = 'start';
    let finished = false;
    const manual: string[] = [];
    const pasted: string[] = [];
    // The driver mirrors ui/app.ts: callbacks move the step (or, for
    // paste and manual adds, stay on step 2 while the trip is being
    // created), then the view re renders with the new step. Finish
    // is step 5, the Today landing, which the app routes to.
    const options = (): StartupViewOptions =>
      viewOptions({
        step,
        trip: trip(),
        days: [day('d1', '2027-05-15')],
        items: [booking('a', 'd1', 580, 640)],
        city: 'Lisbon',
        candidates,
        onStart: () => {
          step = 'add';
          handle.update(options());
        },
        onPaste: (text) => {
          pasted.push(text);
          handle.update(options());
        },
        onManual: (k) => {
          manual.push(k);
          handle.update(options());
        },
        onSeeAnchors: () => {
          step = 'anchors';
          handle.update(options());
        },
        onSkipBookings: () => {
          step = 'anchors';
          handle.update(options());
        },
        onPickPlaces: () => {
          step = 'pick';
          handle.update(options());
        },
        onAddLater: () => {
          finished = true;
        },
        onBuildFirstDay: () => {
          finished = true;
        },
        onSkipPicks: () => {
          finished = true;
        },
      });
    const handle = mountStartup(container as unknown as HTMLElement, options());
    const click = (text: string): void => {
      buttonsWith(container, text)[0].dispatch('click', {});
    };

    // Step 1, start.
    expect(container.textContent).toContain('Step 1 of 5');
    click('Start a trip');
    // Step 2, add bookings. Paste and + Flight stay on this screen
    // (they create the trip; the flow, not Home, keeps the screen).
    expect(container.textContent).toContain('Step 2 of 5');
    click('+ Flight');
    expect(manual).toEqual(['flight']);
    expect(container.textContent).toContain('Step 2 of 5');
    click('Find bookings in this text');
    expect(pasted).toHaveLength(1);
    expect(container.textContent).toContain('Step 2 of 5');
    // See my Booked plans advances to step 3.
    click('See my Booked plans');
    expect(container.textContent).toContain('Step 3 of 5');
    expect(container.textContent).toContain('Here is what is fixed');
    // Step 4, pick places.
    click('Now pick your places');
    expect(container.textContent).toContain('Step 4 of 5');
    expect(container.textContent).toContain('What do you want to see?');
    // Finishing lands on step 5, Today.
    click('Build my first day');
    expect(finished).toBe(true);
    handle.destroy();
  });

  it('skip for now on step 2 also advances to step 3, not home', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    let step: StartupStep = 'add';
    const options = (): StartupViewOptions =>
      viewOptions({
        step,
        onSkipBookings: () => {
          step = 'anchors';
          handle.update(options());
        },
      });
    const handle = mountStartup(container as unknown as HTMLElement, options());
    buttonsWith(container, 'Skip for now')[0].dispatch('click', {});
    expect(step).toBe('anchors');
    expect(container.textContent).toContain('Step 3 of 5');
    expect(container.textContent).toContain('Here is what is fixed');
    handle.destroy();
  });

  it('screen 4 toggles picks and counts the bench', () => {
    const candidates = candidatesForCity('Lisbon').slice(0, 2);
    const toggled: string[] = [];
    const root = renderView({
      step: 'pick',
      trip: trip(),
      city: 'Lisbon',
      candidates,
      pickedIds: new Set([candidates[0].id]),
      onTogglePick: (id) => toggled.push(id),
    });
    expect(root.textContent).toContain('1 picked');
    expect(root.textContent).toContain(candidates[0].name);
    buttonsWith(root, 'Pick')[0].dispatch('click', {});
    expect(toggled).toHaveLength(1);
  });
});

describe('startup CSS: the anchor card edge (iteration 6)', () => {
  const css = readFileSync(join(process.cwd(), 'src/style.css'), 'utf8');
  const ruleFor = (selector: string): string => {
    const start = css.indexOf(selector + ' {');
    expect(start, selector).toBeGreaterThanOrEqual(0);
    return css.slice(start, css.indexOf('}', start));
  };

  it('marks a Booked plan with a slim left edge accent, never a full border', () => {
    // Set G judging: the 3px violet border on all four sides was
    // the loudest element on the summary screen and read as a
    // selection state.
    const card = ruleFor('.startup__anchorcard');
    expect(card).toContain('border-left: 5px solid');
    expect(card).not.toContain('border: 3px');
    expect(css).not.toContain('border: 3px solid #7a5fb5');
    // The role layer recolors the accent, not a full border.
    const roles = css.slice(css.indexOf('/* --- Startup: semantic roles'));
    const roleCard = roles.slice(
      roles.indexOf('.startup__anchorcard {'),
      roles.indexOf('}', roles.indexOf('.startup__anchorcard {')),
    );
    expect(roleCard).toContain('border-left-color: var(--role-booking)');
    expect(roleCard).not.toContain('border-color');
  });

  it('the status word and its lock take the booking role color', () => {
    expect(ruleFor('.startup__status')).toContain('text-transform: uppercase');
    expect(ruleFor('.startup__lock')).toContain('width: 11px');
  });
});
