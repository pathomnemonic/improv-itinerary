// Structured fixture for a fictional Andes and Altiplano trip, invented
// as sample data. Every person, place, business, booking, and date in
// this fixture family is fabricated; nothing here describes a real
// traveler's plans. Three representative days are converted in full:
// Fri Mar 12 (a bench heavy slow day), Sun Mar 21 (a flight day with an
// evening decision branch), and Fri Mar 26 (the Northgate interview
// day, with the setup test decision branch). The full conversion of
// every day is a handoff task; see BUILDLOG.md.

import type { Branch, Check, Day, Item, Trip } from '../core/types';

export interface FixtureData {
  trip: Trip;
  days: Day[];
  items: Item[];
  branches: Branch[];
  checks: Check[];
}

const CREATED = '2026-11-28T00:00:00.000Z';
const AUTHOR = 'maya';
const TRIP_ID = 'trip-andes';

// Rebuilt from scratch by every buildAndesFixture call, so two builds
// never share ordering or id state.
const orderByDay = new Map<string, number>();
let checkSeq = 0;
function nextOrder(dayId: string): number {
  const next = (orderByDay.get(dayId) ?? 0) + 10;
  orderByDay.set(dayId, next);
  return next;
}

type ItemPatch = Partial<Item>;

// nextOrder is called once per item, so the id suffix equals sortOrder.
function makeItem(dayId: string, patch: ItemPatch): Item {
  const order = nextOrder(dayId);
  return {
    id: patch.id ?? 'item-' + dayId + '-' + order,
    tripId: TRIP_ID,
    dayId,
    kind: patch.kind ?? 'anchor',
    title: patch.title ?? '',
    notes: patch.notes ?? '',
    startMin: patch.startMin ?? null,
    endMin: patch.endMin ?? null,
    durationMin: patch.durationMin ?? null,
    leaveByBufferMin: patch.leaveByBufferMin ?? null,
    conditions: patch.conditions ?? null,
    booking: patch.booking ?? null,
    branchId: patch.branchId ?? null,
    branchOptionId: patch.branchOptionId ?? null,
    status: 'planned',
    sortOrder: order,
    costAmount: patch.costAmount ?? null,
    costCurrency: patch.costCurrency ?? null,
    createdBy: AUTHOR,
    visibility: 'private',
    createdAtISO: CREATED,
  };
}

function makeCheck(patch: Partial<Check>): Check {
  return {
    id: patch.id ?? 'check-andes-' + String(++checkSeq),
    tripId: TRIP_ID,
    dayId: patch.dayId ?? null,
    itemId: patch.itemId ?? null,
    title: patch.title ?? '',
    deadline: patch.deadline ?? '',
    done: false,
    createdBy: AUTHOR,
    createdAtISO: CREATED,
  };
}

