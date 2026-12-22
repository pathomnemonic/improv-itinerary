// Structured fixture for the fictional Andes and Altiplano trip, part 3,
// invented as sample data. Covers Sun Mar 21 through Sun Mar 28, 2027,
// plus the verification flag checks.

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

function makeItem(dayId: string, patch: Partial<Item>): Item {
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

function makeCheck(patch: Partial<Check> & { id: string }): Check {
  return {
    id: patch.id,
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

export function buildPart3Fixture(): FixtureData {
  orderByDay.clear();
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

  const mar21: Day = { id: 'day-2027-03-21', tripId: TRIP_ID, date: '2027-03-21', title: '', note: '' };
  const days: Day[] = [mar21];
  const branches: Branch[] = [];
  const items: Item[] = [];
  const checks: Check[] = [];

  const mar21Branch: Branch = {
    id: 'branch-mar21-evening',
    tripId: TRIP_ID,
    dayId: mar21.id,
    label: 'Evening shape',
    scope: 'evening',
    options: [
      { id: 'standard', label: 'Mondongo dinner at about 7:00 PM' },
      { id: 'puppets', label: 'Puppet show at 8:00 PM, dinner after the show' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };
  branches.push(mar21Branch);

  // Sun Mar 21.
  items.push(
    makeItem(mar21.id, { title: 'Wake', startMin: 370, endMin: 380, notes: 'About 6:10 to 6:20 AM.' }),
    makeItem(mar21.id, { title: 'Leave the Burrow', startMin: 400, endMin: 420, notes: 'Leave 6:40 to 7:00 AM.' }),
    makeItem(mar21.id, {
      kind: 'booking',
      title: 'SA317 La Paz to Sucre',
      startMin: 580,
      endMin: 710,
      booking: {
        subtype: 'flight',
        provider: 'SkyAndes',
        reference: '',
        address: 'El Alto Terminal 1',
        cutoffs: [],
        carrier: 'SA',
        carrierName: 'SkyAndes',
        flightNumber: 'SA317',
        fromCity: 'La Paz',
        toCity: 'Sucre',
        terminal: '1',
        departureUtc: '2027-03-21T13:40:00.000Z',
        arrivalUtc: '2027-03-21T15:50:00.000Z',
      },
    }),
    makeItem(mar21.id, { title: 'Bus 86 to the Old Town', notes: 'After landing at 11:50 AM.' }),
    makeItem(mar21.id, {
      kind: 'booking',
      title: 'Wild Rooster Sucre check in',
      booking: {
        subtype: 'hotel',
        provider: '',
        reference: '',
        address: '',
        cutoffs: [],
        checkInDate: '2027-03-21',
        checkOutDate: '2027-03-26',
        nights: 5,
      },
    }),
    makeItem(mar21.id, {
      title: 'Confirm the Alcantari Lodge Alcantari booking at check in',
      notes: 'Note the Mar 26 fallback: another quiet hotel near the airport, never the hostel.',
    }),
    makeItem(mar21.id, {
      kind: 'bench',
      title: 'First Old Town walk with Plaza 25 de Mayo, the plaza chapel, and a first coffee',
      startMin: 840,
      conditions: { note: 'Starts about 2:00 PM with the full loop. Arrival day timing depends on the landing and check in.' },
      notes: 'Conditional demotion from the handbook fixed 4:00 PM walk, awaiting the traveler\'s explicit sign off.',
    }),
    makeItem(mar21.id, {
      title: 'Hostel free beer and shots',
      startMin: 1110,
      notes: 'Fixed tonight as a designated compatible evening.',
    }),
    makeItem(mar21.id, {
      title: 'Mondongo dinner at Casa Mondongo',
      startMin: 1140,
      branchId: mar21Branch.id,
      branchOptionId: 'standard',
      notes: 'About 7:00 PM, after the 6:30 PM hostel stop. 24 the side street, just south of the Old Town. Listed hours run to 8:00 PM or 8:30 PM.',
    }),
    makeItem(mar21.id, {
      kind: 'bench',
      title: 'Puppet show show',
      startMin: 1200,
      branchId: mar21Branch.id,
      branchOptionId: 'puppets',
      notes: 'The 8:00 PM show.',
    }),
    makeItem(mar21.id, {
      title: 'Mondongo dinner near the theatre, after the show',
      startMin: 1260,
      branchId: mar21Branch.id,
      branchOptionId: 'puppets',
      notes: 'About 9:00 PM at a separate spot, since Casa Mondongo closes by 8:30 PM at the latest.',
    }),
    makeItem(mar21.id, {
      title: 'Book Tarabuco tonight',
      notes: 'Booking terms taken in writing, on the same footing as the Potosi booking.',
    }),
    makeItem(mar21.id, {
      title: 'Book Potosi tonight at the hostel desk',
      notes:
        'Written terms and private return backup taken there. Compare the desk quote against one agency quote on identical inclusions, obtained that afternoon or beforehand by message or a short agency stop. Take one the Potosi loop day tour quote on the same identical inclusions. Choose Cerro Rico over the standard Potosi loop when it is comparable on equal inclusions and on return time.',
    }),
    makeItem(mar21.id, {
      kind: 'bench',
      title: 'Hostel crawl',
      startMin: 1380,
      conditions: { energy: 'high', note: 'Optional and energy dependent, tonight as on every night.' },
    }),
    makeItem(mar21.id, {
      kind: 'bench',
      title: 'Railway Lane',
      conditions: { note: 'Possible solely if a verified train passes before 6:30 PM. Railway Lane is a Mar 22 item.' },
    }),
  );
  // Mon Mar 22.
  const mar22: Day = {
    id: 'day-2027-03-22',
    tripId: TRIP_ID,
    date: '2027-03-22',
    title: 'Sucre city day and booking day',
    note: 'Cap: one daytime option and one evening option; dawn Plaza 25 de Mayo is exempt. No museum bench items today: Fine Arts Museum, Bolivian Women\'s Museum, and Hoa Lo Prison are cut under the museum rule; Fine Arts is also closed Mondays (flag 13, verified).',
  };
  days.push(mar22);

  const mar22Morning: Branch = {
    id: 'branch-mar22-morning',
    tripId: TRIP_ID,
    dayId: mar22.id,
    label: 'Morning shape, moving the class is a plan change needing her explicit pick',
    scope: 'block',
    options: [
      { id: 'class', label: 'Cooking class with market tour' },
      { id: 'foodwalk', label: 'Old Town food walk' },
      { id: 'walkingtour', label: 'Free walking tour (the free tour platform)' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };
  const mar22Evening: Branch = {
    id: 'branch-mar22-evening',
    tripId: TRIP_ID,
    dayId: mar22.id,
    label: 'One evening option',
    scope: 'evening',
    options: [
      { id: 'trainstreet', label: 'Railway Lane, then the fixed dinner, lake loop and bia hoi optional' },
      { id: 'foodtour', label: 'Motorbike street food tour' },
      { id: 'jazz', label: 'Live jazz' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };
  branches.push(mar22Morning, mar22Evening);

  items.push(
    makeItem(mar22.id, {
      title: 'Wake',
      startMin: 450,
      notes: 'About 7:30 AM, set against the class\'s confirmed pickup.',
    }),
    makeItem(mar22.id, {
      title: 'Cooking class with market tour',
      startMin: 510,
      endMin: 780,
      branchId: mar22Morning.id,
      branchOptionId: 'class',
      notes:
        'Book ahead. The Sucre splurge. At booking, ask for a 9:00 AM start or 9:00 AM pickup; if the operator runs an 8:30 AM pickup only, that stands as the chosen exception, and the wake follows the confirmed pickup either way. Primary slot; Mar 24 is the fog fallback. Moving it off today is a plan change requiring her explicit pick, not a bench swap.',
    }),
    makeItem(mar22.id, {
      title: 'Drop the laundry at the hostel laundry service',
      startMin: 810,
      notes:
        'After the class, about 1:30 PM. Arrange pressing of the collared shirt with a confirmed completion and collection time on Mar 25 morning, ahead of any Mar 25 excursion, the confirmation covering the handover itself. Primary: confirmed Mar 25 morning pickup at the hostel front desk. A Mar 24 evening collection is a bonus only if the desk is still open; nothing is planned around it. No collection during Mar 23.',
    }),
    makeItem(mar22.id, {
      title: 'Barber visit, the trip\'s one grooming visit, if not done on Mar 17',
      notes:
        'Today after the cooking class, or Mar 23 evening. Haircut, hot towel shave, ear cleaning. No grooming dependency survives into Mar 24 or Mar 25.',
    }),
    makeItem(mar22.id, {
      title: 'Identify a next day cooking class for the Mar 24 fog fallback',
      notes: 'Booked on Mar 23 evening only if the fallback is armed.',
    }),
    makeItem(mar22.id, {
      title: 'Railway Lane inquiries',
      notes: 'Today\'s train times and which access point is operating tonight. Potosi is not booked today; it was booked on Mar 21 evening at the hostel desk.',
    }),
    makeItem(mar22.id, {
      title: 'Buy the interview top half off the rack',
      notes:
        'Pinned to this afternoon: shirt, tie, lightweight blazer if weight allows; no tailor, no fittings. Hand the shirt to the hostel laundry service the same afternoon, with pressing and the Mar 25 morning collection confirmed at that handover. Pressing and final checks sit on Mar 25 only.',
    }),
    makeItem(mar22.id, {
      title: 'Settle Mar 27 hotel departure and prebooked the ride app this week',
      notes:
        'Once open decision B is made: 4:30 AM departure under Option 1, 3:30 to 3:45 AM under Option 2. Bag packed in two stages, most on Mar 25, the rest on Mar 26 before checkout and the move to the Alcantari Lodge. Does not pre lock either of B\'s times.',
    }),
    makeItem(mar22.id, {
      title: 'Hostel beer and social at the Sucre hostel',
      startMin: 1110,
      notes: 'Fixed anchor tonight, the designated compatible anchor; Railway Lane runs after it.',
    }),
    makeItem(mar22.id, {
      title: 'Dinner in the Old Town',
      notes: 'Fixed, independent of the evening option; on the Railway Lane branch it follows Railway Lane. If the motorbike street food tour is the pick, that tour supplies dinner instead.',
    }),
  );
  // Mon Mar 22 bench. Cap: one daytime option and one evening option; dawn Plaza 25 de Mayo is exempt.
  items.push(
    makeItem(mar22.id, {
      kind: 'bench',
      title: 'Plaza 25 de Mayo at dawn, tai chi and dancing around the lake',
      startMin: 330,
      endMin: 390,
      durationMin: 60,
      conditions: {
        note: 'Before the class, exempt from the daytime cap. No alarm: runs only if she wakes on her own in time.',
      },
    }),
    makeItem(mar22.id, {
      kind: 'bench',
      title: 'Old Town food walk with the named lunch spots',
      branchId: mar22Morning.id,
      branchOptionId: 'foodwalk',
      notes:
        'Soup before 9:00 AM, the old town streets, the covered market, the cathedral, then lunch at the fish restaurant and Cafe Mirador. Cafe Mirador is the coffee stop, only if the first coffee did not happen on Mar 21. No mondongo today; it was the fixed Mar 21 dinner.',
      conditions: {
        note: 'Runs only if she explicitly moves the class. Flagged demotion awaiting her sign off.',
      },
    }),
    makeItem(mar22.id, {
      kind: 'bench',
      title: 'Free walking tour (the free tour platform)',
      branchId: mar22Morning.id,
      branchOptionId: 'walkingtour',
      notes: 'Alternative to the food walk, not an addition; both occupy the same morning when the class moves. the student guides sits on Mar 25 instead.',
    }),
    makeItem(mar22.id, {
      kind: 'bench',
      title: 'Casa de la Libertad',
      durationMin: 90,
      notes: 'Early afternoon, 1 to 1.5 hours.',
      conditions: {
        note: 'Departs only once the laundry drop, the barber if taken today, and the top half buy are done, and only if the window before the evening items holds the full visit with transfers, inside opening hours. Otherwise it stays available for the Mar 24 walk in city fallback.',
      },
    }),
    makeItem(mar22.id, {
      kind: 'bench',
      title: 'La Recoleta and La Recoleta monastery toward sunset',
      durationMin: 180,
      notes:
        'Mid to late afternoon, 2 to 3 hours. The trip\'s one La Recoleta monastery and sunset La Recoleta visit; the Mar 26 La Recoleta coffee is a coffee stop only and does not repeat it.',
      conditions: {
        note: 'Same departure condition as the Casa de la Libertad: fixed afternoon jobs done, and the leftover window holds the full 2 to 3 hours with transfers. If shorter, pick the Casa de la Libertad if not yet run, or no daytime optional. Primary slot today; if untaken, eligible for the Mar 24 walk in city fallback, still one visit in total.',
      },
    }),
    makeItem(mar22.id, {
      kind: 'bench',
      title: 'Railway Lane, timed to a verified train after about 7:00 PM',
      durationMin: 45,
      branchId: mar22Evening.id,
      branchOptionId: 'trainstreet',
      notes:
        'After the 6:30 PM hostel anchor. Coffee at a trackside cafe. Only if currently open and lawfully accessible; follow railway and local authority restrictions and cafe staff instructions. Cafe permission alone does not establish lawful access. Flagged demotion awaiting her sign off.',
      conditions: {
        note: 'If no verified train passes after about 7:00 PM, it does not run tonight. If closed, view from the Phung Hung and the old bridge side bridges from lawful public streets or designated pedestrian areas only, no track or restricted bridge access (flag 5, verified).',
      },
    }),
    makeItem(mar22.id, {
      kind: 'bench',
      title: 'Plaza 25 de Mayo lake loop after dark and the bia hoi corner',
      branchId: mar22Evening.id,
      branchOptionId: 'trainstreet',
      notes:
        'Optional follow ons inside the Railway Lane branch, after the fixed dinner. Local beer at the corner and the corner street. Not a second evening option. Flagged demotion awaiting her sign off.',
      conditions: { note: 'As energy allows after a full city day.' },
    }),
    makeItem(mar22.id, {
      kind: 'bench',
      title: 'Motorbike street food tour',
      durationMin: 240,
      branchId: mar22Evening.id,
      branchOptionId: 'foodtour',
      notes:
        'Book ahead. 3 to 4 hours. Supplies dinner. The Sucre version of the Mar 20 La Paz tour, an alternative only, not a second obligation.',
      conditions: {
        note: 'Book only a departure whose meeting time and transfer let the 6:30 PM hostel anchor run first; if none fits, it does not run on Mar 22.',
      },
    }),
    makeItem(mar22.id, {
      kind: 'bench',
      title: 'Live jazz',
      startMin: 1260,
      durationMin: 90,
      branchId: mar22Evening.id,
      branchOptionId: 'jazz',
      notes: 'About 9:00 PM, about 1.5 hours.',
    }),
  );
  // Tue Mar 23.
  const mar23: Day = {
    id: 'day-2027-03-23',
    tripId: TRIP_ID,
    date: '2027-03-23',
    title: 'Tarabuco day trip',
    note: 'Early start on the operator\'s fixed day trip schedule, not a start time this draft chose, so the late waker rule is met on its unavoidable branch. Tarabuco was booked on Mar 21 evening with terms in writing.',
  };
  days.push(mar23);

  items.push(
    makeItem(mar23.id, {
      title: 'Wake',
      startMin: 405,
      notes: 'For the 7:30 AM pickup. Soup breakfast before the pickup point. Day bag: water, hat, jacket, small bolivianos notes.',
    }),
    makeItem(mar23.id, {
      title: 'Pickup, bus or limousine van to Tarabuco',
      startMin: 450,
      endMin: 600,
      notes: 'Operator\'s fixed schedule from the Mar 21 booking.',
    }),
    makeItem(mar23.id, {
      title: 'the valley river boat ride',
      startMin: 600,
      endMin: 750,
      notes: 'About 2.5 hours. Life jacket on, small tip for the rower at the end.',
    }),
    makeItem(mar23.id, {
      title: 'Lunch in Tarabuco',
      startMin: 750,
      endMin: 840,
      notes: 'Goat and crispy rice are the local specialities.',
    }),
    makeItem(mar23.id, {
      title: 'the viewpoint hill viewpoint',
      startMin: 840,
      endMin: 930,
      notes: 'Allow 1.5 hours; about 500 steps up.',
    }),
    makeItem(mar23.id, {
      title: 'Buffer, then the bus back',
      startMin: 990,
    }),
    makeItem(mar23.id, {
      title: 'Back in the Old Town, dinner near the hostel',
      startMin: 1170,
      endMin: 1260,
      notes:
        'Taken socially where it can be: the Wild Rooster bar or a hostel crowd dinner if one forms. Early night either way, dinner wrapped by about 9:00 PM, unless the tightly bounded barber slot runs right after the return and finishes early in the evening.',
    }),
    makeItem(mar23.id, {
      title: 'Check tomorrow\'s Potosi forecast',
      notes: 'Tonight. If Potosi is fogged out or sailings are suspended, it is dropped, not swapped.',
    }),
    makeItem(mar23.id, {
      title: 'Book the Mar 24 fog fallback cooking class, only if both conditions hold',
      notes:
        'Conditions: Potosi is dropped for tomorrow, and the Mar 22 class was not taken. If both hold, book tonight from the class identified on Mar 22 as accepting next day bookings. If the Mar 22 class was taken, no second class is booked, and a fog freed Mar 24 runs as a light city day without it. The Mar 22 class is a fixed anchor, so its absence means a separate decision moved or cancelled it; this is cover for that case, not a routine second chance.',
    }),
  );

  // Tue Mar 23 bench.
  items.push(
    makeItem(mar23.id, {
      kind: 'bench',
      title: 'the old capital, the 10th century capital\'s two small temples',
      durationMin: 45,
      notes: 'Before lunch or on the return.',
      conditions: {
        note: 'Only if the booked tour\'s published schedule adds it; never an ad hoc detour, and it never eats the 12:30 PM lunch or the viewpoint hill time.',
      },
    }),
    makeItem(mar23.id, {
      kind: 'bench',
      title: 'Barber visit, the trip\'s one grooming visit, if not done on Mar 17 or Mar 22',
      notes: 'Evening only, after the about 7:30 PM return. No afternoon slot today; the day is out on the trip until evening.',
      conditions: {
        note: 'Only if a barber with late hours is available and the visit can finish early in the evening, ahead of the 6:45 AM Mar 24 wake. Otherwise the grooming is closed without a visit; it is not revived on Mar 24 or Mar 25.',
      },
    }),
  );
  // Wed Mar 24.
  const mar24: Day = {
    id: 'day-2027-03-24',
    tripId: TRIP_ID,
    date: '2027-03-24',
    title: 'Potosi day trip',
    note: 'Pickup is the operator\'s written time from the Mar 21 booking, not a time this draft chose, so the late waker rule is met on its unavoidable branch. Fog rule: dropped, not swapped to Mar 25.',
  };
  days.push(mar24);

  const mar24Sailing: Branch = {
    id: 'branch-mar24-sailing',
    tripId: TRIP_ID,
    dayId: mar24.id,
    label: 'Sailing outcome, fog drops Potosi, never swaps it',
    scope: 'day',
    options: [
      { id: 'sails', label: 'Sailing runs' },
      { id: 'fogged', label: 'Fogged out or suspended, city day' },
    ],
    selectedOptionId: 'sails',
    createdBy: AUTHOR,
  };
  const mar24Route: Branch = {
    id: 'branch-mar24-route',
    tripId: TRIP_ID,
    dayId: mar24.id,
    label: 'Bay route, set at the Mar 21 booking',
    scope: 'day',
    options: [
      { id: 'halong', label: 'Standard Potosi loop' },
      { id: 'lanha', label: 'the Potosi loop, operator\'s written itinerary' },
    ],
    selectedOptionId: 'halong',
    createdBy: AUTHOR,
  };
  branches.push(mar24Sailing, mar24Route);

  items.push(
    makeItem(mar24.id, {
      title: 'Wake',
      startMin: 405,
      notes:
        'Set from the written pickup time. Breakfast before pickup, or a substantial takeaway; next meal is lunch on board at noon. Check wind and visibility before the bus, and again with the agency. Jacket and a warm layer; about 14 to 20 degrees.',
    }),
    makeItem(mar24.id, {
      title: 'Pickup and bus to the terminal',
      startMin: 450,
      endMin: 660,
      branchId: mar24Route.id,
      branchOptionId: 'halong',
      notes: 'Booked form. Check in and settle at the pier; no idle hour beyond the operator\'s own timetable.',
    }),
    makeItem(mar24.id, {
      title: 'Board the day cruise, lunch on board',
      startMin: 720,
      branchId: mar24Route.id,
      branchOptionId: 'halong',
      notes: 'Drinks extra; carry water.',
    }),
    makeItem(mar24.id, {
      title: 'Standard loop: the mint museum, the cathedral, the viewpoint',
      startMin: 810,
      endMin: 990,
      branchId: mar24Route.id,
      branchOptionId: 'halong',
      notes:
        'the cathedral by kayak or rowed bamboo boat. If the loop runs long, confirm the coordinated return with the operator at once; if it has gone, the private return backup from Mar 21 applies on its written terms.',
    }),
    makeItem(mar24.id, {
      title: 'Bus back',
      startMin: 1020,
      endMin: 1230,
      branchId: mar24Route.id,
      branchOptionId: 'halong',
      notes: 'Back in the Old Town 8:00 to 8:30 PM. A later disembarkation shifts the return and dinner with it.',
    }),
    makeItem(mar24.id, {
      title: 'Cerro Rico day per the operator\'s written itinerary',
      branchId: mar24Route.id,
      branchOptionId: 'lanha',
      notes:
        'Pickup, boarding point, activities, disembarkation, and return all follow the operator\'s writing; no timetable stated here, and the standard loop stops do not carry over. Same cancellation terms, return backup, and evening bound.',
    }),
    makeItem(mar24.id, {
      title: 'Late dinner in the Old Town',
      startMin: 1230,
      endMin: 1320,
      branchId: mar24Sailing.id,
      branchOptionId: 'sails',
      notes:
        'With companions from the tour if a group formed, or a short bia hoi stop. Finished by about 10:00 PM. If the confirmed return runs later, dinner still happens, the social stop drops, straight back to the hostel.',
    }),
    makeItem(mar24.id, {
      title: 'File the Ecuador entry form Card for the Mar 27 arrival',
      notes:
        'Window opens about noon Sucre time (about 10:30 AM IST). Assigned slot: the return bus this evening, not the noon boarding. Backup: Mar 25 morning, before any excursion departs.',
    }),
    makeItem(mar24.id, {
      title: 'Laundry: nothing planned tonight',
      notes:
        'Primary is the confirmed Mar 25 morning pickup at the front desk. Collection tonight is a bonus only if the desk is open on return. No pressing, purchase, or grooming item today.',
    }),
  );

  // Wed Mar 24 fog bench.
  items.push(
    makeItem(mar24.id, {
      kind: 'bench',
      title: 'Fog freed light city day, advance booked form',
      branchId: mar24Sailing.id,
      branchOptionId: 'fogged',
      notes:
        'Only if the cancellation was established on Mar 23. Laundry collection if the service confirms it ready early, plus the fallback cooking class if booked on Mar 23 evening under the two conditions there.',
      conditions: { note: 'Only an operator suspension reliably refunds; ask the refund terms from the Mar 21 booking.' },
    }),
    makeItem(mar24.id, {
      kind: 'bench',
      title: 'Walk in city day from the untaken Mar 22 and Mar 25 bench items',
      branchId: mar24Sailing.id,
      branchOptionId: 'fogged',
      notes:
        'Only if the cancellation is first established on this morning\'s check; no advance booking exists. Casa de la Libertad and La Recoleta with La Recoleta monastery are eligible if untaken, still one La Recoleta monastery visit in total.',
      conditions: {
        note: 'A same day cooking class place only if the operator confirms availability and timetable this morning, the one stated exception to the advance choice rule.',
      },
    }),
  );
  // Thu Mar 25. The Mar 25 bench items come in Part 8.
  const mar25: Day = {
    id: 'day-2027-03-25',
    tripId: TRIP_ID,
    date: '2027-03-25',
    title: 'Sucre, last full day, prep in the evening',
    note: 'Out about 7:30 AM only on the full day excursion branch; later otherwise. Every excursion waits on the morning jobs and laundry. Grooming is closed out: Mar 17, Mar 22, Mar 23 evening, or closed without a visit. Potosi, if fogged out on Mar 24, is not rebooked here.',
  };
  days.push(mar25);

  const mar25Excursion: Branch = {
    id: 'branch-mar25-excursion',
    tripId: TRIP_ID,
    dayId: mar25.id,
    label: 'Excursion or city day; full day options need a provider confirmed 4:30 to 5:00 PM return',
    scope: 'day',
    options: [
      { id: 'battrang', label: 'the pottery village, lead optional' },
      { id: 'hanoikids', label: 'the student guides walking tour, alternative lead' },
      { id: 'perfume', label: 'the hill shrine, conditional' },
      { id: 'ninhbinh', label: 'Tarabuco shortened, only if Mar 23 fell through' },
      { id: 'city', label: 'City day bench' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };
  branches.push(mar25Excursion);

  items.push(
    makeItem(mar25.id, {
      title: 'Collect the laundry and the pressed collared shirt',
      notes:
        'Confirmed Mar 25 morning pickup at the hostel front desk, before any excursion departs. Already done if the Mar 24 evening bonus collection happened. Works only because the drop was Mar 22.',
    }),
    makeItem(mar25.id, {
      title: 'File the Ecuador entry form Card, backup slot',
      notes: 'Only if not filed on Mar 24. Save the confirmation before any excursion departs; it counts among the morning jobs.',
    }),
    makeItem(mar25.id, {
      title: 'Reconfirm the Alcantari Lodge Alcantari booking for tomorrow night',
      notes: 'Ask the generator backup question today.',
    }),
    makeItem(mar25.id, {
      title: 'Last chance top half sweep',
      notes: 'Only if the Mar 22 buy failed outright. Otherwise nothing to buy today.',
    }),
    makeItem(mar25.id, {
      title: 'Back in Sucre, emergency ceiling',
      startMin: 1050,
      endMin: 1050,
      notes: 'From any excursion, no exceptions. A ceiling only, not the plan; excursions are planned to a 4:30 to 5:00 PM return.',
    }),
    makeItem(mar25.id, {
      title: 'Dinner, a last Sucre pick near the hostel',
      startMin: 1080,
      endMin: 1110,
      notes: 'Cha ca if the Mar 22 lunch spots did not run; pho bo near the Old Town as the backup dish. No late drinking.',
    }),
    makeItem(mar25.id, {
      title: 'SA541 web check in, 48 hour domestic window opens',
      startMin: 1050,
      endMin: 1050,
      notes:
        'At 5:30 PM, just before the 6:00 PM dinner and the prep block; a morning attempt finds it closed. Screenshot the pass today. SA540 is international with a 24 hour window opening 6:55 AM Mar 26, so its check in sits on Mar 26 morning (flag 9, verified).',
    }),
    makeItem(mar25.id, {
      title: 'Protected interview prep',
      startMin: 1110,
      endMin: 1230,
      notes: 'Keeper block. Nothing optional runs into it.',
    }),
    makeItem(mar25.id, {
      title: 'Pack most of the bag, top half final checks, early sleep',
      startMin: 1230,
      notes:
        'Lint and buttons checked now, not at 8:00 PM tomorrow. Weigh the cabin bag today or tomorrow. The rest is packed on Mar 26 before checkout and the move to the Alcantari Lodge. Tomorrow runs to 1:30 AM, so tonight\'s sleep is the bank deposit.',
    }),
  );
  // Thu Mar 25 bench. Every excursion waits on the morning jobs and laundry; a full day
  // option needs a provider confirmed 4:30 to 5:00 PM return, else the pottery village or the city bench.
  items.push(
    makeItem(mar25.id, {
      kind: 'bench',
      title: 'the pottery village',
      durationMin: 300,
      branchId: mar25Excursion.id,
      branchOptionId: 'battrang',
      notes:
        'Lead optional, half day, 4 to 6 hours. The ceramics quarter and its food. The outing is walk in; only a hands on workshop place needs booking ahead. Prefer a confirmed workshop or a specific artisan demonstration; request a small shared session, and confirm at booking whether the piece needs later collection or shipping.',
      conditions: {
        note: 'Out once the morning jobs are done; planned back 4:30 to 5:00 PM. Without a workshop or demonstration, go only if the streets and food appeal; otherwise the student guides if arranged, or the city bench.',
      },
    }),
    makeItem(mar25.id, {
      kind: 'bench',
      title: 'the student guides free walking tour',
      branchId: mar25Excursion.id,
      branchOptionId: 'hanoikids',
      notes:
        'Alternative lead beside the pottery village on a city day; a student led walk and a meeting people item. Moved from Mar 22, where it could only fire if the class moved.',
      conditions: {
        note: 'Runs only if the request sent by Mar 6, 2027 was accepted; tours are first come first served and fill fast (flag 12, verified). Not arranged from Sucre.',
      },
    }),
    makeItem(mar25.id, {
      kind: 'bench',
      title: 'the hill shrine day trip',
      startMin: 450,
      endMin: 1020,
      branchId: mar25Excursion.id,
      branchOptionId: 'perfume',
      notes:
        'Book ahead, by the day before. Rowboat, then cable car or hike to the cave temple; quieter than festival season in January. Tours commonly return after 5:00 PM, hence conditional. Flagged: demoted from the lead rank she set, awaiting her sign off.',
      conditions: {
        note: 'Decided on Mar 23 evening, last point the Mar 24 Potosi return bus. Only with an operator confirmed planned return of 4:30 to 5:00 PM in writing; otherwise the pottery village or the city bench.',
      },
    }),
    makeItem(mar25.id, {
      kind: 'bench',
      title: 'Tarabuco shortened, the valley river only',
      branchId: mar25Excursion.id,
      branchOptionId: 'ninhbinh',
      notes:
        'Book ahead. Small group van version; the full the valley river plus the viewpoint hill form misses the return rule. The handbook\'s default for today.',
      conditions: {
        note: 'Only if Mar 23 fell through. Arranged once that is known, with pickup, inclusions, and a 4:30 to 5:00 PM return confirmed in writing; if too late to secure, today stays a city or the pottery village day.',
      },
    }),
    makeItem(mar25.id, {
      kind: 'bench',
      title: 'the mausoleum complex, the old chapel, stilt house',
      durationMin: 150,
      branchId: mar25Excursion.id,
      branchOptionId: 'city',
      notes: 'Morning only, 2 to 3 hours. Arrive before 9:00 to 9:30 AM; winter hours end about 11:00 AM. Strict dress code.',
      conditions: {
        dayOfWeek: 'Thursday',
        note: 'Thursday is an open day; closed Mondays and Fridays per the panel. Verify the seasonal hours and the annual maintenance closure before relying on the morning.',
      },
    }),
    makeItem(mar25.id, {
      kind: 'bench',
      title: 'Massage in the Old Town',
      durationMin: 90,
      branchId: mar25Excursion.id,
      branchOptionId: 'city',
      notes:
        '60 to 90 minutes, afternoon only. Not an evening item: an evening treatment collides with the protected prep block. Flagged demotion awaiting her sign off.',
      conditions: {
        energy: 'low',
        note: 'City day branch only; unavailable after a full day excursion. Finished well before the 6:00 PM dinner.',
      },
    }),
  );
  // Fri Mar 26. In the representative fixture (fixture-andes.ts) this day and
  // its bench items are declared there; this standalone part declares the day
  // and the three bench items locally so the fills below have targets.
  const mar26: Day = { id: 'day-2027-03-26', tripId: TRIP_ID, date: '2027-03-26', title: 'Northgate interview day', note: '' };
  days.push(mar26);
  items.push(
    makeItem(mar26.id, { kind: 'bench', title: 'A long massage near the hostel' }),
    makeItem(mar26.id, { kind: 'bench', title: 'Slow coffee by La Recoleta' }),
    makeItem(mar26.id, { kind: 'bench', title: 'Rest, no plan at all' }),
  );
  // The fills below set the day note in place and add only the draft items
  // the representative conversion lacked.
  mar26.note =
    'Block one 9:00 AM to 6:30 PM, block two 8:00 PM to 1:30 AM, with the rest block about 6:30 to 8:00 PM between, on the normal branch. If the setup test fails, the active afternoon runs through the relocation and the retest, due by about 7:30 PM, and any remaining rest follows after that. No early wake branch today. Bench is morning only, everything finished by early afternoon; no optional item puts her on a highway after midday. No cooking class today: a class cannot end by 1:00 PM inside this day\'s shape.';

  items.push(
    makeItem(mar26.id, {
      title: 'Boarding passes: SA540 check in, SA541 re verified',
      notes:
        'This morning, after the wake. SA540 is international; its 24 hour window opened 6:55 AM today, so check in and screenshot its pass now (flag 9, verified). SA541 was checked in at 5:30 PM on Mar 25 under its 48 hour domestic window; re verify that screenshot. The 5:30 PM SA541 items on each branch apply only if the Mar 25 attempt failed. Nothing about passes is left to tonight.',
    }),
    makeItem(mar26.id, {
      title: 'Finish packing the bag, second stage',
      notes:
        'The rest of the bag, after most of it was packed on Mar 25. Done before the hostel checkout. From checkout until the move, the bag stays with her or at the hostel desk, and she collects it as part of the move.',
    }),
    makeItem(mar26.id, {
      title: 'Caffeine cutoff',
      startMin: 840,
      endMin: 840,
      notes: 'Nothing caffeinated after about 2:00 PM, unless that is the standing interview night plan.',
    }),
    makeItem(mar26.id, {
      title: 'Close the laptop, light snack, straight to bed',
      startMin: 1530,
      notes:
        'Water, the light snack from the midday desk supplies, bed in this room. Set a backup alarm for the departure wake: about 4:00 AM under Option 1 of open decision B, about 3:15 AM under Option 2. Hotel departure about 4:30 AM, or about 3:30 to 3:45 AM under Option 2; the Option 2 sleep runs only to about 3:15 AM and is not misread as the longer window.',
    }),
  );
  // Fri Mar 26 bench. The three bench items already exist from the representative
  // conversion, so this part fills them in place rather than pushing duplicates.
  // Bench rule: morning only, everything finished by early afternoon; no optional
  // item puts her on a highway after midday. No cooking class bench item today.
  const mar26Bench = (title: string): Item => {
    const found = items.find(
      (it) => it.dayId === mar26.id && it.kind === 'bench' && it.title === title,
    );
    if (!found) throw new Error('Mar 26 bench item missing: ' + title);
    return found;
  };

  const mar26Massage = mar26Bench('A long massage near the hostel');
  mar26Massage.startMin = 720;
  mar26Massage.endMin = 810;
  mar26Massage.durationMin = 90;
  mar26Massage.notes =
    'Late morning after brunch, starting about noon at a spa near the hostel. The length is chosen to fit the finish: the 90 minute version from a noon start, or the 60 minute version if the start slips. The packed bag is collected immediately after the treatment, on the way to the Alcantari Lodge, as part of the move. If taken, the desk supplies are bought after the treatment, on the way toward the move, so the buy never overlaps it.';
  mar26Massage.conditions = {
    note: 'Treatment finished by about 1:30 PM, well before the mid afternoon move to the Alcantari Lodge. Neither the massage nor the supplies buy may compress the about 3:00 PM check in or the 5:00 PM setup test.',
  };

  const mar26Coffee = mar26Bench('Slow coffee by La Recoleta');
  mar26Coffee.notes =
    'A coffee stop only. La Recoleta monastery is not paired with it here: the one La Recoleta and La Recoleta monastery visit of the trip sits on Mar 22, or the Mar 24 walk in city fallback, and is done once.';
  mar26Coffee.conditions = {
    note: 'Morning only, finished by early afternoon. It does not repeat the Mar 22 La Recoleta visit.',
  };

  const mar26Rest = mar26Bench('Rest, no plan at all');
  mar26Rest.notes = 'The default morning, kept slow by design ahead of the 9:00 PM to 1:30 AM interview.';
  mar26Rest.conditions = {
    energy: 'low',
    note: 'The default morning is a slow one by design. Runs whenever the other two are not taken.',
  };
  // Sat Mar 27. Before the Quito landing, times are Sucre time; from it on, Ecuador time
  // (clocks go back 1.5 hours). The Mar 27 bench item comes in Part 12.
  const mar27: Day = {
    id: 'day-2027-03-27',
    tripId: TRIP_ID,
    date: '2027-03-27',
    title: 'Sucre to Quito to Guayaquil to Cuenca',
    note: 'Starts 1:30 AM with the post interview nap; ends about 8:30 to 9:00 PM, later if the Guayaquil exit runs long. Clock times before landing are Sucre time, after it Ecuador time. Open decision B is not decided here.',
  };
  days.push(mar27);

  const mar27Airport: Branch = {
    id: 'branch-mar27-airport',
    tripId: TRIP_ID,
    dayId: mar27.id,
    label: 'Open decision B, airport arrival time: needs her call; Option 2 is a recommendation only',
    scope: 'block',
    options: [
      { id: 'opt1', label: 'Option 1: leave 4:30 AM, Alcantari about 5:15 to 5:30 AM' },
      { id: 'opt2', label: 'Option 2: leave about 3:30 to 3:45 AM, Alcantari by 4:00 to 4:15 AM' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };
  branches.push(mar27Airport);

  const optB = (o: 'opt1' | 'opt2') => ({ branchId: mar27Airport.id, branchOptionId: o });

  items.push(
    makeItem(mar27.id, { title: 'Nap in the Alcantari Lodge room', startMin: 90, endMin: 240, ...optB('opt1'), notes: 'Wake about 4:00 AM; backup alarm set before bed.' }),
    makeItem(mar27.id, { title: 'Nap in the Alcantari Lodge room', startMin: 90, endMin: 195, ...optB('opt2'), notes: 'Wake about 3:15 AM; not the longer Option 1 window.' }),
    makeItem(mar27.id, { title: 'Prebooked the ride app from the Alcantari Lodge', startMin: 270, ...optB('opt1'), notes: 'Booked once decision B is called (see Mar 22).' }),
    makeItem(mar27.id, { title: 'Prebooked the ride app from the Alcantari Lodge', startMin: 210, endMin: 225, ...optB('opt2'), notes: 'About 3:30 to 3:45 AM. Booked once decision B is called.' }),
    makeItem(mar27.id, { title: 'At Alcantari', startMin: 315, endMin: 330, ...optB('opt1'), notes: 'The hotel is near the airport; the allowance is buffer, not drive time.' }),
    makeItem(mar27.id, { title: 'At Alcantari', startMin: 240, endMin: 255, ...optB('opt2') }),
    makeItem(mar27.id, {
      title: 'Check in, immigration, security, gate',
      notes:
        'visa exit point is Alcantari, as filed. Ready: passport, permit card, Ecuador entry form confirmation. Offline copies of the permit card, passport bio page, entry form confirmation, and placement housing and pickup contacts ride in the cabin bag. Spend the last bolivianos at the gate.',
    }),
    makeItem(mar27.id, {
      kind: 'booking',
      title: 'SA540 Sucre to Quito',
      startMin: 415,
      endMin: 630,
      notes: 'Departs 6:55 AM Sucre, lands 10:30 AM IST at Terminal 2; endMin is Ecuador time. Reference to fill from the confirmation.',
      booking: {
        subtype: 'flight',
        provider: 'SkyAndes',
        reference: '',
        address: 'Alcantari International Airport',
        cutoffs: [{ label: 'Web check in opens, 24 hour international window (Sucre time)', atISO: '2027-03-26T06:55:00' }],
        carrier: 'SA',
        carrierName: 'SkyAndes',
        flightNumber: 'SA540',
        fromCode: 'SRE',
        toCode: 'UIO',
        fromCity: 'Sucre',
        toCity: 'Quito',
        terminal: '',
        departureUtc: '2027-03-27T10:55:00.000Z',
        arrivalUtc: '2027-03-27T15:30:00.000Z',
      },
    }),
    makeItem(mar27.id, {
      title: 'Land Quito T2: permit line, customs, local eSIM, dollars',
      startMin: 630,
      notes: 'Dollars from an airport ATM only if cash is wanted; terminal shops take cards. If landing after about 1:00 PM, check later SkyAndes Guayaquil departures at once.',
    }),
    makeItem(mar27.id, {
      title: 'Landside shuttle to T1, re check in on the separate SA541 ticket',
      notes:
        'Not an airside transfer. Confirm the shuttle point on clearing customs, then fresh security at T1. Cabin only under 7 kg, nothing to collect or re check; web check in done from Sucre, so the desk is a document check. Do not leave the airport grounds. Buy a snack and water here or at Guayaquil.',
    }),
    makeItem(mar27.id, {
      kind: 'booking',
      title: 'SA541 Quito to Guayaquil',
      startMin: 990,
      endMin: 1050,
      notes: 'Booked via Booking.com. If delayed, message the revised landing time to the hospital pickup contact at once.',
      booking: {
        subtype: 'flight',
        provider: 'SkyAndes',
        reference: 'TESTE5',
        address: 'Quito Terminal 1',
        cutoffs: [{ label: 'Web check in opens, 48 hour domestic window (Sucre time)', atISO: '2027-03-25T17:30:00' }],
        carrier: 'SA',
        carrierName: 'SkyAndes',
        flightNumber: 'SA541',
        fromCode: 'UIO',
        toCode: 'GYE',
        fromCity: 'Quito',
        toCity: 'Guayaquil',
        terminal: '1',
        departureUtc: '2027-03-27T21:30:00.000Z',
        arrivalUtc: '2027-03-27T22:30:00.000Z',
      },
    }),
    makeItem(mar27.id, {
      title: 'the hospital airport pickup or official prepaid taxi to Cuenca',
      startMin: 1065,
      endMin: 1155,
      notes:
        'About 62 km, plan 1.5 hours. Assumes a smooth 5:30 PM landing and prompt exit; a slower exit shifts the arrival and dinner. Past about 6:00 PM, message the pickup contact; the prepaid counter is the fallback.',
    }),
    makeItem(mar27.id, {
      title: 'Arrive Cuenca, placement housing check in',
      startMin: 1155,
      endMin: 1170,
      notes: 'Late check in, keys, bedding and towels, after hours contact, and pickup cost all confirmed in advance.',
    }),
    makeItem(mar27.id, {
      title: 'Light dinner, unpack essentials, early night',
      startMin: 1170,
      endMin: 1260,
      notes: 'Ask the housing desk whether an observer dinner or hangout is on; join only if it does not delay the early night.',
    }),
  );
  // Sat Mar 27 bench. Times are Ecuador time. This is the whole Quito bench:
  // a city run risks the Guayaquil flight for nothing.
  items.push(
    makeItem(mar27.id, {
      kind: 'bench',
      title: 'Proper coastal meal and a long walk inside Terminal 1',
      notes:
        'In the layover window after the landside shuttle and the Terminal 1 re check in, before the 4:30 PM SA541. The six hour layover also holds a gate nap with an alarm. The Terminal 2 garden is not on this bench. It sits airside at Terminal 2, and today\'s flow clears immigration there and shuttles landside to Terminal 1, so the garden cannot be reached inside the transfer window.',
      conditions: {
        note: 'Runs only once the Terminal 1 re check in and fresh security are done. Stays inside Terminal 1 and never leaves the airport grounds; no city run. If SA540 lands after about 1:00 PM, checking later SkyAndes Guayaquil departures comes first.',
      },
    }),
  );
  // Sun Mar 28. All times are Ecuador time. The Mar 28 bench items come in Part 14.
  const mar28: Day = {
    id: 'day-2027-03-28',
    tripId: TRIP_ID,
    date: '2027-03-28',
    title: 'Free day in Cuenca',
    note: 'Rest first, no alarm, no fixed morning clock time before the 12:00 PM lunch. Ends after dinner, about 8:00 PM; the heritage village by night or the lighthouse beach moves dinner and extends the day. The handbook keeps this day unsightseeing: no bench item displaces the bearings walk or the placement shopping, except a the festival race race, which reschedules the walk and keeps the required shopping today.',
  };
  days.push(mar28);

  const mar28Morning: Branch = {
    id: 'branch-mar28-morning',
    tripId: TRIP_ID,
    dayId: mar28.id,
    label: 'Morning shape, the Cuenca brunch replaces the fixed lunch, never duplicates it',
    scope: 'block',
    options: [
      { id: 'rest', label: 'Rest first, fixed 12:00 PM lunch' },
      { id: 'udupi', label: 'Cuenca the cathedral, brunch replaces lunch' },
    ],
    selectedOptionId: 'rest',
    createdBy: AUTHOR,
  };
  const mar28Evening: Branch = {
    id: 'branch-mar28-evening',
    tripId: TRIP_ID,
    dayId: mar28.id,
    label: 'Evening shape, the heritage village by night and the lighthouse beach are alternatives, not additions',
    scope: 'evening',
    options: [
      { id: 'dinner', label: 'Fixed 7:00 PM dinner and early night' },
      { id: 'heritage', label: 'the heritage village by night, dinner moves' },
      { id: 'kaup', label: 'the lighthouse beach sunset, dinner after the return' },
    ],
    selectedOptionId: 'dinner',
    createdBy: AUTHOR,
  };
  branches.push(mar28Morning, mar28Evening);

  items.push(
    makeItem(mar28.id, {
      title: 'Wake naturally, unpack properly, housing desk',
      notes:
        'No alarm; rest first. This room is home for the placement, Mar 29 to Feb 14. Confirm anything outstanding with the housing desk.',
    }),
    makeItem(mar28.id, {
      title: 'Lunch near campus, a Cuenca vegetarian meal',
      startMin: 720,
      endMin: 780,
      branchId: mar28Morning.id,
      branchOptionId: 'rest',
      notes: 'Paid from small rupee cash; smaller vegetarian spots do not always take cards or UPI. Replaced by the Cuenca brunch on that branch.',
    }),
    makeItem(mar28.id, {
      title: 'local eSIM check, dollars, small provisions run',
      notes:
        'Around lunch, before the 1:30 PM walk. Include a plug adapter for Type C, D, and M sockets if the travel adapter does not cover them. Sort a physical Ecuadorn SIM today if one is needed for the placement month. Carry small notes for vendors and autos; UPI may not work with a foreign card.',
    }),
    makeItem(mar28.id, {
      title: 'Bearings walk',
      startMin: 810,
      endMin: 900,
      notes:
        'The point of the afternoon: hospital main entrance, the department and exact reporting place for Mar 29, the nearest food she will use, a pharmacy, the nearest working ATM, mess or cafeteria hours, and the timed walk from housing to hospital. Heat or rain: start earlier, shopping shifts to absorb it; never dropped for weather. Rescheduled to a stated time before the first placement day only if a the festival race race is taken.',
    }),
    makeItem(mar28.id, {
      title: 'Placement shopping',
      startMin: 900,
      notes:
        'Formal placement clothes, a work coat if required, toiletries refills, a cheap duffel for the trip home. Dress code confirmed with the hospital before travel. Anything the hospital requires for the first day is bought today; only the rest may slide to the Mar 29 evening. The Sucre shirt serves as first day formal wear if needed.',
    }),
    makeItem(mar28.id, {
      title: 'Dinner and an early night',
      startMin: 1140,
      endMin: 1200,
      branchId: mar28Evening.id,
      branchOptionId: 'dinner',
      notes: 'Shared with any other new arrivals if they arrive this weekend.',
    }),
    makeItem(mar28.id, {
      title: 'Dinner around the heritage village by night',
      branchId: mar28Evening.id,
      branchOptionId: 'heritage',
      notes: 'Either after the tour, about 8:30 PM, or early, about 5:30 PM, before it. The fixed 7:00 PM dinner does not stand alongside it.',
    }),
    makeItem(mar28.id, {
      title: 'Dinner after the lighthouse beach return',
      branchId: mar28Evening.id,
      branchOptionId: 'kaup',
      notes: 'Replaces the fixed 7:00 PM dinner; the heritage village by night does not happen on this branch.',
    }),
    makeItem(mar28.id, {
      title: 'Lay out tomorrow\'s documents',
      notes: 'Tonight, on every branch: approval letter printed and as PDF, passport, permit card, home institution paperwork.',
    }),
  );
  // Sun Mar 28 bench. All times are Ecuador time. Everything here is optional and none of
  // it displaces the bearings walk or the placement shopping, except a the festival race race.
  items.push(
    makeItem(mar28.id, {
      kind: 'bench',
      title: 'Share the 7:00 PM dinner with other new arrivals',
      notes:
        'Before travel, ask the hospital or the housing desk whether other new arrivals come this weekend and whether a group chat or contact route exists; the ask commits none of her contact details. Costs nothing and displaces nothing.',
      conditions: {
        note: 'Sits inside the fixed dinner. If an evening outing replaces it, interested observers are invited to the early or later dinner that outing creates.',
      },
    }),
    makeItem(mar28.id, {
      kind: 'bench',
      title: 'Cuenca the cathedral, temple visit and Cuenca brunch',
      startMin: 540,
      durationMin: 180,
      branchId: mar28Morning.id,
      branchOptionId: 'udupi',
      notes:
        'Provisional 2.5 to 3 hours door to door, confirmed locally. Depart about 9:00 AM after a natural wake; the brunch replaces the fixed 12:00 PM lunch. An earlier departure only if she specifically wants the morning activity.',
      conditions: {
        note: 'No alarm. Back in Cuenca without rushing, in time for the 1:30 PM bearings walk; if the morning starts late, the visit shortens or is dropped.',
      },
    }),
    makeItem(mar28.id, {
      kind: 'bench',
      title: 'the island and Salinas Beach, pointer only',
      notes:
        'Does not run today. Sits in the placement weekends note; this rest first day cannot carry the early start and guaranteed 11:00 AM return they need. Ferries are daytime and weather dependent; check locally when a weekend run is planned.',
      conditions: { note: 'Not eligible on Mar 28.' },
    }),
    makeItem(mar28.id, {
      kind: 'bench',
      title: 'the heritage village by night',
      startMin: 1110,
      endMin: 1230,
      durationMin: 120,
      branchId: mar28Evening.id,
      branchOptionId: 'heritage',
      notes:
        'Book ahead; call ahead to confirm the Mar 28 session. The only the heritage village item; the daytime tour is cut under the museum rule. Return by hired auto or taxi arranged at the venue.',
      conditions: {
        dayOfWeek: 'Sunday',
        note: 'Runs Saturdays and Sundays. Alternative to the lighthouse beach, not an addition. Dinner moves to about 8:30 PM after, or about 5:30 PM before.',
      },
    }),
    makeItem(mar28.id, {
      kind: 'bench',
      title: 'the lighthouse beach and its lighthouse at sunset',
      durationMin: 210,
      branchId: mar28Evening.id,
      branchOptionId: 'kaup',
      notes:
        '2.5 to 3.5 hours with travel. Dinner after the return replaces the fixed 7:00 PM dinner; the heritage village by night does not happen on this branch.',
      conditions: {
        note: 'Accepted exception to the no return after dark rule: coastal highway only, no rural or unlit backroads, hired driver or known taxi booked in advance, never a two wheeler.',
      },
    }),
    makeItem(mar28.id, {
      kind: 'bench',
      title: 'the hilltop viewpoint at golden hour',
      durationMin: 60,
      notes:
        'Late afternoon, about 1 hour, the top natural beauty pick for this slot. In town, short return, no dark rural road. the lake rides as the alternative inside this slot, not its own item.',
      conditions: {
        note: 'Around the bearings walk and rotation shopping, well before dark and finished ahead of the 7:00 PM dinner.',
      },
    }),
    makeItem(mar28.id, {
      kind: 'bench',
      title: 'village festival race, if one falls today',
      notes:
        'A few hours. Late March sits inside the coastal season, roughly November to March or April; check the specific weekend calendar locally in the days before. Pick a specific event with its travel time and attendance window written down before accepting.',
      conditions: {
        note: 'The one exception to the bench rule. Before accepting, write down the replacement bearings walk time before the first placement day; anything the hospital requires for the first day is still bought today, only the rest moves to Mar 29 evening. Highway return before dark by a driver booked in advance, leaving early if the bound requires it.',
      },
    }),
    makeItem(mar28.id, {
      kind: 'bench',
      title: 'traditional dance drama performance, if one is scheduled',
      notes: 'Evening. Only on confirmed terms.',
      conditions: {
        note: 'Confirmed venue and bounded attendance window, whether leaving before the end is practical confirmed before going, a return ride arranged in advance where needed, and no rural after dark return.',
      },
    }),
  );
  // Verification flag checks. Only flags that leave an action for the traveler become
  // Checks. Flags 3, 8, 10, 11, 13, 15, 17, 19, and 20 are settled facts with no action.
  // Flag 12 (the student guides request, Mar 6) and flag 18 (SA317 terminal) already exist as
  // check-student-guides and check-sa317-terminal, so they are not duplicated here.
  checks.push(
    makeCheck({
      id: 'check-flag1-mar17-dance',
      title:
        'Flag 1, still open: confirm the Mar 17 traditional dance venue, 7:00 PM time, and Wednesday run with the Perun Living Arts box office, or watch for a January 2027 calendar. Until confirmed, the Mar 17 cruise sequence stays conditional',
      deadline: '2027-03-17',
      dayId: 'day-2027-03-17',
    }),
    makeCheck({
      id: 'check-flag2-van-wait',
      title:
        'Flag 2: get written confirmation that the Juliaca to Puno van waits for the actual boat arrival, border delays included, alongside the Mar 18 Andes Express 12:30 PM sailing confirmation',
      deadline: '2027-03-17',
      dayId: 'day-2027-03-17',
    }),
    makeCheck({
      id: 'check-flag4-rajadamnern',
      title:
        'Flag 4: book the Mar 10 the Coliseo tickets through the stadium\'s official ticketing partner; bookable now, gates open 5:00 PM',
      deadline: '2027-03-10',
      dayId: 'day-2027-03-10',
    }),
    makeCheck({
      id: 'check-flag5-train-street',
      title:
        'Flag 5: verify Railway Lane access and evening train times near the day, never assume; no track access under the current local decree',
      deadline: '2027-03-22',
      dayId: mar22.id,
    }),
    makeCheck({
      id: 'check-flag6-beng-mealea',
      title:
        'Flag 6: hold the separate US$10 Ollantaytambo ticket from Machu Picchu Enterprise; the Machu Picchu Pass does not cover it. Gate opens 7:00 AM',
      deadline: '2027-03-16',
      dayId: 'day-2027-03-16',
    }),
    makeCheck({
      id: 'check-flag7-phare',
      title: 'Flag 7: buy the Andean Circus tickets for the confirmed 5:00 PM Sunday matinee',
      deadline: '2027-03-14',
      dayId: 'day-2027-03-14',
    }),
    makeCheck({
      id: 'check-flag9-6e109-checkin',
      title:
        'Flag 9: SA541 web check in at 5:30 PM Sucre time, 48 hour domestic window; screenshot the pass',
      deadline: '2027-03-25',
      dayId: mar25.id,
    }),
    makeCheck({
      id: 'check-flag9-6e1636-checkin',
      title:
        'Flag 9: SA540 web check in after 6:55 AM Sucre time, 24 hour international window; screenshot the pass',
      deadline: '2027-03-26',
      dayId: mar26.id,
    }),
    makeCheck({
      id: 'check-flag14-head-spa',
      title:
        'Flag 14: when choosing the Mar 19 head spa, confirm that venue\'s last appointment; some close at 8:00 PM',
      deadline: '2027-03-19',
      dayId: 'day-2027-03-19',
    }),
    makeCheck({
      id: 'check-flag16-puppets-dinner',
      title:
        'Flag 16, puppets branch only: identify a mondongo spot near the theatre that confirms service after the 8:00 PM show; Casa Mondongo closes by 8:30 PM',
      deadline: '2027-03-21',
      dayId: mar21.id,
    }),
  );

  return {
    trip,
    days: [...days].sort((a, b) => a.date.localeCompare(b.date)),
    items,
    branches,
    checks,
  };
}
