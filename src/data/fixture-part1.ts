// Structured fixture for the fictional Andes and Altiplano trip, part 1,
// invented as sample data. Every day from Sun Mar 7, 2027 through
// Sat Mar 13, 2027 is converted. Conventions follow
// fixture-andes.ts: fixed items are anchors or bookings, optionals are
// bench items, choices are Branch records joined through branchId and
// branchOptionId on the item, and untimed errands are Checks.
// Day start and end times are not stored; they derive from items.
//
// startMin and endMin are local wall clock minutes where the event happens.
// For flights, departureUtc and arrivalUtc are authoritative. SA104 crosses
// the date line, so its endMin is null and its arrival lives in arrivalUtc.
//
// Booking references, hotel providers, room types, airport codes, and costs
// are invented for the sample. They stay '' or null or are omitted.

import type { Branch, Check, Day, Item, Trip } from '../core/types';
import type { FixtureData } from './fixture-andes';

const CREATED = '2026-11-28T00:00:00.000Z';
const AUTHOR = 'maya';
const TRIP_ID = 'trip-andes';

const orderByDay = new Map<string, number>();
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

// Deterministic fallback id; every check below passes an explicit id anyway.
let checkCounter = 0;
function makeCheck(patch: Partial<Check>): Check {
  checkCounter += 1;
  return {
    id: patch.id ?? 'check-part1-' + checkCounter,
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

export function buildPart1Fixture(): FixtureData {
  orderByDay.clear();
  checkCounter = 0;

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

  const mar7: Day = { id: 'day-2027-03-07', tripId: TRIP_ID, date: '2027-03-07', title: 'Depart Denver', note: '' };
  const mar8: Day = {
    id: 'day-2027-03-08',
    tripId: TRIP_ID,
    date: '2027-03-08',
    title: 'Crossing the Pacific',
    note: 'Flight day; the flight crosses the international date line into Mar 9 local time.',
  };
  const mar9: Day = { id: 'day-2027-03-09', tripId: TRIP_ID, date: '2027-03-09', title: 'Panama City layover, land Lima', note: '' };
  const mar10: Day = {
    id: 'day-2027-03-10',
    tripId: TRIP_ID,
    date: '2027-03-10',
    title: 'Lima temples and the boxing',
    note:
      'The two Barrio Chino grazes in this plan are both fixed handbook items, on different nights and doing different jobs: Mar 9 is the arrival night graze, and tonight\'s graze is chained to the boxing. They are not a duplication. San Francisco Church is no longer on this day; it moved to Mar 13 as a fixed morning visit (load balance move 1). The Santo Domingo Convent massage school moved to the Mar 12 pampering slot; it does not fit between Santo Domingo Convent and lunch today.',
  };
  const mar11: Day = {
    id: 'day-2027-03-11',
    tripId: TRIP_ID,
    date: '2027-03-11',
    title: 'Trujillo day trip and the festival\'s Eve',
    note: 'Tomorrow is deliberately slow.',
  };
  const mar12: Day = {
    id: 'day-2027-03-12',
    tripId: TRIP_ID,
    date: '2027-03-12',
    title: 'Lima slow day',
    note:
      'Bench rule: pick ONE substantial daytime optional and ONE evening optional; the 4:00 to 5:30 PM block is reserved, and the fixed massage stands whichever optional is picked. Only one temple understudy runs, no understudy visit runs inside the massage or the prep block, and nothing is penciled into the hour between the massage and the prep block. Mar 12 is the festival\'s Day: what is checked on the day is whether the Barranco and Chorrillos businesses are open, and the bench picks are made with that answer in hand. This is an on the day check, not a new verification flag.',
  };
  const mar13: Day = {
    id: 'day-2027-03-13',
    tripId: TRIP_ID,
    date: '2027-03-13',
    title: 'Lima daytime, fly to Cusco',
    note: 'The 4:10 AM alarm is set for Mar 14, not for tonight. The big hostel night is still Mar 15.',
  };

  // Branches. selectedOptionId stays null; draft defaults are kept in labels.
  const mar9Layover: Branch = {
    id: 'branch-mar9-layover',
    tripId: TRIP_ID,
    dayId: mar9.id,
    label: 'Panama City layover shape',
    scope: 'block',
    options: [
      { id: 'airside', label: 'Stay airside (the default)' },
      { id: 'temple', label: 'Panama City city run, temple route' },
      { id: 'elephant', label: 'Panama City city run, Ancon Hill alternate' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };

  const mar9Evening: Branch = {
    id: 'branch-mar9-evening',
    tripId: TRIP_ID,
    dayId: mar9.id,
    label: 'Arrival evening food, by energy',
    scope: 'evening',
    options: [
      { id: 'graze', label: 'Barrio Chino (the main street) graze, if energy allows' },
      { id: 'streetdish', label: 'Otherwise one street dish near the hostel' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };

  const mar10RestSlot: Branch = {
    id: 'branch-mar10-restslot',
    tripId: TRIP_ID,
    dayId: mar10.id,
    label: 'Spare slot inside the 1:30 to 3:30 PM rest block',
    scope: 'block',
    options: [
      { id: 'park', label: 'Parque de la Muralla break' },
      { id: 'massage', label: 'Massage in the rest block' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };

  const mar10Evening: Branch = {
    id: 'branch-mar10-evening',
    tripId: TRIP_ID,
    dayId: mar10.id,
    label: 'Fights evening sequence',
    scope: 'evening',
    options: [
      { id: 'standard', label: 'Standard sequence, graze about 6:30 PM' },
      { id: 'fullcard', label: 'Full card form, graze about 5:45 PM' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };

  const mar11Station: Branch = {
    id: 'branch-mar11-station',
    tripId: TRIP_ID,
    dayId: mar11.id,
    label: 'Departure station, confirmed on Mar 10',
    scope: 'block',
    options: [
      { id: 'central-station', label: 'the central station' },
      { id: 'hualamphong', label: 'the old station' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };

  const mar11Island: Branch = {
    id: 'branch-mar11-island',
    tripId: TRIP_ID,
    dayId: mar11.id,
    label: 'Getting around the island',
    scope: 'day',
    options: [
      { id: 'bicycle', label: 'Rented bicycle (the booked plan)' },
      { id: 'tuktuk', label: 'Shared mototaxi circuit' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };

  const mar11Countdown: Branch = {
    id: 'branch-mar11-countdown',
    tripId: TRIP_ID,
    dayId: mar11.id,
    label: 'ONE countdown zone only',
    scope: 'evening',
    options: [
      { id: 'khaosan', label: 'the old town strip and the side lanes (the plan)' },
      { id: 'centralworld', label: 'the mall plaza (fixed alternative, only with the hostel group and a planned return)' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };

  const mar12Daytime: Branch = {
    id: 'branch-mar12-daytime',
    tripId: TRIP_ID,
    dayId: mar12.id,
    label: 'ONE substantial daytime optional',
    scope: 'block',
    options: [
      { id: 'talatnoi', label: 'Barranco and Chorrillos walking circuit' },
      { id: 'bangkrachao', label: 'the Lurin valley cycling, early start only' },
      { id: 'cerro', label: 'Temple understudy, Cerro San Cristobal form' },
      { id: 'convent', label: 'Temple understudy, Santo Domingo Convent grounds form' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };

  const mar12Massage: Branch = {
    id: 'branch-mar12-massage',
    tripId: TRIP_ID,
    dayId: mar12.id,
    label: 'Santo Domingo Convent massage school form',
    scope: 'block',
    options: [
      { id: 'outside', label: 'School branch outside the temple walls (preferred where confirmed open)' },
      { id: 'temple', label: 'School inside the temple complex' },
      { id: 'neighborhood', label: 'Neighborhood Peruvian massage (named fallback)' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };

  const mar12Evening: Branch = {
    id: 'branch-mar12-evening',
    tripId: TRIP_ID,
    dayId: mar12.id,
    label: 'ONE evening optional; SkyWalk and rooftop drink are one mutually exclusive pair for the stay',
    scope: 'evening',
    options: [
      { id: 'skywalk', label: 'the sky deck' },
      { id: 'rooftop', label: 'Rooftop drink' },
      { id: 'foodtour', label: 'Guided mototaxi food tour' },
      { id: 'joddfairs', label: 'the night market night market' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };

  const mar13Morning: Branch = {
    id: 'branch-mar13-morning',
    tripId: TRIP_ID,
    dayId: mar13.id,
    label: 'Morning block after San Francisco Church',
    scope: 'block',
    options: [
      { id: 'canal', label: 'river canal river boat' },
      { id: 'chatuchak', label: 'Gamarra Market' },
      { id: 'cooking', label: 'Peruvian cooking class, morning session' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };

  const mar13Dinner: Branch = {
    id: 'branch-mar13-dinner',
    tripId: TRIP_ID,
    dayId: mar13.id,
    label: 'Early dinner before the flight',
    scope: 'evening',
    options: [
      { id: 'hostel', label: 'Near the hostel, around the bag pickup' },
      { id: 'airport', label: 'the airport food court at Jorge Chavez' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };

  const items: Item[] = [
    // Sun Mar 7, depart Denver.
    makeItem(mar7.id, {
      title: 'At Denver Terminal 4',
      startMin: 1270,
      notes: 'By about 9:10 PM, ahead of the 10:30 PM boarding call.',
    }),
    makeItem(mar7.id, {
      kind: 'booking',
      title: 'SA104 Denver to Panama City',
      startMin: 1390,
      endMin: null,
      notes: 'Boarding call about 10:30 PM, passport and boarding pass in hand. Arrives Panama City 5:30 AM on Mar 9.',
      booking: {
        subtype: 'flight',
        provider: 'SkyAndes',
        reference: '',
        address: 'Denver Terminal 4',
        cutoffs: [
          { label: 'At the terminal by', atISO: '2027-03-07T21:10:00' },
          { label: 'Boarding call', atISO: '2027-03-07T22:30:00' },
        ],
        carrier: 'SA',
        carrierName: 'SkyAndes',
        flightNumber: 'SA104',
        fromCity: 'Denver',
        toCity: 'Panama City',
        terminal: '4',
        departureUtc: '2027-03-08T06:10:00.000Z',
        arrivalUtc: '2027-03-08T21:30:00.000Z',
      },
    }),
    makeItem(mar7.id, { title: 'Sleep in the air' }),

    // Mon Mar 8, crossing the Pacific.
    makeItem(mar8.id, {
      title: 'All day on SA104',
      notes: 'No ground day (date line crossed).',
    }),
    makeItem(mar8.id, {
      title: 'Sleep strategy: shift to Panama City time in the second half of the flight',
      notes: 'The Mar 9 layover call depends on getting 4 to 5 hours of sleep here.',
    }),

    // Tue Mar 9, Panama City layover, land Lima.
    makeItem(mar9.id, {
      title: 'Land Panama City, layover 8h20',
      startMin: 330,
    }),
    makeItem(mar9.id, {
      title: 'Find the SA205 gate and freshen up',
      branchId: mar9Layover.id,
      branchOptionId: 'airside',
    }),
    makeItem(mar9.id, {
      title: 'One sit down terminal meal',
      branchId: mar9Layover.id,
      branchOptionId: 'airside',
    }),
    makeItem(mar9.id, {
      title: 'Terminal walk',
      branchId: mar9Layover.id,
      branchOptionId: 'airside',
    }),
    makeItem(mar9.id, {
      title: 'Nap with an alarm for 12:15 PM',
      endMin: 735,
      branchId: mar9Layover.id,
      branchOptionId: 'airside',
    }),
    makeItem(mar9.id, {
      kind: 'bench',
      title: 'Panama City city run, morning: Airport MRT express to Panama City Main',
      durationMin: 210,
      branchId: mar9Layover.id,
      branchOptionId: 'temple',
      notes: 'About 3.5 hours in the city. The run is never stretched to fit opening hours.',
      conditions: {
        note: 'Only if she slept 4 to 5 hours on the flight and immigration is quick. Miss one hard time and the option ends.',
      },
    }),
    makeItem(mar9.id, {
      kind: 'bench',
      title: 'Panamanian breakfast',
      startMin: 435,
      branchId: mar9Layover.id,
      branchOptionId: 'temple',
    }),
    makeItem(mar9.id, {
      kind: 'bench',
      title: 'Casco Cathedral',
      startMin: 465,
      endMin: 510,
      branchId: mar9Layover.id,
      branchOptionId: 'temple',
    }),
    makeItem(mar9.id, {
      kind: 'bench',
      title: 'the old town lanes',
      startMin: 540,
      endMin: 600,
      branchId: mar9Layover.id,
      branchOptionId: 'temple',
      notes: 'A full visit covering both the outdoor street and lanes and the indoor exhibition rooms. The venue\'s official site confirms both are open on a Tuesday at that hour: outdoors 9:00 AM to 9:00 PM, indoors 9:00 AM to 6:00 PM, closed Mondays.',
      conditions: { dayOfWeek: 'Tuesday' },
    }),
    makeItem(mar9.id, {
      title: 'Hard time: MRT back by 10:45 AM',
      startMin: 645,
      endMin: 645,
      branchId: mar9Layover.id,
      branchOptionId: 'temple',
    }),
    makeItem(mar9.id, {
      title: 'Hard time: at the airport by 11:30 AM',
      startMin: 690,
      endMin: 690,
      branchId: mar9Layover.id,
      branchOptionId: 'temple',
    }),
    makeItem(mar9.id, {
      title: 'Hard time: at the gate by 12:45 PM',
      startMin: 765,
      endMin: 765,
      branchId: mar9Layover.id,
      branchOptionId: 'temple',
    }),
    makeItem(mar9.id, {
      kind: 'bench',
      title: 'Panama City city run, morning: Airport MRT express to Panama City Main',
      durationMin: 210,
      branchId: mar9Layover.id,
      branchOptionId: 'elephant',
      notes: 'About 3.5 hours in the city. The run is never stretched to fit opening hours.',
      conditions: {
        note: 'Only if she slept 4 to 5 hours on the flight and immigration is quick. The hard times bind this branch exactly as they bind the temple route. Miss one and the option ends.',
      },
    }),
    makeItem(mar9.id, {
      kind: 'bench',
      title: 'Panamanian breakfast',
      startMin: 435,
      branchId: mar9Layover.id,
      branchOptionId: 'elephant',
    }),
    makeItem(mar9.id, {
      kind: 'bench',
      title: 'Ancon Hill',
      durationMin: 120,
      branchId: mar9Layover.id,
      branchOptionId: 'elephant',
      notes: 'The hike up for the view over the city and Panama City 101, about 2 hours including the MRT. Replaces Casco Cathedral and Bopiliao on this branch.',
    }),
    makeItem(mar9.id, {
      title: 'Hard time: MRT back by 10:45 AM',
      startMin: 645,
      endMin: 645,
      branchId: mar9Layover.id,
      branchOptionId: 'elephant',
    }),
    makeItem(mar9.id, {
      title: 'Hard time: at the airport by 11:30 AM',
      startMin: 690,
      endMin: 690,
      branchId: mar9Layover.id,
      branchOptionId: 'elephant',
    }),
    makeItem(mar9.id, {
      title: 'Hard time: at the gate by 12:45 PM',
      startMin: 765,
      endMin: 765,
      branchId: mar9Layover.id,
      branchOptionId: 'elephant',
    }),
    makeItem(mar9.id, {
      kind: 'booking',
      title: 'SA205 Panama City to Lima',
      startMin: 830,
      endMin: 1005,
      booking: {
        subtype: 'flight',
        provider: 'SkyAndes',
        reference: '',
        address: '',
        cutoffs: [],
        carrier: 'SA',
        carrierName: 'SkyAndes',
        flightNumber: 'SA205',
        fromCity: 'Panama City',
        toCity: 'Lima',
        departureUtc: '2027-03-09T05:50:00.000Z',
        arrivalUtc: '2027-03-09T09:45:00.000Z',
      },
    }),
    makeItem(mar9.id, {
      title: 'Land Lima Jorge Chavez, into the city',
      startMin: 1005,
      notes: 'Immigration, ATM for soles, activate the Peru eSIM, the airport train into the city, then a taxi or the ride app for the last leg to Llama House.',
    }),
    makeItem(mar9.id, {
      kind: 'booking',
      title: 'Llama House Hostel, Lima',
      notes: 'Night 1 of 4.',
      booking: {
        subtype: 'hotel',
        provider: '',
        reference: '',
        address: '',
        cutoffs: [],
        checkInDate: '2027-03-09',
        checkOutDate: '2027-03-13',
        nights: 4,
      },
    }),
    makeItem(mar9.id, {
      title: 'Hostel event that night',
      notes: 'Only if energy and the arrival allow, gated in the same form as the graze beside it.',
    }),
    makeItem(mar9.id, {
      title: 'Barrio Chino (the main street) graze',
      startMin: 1200,
      branchId: mar9Evening.id,
      branchOptionId: 'graze',
    }),
    makeItem(mar9.id, {
      title: 'One street dish near the hostel',
      branchId: mar9Evening.id,
      branchOptionId: 'streetdish',
    }),
    makeItem(mar9.id, {
      title: 'Lay out temple clothes, alarm 7:30 AM, early bed',
    }),

    // Wed Mar 10, Lima temples and the boxing.
    makeItem(mar10.id, {
      title: 'Wake, temple clothes already laid out last night',
      startMin: 450,
      notes: 'A quick breakfast before departure, or a buy and carry breakfast eaten on the way that does not delay the palace opening.',
    }),
    makeItem(mar10.id, {
      title: 'Out the door for the palace opening',
      startMin: 485,
    }),
    makeItem(mar10.id, {
      title: 'Lima Cathedral and the palace at opening',
      startMin: 510,
      durationMin: 150,
      notes: 'Allow 2 to 2.5 hours. Dress code: long trousers and a sleeved top that is not transparent, and shoes removed where instructed; the current detailed requirements are part of the official verification pass.',
    }),
    makeItem(mar10.id, {
      title: 'Santo Domingo Convent',
      startMin: 660,
      durationMin: 90,
      notes: 'Allow 1 to 1.5 hours for the grounds.',
    }),
    makeItem(mar10.id, {
      title: 'Lunch at the market stalls',
      startMin: 765,
    }),
    makeItem(mar10.id, {
      title: 'Rest block at the hostel, out of the heat',
      startMin: 810,
      endMin: 930,
    }),
    makeItem(mar10.id, {
      kind: 'bench',
      title: 'Parque de la Muralla break',
      startMin: 810,
      endMin: 930,
      branchId: mar10RestSlot.id,
      branchOptionId: 'park',
      notes: 'Walkable from the hostel, free. Santichaiprakan because it sits in the hostel\'s own neighborhood: the big park and the park are across town from Banglamphu, and the transit out and back would eat the rest block.',
      conditions: {
        note: 'Inside the 1:30 to 3:30 PM rest block only; ends with it and does not extend into the evening, which belongs to the Barrio Chino graze and the boxing.',
      },
    }),
    makeItem(mar10.id, {
      kind: 'bench',
      title: 'Massage in the rest block',
      startMin: 810,
      endMin: 930,
      branchId: mar10RestSlot.id,
      branchOptionId: 'massage',
      conditions: { note: 'Inside the 1:30 to 3:30 PM rest block only.' },
    }),
    makeItem(mar10.id, {
      kind: 'bench',
      title: 'Cerro San Cristobal, late afternoon into sunset',
      startMin: 975,
      endMin: 1080,
      durationMin: 105,
      notes: 'In the slot freed by moving San Francisco Church to Mar 13. Leave the hostel about 4:15 to 4:30 PM, about 45 to 60 minutes on site, about 1.5 to 1.75 hours door to door, ends by about 5:45 to 6:00 PM, followed by the separately budgeted transfer to Barrio Chino. This is the one Cerro San Cristobal entry for the stay; the Mar 12 slot is only its alternate if it does not happen today. One visit total.',
      conditions: {
        note: 'Chains into the Barrio Chino graze with the transfer budgeted; it does not chain straight into the boxing. On the full card form, it shortens or chains straight into the 5:45 PM graze with almost no slack.',
      },
    }),
    makeItem(mar10.id, {
      title: 'Barrio Chino street food graze',
      startMin: 1110,
      endMin: 1170,
      branchId: mar10Evening.id,
      branchOptionId: 'standard',
    }),
    makeItem(mar10.id, {
      title: 'Depart for the Coliseo',
      startMin: 1170,
      branchId: mar10Evening.id,
      branchOptionId: 'standard',
    }),
    makeItem(mar10.id, {
      title: 'Arrive at the Coliseo',
      startMin: 1200,
      branchId: mar10Evening.id,
      branchOptionId: 'standard',
    }),
    makeItem(mar10.id, {
      title: 'Barrio Chino street food graze',
      startMin: 1065,
      endMin: 1125,
      branchId: mar10Evening.id,
      branchOptionId: 'fullcard',
    }),
    makeItem(mar10.id, {
      title: 'Depart for the Coliseo',
      startMin: 1125,
      endMin: 1140,
      branchId: mar10Evening.id,
      branchOptionId: 'fullcard',
      notes: 'Depart about 6:45 to 7:00 PM (see verification flag 4, verified).',
    }),
    makeItem(mar10.id, {
      title: 'Arrive at the Coliseo',
      startMin: 1170,
      branchId: mar10Evening.id,
      branchOptionId: 'fullcard',
    }),
    makeItem(mar10.id, {
      kind: 'booking',
      title: 'Live boxing at the Coliseo, the evening anchor',
      notes: '[book ahead now] The Mar 10 card is confirmed on the stadium\'s official site: a top traditional boxing event with eight bouts at five rounds per bout. Tickets are on sale now through the stadium\'s ticketing partner. No same night fallback: the Arena runs no card on Wednesday Mar 10, 2027, per its published schedule. When booked, post the plan to the Llama House desk or the hostel group so other guests can join, and buy adjacent seats for anyone who does.',
      booking: {
        subtype: 'other',
        provider: '',
        reference: '',
        address: '',
        cutoffs: [{ label: 'Gates open', atISO: '2027-03-10T17:00:00' }],
      },
    }),
    makeItem(mar10.id, {
      title: 'Straight back to the hostel after the boxing, lights out on return',
      notes: 'Explicit cutoff: nothing added after the boxing, ahead of tomorrow\'s early wake (5:45 AM, or about 6:15 AM on the old station form).',
    }),
    // Thu Mar 11, Trujillo day trip and the festival night.
    makeItem(mar11.id, {
      title: 'Wake',
      startMin: 345,
      branchId: mar11Station.id,
      branchOptionId: 'central-station',
    }),
    makeItem(mar11.id, {
      title: 'Leave for the central station',
      startMin: 375,
      branchId: mar11Station.id,
      branchOptionId: 'central-station',
    }),
    makeItem(mar11.id, {
      title: 'Wake',
      startMin: 375,
      branchId: mar11Station.id,
      branchOptionId: 'hualamphong',
    }),
    makeItem(mar11.id, {
      title: 'Leave for the old station',
      startMin: 405,
      branchId: mar11Station.id,
      branchOptionId: 'hualamphong',
      notes: 'Leave time shifted by the same half hour as the wake.',
    }),
    makeItem(mar11.id, {
      kind: 'booking',
      title: 'Train to Trujillo',
      startMin: 450,
      durationMin: 120,
      notes: '1 to 2 hours. Bought ahead through the official national railway channel once the station is confirmed on Mar 10, outbound and the 5:30 PM return. The ahead purchase names a reservable service where one is offered online; ordinary services that cannot be booked ahead stay a station purchase, which is then the plan for those trains. Buying at the station on the day is otherwise the fallback only.',
      booking: {
        subtype: 'transport',
        provider: 'the national railway',
        reference: '',
        address: '',
        cutoffs: [],
      },
    }),
    makeItem(mar11.id, {
      title: 'Arrive Trujillo, per the booked service',
      startMin: 540,
      endMin: 570,
    }),
    makeItem(mar11.id, {
      title: 'Cross to the island, rent a bicycle for the day',
      branchId: mar11Island.id,
      branchOptionId: 'bicycle',
    }),
    makeItem(mar11.id, {
      kind: 'bench',
      title: 'Shared mototaxi circuit instead of the bicycle',
      branchId: mar11Island.id,
      branchOptionId: 'tuktuk',
      notes: 'Per vehicle. Replaces the rental; nothing else changes.',
      conditions: { note: 'Only if cycling feels wrong.' },
    }),
    makeItem(mar11.id, {
      title: 'Chan Chan',
      durationMin: 40,
      notes: 'First on the loop, 30 to 40 minutes. Pay per site, or the combined ticket if currently sold; verify on site. The four ticketed sites on this loop are Chan Chan, Huaca de la Luna, El Brujo, and Huaca del Dragon; the adobe pyramid carries no ticket.',
    }),
    makeItem(mar11.id, { title: 'Huaca de la Luna' }),
    makeItem(mar11.id, { title: 'El Brujo with the chapel' }),
    makeItem(mar11.id, { title: 'the adobe pyramid', notes: 'Carries no ticket.' }),
    makeItem(mar11.id, {
      title: 'Lunch by the river or market, shade, off the bike',
      startMin: 750,
      endMin: 795,
      notes: 'The Trujillo specialties are the order: grilled river prawns or boat noodles, plus roti sai mai bought to carry on the train.',
    }),
    makeItem(mar11.id, {
      title: 'Huaca del Dragon, the day\'s final temple stop',
      startMin: 840,
      notes: 'In full afternoon sun at that hour.',
    }),
    makeItem(mar11.id, {
      title: 'Return the bicycle',
      startMin: 990,
      branchId: mar11Island.id,
      branchOptionId: 'bicycle',
    }),
    makeItem(mar11.id, {
      kind: 'booking',
      title: 'Train back to Lima',
      startMin: 1050,
      notes: 'Bought ahead with the outbound, under the same reservable or ordinary service rule.',
      booking: {
        subtype: 'transport',
        provider: 'the national railway',
        reference: '',
        address: '',
        cutoffs: [],
      },
    }),
    makeItem(mar11.id, {
      title: 'Back at the hostel, shower, dinner',
      startMin: 1170,
      endMin: 1215,
      notes: 'On the return to the hostel, check whether Llama House itself is running any in house festival night gathering, before committing to a countdown zone. Go with the hostel crowd if one forms.',
    }),
    makeItem(mar11.id, {
      title: 'Midnight fireworks at the old town strip and the side lanes',
      startMin: 1440,
      endMin: 1440,
      branchId: mar11Countdown.id,
      branchOptionId: 'khaosan',
      notes: 'Walkable from Llama House.',
    }),
    makeItem(mar11.id, {
      title: 'Midnight fireworks at the mall plaza',
      startMin: 1440,
      endMin: 1440,
      branchId: mar11Countdown.id,
      branchOptionId: 'centralworld',
      notes: 'Taken only with the hostel group and with a planned return; without both, the zone is the old town strip and the side lanes.',
    }),

    // Fri Mar 12, Lima slow day.
    makeItem(mar12.id, {
      title: 'Late wake and brunch near the hostel',
      startMin: 570,
      notes: 'On the Lurin valley branch, breakfast before departure replaces this brunch. On the Barranco branch, brunch folds into the circuit.',
    }),
    makeItem(mar12.id, {
      kind: 'bench',
      title: 'Barranco and Chorrillos walking circuit',
      endMin: 780,
      durationMin: 180,
      branchId: mar12Daytime.id,
      branchOptionId: 'talatnoi',
      notes: '2.5 to 3 hours. Brunch is taken at Barranco\'s cafes and food stalls inside the circuit\'s hours, so no separate brunch stop sits between the 9:30 AM wake and the circuit. The earlier end is met by starting the circuit earlier or by taking the shorter end of its duration range.',
      conditions: {
        note: 'Ends on site by about 1:00 to 1:15 PM and goes direct to Santo Domingo Convent, with no hostel return, so the queue at the massage school is joined by about 1:45 PM.',
      },
    }),
    makeItem(mar12.id, {
      kind: 'bench',
      title: 'Barranco lanes and riverfront walk, partial closure form',
      endMin: 780,
      branchId: mar12Daytime.id,
      branchOptionId: 'talatnoi',
      notes: 'With whichever food or coffee stops are open.',
      conditions: {
        note: 'Only if the lanes\' businesses are partly closed on the festival\'s Day. Still finishes on site by about 1:00 to 1:15 PM and goes directly to Santo Domingo Convent.',
      },
    }),
    makeItem(mar12.id, {
      kind: 'bench',
      title: 'the Lurin valley cycling',
      durationMin: 300,
      branchId: mar12Daytime.id,
      branchOptionId: 'bangkrachao',
      notes: '4 to 5 hours. Breakfast before departure replaces the fixed 9:30 AM brunch, which does not also happen; lunch sits inside the outing. Back at the hostel with the return completed in time to leave toward Santo Domingo Convent by about 1:00 PM, so the queue is joined by about 1:45 PM. The return is set by that 1:00 PM departure rather than a 1:30 PM hostel return, because fifteen minutes is not a dependable allowance for the hostel to Santo Domingo Convent transfer.',
      conditions: {
        note: 'Early start only, overriding the 9:30 AM late wake. About 7:30 AM at the latest for the full five hour form. An 8:00 AM start caps the outing at the 4 to 4.5 hour form. A shorter confirmed form may leave later inside that boundary, and no form leaves earlier than its route requires.',
      },
    }),
    makeItem(mar12.id, {
      kind: 'bench',
      title: 'Cerro San Cristobal, temple understudy',
      startMin: 645,
      endMin: 735,
      durationMin: 90,
      branchId: mar12Daytime.id,
      branchOptionId: 'cerro',
      notes: '60 to 90 minutes at an easy pace. The stated path runs direct from Cerro San Cristobal toward the Santo Domingo Convent area, with a lunch stop on the way allowed. A hostel return remains the alternative on this form, completed in time to leave toward Santo Domingo Convent by about 1:00 PM. It chains into nothing on site. If picked, the Santo Domingo Convent grounds form does not run.',
      conditions: { note: 'Only if the Cerro San Cristobal was not done on Mar 10. One visit total.' },
    }),
    makeItem(mar12.id, {
      kind: 'bench',
      title: 'Santo Domingo Convent grounds, temple understudy',
      startMin: 765,
      endMin: 815,
      branchId: mar12Daytime.id,
      branchOptionId: 'convent',
      notes: 'Chains straight into the fixed massage in the same complex, with no hostel return in between. Ends by about 1:35 PM so the queue at the school is joined by about 1:45 PM. If picked, it counts in full as the day\'s one substantial daytime optional, and the Cerro San Cristobal form does not run.',
      conditions: { note: 'Only if the Mar 10 visit there was cut short.' },
    }),
    makeItem(mar12.id, {
      title: 'Santo Domingo Convent massage school, branch outside the temple walls',
      startMin: 840,
      endMin: 915,
      branchId: mar12Massage.id,
      branchOptionId: 'outside',
      notes: 'The preferred form where it is confirmed open on the day and offers the same school massage, because it needs no temple ticket. Join the queue by about 1:45 PM.',
    }),
    makeItem(mar12.id, {
      title: 'Santo Domingo Convent massage school visit, inside the temple complex',
      startMin: 840,
      endMin: 915,
      branchId: mar12Massage.id,
      branchOptionId: 'temple',
      notes: 'Fixed relocated item, moved here from Mar 10, pinned to this clock time, finishing about 3:00 to 3:15 PM. One hour Peruvian massage, walk in only, no booking. Arrive at the school and join the queue by about 1:45 PM. The fallback form if the outside branch is not confirmed; it may mean paying the Santo Domingo Convent entry again after the Mar 10 visit. The afternoon cooking class does not run on Mar 12.',
    }),
    makeItem(mar12.id, {
      title: 'Neighborhood Peruvian massage, the named fallback',
      durationMin: 120,
      branchId: mar12Massage.id,
      branchOptionId: 'neighborhood',
      notes: '1 to 2 hours, ending in time to be back at the hostel by 4:00 PM for the prep block. Fires on two grounds only: the school is closed that day, or the queue cannot start a treatment by about 2:15 PM. It never fires because another activity crowded the massage out.',
    }),
    makeItem(mar12.id, {
      title: 'Peru prep and packing block',
      startMin: 960,
      endMin: 1050,
      notes: 'Keeper block, reserved. Crisp undamaged US dollars ready for the visa on arrival, plus one passport photo carried as a precaution; file the Peru e-Arrival and screenshot the QR code; buy the Machu Picchu 3 day pass online with a Mar 14 start date [book ahead, official seller only]; pack the bag fully inside this block.',
    }),
    makeItem(mar12.id, {
      title: 'Last Lima dinner in the Barranco and Chorrillos area',
      notes: 'No fixed dinner booking. Or the hostel crew\'s pick. If neither the mototaxi food tour nor a hostel group plan is locked, boat noodles or crab curry as the named dish ideas. Barrio Chino is not the default a third time; the Mar 9 arrival graze and the Mar 10 pre fights graze already cover it. No separate dinner is planned alongside the food tour.',
    }),
    makeItem(mar12.id, {
      kind: 'bench',
      title: 'the sky deck',
      durationMin: 180,
      branchId: mar12Evening.id,
      branchOptionId: 'skywalk',
      notes: '[book ahead, timed entry] Evening skyline visit. About 1 hour on site; allow roughly 2 to 3 hours in total including transfers and entry, refined once the dinner route and the timed ticket are chosen. It is not a promised sunset.',
      conditions: { note: 'One mutually exclusive pair with the rooftop drink: at most one of the two runs on this stay, never both.' },
    }),
    makeItem(mar12.id, {
      kind: 'bench',
      title: 'One rooftop drink at a mid tier rooftop',
      branchId: mar12Evening.id,
      branchOptionId: 'rooftop',
      notes: 'One visit for the whole Lima stay. The venue, its door to door duration, its dress requirements, and whether reservations, entry fees, or a minimum spend apply are all pinned in the verification pass, with a preference for a venue that chains sensibly with the chosen dinner.',
      conditions: { note: 'One mutually exclusive pair with the SkyWalk: at most one of the two runs on this stay, never both.' },
    }),
    makeItem(mar12.id, {
      kind: 'bench',
      title: 'Guided mototaxi food tour',
      startMin: 1080,
      durationMin: 240,
      branchId: mar12Evening.id,
      branchOptionId: 'foodtour',
      notes: '[book ahead] About 4 hours. Departs in the evening, about 6:00 to 7:30 PM, not at midnight. Supplies that evening\'s dinner. Its running on the festival\'s Day is confirmed at booking; the only on the day step is a reconfirmation of the evening timing. The hostel evening social can still be joined afterward if energy allows.',
      conditions: { note: 'If the operator cancels on the day, the night market night market is the fallback evening.' },
    }),
    makeItem(mar12.id, {
      kind: 'bench',
      title: 'the night market night market',
      durationMin: 120,
      branchId: mar12Evening.id,
      branchOptionId: 'joddfairs',
      notes: '1.5 to 2 hours, walk in. At its one current location, the night market Ratchada on the main avenue beside Big C the avenue, about three minutes from MRT the cultural centre, Exit 4, open daily from about 5:00 PM to about 1:00 AM. The original Rama 9 site is closed (see verification flag 19, verified).',
      conditions: { note: 'The food tour alternative, and the fallback if the tour is cancelled on the day.' },
    }),
    makeItem(mar12.id, {
      kind: 'bench',
      title: 'Whatever Llama House is running this evening',
      notes: 'The hostel social item. Sits outside the one evening optional cap.',
    }),

    // Sat Mar 13, Lima daytime, fly to Cusco.
    makeItem(mar13.id, {
      title: 'Check out and put the bag in hostel storage',
      notes: 'Before San Francisco Church, not after, because the canal block runs past the hostel\'s roughly 11:00 AM checkout. Arranged with the hostel on Mar 12 evening; the word at the desk this morning is a reconfirmation only, not a second arranging path.',
    }),
    makeItem(mar13.id, {
      title: 'Breakfast before San Francisco Church, at the hostel or on the way',
      notes: 'So the morning does not run empty to the branch lunches.',
    }),
    makeItem(mar13.id, {
      title: 'San Francisco Church at opening',
      startMin: 480,
      endMin: 540,
      notes: 'Fixed morning visit, moved here from Mar 10 (load balance move 1). Runs first whichever morning branch is taken; no branch replaces it.',
    }),
    makeItem(mar13.id, {
      kind: 'bench',
      title: 'river canal river boat',
      durationMin: 120,
      branchId: mar13Morning.id,
      branchOptionId: 'canal',
      notes: '1.5 to 2 hours, same side of the river as San Francisco Church. The master entry for the canal boat: one visit only in the whole stay. Before departure, agree the total price, the route, and the stop durations with the boatman; take a shared boat if one is available without a long wait, and compare the private quote before committing. the artists house (the artists house) only as a late morning canal stop if the boat passes it, inside the canal block cap; there is no 2:00 PM show item.',
      conditions: { note: 'Cap the canal stops about 12:30 to 1:00 PM so the afternoon stays safe.' },
    }),
    makeItem(mar13.id, {
      kind: 'bench',
      title: 'Lunch at Surquillo Market or the Barranco neighborhood',
      branchId: mar13Morning.id,
      branchOptionId: 'canal',
      notes: 'Both on the Thonburi side; pairs with the canal branch.',
    }),
    makeItem(mar13.id, {
      kind: 'bench',
      title: 'Gamarra Market',
      startMin: 600,
      endMin: 750,
      branchId: mar13Morning.id,
      branchOptionId: 'chatuchak',
      notes: 'Full weekend form. The alternative to the canal block, never a replacement for the fixed San Francisco Church visit. It was the handbook\'s Mar 13 morning plan; the placement came from the round two load balancing Maya approved. No gift buying (7 kg rule).',
      conditions: {
        dayOfWeek: 'Saturday',
        note: 'The return yields at once to the 2:45 PM bag pickup and the 3:30 PM airport departure.',
      },
    }),
    makeItem(mar13.id, {
      title: 'Lunch near the market or on the return to the hostel',
      branchId: mar13Morning.id,
      branchOptionId: 'chatuchak',
    }),
    makeItem(mar13.id, {
      kind: 'bench',
      title: 'Peruvian cooking class, morning session',
      durationMin: 240,
      branchId: mar13Morning.id,
      branchOptionId: 'cooking',
      notes: '[book ahead] Morning session only, booked ahead with a confirmed start after San Francisco Church ends and the transfer to the class is done. A morning class usually includes a market stop and runs about 3 to 4 hours in total. Replaces the canal or Gamarra block, never adds to them.',
      conditions: {
        note: 'Viable only if the operator confirms a concise morning session with a guaranteed return to the hostel by about 2:15 PM. If no session fits that shape, the branch does not run.',
      },
    }),
    makeItem(mar13.id, {
      kind: 'bench',
      title: 'Afternoon massage near the hostel',
      startMin: 810,
      endMin: 870,
      notes: 'The day\'s one massage item. Pairs with the canal branch only when the canal block caps at 12:30 PM and lunch is quick; otherwise it pairs with the Gamarra branch.',
      conditions: {
        note: 'Hard cutoff: ends at 2:30 PM sharp. If its start slips it is skipped rather than shortened into the buffer. If the departure is threatened, the massage is the first cut of the day.',
      },
    }),
    makeItem(mar13.id, {
      title: 'Pick up the bag from hostel storage',
      startMin: 885,
    }),
    makeItem(mar13.id, {
      title: 'Proper early dinner near the hostel',
      branchId: mar13Dinner.id,
      branchOptionId: 'hostel',
      notes: 'Around the 2:45 PM bag pickup. A snack at the gate area is the fallback if both forms run short, not the plan.',
    }),
    makeItem(mar13.id, {
      title: 'Early dinner at the airport food court',
      branchId: mar13Dinner.id,
      branchOptionId: 'airport',
      notes: 'The landside food court before security, on Floor 1 of the main terminal near Gate 8, open 24 hours, confirmed on the airport\'s official site. Payment runs through a prepaid card bought at the cashier, with unused balance refunded. A snack at the gate area is the fallback if both forms run short, not the plan.',
    }),
    makeItem(mar13.id, {
      title: 'Leave the hostel for Jorge Chavez',
      startMin: 930,
      endMin: 1010,
      notes: 'Fixed departure, at the airport by about 4:50 PM. Handbook timing; it beats the bench file\'s looser 4:30 PM departure.',
    }),
    makeItem(mar13.id, {
      kind: 'booking',
      title: 'SA771 Lima to Cusco',
      startMin: 1190,
      endMin: 1270,
      leaveByBufferMin: 260,
      booking: {
        subtype: 'flight',
        provider: 'SkyAndes',
        reference: '',
        address: 'Jorge Chavez',
        cutoffs: [{ label: 'At the airport by', atISO: '2027-03-13T16:50:00' }],
        carrier: 'SA',
        carrierName: 'SkyAndes',
        flightNumber: 'SA771',
        fromCity: 'Lima',
        toCity: 'Cusco',
        departureUtc: '2027-03-13T12:50:00.000Z',
        arrivalUtc: '2027-03-13T14:10:00.000Z',
      },
    }),
    makeItem(mar13.id, {
      title: 'Land Cusco, visa and eSIM',
      startMin: 1270,
      notes: 'Visa on arrival with crisp dollars and a passport photo carried as a precaution, or the visa lane. Activate the Peru eSIM.',
    }),
    makeItem(mar13.id, {
      title: 'Prearranged hostel pickup into town',
      durationMin: 60,
      notes: 'About 45 to 60 minutes.',
    }),
    makeItem(mar13.id, {
      kind: 'booking',
      title: 'Wild Rooster Cusco',
      notes: 'Night 1 of 3.',
      booking: {
        subtype: 'hotel',
        provider: '',
        reference: '',
        address: '',
        cutoffs: [],
        checkInDate: '2027-03-13',
        checkOutDate: '2027-03-16',
        nights: 3,
      },
    }),
    makeItem(mar13.id, {
      kind: 'bench',
      title: 'Late Andean bite in town',
      conditions: { note: 'Only if she is still awake and hungry on arrival.' },
    }),
    makeItem(mar13.id, {
      kind: 'bench',
      title: 'Whatever evening event Wild Rooster is running',
      notes: 'The shape follows energy and the arrival timing: a quick check in and straight to sleep if tired, or a normal evening hang at the event if energy allows.',
      conditions: { note: 'The 4:10 AM alarm is the hard wake boundary either way, not a blanket cap on the night.' },
    }),
    makeItem(mar13.id, {
      title: 'Two alarms set for the 4:10 AM Mar 14 wake',
    }),
  ];

  const checks: Check[] = [
    makeCheck({ id: 'check-arrival-card', title: 'File the digital arrival card (window opened Mar 6)', deadline: '2027-03-07', dayId: mar7.id }),
    makeCheck({ id: 'check-coliseo-tickets', title: 'Book the Mar 10 Coliseo card now through the stadium\'s ticketing partner', deadline: '2027-03-10', dayId: mar10.id }),
    makeCheck({ id: 'check-fights-hostel-post', title: 'Post the boxing plan to the Llama House desk or hostel group, buy adjacent seats for anyone who joins', deadline: '2027-03-10', dayId: mar10.id }),
    makeCheck({ id: 'check-trujillo-station', title: 'Confirm tomorrow\'s Trujillo train station before leaving for the evening', deadline: '2027-03-10', dayId: mar10.id }),
    makeCheck({ id: 'check-trujillo-tickets', title: 'Buy the Trujillo train tickets, outbound and the 5:30 PM return, through the official national railway channel', deadline: '2027-03-10', dayId: mar10.id }),
    makeCheck({ id: 'check-trujillo-companion', title: 'Ask at the Llama House desk whether another guest wants to join the Trujillo day as a cycling companion', deadline: '2027-03-10', dayId: mar10.id }),
    makeCheck({ id: 'check-nye-gathering', title: 'Check whether Llama House runs an in house festival night gathering', deadline: '2027-03-11', dayId: mar11.id }),
    makeCheck({ id: 'check-machu-picchu-pass', title: 'Buy the Machu Picchu 3 day pass online, Mar 14 start date, official seller only', deadline: '2027-03-12', dayId: mar12.id }),
    makeCheck({ id: 'check-peru-entry-form', title: 'File the Peru entry form and screenshot the QR code', deadline: '2027-03-12', dayId: mar12.id }),
    makeCheck({ id: 'check-sa771-checkin', title: 'Complete SA771 online check in (opened Mar 11)', deadline: '2027-03-12', dayId: mar12.id }),
    makeCheck({ id: 'check-bag-storage', title: 'Confirm with the hostel this evening that the bag can be dropped in storage before the Mar 13 San Francisco Church visit', deadline: '2027-03-12', dayId: mar12.id }),
    makeCheck({ id: 'check-sunrise-driver-arrange', title: 'Arrange the Mar 14 Cusco sunrise driver by message', deadline: '2027-03-12', dayId: mar12.id }),
    makeCheck({ id: 'check-splurge-decision', title: 'Splurge decision: private guided sunrise tour, or shared mototaxi plus a shared licensed guide', deadline: '2027-03-12', dayId: mar12.id }),
    makeCheck({ id: 'check-barranco-open', title: 'Check whether the Barranco and Chorrillos businesses are open', deadline: '2027-03-12', dayId: mar12.id }),
    makeCheck({ id: 'check-bag-storage-reconfirm', title: 'Reconfirm the bag storage at the desk', deadline: '2027-03-13', dayId: mar13.id }),
    makeCheck({ id: 'check-sunrise-driver-confirm', title: 'Confirm the Mar 14 sunrise driver before sleeping', deadline: '2027-03-13', dayId: mar13.id }),
  ];

  return {
    trip,
    days: [mar7, mar8, mar9, mar10, mar11, mar12, mar13],
    items,
    branches: [
      mar9Layover,
      mar9Evening,
      mar10RestSlot,
      mar10Evening,
      mar11Station,
      mar11Island,
      mar11Countdown,
      mar12Daytime,
      mar12Massage,
      mar12Evening,
      mar13Morning,
      mar13Dinner,
    ],
    checks,
  };
}