export function buildAndesFixture(): FixtureData {
  orderByDay.clear();
  checkSeq = 0;
  const trip: Trip = {
    id: TRIP_ID,
    fixture: true,
    title: 'Andes and Altiplano',
    startDate: '2027-03-07',
    endDate: '2027-03-29',
    destinations: ['Lima', 'Cusco', 'Arequipa', 'Puno', 'La Paz', 'Sucre', 'Cuenca'],
    createdBy: AUTHOR,
    createdAtISO: CREATED,
  };

  const mar12: Day = { id: 'day-2027-03-12', tripId: TRIP_ID, date: '2027-03-12', title: 'Lima slow day', note: '' };
  const mar21: Day = { id: 'day-2027-03-21', tripId: TRIP_ID, date: '2027-03-21', title: 'Fly to Sucre', note: '' };
  const mar26: Day = { id: 'day-2027-03-26', tripId: TRIP_ID, date: '2027-03-26', title: 'Northgate interview day', note: '' };

  const skylineBranch: Branch = {
    id: 'branch-mar12-skyline',
    tripId: TRIP_ID,
    dayId: mar12.id,
    label: 'Skyline pick, at most one of the two runs on this stay',
    scope: 'evening',
    options: [
      { id: 'skywalk', label: 'the sky deck' },
      { id: 'rooftop', label: 'Rooftop drink' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };

  const mar21Branch: Branch = {
    id: 'branch-mar21-evening',
    tripId: TRIP_ID,
    dayId: mar21.id,
    label: 'Evening shape',
    scope: 'evening',
    options: [
      { id: 'standard', label: 'Dinner first' },
      { id: 'puppets', label: 'Puppet show first' },
    ],
    selectedOptionId: 'standard',
    createdBy: AUTHOR,
  };

  const mar26Branch: Branch = {
    id: 'branch-mar26-setup',
    tripId: TRIP_ID,
    dayId: mar26.id,
    label: 'Setup test outcome',
    scope: 'day',
    options: [
      { id: 'normal', label: 'Setup test passes' },
      { id: 'failed', label: 'Setup test fails, relocate' },
    ],
    selectedOptionId: 'normal',
    createdBy: AUTHOR,
  };

  const items: Item[] = [
    // Fri Mar 12, Lima slow day.
    makeItem(mar12.id, {
      title: 'Late wake and brunch near the hostel',
      startMin: 570,
      notes: 'On the Lurin valley branch, breakfast before departure replaces this brunch.',
    }),
    makeItem(mar12.id, {
      title: 'Santo Domingo Convent massage school visit',
      startMin: 840,
      endMin: 915,
      notes: 'One hour Peruvian massage inside the temple complex. Walk in only. Join the queue by about 1:45 PM.',
    }),
    makeItem(mar12.id, {
      title: 'Peru prep and packing block',
      startMin: 960,
      endMin: 1050,
      notes: 'Crisp US dollars and one passport photo ready for the visa on arrival. The Machu Picchu pass is bought inside this block.',
    }),
    makeItem(mar12.id, {
      title: 'Last Lima dinner in the Barranco and Chorrillos area',
      notes: 'Or the hostel crew pick. Boat noodles or crab curry as the named dish ideas.',
    }),
    makeItem(mar12.id, {
      kind: 'bench',
      title: 'Barranco and Chorrillos walking circuit',
      durationMin: 180,
      conditions: { note: 'Ends on site by about 1:00 PM and goes direct to Santo Domingo Convent. Brunch folds into the circuit.' },
    }),
    makeItem(mar12.id, {
      kind: 'bench',
      title: 'the Lurin valley cycling',
      durationMin: 300,
      conditions: { energy: 'high', note: 'Early start only. Latest start about 7:30 AM for the full five hour form. Overrides the late wake.' },
    }),
    makeItem(mar12.id, {
      kind: 'bench',
      title: 'the sky deck',
      durationMin: 60,
      branchId: skylineBranch.id,
      branchOptionId: 'skywalk',
      notes: 'Evening skyline visit with timed entry. Book ahead. Total time out is roughly two to three hours with transfers.',
    }),
    makeItem(mar12.id, {
      kind: 'bench',
      title: 'One rooftop drink at a mid tier rooftop',
      branchId: skylineBranch.id,
      branchOptionId: 'rooftop',
      notes: 'One visit for the whole Lima stay. Venue, dress, and any minimum spend are pinned in the verification pass.',
    }),
    makeItem(mar12.id, {
      kind: 'bench',
      title: 'Guided mototaxi food tour',
      durationMin: 240,
      notes: 'Book ahead. Departs in the evening and supplies dinner. The hostel evening social can still be joined afterward.',
    }),
    makeItem(mar12.id, {
      kind: 'bench',
      title: 'the night market',
      durationMin: 105,
      conditions: { note: 'Food tour alternative, and the fallback if the tour is cancelled on the day. Current location to confirm first.' },
    }),
    makeItem(mar12.id, {
      kind: 'bench',
      title: 'Whatever Llama House is running this evening',
      notes: 'The hostel social item. Sits outside the one evening optional cap.',
    }),

    // Sun Mar 21, fly to Sucre.
    makeItem(mar21.id, {
      kind: 'booking',
      title: 'SA317 La Paz to Sucre',
      startMin: 580,
      endMin: 710,
      leaveByBufferMin: 120,
      costAmount: 74,
      costCurrency: 'USD',
      booking: {
        subtype: 'flight',
        provider: 'SkyAndes',
        reference: 'TESTC3',
        address: 'El Alto Terminal 1',
        cutoffs: [
          { label: 'At the terminal by', atISO: '2027-03-21T07:40:00' },
          { label: 'Online check-in closes', atISO: '2027-03-20T22:00:00-04:00' },
        ],
        carrier: 'SA',
        carrierName: 'SkyAndes',
        flightNumber: 'SA317',
        fromCode: 'LPB',
        toCode: 'SRE',
        fromCity: 'La Paz',
        toCity: 'Sucre',
        terminal: '1',
        departureUtc: '2027-03-21T13:40:00.000Z',
        arrivalUtc: '2027-03-21T15:50:00.000Z',
      },
    }),
    makeItem(mar21.id, { title: 'Wake, packed and checked out the night before', startMin: 345 }),
    makeItem(mar21.id, {
      title: 'Leave The Burrow for El Alto',
      startMin: 400,
      endMin: 460,
      notes: 'At the terminal by about 7:40 AM. Pack and dress to meet the 7 kg cabin limit.',
    }),
    makeItem(mar21.id, {
      title: 'Land Sucre Alcantari, Bus 86 into the Old Town',
      startMin: 710,
      endMin: 800,
      notes: 'the ride app only if the bus timing is dire.',
    }),
    makeItem(mar21.id, {
      kind: 'booking',
      title: 'Wild Rooster Sucre',
      costAmount: 58,
      costCurrency: 'USD',
      booking: {
        subtype: 'hotel',
        provider: 'Hostelworld',
        reference: '000000-000000001',
        address: '',
        cutoffs: [{ label: 'Free cancellation before', atISO: '2027-03-17' }],
        checkInDate: '2027-03-21',
        checkOutDate: '2027-03-26',
        nights: 5,
        roomType: 'Superior 8 Bed Mixed Dorm Ensuite',
      },
    }),
    makeItem(mar21.id, {
      title: 'Hostel beer and social at Wild Rooster Sucre',
      startMin: 1110,
      endMin: 1140,
      notes: 'Kept brief on arrival night.',
    }),
    makeItem(mar21.id, {
      title: 'Mondongo dinner at Casa Mondongo',
      startMin: 1140,
      endMin: 1200,
      branchId: mar21Branch.id,
      branchOptionId: 'standard',
      notes: 'On a side street just south of the Old Town.',
    }),
    makeItem(mar21.id, {
      kind: 'bench',
      title: 'Municipal Puppet Theatre, the 8:00 PM show',
      startMin: 1200,
      endMin: 1250,
      branchId: mar21Branch.id,
      branchOptionId: 'puppets',
      notes: 'Book ahead, reserve that showtime. On this branch the mondongo dinner moves to after the show.',
    }),
    makeItem(mar21.id, {
      title: 'Mondongo dinner near the theatre',
      startMin: 1260,
      endMin: 1320,
      branchId: mar21Branch.id,
      branchOptionId: 'puppets',
      notes: 'At a spot that confirms service after the performance, identified during the afternoon.',
    }),
    makeItem(mar21.id, {
      kind: 'bench',
      title: 'Old Town walk and Plaza 25 de Mayo with the plaza chapel',
      durationMin: 210,
      conditions: { note: 'Depends on a smooth landing and check in. Includes a first coffee at Cafe Mirador.' },
    }),
    makeItem(mar21.id, {
      kind: 'bench',
      title: 'Single cafe stop for coffee at Cafe Mirador',
      durationMin: 60,
      conditions: { energy: 'low', note: 'The shorter, lower effort form of the walk.' },
    }),
    makeItem(mar21.id, {
      kind: 'bench',
      title: 'Weekend walking street and night market',
      notes: 'Runs late, after dinner. Mar 21 is a Sunday. Local beer on the corner belongs to this same stretch.',
    }),

    // Fri Mar 26, Northgate interview day.
    makeItem(mar26.id, {
      kind: 'booking',
      title: 'Alcantari Airport Hotel',
      costAmount: 41,
      costCurrency: 'USD',
      booking: {
        subtype: 'hotel',
        provider: 'Expedia',
        reference: '70000000000001',
        address: '',
        cutoffs: [{ label: 'Free cancellation until', atISO: '2027-03-23' }],
        checkInDate: '2027-03-26',
        checkOutDate: '2027-03-27',
        nights: 1,
        roomType: 'Single Room, Garden View',
      },
    }),
    makeItem(mar26.id, {
      title: 'Wake',
      startMin: 540,
      notes: 'First job: reconfirm the interview time against the original invite.',
    }),
    makeItem(mar26.id, {
      title: 'Brunch, eaten properly, then buy the desk supplies',
      startMin: 660,
      endMin: 720,
      notes: 'Water, a light snack for the 1:30 AM finish, tissues, and one substantial ready to eat meal held safely for the failed test branch.',
    }),
    makeItem(mar26.id, {
      title: 'Check out of Wild Rooster Sucre, the packed bag stays with her',
      notes: 'Nothing is left behind after the move. Tomorrow departs from the Alcantari Lodge before dawn.',
    }),
    makeItem(mar26.id, {
      title: 'Move to the Alcantari airport hotel and check in',
      startMin: 870,
      endMin: 900,
      notes: 'Laptop on the desk, top half laid out.',
    }),
    makeItem(mar26.id, {
      title: 'Full setup test done by this time',
      startMin: 1020,
      endMin: 1020,
      notes: 'Connection, camera, audio, lighting. This is the keeper deadline.',
    }),
    makeItem(mar26.id, {
      title: 'Early dinner, familiar food only',
      startMin: 1050,
      endMin: 1110,
      branchId: mar26Branch.id,
      branchOptionId: 'normal',
    }),
    makeItem(mar26.id, {
      title: 'SA541 check in if its 24 hour window opens at 6:00 PM',
      startMin: 1080,
      endMin: 1080,
      branchId: mar26Branch.id,
      branchOptionId: 'normal',
    }),
    makeItem(mar26.id, {
      title: 'Rest and nap block in the room',
      startMin: 1110,
      endMin: 1200,
      branchId: mar26Branch.id,
      branchOptionId: 'normal',
      notes: 'Alarm set, phone on do not disturb.',
    }),
    makeItem(mar26.id, {
      title: 'Eat the ready to eat meal bought at midday',
      branchId: mar26Branch.id,
      branchOptionId: 'failed',
      notes: 'Eat first, from food already on hand, then relocate at once.',
    }),
    makeItem(mar26.id, {
      title: 'Relocate to a fallback quiet hotel near the airport and retest',
      startMin: 1050,
      endMin: 1170,
      branchId: mar26Branch.id,
      branchOptionId: 'failed',
      notes: 'Never the hostel. A phone hotspot fixes connectivity only, not noise, light, or workspace.',
    }),
    makeItem(mar26.id, {
      title: 'SA541 check in at 6:00 PM, from the new room or the phone',
      startMin: 1080,
      endMin: 1080,
      branchId: mar26Branch.id,
      branchOptionId: 'failed',
    }),
    makeItem(mar26.id, {
      title: 'In the room, settled, top half on',
      startMin: 1230,
      endMin: 1230,
      notes: 'Laptop plugged in, headphones on, water at hand, phone silent face down.',
    }),
    makeItem(mar26.id, {
      title: 'Northgate interview by video',
      startMin: 1260,
      endMin: 1530,
      notes: '9:00 PM to 1:30 AM Sucre time, 9:00 PM to 1:30 AM Eastern. Before bed, set a backup alarm for the departure wake.',
    }),
    makeItem(mar26.id, {
      kind: 'bench',
      title: 'A long massage near the hostel',
      durationMin: 90,
      conditions: { note: 'Slot about noon, treatment finished by about 1:30 PM, well before the move to the Alcantari Lodge.' },
    }),
    makeItem(mar26.id, {
      kind: 'bench',
      title: 'Slow coffee by La Recoleta',
      conditions: { note: 'Morning only. A coffee stop only; it does not repeat the Mar 22 La Recoleta visit.' },
    }),
    makeItem(mar26.id, {
      kind: 'bench',
      title: 'Rest, no plan at all',
      conditions: { energy: 'low', note: 'The default morning is a slow one by design.' },
    }),
  ];

  const checks: Check[] = [
    makeCheck({ id: 'check-visa-result', title: 'Check the Bolivia visa result on the portal', deadline: '2027-02-11' }),
    makeCheck({ id: 'check-student-guides', title: 'Send the student guides tour request', deadline: '2027-03-06' }),
    makeCheck({ id: 'check-machu-picchu-pass', title: 'Buy the Machu Picchu 3 day pass online, official seller only', deadline: '2027-03-12', dayId: mar12.id }),
    makeCheck({ id: 'check-peru-entry-form', title: 'File the Peru entry form and screenshot the QR code', deadline: '2027-03-12', dayId: mar12.id }),
    makeCheck({ id: 'check-sa771-checkin', title: 'Complete SA771 online check in', deadline: '2027-03-12', dayId: mar12.id }),
    makeCheck({ id: 'check-sa317-terminal', title: 'Confirm the SA317 departure terminal at El Alto', deadline: '2027-03-20', dayId: mar21.id }),
    makeCheck({ id: 'check-mar21-bookings', title: 'Book the Tarabuco and Potosi day trips tonight, terms in writing', deadline: '2027-03-21', dayId: mar21.id }),
    makeCheck({ id: 'check-interview-time', title: 'Reconfirm the interview time against the original invite', deadline: '2027-03-26', dayId: mar26.id }),
    makeCheck({ id: 'check-boarding-passes', title: 'Screenshot both Mar 27 boarding passes', deadline: '2027-03-26', dayId: mar26.id }),
  ];

  return {
    trip,
    days: [mar12, mar21, mar26],
    items,
    branches: [skylineBranch, mar21Branch, mar26Branch],
    checks,
  };
}
