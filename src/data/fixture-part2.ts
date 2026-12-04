// Structured fixture for the fictional Andes and Altiplano trip, part 2,
// invented as sample data. Every day from Sun Mar 14 through
// Sat Mar 20, 2027 is converted in full, in the same format as
// fixture-andes.ts.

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

export function buildPart2Fixture(): FixtureData {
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

  const mar14: Day = {
    id: 'day-2027-03-14',
    tripId: TRIP_ID,
    date: '2027-03-14',
    title: 'Machu Picchu, sunrise day (pass day 1)',
    note: 'The Cusco cooking class stays on Mar 15. A Mar 14 move was considered and cannot fire beside the 5:00 PM matinee, so there is no Mar 14 condition for it. Moray and the reservoir are not on today\'s bench. They are already on the fixed Mar 15 circuit, and a sunset version cannot fit before a 5:00 PM the Andean Circus.',
  };
  const mar15: Day = {
    id: 'day-2027-03-15',
    tripId: TRIP_ID,
    date: '2027-03-15',
    title: 'Machu Picchu by bicycle, the small circuit (pass day 2)',
    note: 'Ollantaytambo is not a fold in today. It is a fixed visit on Mar 16 only.',
  };
  const mar16: Day = {
    id: 'day-2027-03-16',
    tripId: TRIP_ID,
    date: '2027-03-16',
    title: 'Outer temples, bus to Arequipa (pass day 3)',
    note: '',
  };
  const mar17: Day = {
    id: 'day-2027-03-17',
    tripId: TRIP_ID,
    date: '2027-03-17',
    title: 'the Memorial Museum and the memorial fields',
    note: 'No museum slot today by design. The the Cathedral belongs to the Mar 18 morning.',
  };
  const mar18: Day = {
    id: 'day-2027-03-18',
    tripId: TRIP_ID,
    date: '2027-03-18',
    title: 'Speedboat down the Lake Titicaca to Puno',
    note: 'The handbook\'s arrival night the bay promenade stroll is not an arrival night item (the arrival is about 9:00 to 9:30 PM, later in the delayed case, against a 4:45 AM wake); it is restored as a move, not a cut: a short wharf walk folded into the Mar 19 morning on the way to the Uros Islands boarding (see Mar 19).',
  };
  const mar19: Day = {
    id: 'day-2027-03-19',
    tripId: TRIP_ID,
    date: '2027-03-19',
    title: 'Uros Islands at dawn, bus to La Paz',
    note: '',
  };
  const mar20: Day = {
    id: 'day-2027-03-20',
    tripId: TRIP_ID,
    date: '2027-03-20',
    title: 'Tiwanaku and the Memory Museum',
    note: 'No Lake Titicaca Delta day trip from HCMC. The real Delta was Mar 18 to 8. There is no barber item today; the trip\'s one grooming visit sits on Mar 22 or Mar 23 (or Mar 17, if moved there). The head spa sits on Mar 19 evening; it does not fit a Mar 20 gap.',
  };

  const mar14Branch: Branch = {
    id: 'branch-mar14-splurge',
    tripId: TRIP_ID,
    dayId: mar14.id,
    label: 'Cusco splurge, decided on Mar 12 when the sunrise driver was arranged',
    scope: 'block',
    options: [
      { id: 'private', label: 'Private guided sunrise tour' },
      { id: 'shared', label: 'Shared mototaxi plus a shared licensed guide' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };

  const mar15Branch: Branch = {
    id: 'branch-mar15-mode',
    tripId: TRIP_ID,
    dayId: mar15.id,
    label: 'Circuit mode, chosen before departure',
    scope: 'block',
    options: [
      { id: 'bicycle', label: 'Bicycle as planned' },
      { id: 'early-bicycle', label: 'Earlier bicycle departure' },
      { id: 'tuktuk', label: 'Mototaxi for the whole circuit' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };

  const mar16Branch: Branch = {
    id: 'branch-mar16-bus',
    tripId: TRIP_ID,
    dayId: mar16.id,
    label: 'Open Decision A, Mar 16 bus: open, needs Maya\'s call plus operator verification',
    scope: 'day',
    options: [
      { id: 'option1', label: 'Option 1: 5:00 AM car start, 12:30 PM bus, arrive Arequipa about 6:30 PM' },
      { id: 'option2', label: 'Option 2: 6:00 AM car start, afternoon bus on another operator, arrive about 9:00 PM' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };

  const mar17Branch: Branch = {
    id: 'branch-mar17-evening',
    tripId: TRIP_ID,
    dayId: mar17.id,
    label: 'Evening anchor after the sunset cruise',
    scope: 'evening',
    options: [
      { id: 'dance', label: 'Wednesday dance performance confirmed' },
      { id: 'beer-olympics', label: 'No performance confirmed, Beer Olympics anchors' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };

  const mar18BoatBranch: Branch = {
    id: 'branch-mar18-boat',
    tripId: TRIP_ID,
    dayId: mar18.id,
    label: 'Boat confirmation, decided the evening of Mar 17',
    scope: 'day',
    options: [
      { id: 'boat', label: 'Boat runs as confirmed' },
      { id: 'case1', label: 'Case 1: boat unavailable or unconfirmed by the Mar 17 evening' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };

  const mar18TransferBranch: Branch = {
    id: 'branch-mar18-transfer',
    tripId: TRIP_ID,
    dayId: mar18.id,
    label: 'Onward transfer from Juliaca',
    scope: 'evening',
    options: [
      { id: 'van', label: 'Van connects to Puno' },
      { id: 'case2', label: 'Case 2: boat runs but the onward transfer fails' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };

  const mar19Branch: Branch = {
    id: 'branch-mar19-sonislet',
    tripId: TRIP_ID,
    dayId: mar19.id,
    label: 'Taquile Island branch, decided and booked by Mar 17 evening',
    scope: 'day',
    options: [
      { id: 'standard', label: 'Standard: Uros Islands, then the 10:30 AM bus' },
      { id: 'son-islet', label: 'Taquile Island after Uros Islands, then the 12:30 PM bus' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };

  const mar19EveningBranch: Branch = {
    id: 'branch-mar19-evening',
    tripId: TRIP_ID,
    dayId: mar19.id,
    label: 'Evening extra after dinner, at most one of the four',
    scope: 'evening',
    options: [
      { id: 'head-spa', label: 'Herbal hair wash head spa' },
      { id: 'massage', label: 'Massage in the center' },
      { id: 'cafe-apartments', label: 'Coffee at the balcony cafes' },
      { id: 'craft-beer', label: 'La Paz craft beer and jazz' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };

  const mar20CuChiBranch: Branch = {
    id: 'branch-mar20-cuchi',
    tripId: TRIP_ID,
    dayId: mar20.id,
    label: 'Tiwanaku timing',
    scope: 'day',
    options: [
      { id: 'morning', label: 'Morning Tiwanaku, afternoon museum' },
      { id: 'afternoon', label: 'Afternoon Tiwanaku, museum in the morning' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };

  const mar20EveningBranch: Branch = {
    id: 'branch-mar20-evening',
    tripId: TRIP_ID,
    dayId: mar20.id,
    label: 'Evening anchor, advance choice, pick one not both',
    scope: 'evening',
    options: [
      { id: 'motorbike', label: 'Motorbike street food tour' },
      { id: 'ao-show', label: 'Acrobatics show at the Municipal Theatre' },
    ],
    selectedOptionId: null,
    createdBy: AUTHOR,
  };

  const items: Item[] = [
    // Sun Mar 14, Machu Picchu sunrise day.
    makeItem(mar14.id, {
      title: 'Wake',
      startMin: 250,
      notes: 'Shoulders and knees covered for the upper level.',
    }),
    makeItem(mar14.id, {
      kind: 'booking',
      title: 'Sunrise driver',
      notes: 'Arranged by message on Mar 12 and confirmed on Mar 13 before sleeping.',
      booking: {
        subtype: 'transport',
        provider: '',
        reference: '',
        address: '',
        cutoffs: [
          { label: 'Arranged by message', atISO: '2027-03-12' },
          { label: 'Confirmed before sleeping', atISO: '2027-03-13' },
        ],
      },
    }),
    makeItem(mar14.id, {
      title: 'Private guided sunrise tour, the Cusco splurge',
      branchId: mar14Branch.id,
      branchOptionId: 'private',
      notes: 'Decision made on Mar 12, when the sunrise driver was arranged. The day works either way.',
    }),
    makeItem(mar14.id, {
      title: 'Shared mototaxi plus a shared licensed guide',
      branchId: mar14Branch.id,
      branchOptionId: 'shared',
      notes: 'Decision made on Mar 12, when the sunrise driver was arranged. The day works either way.',
    }),
    makeItem(mar14.id, {
      title: 'Arrive Machu Picchu, sunrise from the north reflection pond',
      startMin: 300,
      endMin: 330,
    }),
    makeItem(mar14.id, {
      title: 'Coffee and a snack at the stalls facing the north pond',
      notes: 'After sunrise, before the interior block, so something is eaten well before the 9:30 AM gate stalls breakfast.',
    }),
    makeItem(mar14.id, {
      title: 'Machu Picchu interior against the crowd flow',
      startMin: 390,
      endMin: 570,
      notes: 'Starts about 6:30 to 6:45 AM, after sunrise. Allow 2.5 to 3 hours. Outer gallery bas reliefs first, then the Bakan upper level when it opens at 7:40 AM.',
    }),
    makeItem(mar14.id, {
      title: 'Breakfast at the gate stalls',
      startMin: 570,
    }),
    makeItem(mar14.id, {
      title: 'Sacsayhuaman',
      endMin: 780,
      notes: 'After the gate stalls breakfast. South Gate causeway on foot, the Bayon (allow 1 hour), Baphuon, Terrace of the Elephants.',
    }),
    makeItem(mar14.id, {
      title: 'Temples done for the day, mototaxi back to town, cheap lunch near the San Pedro Market',
      startMin: 780,
      notes: 'About 1:00 PM.',
    }),
    makeItem(mar14.id, {
      title: 'Hostel rest, shower, nap',
      notes: 'Afternoon.',
    }),
    makeItem(mar14.id, {
      kind: 'booking',
      title: 'the Andean Circus, Sunday matinee',
      startMin: 1020,
      notes: 'Status, worded identically here and in verification flag 7: the 5:00 PM matinee is confirmed on the venue\'s official calendar, which shows a 5:00 PM show on Wednesdays, Fridays, and Sundays from November 2026 through March 2027 alongside the nightly 8:00 PM show, and Mar 14, 2027 is a Sunday; only the ticket purchase remains. Moved from the 8:00 PM show (load balance move 3).',
      booking: {
        subtype: 'other',
        provider: 'the Andean Circus',
        reference: '',
        address: '',
        cutoffs: [],
      },
    }),
    makeItem(mar14.id, {
      title: 'Dinner at a Andean restaurant off San Blas square',
      notes: 'After the matinee. Part of a full evening, finishing early only relative to the trip\'s latest nights; second Machu Picchu day tomorrow.',
    }),
    makeItem(mar14.id, {
      title: 'San Blas square for drinks',
      notes: 'Kept for drinks after dinner.',
    }),
    makeItem(mar14.id, {
      title: 'Night market',
      notes: 'After the matinee, part of the full evening.',
    }),
    makeItem(mar14.id, {
      kind: 'bench',
      title: 'Andean massage in town',
      startMin: 900,
      durationMin: 60,
      conditions: { note: 'Heat slot, the handbook\'s 3:00 PM slot, if the nap loses.' },
    }),
    makeItem(mar14.id, {
      kind: 'bench',
      title: 'the condor sanctuary, the rescue dogs',
      durationMin: 90,
      conditions: { note: 'Mar 14 only, early to mid afternoon, about 90 minutes door to door. It does not float to Mar 15, and it does not fit late afternoon before the 5:00 PM the Andean Circus.' },
    }),
    makeItem(mar14.id, {
      kind: 'bench',
      title: 'Whatever Wild Rooster is running this evening',
      conditions: { note: 'Before or after San Blas square, as the hostel social item inside the full evening.' },
    }),

    // Mon Mar 15, Machu Picchu by bicycle.
    makeItem(mar15.id, {
      title: 'Wake, real breakfast, rent the bicycle',
      startMin: 420,
      notes: 'Num banh chok, Peru\'s signature breakfast noodle, as the pick. Rent the bicycle in town, brakes and gears checked, at least 3 litres of water carried.',
    }),
    makeItem(mar15.id, {
      title: 'Before departure, choose the mode for the whole circuit',
      notes: 'Chosen from the rental shop\'s route estimate and the booked class start time, with the total bicycle cost, including any pickup provision, compared against the shared mototaxi quote before choosing, and with the hostel asked whether another traveler wants to share the circuit. No improvised mid circuit vehicle switch is assumed.',
    }),
    makeItem(mar15.id, {
      title: 'Ride the small circuit plus Moray by bicycle',
      startMin: 480,
      branchId: mar15Branch.id,
      branchOptionId: 'bicycle',
      notes: 'About 40 km, flat; a geographic estimate, to confirm with the rental shop. Qenqo first (1 to 1.5 hours, ahead of the tour bus peak), then Puka Pukara, the reservoir, Moray to finish. Route note: Moray sits on the Grand Circuit loop, but it is adjacent to the small circuit at the reservoir, so the route works as written. A latest town departure and a temple finish deadline are set at booking against the cooking class start time.',
    }),
    makeItem(mar15.id, {
      title: 'Earlier bicycle departure, same small circuit plus Moray',
      branchId: mar15Branch.id,
      branchOptionId: 'early-bicycle',
      notes: 'Authorized if the shop\'s route estimate says the class needs the margin.',
    }),
    makeItem(mar15.id, {
      kind: 'bench',
      title: 'The same small circuit by mototaxi for the whole circuit',
      branchId: mar15Branch.id,
      branchOptionId: 'tuktuk',
      conditions: { note: 'Fallback shape, decided before departure: runs if cycling is off the table on the rental shop\'s route estimate against the booked class start time.' },
    }),
    makeItem(mar15.id, {
      title: 'Turnaround deadline, set at departure',
      notes: 'If it is hit, the remaining temples are shortened or dropped and the bicycle is ridden back, or a pickup that can carry the bicycle is arranged through the rental shop. The shortening or dropping is a safety interruption only: it applies only when the deadline is actually hit on the day, and it is never a planned way to fit the class, which is fitted by the mode chosen before departure.',
    }),
    makeItem(mar15.id, {
      title: 'Light lunch near the temples or back toward town, shade and rest 45 minutes',
      startMin: 750,
      notes: 'Kept light, because the cooking class and the 7:00 PM family dinner both follow today.',
    }),
    makeItem(mar15.id, {
      kind: 'booking',
      title: 'Andean home cooking class, pachamanca',
      endMin: 990,
      notes: 'Mid afternoon heat slot. Complements rather than duplicates the Sucre class. The class is protected: its start time and meeting point are confirmed at booking, and the ride is planned around that start time. The class taken is one ending by about 4:30 PM, ahead of the 7:00 PM family dinner.',
      booking: {
        subtype: 'tour',
        provider: '',
        reference: '',
        address: '',
        cutoffs: [],
      },
    }),
    makeItem(mar15.id, {
      title: 'Book tomorrow\'s bus to Arequipa through the hostel',
      notes: 'During the day. Operator, departure point, time, hostel pickup. The departure itself is open decision A on Mar 16.',
    }),
    makeItem(mar15.id, {
      title: 'Negotiate tomorrow\'s outer temple car by this evening',
      notes: 'A car in both branches of open decision A, not a mototaxi. Agree the full multi stop car rate upfront, covering Ollantaytambo, Pisac, the wait time at each stop, and the drop off at the bus departure point, so no leg of the day is repriced on the day. Ask the hostel whether another traveler wants to share this exact Ollantaytambo and Pisac route on a timetable that still fits the bus check in, and compare the total shared price against the private price before deciding; a compatible share is taken where one is available, without changing the temple order and without compromising the bus check in, and finding a companion is not a condition of the excursion, which runs privately if no share appears.',
    }),
    makeItem(mar15.id, {
      title: 'Back in town, pack the bag',
      startMin: 1020,
    }),
    makeItem(mar15.id, {
      title: 'Wild Rooster family dinner',
      startMin: 1140,
      notes: 'Sign up at the bar before 6:30 PM. The evening\'s fixed anchor. the Andean Circus is not tonight; it moved to Mar 14.',
    }),
    makeItem(mar15.id, {
      kind: 'bench',
      title: 'Beer pong and the hostel pub crawl',
      conditions: { energy: 'high', note: 'Rolls on from the family dinner. Energy dependent, the first thing dropped tonight. The crawl is cut off by about 11:00 PM ahead of the Mar 16 early start.' },
    }),
    makeItem(mar15.id, {
      kind: 'bench',
      title: 'Andean massage',
      durationMin: 60,
      conditions: { note: 'Heat slot alternative. Only after the cooking class, and only if the class is confirmed to end by about 3:45 PM, the end time that leaves the full hour before the 5:00 PM packing. If the confirmed class end runs later, the massage does not fire; it is not shortened into the packing.' },
    }),
    makeItem(mar15.id, {
      kind: 'bench',
      title: 'Slow San Pedro Market afternoon, small and light purchases only',
      conditions: { note: 'Conditional on the booked cooking class timetable. Takes only the afternoon time the confirmed class start and finish leave behind; if the class timetable tightens the afternoon, this is the item that shrinks, and it never eats the 5:00 PM packing or the bus booking errand.' },
    }),
    makeItem(mar15.id, {
      kind: 'bench',
      title: 'Grand Circuit temples: Qorikancha, Tambomachay, Tipon',
      conditions: { note: 'Not added automatically; they enter only as an explicit choice, and only if the class still fits.' },
    }),

    // Tue Mar 16, outer temples and bus to Arequipa.
    makeItem(mar16.id, {
      title: 'Check out of Wild Rooster Cusco before the car leaves',
      notes: 'The bag rides in the car all morning and goes straight to the bus departure point, so there is no return to the hostel for luggage between the temples and the bus.',
    }),
    makeItem(mar16.id, {
      kind: 'booking',
      title: 'Outer temple car with the driver arranged last night',
      notes: 'By car in both branches of open decision A. Order per the load balance move: Ollantaytambo first, then Pisac on the return leg. The full route and its driving allowances are confirmed with the driver when the car is negotiated on Mar 15. The driver works backward from the bus check in, not the departure.',
      booking: {
        subtype: 'transport',
        provider: '',
        reference: '',
        address: '',
        cutoffs: [{ label: 'Car and full multi stop rate negotiated by', atISO: '2027-03-15' }],
      },
    }),
    makeItem(mar16.id, {
      title: 'Car start',
      startMin: 300,
      branchId: mar16Branch.id,
      branchOptionId: 'option1',
      notes: 'The drive to Ollantaytambo is roughly 1 hour 15 to 1 hour 30.',
    }),
    makeItem(mar16.id, {
      title: 'Arrive Ollantaytambo, ahead of the 7:00 AM opening',
      startMin: 375,
      endMin: 390,
      branchId: mar16Branch.id,
      branchOptionId: 'option1',
      notes: 'About 6:15 to 6:30 AM, with a possible wait at the gate. The early start buys the quieter first entry once the gate opens, not entry at arrival.',
    }),
    makeItem(mar16.id, {
      title: 'Standard car start',
      startMin: 360,
      branchId: mar16Branch.id,
      branchOptionId: 'option2',
    }),
    makeItem(mar16.id, {
      title: 'Arrive Ollantaytambo after its 7:00 AM opening',
      branchId: mar16Branch.id,
      branchOptionId: 'option2',
      notes: 'Arrives later than Option 1, and says so.',
    }),
    makeItem(mar16.id, {
      title: 'Breakfast carried in the car or taken at the Ollantaytambo stalls',
      notes: 'Both branches start before any town breakfast is realistic.',
    }),
    makeItem(mar16.id, {
      title: 'Ollantaytambo',
      costAmount: 10,
      costCurrency: 'USD',
      notes: 'Not covered by the Machu Picchu Pass. Machu Picchu Enterprise, the official ticket authority, sells a separate Ollantaytambo one day ticket at US$10, listed apart from the Machu Picchu Pass, so the separate ticket is settled and budgeted as fact. Opens at 7:00 AM per the Machu Picchu Enterprise temple listing (the ticket itself is valid from 6:00 AM to 6:30 PM, but the gate opening on the temple listing reads 7:00 AM).',
    }),
    makeItem(mar16.id, {
      title: 'Pisac on the return leg',
      notes: 'Covered by the 3 day pass.',
    }),
    makeItem(mar16.id, {
      title: 'Back in Cusco',
      startMin: 690,
      branchId: mar16Branch.id,
      branchOptionId: 'option1',
    }),
    makeItem(mar16.id, {
      title: 'Buy lunch before the 12:30 PM bus, eaten on board',
      branchId: mar16Branch.id,
      branchOptionId: 'option1',
      notes: 'The return by 11:30 AM leaves no sit down lunch before the bus check in.',
    }),
    makeItem(mar16.id, {
      kind: 'booking',
      title: '12:30 PM bus Cusco to Arequipa',
      startMin: 750,
      endMin: 1110,
      branchId: mar16Branch.id,
      branchOptionId: 'option1',
      notes: 'Booked on Mar 15 during the day, through the hostel. Arrive Arequipa about 6:30 PM.',
      booking: {
        subtype: 'transport',
        provider: '',
        reference: '',
        address: '',
        cutoffs: [{ label: 'Booked through the hostel on', atISO: '2027-03-15' }],
      },
    }),
    makeItem(mar16.id, {
      title: 'Back in Cusco',
      startMin: 780,
      branchId: mar16Branch.id,
      branchOptionId: 'option2',
    }),
    makeItem(mar16.id, {
      kind: 'booking',
      title: 'Afternoon bus Cusco to Arequipa, another operator',
      endMin: 1260,
      branchId: mar16Branch.id,
      branchOptionId: 'option2',
      notes: 'Booked on Mar 15 during the day, through the hostel. Arrive about 9:00 PM. Lunch sits inside the waiting window. Background: no 2:45 PM the big operator departure exists on this route (verified, flag 3; the published daytime departures are 8:45 AM, 9:45 AM, and 12:30 PM, and 2:45 PM is a departure on another route in the operator\'s network), so the afternoon branch rests on other operators or a later arrival, and a 7:00 PM Meet Up cannot coexist with an 8:45 PM arrival.',
      booking: {
        subtype: 'transport',
        provider: '',
        reference: '',
        address: '',
        cutoffs: [{ label: 'Booked through the hostel on', atISO: '2027-03-15' }],
      },
    }),
    makeItem(mar16.id, {
      title: 'Mototaxi or the ride app to the stay',
      branchId: mar16Branch.id,
      branchOptionId: 'option1',
    }),
    makeItem(mar16.id, {
      title: 'Direct the ride app or a prearranged ride straight to the hostel',
      branchId: mar16Branch.id,
      branchOptionId: 'option2',
      notes: 'No walking unfamiliar streets at night.',
    }),
    makeItem(mar16.id, {
      kind: 'booking',
      title: 'Wild Rooster Arequipa',
      notes: 'Night 1 of 2.',
      booking: {
        subtype: 'hotel',
        provider: '',
        reference: '',
        address: '',
        cutoffs: [],
        checkInDate: '2027-03-16',
        checkOutDate: '2027-03-18',
        nights: 2,
      },
    }),
    makeItem(mar16.id, {
      title: 'Confirm the Mar 18 speedboat and book the Juliaca to Puno van, in writing',
      notes: 'On arrival, attempted in writing where the hour allows; first thing Mar 17 morning if the arrival is too late. Confirm the speedboat with the operator (pier, sailing time, and the 11:30 AM pier arrival for exit formalities), and book the Mar 18 van with the answers in writing.',
    }),
    makeItem(mar16.id, {
      title: 'Hostel Meet Up, preserved',
      startMin: 1140,
      branchId: mar16Branch.id,
      branchOptionId: 'option1',
      notes: 'The Andean family dinner will likely be missed; that is accepted in the handbook.',
    }),
    makeItem(mar16.id, {
      title: 'Hostel Meet Up, join if still running',
      branchId: mar16Branch.id,
      branchOptionId: 'option2',
      notes: 'The Andean family dinner will likely be missed; that is accepted in the handbook.',
    }),
    makeItem(mar16.id, {
      kind: 'bench',
      title: 'Rainbow Mountain upgrade',
      conditions: { note: 'Advance choice branch, not a same day option. Per Maya\'s standing decision it stays in this document, reclassified: it requires a dedicated day reshuffle, not a slot in this morning. Panel warning: all panel legs said it cannot fit alongside the bus (about 5 hours of driving alone; it needs a dedicated day). Taking it means restructuring the trip, not accepting a risk on the day.' },
    }),
    makeItem(mar16.id, {
      kind: 'bench',
      title: 'Short riverfront walk along the riverfront',
      branchId: mar16Branch.id,
      branchOptionId: 'option1',
      conditions: { note: 'Arrival night. Runs only on the earlier arrival, about 6:30 PM under Option 1; on the about 9:00 PM arrival under Option 2 it does not run. One visit total across the Mar 16 and Mar 17 riverfront entries: if taken tonight it is not repeated on Mar 17. Yanahuara viewpoint is not on this night: it closes about 6:00 PM and both arrival branches land at 6:30 PM or later; it stays covered by the Mar 17 late afternoon entry.' },
    }),
    makeItem(mar16.id, {
      kind: 'bench',
      title: 'Waiting window: hostel rest, the pool and common areas, or a slow pass through the San Pedro Market',
      branchId: mar16Branch.id,
      branchOptionId: 'option2',
      conditions: { note: 'Option 2 only, from the about 1:00 PM return until the afternoon bus check in; under Option 1 the 12:30 PM bus leaves no window. The bag already rides in the car to the bus departure point. Settled at the Mar 15 booking: the actual bus check in deadline, and whether the operator accepts secure early luggage storage at the departure point. The hostel common areas are used only if post checkout access is permitted and the round trip back still leaves the full bus check in buffer; otherwise lunch is taken and the wait happens near the confirmed departure point. Luggage remains in confirmed custody throughout: in the car, in the operator\'s secure storage, or with her.' },
    }),

    // Wed Mar 17, the Memorial Museum and the memorial fields.
    makeItem(mar17.id, {
      title: 'Wake, solid breakfast',
      startMin: 420,
      notes: 'Cover arms and legs at both sites.',
    }),
    makeItem(mar17.id, {
      kind: 'booking',
      title: 'One mototaxi driver for the full scope',
      startMin: 460,
      endMin: 840,
      notes: 'Full scope stated when the price is agreed: the Memorial Museum first, then the memorial fields, then back to the city, roughly six hours of service from the about 7:40 AM hostel pickup to the about 2:00 PM return, with the wait at each site and the return drop off in the city included in the agreed price. At the arranging, the hostel is asked whether another traveler wants to share the driver, mirroring the Mar 15 circuit ask.',
      booking: {
        subtype: 'transport',
        provider: '',
        reference: '',
        address: '',
        cutoffs: [{ label: 'Arrange via the hostel by Mar 16 night', atISO: '2027-03-16' }],
      },
    }),
    makeItem(mar17.id, {
      title: 'Memorial Museum at opening, with the audio guide',
      startMin: 480,
      endMin: 600,
      notes: 'Allow 1.5 to 2 hours.',
    }),
    makeItem(mar17.id, {
      title: 'the memorial fields, with the audio guide',
      startMin: 615,
      endMin: 780,
      notes: 'Straight out with the same driver, 45 to 60 minutes. Arrival about 10:15 to 11:00 AM; the visit runs from that arrival to about 1:00 PM.',
    }),
    makeItem(mar17.id, {
      title: 'Back in the city, late lunch at the San Camilo Market, then a quiet wander there',
      startMin: 840,
    }),
    makeItem(mar17.id, {
      title: 'Pack fully this afternoon',
      notes: 'Afternoon deliberately light. Any laundry dropped returns tomorrow morning and is folded in on Mar 18 before the bag is collected at 11:00 AM. The Bolivia visa printout (entry port: the river crossing) goes on top of the bag.',
    }),
    makeItem(mar17.id, {
      title: 'Mar 18 boat and van confirmation, and the Mar 18 fallback decision point',
      notes: 'Operator, pier, sailing time, and an 11:30 AM pier arrival for exit formalities, with the Juliaca to Puno van answers in writing, completed this evening if not already confirmed on the Mar 16 arrival. Whichever sailing is booked, the confirmation takes that sailing\'s own arrival time and a van arrangement matched to it. This evening is the decision point for the Mar 18 fallback; a fixed item tonight, not only a note inside Mar 18.',
    }),
    makeItem(mar17.id, {
      title: 'Decide and book the Mar 19 Taquile Island branch, if in play',
      notes: 'Through the Puno stay or a local operator, as one combined Uros Islands and Taquile Island timetable, in the same round of messages as the boat and van confirmation.',
    }),
    makeItem(mar17.id, {
      kind: 'booking',
      title: 'Sunset cruise from the riverfront',
      startMin: 1020,
      notes: 'Sequenced as one plan with the evening anchor. If a 7:00 PM performance is confirmed, the cruise is taken only if it returns by about 6:30 PM. Before both are locked, confirm the cruise\'s actual duration and the venue\'s distance from the riverfront, because a return by about 6:30 PM leaves only about 30 minutes for disembarking and the transfer. The sequence budgets Arequipa evening traffic between the riverfront and the venue.',
      booking: {
        subtype: 'tour',
        provider: '',
        reference: '',
        address: 'the riverfront',
        cutoffs: [],
      },
    }),
    makeItem(mar17.id, {
      kind: 'booking',
      title: 'Traditional dance performance in Arequipa',
      branchId: mar17Branch.id,
      branchOptionId: 'dance',
      notes: 'Book ahead once confirmed. Venue and time to be confirmed from the venue itself; the top priority verification. A 7:00 PM performance locks only if the venue is within walking distance of the riverfront or the confirmed transfer fits inside the cruise return window with margin; otherwise the performance timing or the cruise choice is adjusted before either is locked.',
      booking: {
        subtype: 'other',
        provider: '',
        reference: '',
        address: '',
        cutoffs: [],
      },
    }),
    makeItem(mar17.id, {
      title: 'Dinner after the dance performance',
      branchId: mar17Branch.id,
      branchOptionId: 'dance',
      notes: 'At a nearby option chosen once the venue is confirmed; not squeezed into the cruise to venue transfer.',
    }),
    makeItem(mar17.id, {
      title: 'Wild Rooster Beer Olympics, evening anchor',
      branchId: mar17Branch.id,
      branchOptionId: 'beer-olympics',
      notes: 'If no Wednesday dance performance is confirmed, it becomes the evening anchor after the cruise.',
    }),
    makeItem(mar17.id, {
      title: 'Dinner after the Beer Olympics',
      branchId: mar17Branch.id,
      branchOptionId: 'beer-olympics',
    }),
    makeItem(mar17.id, {
      kind: 'bench',
      title: 'Andean massage',
      durationMin: 60,
      conditions: { note: 'Afternoon, the pampering slot.' },
    }),
    makeItem(mar17.id, {
      kind: 'bench',
      title: 'Boutique barber with a hot towel straight razor shave',
      conditions: { note: 'Afternoon pampering slot. Can be the trip\'s one grooming visit here instead of in Sucre; if it happens here, it is not repeated later.' },
    }),
    makeItem(mar17.id, {
      kind: 'bench',
      title: 'Laundry drop',
      conditions: { note: 'Afternoon admin. Returns by 10:00 AM Mar 18, in time for the boat.' },
    }),
    makeItem(mar17.id, {
      kind: 'bench',
      title: 'Yanahuara viewpoint',
      endMin: 990,
      conditions: { energy: 'high', note: 'Late afternoon, only if energy remains, one of Yanahuara viewpoint, the riverfront, or the Cathedral afternoon session. Ends by about 4:30 PM so she is at the cruise pier for the 5:00 PM sunset cruise.' },
    }),
    makeItem(mar17.id, {
      kind: 'bench',
      title: 'The riverfront',
      endMin: 990,
      conditions: { energy: 'high', note: 'Late afternoon, only if energy remains, ending by about 4:30 PM. One visit total across the Mar 16 and Mar 17 entries: if the riverfront walk was taken on the Mar 16 arrival night, it is not repeated here.' },
    }),
    makeItem(mar17.id, {
      kind: 'bench',
      title: 'the Cathedral afternoon session',
      endMin: 990,
      conditions: { energy: 'high', note: 'Late afternoon, only if energy remains, ending by about 4:30 PM. Same riverfront as the cruise pier. Afternoon session 2:00 PM to 5:00 PM (verification flag 10, verified; no official palace source publishes hours, so this rests on the consistent current listings). Visited once across the two days: if taken here, the Mar 18 morning palace option does not run; if not, that morning option stands as written.' },
    }),
    makeItem(mar17.id, {
      kind: 'bench',
      title: 'Heritage cocktails at the riverside cafe or the hotel bar',
      conditions: { note: 'Evening extra.' },
    }),
    makeItem(mar17.id, {
      kind: 'bench',
      title: 'San Francisco Street',
      conditions: { note: 'Evening extra.' },
    }),
    makeItem(mar17.id, {
      kind: 'bench',
      title: 'Beer Olympics at Wild Rooster',
      branchId: mar17Branch.id,
      branchOptionId: 'dance',
      conditions: { dayOfWeek: 'Wednesday', note: 'Evening extra, Wednesdays. Also the fallback evening anchor if no dance performance is confirmed, see the fixed evening sequence.' },
    }),

    // Thu Mar 18, speedboat to Juliaca and van to Puno.
    makeItem(mar18.id, {
      title: 'Check out by the hostel\'s time, bag in hostel storage',
      notes: 'Morning. Any laundry dropped on Mar 17 comes back by 10:00 AM and is folded into the bag before the 11:00 AM collection. Confirm today\'s sailing, pier, and the 11:30 AM pier arrival with the operator by message this morning.',
    }),
    makeItem(mar18.id, {
      title: 'Collect the bag, light lunch near the port, mototaxi to the International Passenger Port',
      startMin: 660,
      notes: 'By 11:00 AM, head toward the port side of the city. The port is on the riverfront, at the boat restaurant area, arriving at the pier by about 11:30 AM.',
    }),
    makeItem(mar18.id, {
      title: 'Cash today: small denominations on your person',
      notes: 'Small bolivianos and dollar notes, for border and port incidentals along the crossing, so no fee or small payment waits on breaking a large bill.',
    }),
    makeItem(mar18.id, {
      title: 'Offline readiness, before the boat',
      notes: 'Save offline screenshots of the van operator contact, the Juliaca pickup point, and the Puno stay address, plus the Bolivia eSIM activation steps, so the border crossing and the evening transfer do not depend on signal. Also save an offline map pin for the Juliaca pickup spot, and confirm the van driver\'s or dispatcher\'s direct messaging number, so she can message immediately on clearing Bolivian customs.',
    }),
    makeItem(mar18.id, {
      title: 'Dinner, one of three forms',
      notes: 'Nothing sits between the late morning port lunch and the late arrival. The first form is secured before the boat leaves: a substantial shelf stable takeaway meal bought in Arequipa before boarding, carried on the boat and eaten on the crossing (a perishable takeaway only if eaten promptly on the crossing; an unrefrigerated perishable meal is never saved until Juliaca). Second: a quick stop in Juliaca before the van departs, if the van timing allows, with bun ca Juliaca, the local fish noodle soup, as the named pick. Third: a late meal in Puno on arrival at about 9:00 to 9:30 PM. One of the three happens; the day does not run on the port lunch alone. Keep a light snack and water from the boat or the port on your person.',
    }),
    makeItem(mar18.id, {
      title: 'At the pier, 60 minutes before departure',
      startMin: 690,
      branchId: mar18BoatBranch.id,
      branchOptionId: 'boat',
      notes: 'Per the operator\'s published boarding rule. Passport and printed Bolivia visa on your person.',
    }),
    makeItem(mar18.id, {
      kind: 'booking',
      title: 'Andes Express speedboat to Juliaca',
      startMin: 750,
      endMin: 1020,
      leaveByBufferMin: 60,
      branchId: mar18BoatBranch.id,
      branchOptionId: 'boat',
      notes: 'blue boat about 1:30 PM is the alternative sailing. Whichever sailing is booked, the Mar 17 written confirmation takes that sailing\'s own arrival time and a van arrangement matched to it; if the blue boat sequence cannot be confirmed in writing, it is not treated as an interchangeable alternative. Border formalities en route: Peru exit at the upstream post, Bolivia entry at the river crossing. Activate the Bolivia eSIM at the crossing or on landing.',
      booking: {
        subtype: 'transport',
        provider: 'Andes Express',
        reference: '',
        address: 'International Passenger Port, the riverfront, the boat restaurant area',
        cutoffs: [{ label: 'Sailing confirmed in writing by', atISO: '2027-03-17' }],
      },
    }),
    makeItem(mar18.id, {
      title: 'Land Juliaca',
      startMin: 1020,
      endMin: 1050,
      branchId: mar18BoatBranch.id,
      branchOptionId: 'boat',
      notes: 'About 5:00 to 5:30 PM. 6:30 PM is the delayed case, if the border stop runs long; allow to about 7:00 PM only in that case. Cash from an ATM if needed.',
    }),
    makeItem(mar18.id, {
      title: 'Cancel the boat dependent chain, confirm lawful replacement transport and accommodation',
      branchId: mar18BoatBranch.id,
      branchOptionId: 'case1',
      notes: 'Confirmed before anything proceeds. If the replacement departure requires it, the Arequipa stay extends through Mar 18, and Mar 18 to 8 is recalculated from the confirmed arrival rather than replanned around an assumed one.',
    }),
    makeItem(mar18.id, {
      title: 'Morning bus via Desaguadero and Kasani to La Paz, then the onward bus to Puno the same evening',
      branchId: mar18BoatBranch.id,
      branchOptionId: 'case1',
      notes: 'The same day bus fallback through Kasani no longer clearly needs a separate pre filed visa: a recent border policy update expanded the list of checkpoints where the standard entry visa is accepted, and both crossings on this route are on that list (verification flag 11, verified with that caution). One official tourism page still advises matching the checkpoint named on the visa, so this premise is read as probably outdated rather than settled. The visa premise is to be rechecked against the immigration authority\'s own statement before it is ever relied on. The standing plan already holds that a Kasani fallback visa may be filed by Mar 15 only if the main application is rejected or expired; that filing remains the conservative cover.',
    }),
    makeItem(mar18.id, {
      kind: 'booking',
      title: 'Prearranged van Juliaca to Puno',
      startMin: 1080,
      endMin: 1290,
      branchId: mar18TransferBranch.id,
      branchOptionId: 'van',
      notes: 'Critical advance reservation. About 3 hours, departing about 6:00 to 6:15 PM once disembarking is done, confirmed in writing to wait for the actual boat arrival, including border delays. The cushion is minimal, and the risk sits before the landing: delays at the border formalities can push the landing toward the 6:30 PM delayed case, so the written confirmation must cover border delays explicitly, not only a simple wait. Arrive Puno about 9:00 to 9:30 PM (about 10:00 to 10:30 PM in the delayed case).',
      booking: {
        subtype: 'transport',
        provider: '',
        reference: '',
        address: '',
        cutoffs: [{ label: 'Booked with the answers in writing by', atISO: '2027-03-17' }],
      },
    }),
    makeItem(mar18.id, {
      kind: 'booking',
      title: 'Lago Hotel, Puno',
      branchId: mar18TransferBranch.id,
      branchOptionId: 'van',
      notes: '1 night. The hotel is notified ahead of the about 9:00 to 9:30 PM arrival, and the transfer from the van drop off to the hotel is direct.',
      booking: {
        subtype: 'hotel',
        provider: '',
        reference: '',
        address: '',
        cutoffs: [],
        checkInDate: '2027-03-18',
        checkOutDate: '2027-03-19',
        nights: 1,
      },
    }),
    makeItem(mar18.id, {
      title: 'Arrival jobs in Puno',
      branchId: mar18TransferBranch.id,
      branchOptionId: 'van',
      notes: 'Arrange tomorrow\'s Uros Islands boat by message before arrival where possible, otherwise through the stay on arrival (deliberately not prepaid; a later start is acceptable), unless the Taquile Island branch was booked on Mar 17 evening, in which case tonight is a reconfirmation only. Confirm the Bolivia eSIM is live. If the Taquile Island branch is in play, confirm the later 12:30 PM bus to La Paz tonight. For the standard branch: establish both bus departures for tomorrow (the standard 10:30 AM and the later slot) and their booking or change terms; where the operator allows it, secure a changeable booking or an operator supported arrangement covering the later seat; and settle the fallback if the later departure is full, so the slip cushion rests on a secured arrangement where one could be had, and otherwise on known availability.',
    }),
    makeItem(mar18.id, {
      title: 'Overnight in Juliaca, replan Mar 19 around a morning departure to Puno',
      branchId: mar18TransferBranch.id,
      branchOptionId: 'case2',
      notes: 'The van does not wait, or the connection otherwise breaks.',
    }),
    makeItem(mar18.id, {
      kind: 'bench',
      title: 'Sillustani towers, small boat through the flooded forest',
      durationMin: 180,
      branchId: mar18TransferBranch.id,
      branchOptionId: 'case2',
      conditions: { note: 'Inside the Case 2 fallback morning only (Mar 19, from Juliaca), about 2.5 to 3 hours door to door, taken before the bus if the replanned departure leaves room. It stands nowhere on the main line: there the van leaves Juliaca that evening and there is no window for it.' },
    }),
    makeItem(mar18.id, {
      kind: 'bench',
      title: 'the Cathedral and cloisters',
      startMin: 480,
      endMin: 600,
      conditions: { note: 'Morning, visit about 8:00 to 10:00 AM, the single morning option today, on the same riverfront as the boat pier. Shoulders and knees covered. Hard line on the return: back at the hostel by 10:30 AM, luggage collected by 11:00 AM, lunch near the port, at the pier by about 11:30 AM for the 12:30 PM boat. Does not run if the Mar 17 afternoon palace session was taken.' },
    }),
    makeItem(mar18.id, {
      kind: 'bench',
      title: 'Slow riverfront morning and a proper breakfast',
      conditions: { note: 'Morning, instead of the palace.' },
    }),

    // Fri Mar 19, Uros Islands and bus to La Paz.
    makeItem(mar19.id, {
      title: 'Wake',
      startMin: 285,
      notes: 'Short night accepted; if sleep was truly short, push the boat later, it was kept flexible for this.',
    }),
    makeItem(mar19.id, {
      title: 'Short the bay promenade walk on the way to the Uros Islands boarding',
      notes: 'The handbook\'s the bay promenade stroll, moved here from the Mar 18 arrival night; it adds no separate slot.',
    }),
    makeItem(mar19.id, {
      kind: 'booking',
      title: 'Uros Islands floating market by boat',
      startMin: 315,
      endMin: 450,
      notes: 'Market peaks 6:00 to 7:30 AM. Breakfast boat to boat. If the Taquile Island branch was booked on Mar 17 evening, this boat sits inside that combined timetable and the night before step is a reconfirmation only. At the booking, name a small canal leg off the main river as an explicit preferred request, inside this booking only, with no separate booking and no change to the market timing. Ask about a genuinely small shared departure, or another traveler to split the boat, provided it preserves the market window and the requested route including the canal leg, and compare the total price and inclusions against a private boat before committing.',
      booking: {
        subtype: 'tour',
        provider: '',
        reference: '',
        address: '',
        cutoffs: [{ label: 'Arrange the night before', atISO: '2027-03-18' }],
      },
    }),
    makeItem(mar19.id, {
      title: 'Slip cushion to the later bus',
      branchId: mar19Branch.id,
      branchOptionId: 'standard',
      notes: 'If the boat or the boat to boat breakfast runs past 7:30 AM, the bus moves to the later slot rather than rushing the turnaround; the 9:30 AM bus confirm and the 10:00 AM departure point shift with it. The turnaround is tight by the clock: back at 8:30 AM, shower and check out, at the departure point by 10:00 AM is about 90 minutes in total, so any slip triggers this early. If the bus moves, the afternoon runs on the recalculated arrival sequence written in the Taquile Island branch, with the Central Post Office at its shifted time. The slip is automatic and needs no fresh decision; the checkout is never rushed. If no arrangement covering the later seat could be secured the night before, the slip lands on the next available confirmed departure, never pinned to one particular later bus as if its seat were guaranteed.',
    }),
    makeItem(mar19.id, {
      title: 'Back at the stay, shower, and check out',
      startMin: 510,
      branchId: mar19Branch.id,
      branchOptionId: 'standard',
      notes: 'Subject to the hotel\'s policy. The bag is packed before the 5:15 AM boat departure, so this stop is shower and checkout only, never a pack. If shower and checkout push past about 8:45 AM, or the bus is not pre arranged, the slip cushion to the later bus triggers automatically.',
    }),
    makeItem(mar19.id, {
      title: 'Buy or confirm the La Paz bus, then to the departure point',
      startMin: 570,
      endMin: 600,
      branchId: mar19Branch.id,
      branchOptionId: 'standard',
      notes: '10:00 AM at the departure point. If the bus was not booked the night before, handled quickly, with the hotel\'s help, a the ride app to the ticket point, or the booking app. Ask whether the operator runs a free shuttle from the main terminal toward District 1, which would shrink the 45 to 75 minute the main terminal transfer allowance.',
    }),
    makeItem(mar19.id, {
      kind: 'booking',
      title: 'Bus Puno to La Paz, 10:30 AM',
      startMin: 630,
      endMin: 870,
      branchId: mar19Branch.id,
      branchOptionId: 'standard',
      notes: 'The drop off point is not yet established; it depends on the operator and is confirmed at the 9:30 AM step. Transfer to The Burrow about 20 to 35 minutes on a central drop off, including getting off and into a vehicle. If the bus terminates at the main terminal bus station, the transfer runs about 45 to 75 minutes, including unloading, finding the pickup, waiting, and the road travel, and the check in and afternoon times shift by that longer amount.',
      booking: {
        subtype: 'transport',
        provider: '',
        reference: '',
        address: '',
        cutoffs: [],
      },
    }),
    makeItem(mar19.id, {
      title: 'Check in at The Burrow, book tomorrow\'s Tiwanaku half day',
      startMin: 900,
      branchId: mar19Branch.id,
      branchOptionId: 'standard',
      notes: 'About 3:00 PM on a central drop off; later by the longer the main terminal transfer if the bus terminates there.',
    }),
    makeItem(mar19.id, {
      title: 'Central Post Office interior',
      startMin: 975,
      branchId: mar19Branch.id,
      branchOptionId: 'standard',
      notes: 'While it is open. Friday closing 7:00 PM on the majority current listing (verification flag 17, verified).',
    }),
    makeItem(mar19.id, {
      title: 'Witches Market area',
      branchId: mar19Branch.id,
      branchOptionId: 'standard',
      notes: 'After the Post Office. Look, do not buy at first prices.',
    }),
    makeItem(mar19.id, {
      kind: 'bench',
      title: 'Taquile Island after Uros Islands, with the family cooked meal at the garden house',
      startMin: 450,
      endMin: 660,
      durationMin: 210,
      branchId: mar19Branch.id,
      branchOptionId: 'son-islet',
      conditions: { note: 'Book ahead, through the hotel or a local operator, as one combined, operator confirmed timetable, decided and booked by Mar 17 evening, not on the Puno arrival night. Sequential: Uros Islands 5:15 to 7:30 AM, then Taquile Island about 7:30 to 11:00 AM. The combined timetable must include the transfers between Uros Islands, the islet, and the hotel, and cover collecting the stored luggage and reaching the departure point. The 12:30 PM bus is conditional on the operator guaranteeing the 11:00 AM return: the hour and a half after it has to cover the ride back to town, collecting the stored bag, and the transfer to the bus point, with buffer to spare; otherwise the branch takes a later bus rather than compressing the transfers. The branch works only if the operator confirms the combined morning and the later bus.' },
    }),
    makeItem(mar19.id, {
      title: 'Pack beforehand, arrange checkout or luggage storage the night before',
      branchId: mar19Branch.id,
      branchOptionId: 'son-islet',
      notes: 'There is no 8:30 AM return. Luggage stays stored at the stay through the morning and is collected on the way to the bus.',
    }),
    makeItem(mar19.id, {
      kind: 'booking',
      title: 'Bus Puno to La Paz, 12:30 PM',
      startMin: 750,
      endMin: 990,
      branchId: mar19Branch.id,
      branchOptionId: 'son-islet',
      notes: 'Confirmed on Mar 18 evening, not left to this morning. La Paz arrival about 4:30 PM instead of 2:30 to 3:00 PM. The drop off point is confirmed when the later bus is confirmed; the times assume a central drop off. If it terminates at the main terminal, the longer 45 to 75 minute transfer is itself enough to move the Post Office visit to the Mar 20 bench, where it runs as an exterior visit only (flag 17, verified); this afternoon then runs check in, the Witches Market area, the beer hour, and dinner as in the standard branch.',
      booking: {
        subtype: 'transport',
        provider: '',
        reference: '',
        address: '',
        cutoffs: [{ label: 'Later bus confirmed by', atISO: '2027-03-18' }],
      },
    }),
    makeItem(mar19.id, {
      title: 'Off the bus, transfer to The Burrow',
      startMin: 990,
      endMin: 1025,
      branchId: mar19Branch.id,
      branchOptionId: 'son-islet',
      notes: 'About 20 to 35 minutes on the central drop off allowance, arriving about 4:50 to 5:05 PM.',
    }),
    makeItem(mar19.id, {
      title: 'Check in at The Burrow, luggage dropped, Tiwanaku half day booked at the desk',
      startMin: 1025,
      endMin: 1040,
      branchId: mar19Branch.id,
      branchOptionId: 'son-islet',
      notes: 'About 15 minutes, done by about 5:20 PM.',
    }),
    makeItem(mar19.id, {
      title: 'the ride app or taxi to the Central Post Office',
      startMin: 1040,
      endMin: 1050,
      branchId: mar19Branch.id,
      branchOptionId: 'son-islet',
      notes: 'About 10 to 15 minutes on the road; the Post Office is roughly 2 to 3 km from The Burrow, too far for the 10 minute walk the earlier wording allowed. Arriving about 5:30 PM.',
    }),
    makeItem(mar19.id, {
      title: 'Central Post Office interior',
      startMin: 1050,
      endMin: 1080,
      branchId: mar19Branch.id,
      branchOptionId: 'son-islet',
      notes: 'About 30 minutes. Friday hours are 7:00 AM to 7:00 PM on the majority current listing, so this stands as planned (flag 17, verified; no official VNPost page publishes visitor hours, and a minority listing gives an earlier weekday close). Runs only if The Burrow check in completes by about 5:20 PM; if later, it moves to the Mar 20 bench, where it runs as an exterior visit only, the Saturday close being 6:00 PM.',
    }),
    makeItem(mar19.id, {
      title: 'Witches Market area',
      branchId: mar19Branch.id,
      branchOptionId: 'son-islet',
      notes: 'Carried forward from the standard branch, on the way back toward The Burrow. Look, do not buy at first prices.',
    }),
    makeItem(mar19.id, {
      kind: 'booking',
      title: 'The Burrow, La Paz',
      notes: 'Night 1 of 2.',
      booking: {
        subtype: 'hotel',
        provider: '',
        reference: '',
        address: '',
        cutoffs: [],
        checkInDate: '2027-03-19',
        checkOutDate: '2027-03-21',
        nights: 2,
      },
    }),
    makeItem(mar19.id, {
      title: 'The Burrow\'s free beer hour',
      startMin: 1140,
      endMin: 1200,
      notes: 'The arrival day social anchor.',
    }),
    makeItem(mar19.id, {
      title: 'Dinner cheap in the center: saltenas and sandwiches at the famous stall',
      startMin: 1215,
      notes: 'After the beer hour, with the beer hour crowd if a group forms. If the famous stall queue is long or it has sold out, a quick street food backup nearby in the center stands in rather than a long wait. Confirm the Tiwanaku pickup time before bed.',
    }),
    makeItem(mar19.id, {
      kind: 'bench',
      title: 'Herbal hair wash head spa',
      durationMin: 60,
      branchId: mar19EveningBranch.id,
      branchOptionId: 'head-spa',
      conditions: { note: 'Evening after dinner. District 1 venues listing head spa services publish closing at 10:00 PM, so a booking starting shortly after 9:00 PM is realistic; the chosen venue still confirms its last appointment when booked (verification flag 14, verified). This is its slot, not a Mar 20 gap.' },
    }),
    makeItem(mar19.id, {
      kind: 'bench',
      title: 'Massage in the center',
      branchId: mar19EveningBranch.id,
      branchOptionId: 'massage',
      conditions: { note: 'Evening, the alternative to the head spa; pick one of the two, not both. The Puno garden massage has no morning window, so this evening slot is where a massage sits today.' },
    }),
    makeItem(mar19.id, {
      kind: 'bench',
      title: 'Coffee at the balcony cafes on the Prado',
      branchId: mar19EveningBranch.id,
      branchOptionId: 'cafe-apartments',
      conditions: { note: 'Evening cap: after dinner, at most one optional from the evening items, and no second one follows it. One extra is plenty after a 4:45 AM start.' },
    }),
    makeItem(mar19.id, {
      kind: 'bench',
      title: 'La Paz craft beer and jazz: the first brewery, the second brewery, the jazz club',
      branchId: mar19EveningBranch.id,
      branchOptionId: 'craft-beer',
      conditions: { note: 'Evening cap: after dinner, at most one optional from the evening items, and no second one follows it. One extra is plenty after a 4:45 AM start.' },
    }),

    // Sat Mar 20, Tiwanaku and the Memory Museum.
    makeItem(mar20.id, {
      title: 'Wake, sandwich breakfast',
      startMin: 420,
      notes: 'Hat, water, clothes that can get dusty.',
    }),
    makeItem(mar20.id, {
      kind: 'booking',
      title: 'Tiwanaku ruins half day tour',
      startMin: 480,
      endMin: 810,
      branchId: mar20CuChiBranch.id,
      branchOptionId: 'morning',
      notes: 'the south site over the north site if the operator offers the choice, on one condition: at booking, confirm that the south site tour returns by about 1:30 PM, with the drop off agreed near the Memory Museum; for any other drop off, the return deadline moves earlier by that drop off\'s transfer allowance. If its return runs later, take the north site instead. If neither confirms, the day is resolved at the Mar 19 booking: an earlier departure, or another operator or transport arrangement, that preserves the museum visit, the lunch, and the 5:00 to 5:45 PM packing window. A tour is not booked merely because it returns earliest when it breaks those pieces; if no compatible arrangement exists, the museum visit shortens rather than the packing window moving. Skip the shooting range add on. Back in the city about 1:30 PM.',
      booking: {
        subtype: 'tour',
        provider: '',
        reference: '',
        address: '',
        cutoffs: [{ label: 'Booked at The Burrow check in', atISO: '2027-03-19' }],
      },
    }),
    makeItem(mar20.id, {
      title: 'Quick lunch and a short rest at the museum area',
      startMin: 825,
      endMin: 855,
      branchId: mar20CuChiBranch.id,
      branchOptionId: 'morning',
      notes: 'After the about 1:30 PM drop off near the Memory Museum. The unloading happens at that drop off, before this window opens; no transfer sits inside the window.',
    }),
    makeItem(mar20.id, {
      title: 'Memory Museum',
      startMin: 855,
      endMin: 1005,
      branchId: mar20CuChiBranch.id,
      branchOptionId: 'morning',
      costAmount: 60000,
      costCurrency: 'BOB',
      notes: 'The visit ends at 4:45 PM regardless. Published hours 7:30 AM to 5:30 PM daily, last entry 5:00 PM; adult ticket 60,000 BOB since Oct 1, 2026 (verification flag 20, verified). Protected as fixed under the museum rule; it stays on this day. Yard first, then the galleries.',
    }),
    makeItem(mar20.id, {
      title: 'Transfer, museum to The Burrow',
      branchId: mar20CuChiBranch.id,
      branchOptionId: 'morning',
      notes: 'Allow about 20 to 30 minutes door to door. That exceeds the 15 minutes between the 4:45 PM museum end and the 5:00 PM packing start, so when the longer allowance is needed, the museum visit finishes earlier by the excess, ending by about 4:30 to 4:40 PM, and the packing window stands unchanged.',
    }),
    makeItem(mar20.id, {
      title: 'Afternoon Tiwanaku departure on an operator confirmed timetable',
      branchId: mar20CuChiBranch.id,
      branchOptionId: 'afternoon',
      notes: 'Supersedes the fixed afternoon museum block only with an operator confirmed timetable that still fits the 5:00 to 5:45 PM packing, the 6:00 PM exteriors, and the 7:30 PM food tour. Without that confirmed timetable, the morning Tiwanaku and the fixed afternoon museum block stand as written.',
    }),
    makeItem(mar20.id, {
      title: 'Memory Museum in the morning',
      branchId: mar20CuChiBranch.id,
      branchOptionId: 'afternoon',
      costAmount: 60000,
      costCurrency: 'BOB',
      notes: 'Only on the afternoon Tiwanaku branch.',
    }),
    makeItem(mar20.id, {
      title: 'Pack the bag for tomorrow\'s 9:40 AM flight',
      startMin: 1020,
      endMin: 1065,
      notes: 'LPB queues spike. Packing is pinned to this clock window, not left to after the tour.',
    }),
    makeItem(mar20.id, {
      title: 'Government Palace and San Francisco Basilica, exteriors only',
      startMin: 1080,
      notes: 'San Francisco Basilica may be scaffolded; the Government Palace last entry time is worth checking if an interior visit is ever wanted.',
    }),
    makeItem(mar20.id, {
      kind: 'booking',
      title: 'Motorbike street food tour, the HCMC splurge',
      startMin: 1170,
      endMin: 1410,
      branchId: mar20EveningBranch.id,
      branchOptionId: 'motorbike',
      notes: 'About 4 hours, helmeted operator only. The tour\'s one fixed slot and the evening anchor; there is no Mar 19 copy. Stays fixed unless the acrobatics show authorization is given.',
      booking: {
        subtype: 'tour',
        provider: '',
        reference: '',
        address: '',
        cutoffs: [],
      },
    }),
    makeItem(mar20.id, {
      kind: 'bench',
      title: 'Acrobatics show at the Municipal Theatre',
      branchId: mar20EveningBranch.id,
      branchOptionId: 'ao-show',
      conditions: { note: 'Plan change, advance choice branch, not a bench swap. Book ahead. Replacing the fixed motorbike tour requires her explicit pick in advance, before booking; it does not swap in on its own. Pick one, not both.' },
    }),
    makeItem(mar20.id, {
      title: 'Final packing check',
      notes: 'After the tour. Only a final check, not the pack itself.',
    }),
    makeItem(mar20.id, {
      kind: 'bench',
      title: 'The pub crawl, joined on return',
      conditions: { energy: 'high', note: 'Only if the tour ends on time (about 11:30 PM) and she is still up for it. Tomorrow\'s wake is about 6:10 AM, so the crawl is the first thing dropped tonight, without debate if the tour runs late or energy is short. Secondary to the motorbike food tour. Not a fixed 11:00 PM start to attend in full. She joins only at a place the hostel confirms, with the identifiable group there; she does not go looking for a moving crawl alone late at night.' },
    }),
    makeItem(mar20.id, {
      kind: 'bench',
      title: 'Central Post Office, fallback only',
      conditions: { note: 'Only if the Mar 19 Taquile Island branch bus terminated at the main terminal, or the Mar 19 check in ran past about 5:20 PM. Slot: alongside the fixed 6:00 PM exteriors stop. Saturday closing is 6:00 PM on the majority current listing (verification flag 17, verified), so it runs as an exterior visit only, unless pulled earlier than 6:00 PM beside that stop and the interior is confirmed open on arrival. It never displaces a fixed item.' },
    }),
  ];

  const checks: Check[] = [
    makeCheck({ id: 'check-sunrise-driver', title: 'Confirm the Mar 14 sunrise driver before sleeping', deadline: '2027-03-13', dayId: mar14.id }),
    makeCheck({ id: 'check-mar16-bus', title: 'Book the Mar 16 bus to Arequipa through the hostel', deadline: '2027-03-15', dayId: mar15.id }),
    makeCheck({ id: 'check-mar16-car', title: 'Negotiate the Mar 16 outer temple car, full multi stop rate upfront', deadline: '2027-03-15', dayId: mar15.id }),
    makeCheck({ id: 'check-kasani-fallback-visa', title: 'File the Kasani fallback visa only if the main application is rejected or expired', deadline: '2027-03-15', dayId: mar18.id }),
    makeCheck({ id: 'check-mar17-mototaxi', title: 'Arrange the Mar 17 mototaxi driver via the hostel', deadline: '2027-03-16', dayId: mar17.id }),
    makeCheck({ id: 'check-mar18-boat-van', title: 'Confirm the Mar 18 speedboat and the Juliaca to Puno van, in writing', deadline: '2027-03-17', dayId: mar18.id }),
    makeCheck({ id: 'check-son-islet', title: 'Decide and book the Mar 19 Taquile Island branch, if in play', deadline: '2027-03-17', dayId: mar19.id }),
    makeCheck({ id: 'check-mar18-offline', title: 'Save offline screenshots and the Juliaca pickup map pin before the boat', deadline: '2027-03-18', dayId: mar18.id }),
    makeCheck({ id: 'check-esim-live', title: 'Confirm the Bolivia eSIM is live', deadline: '2027-03-18', dayId: mar18.id }),
    makeCheck({ id: 'check-cai-rang-boat', title: 'Arrange the Uros Islands boat, or reconfirm the combined timetable', deadline: '2027-03-18', dayId: mar19.id }),
    makeCheck({ id: 'check-later-bus', title: 'Confirm the 12:30 PM bus to La Paz if the Taquile Island branch is in play', deadline: '2027-03-18', dayId: mar19.id }),
    makeCheck({ id: 'check-hcmc-bus-options', title: 'Establish both La Paz bus departures and their booking or change terms', deadline: '2027-03-18', dayId: mar19.id }),
    makeCheck({ id: 'check-cu-chi-booking', title: 'Book the Tiwanaku half day at The Burrow check in', deadline: '2027-03-19', dayId: mar20.id }),
    makeCheck({ id: 'check-cu-chi-pickup', title: 'Confirm the Tiwanaku pickup time before bed', deadline: '2027-03-19', dayId: mar20.id }),
  ];

  return {
    trip,
    days: [mar14, mar15, mar16, mar17, mar18, mar19, mar20],
    items,
    branches: [
      mar14Branch,
      mar15Branch,
      mar16Branch,
      mar17Branch,
      mar18BoatBranch,
      mar18TransferBranch,
      mar19Branch,
      mar19EveningBranch,
      mar20CuChiBranch,
      mar20EveningBranch,
    ],
    checks,
  };
}
