// Fictional demo fixture: "Maya's long weekend in Lisbon".
// Every person, booking, reference, and business name in this file is
// invented. References use the TEST style reserved for sample data. This is
// the only fixture the app loads by default, so a public demo build ships
// zero real itinerary data. The Andes fixtures stay in the repo
// for development only and are never imported by the app shell.

import type { Branch, Check, Day, Item, Trip } from '../core/types';
import type { FixtureData } from './fixture-andes';

const CREATED = '2027-02-20T00:00:00.000Z';
const AUTHOR = 'maya';
const TRIP_ID = 'trip-lisbon-demo';

const orderByDay = new Map<string, number>();
function nextOrder(dayId: string): number {
  const next = (orderByDay.get(dayId) ?? 0) + 10;
  orderByDay.set(dayId, next);
  return next;
}

type ItemPatch = Partial<Item>;

function makeItem(dayId: string, patch: ItemPatch): Item {
  return {
    id: patch.id ?? 'item-' + dayId + '-' + nextOrder(dayId),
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
    status: patch.status ?? 'planned',
    sortOrder: nextOrder(dayId),
    costAmount: patch.costAmount ?? null,
    costCurrency: patch.costCurrency ?? null,
    createdBy: AUTHOR,
    visibility: 'shared',
    createdAtISO: CREATED,
  };
}

export function buildDemoFixture(): FixtureData {
  orderByDay.clear();
  const trip: Trip = {
    id: TRIP_ID,
    fixture: true,
    title: "Maya's long weekend in Lisbon",
    startDate: '2027-03-12',
    endDate: '2027-03-15',
    destinations: ['Lisbon', 'Sintra'],
    createdBy: AUTHOR,
    createdAtISO: CREATED,
  };

  const day1: Day = { id: 'day-2027-03-12', tripId: TRIP_ID, date: '2027-03-12', title: 'Arrive in Lisbon', note: 'Land late morning, easy first day in Chiado and Bairro Alto.' };
  const day2: Day = { id: 'day-2027-03-13', tripId: TRIP_ID, date: '2027-03-13', title: 'Alfama and Belém', note: '' };
  const day3: Day = { id: 'day-2027-03-14', tripId: TRIP_ID, date: '2027-03-14', title: 'Sintra day trip', note: 'Booked tour handles the train and the palace tickets.' };
  const day4: Day = { id: 'day-2027-03-15', tripId: TRIP_ID, date: '2027-03-15', title: 'Belém and home', note: '' };

  const eveningBranch: Branch = {
    id: 'branch-day2-evening',
    tripId: TRIP_ID,
    dayId: day2.id,
    label: 'Saturday evening plan',
    scope: 'evening',
    options: [
      { id: 'fado', label: 'Fado dinner in Alfama' },
      { id: 'baixa', label: 'Dinner and ginjinha in Baixa' },
      { id: 'quiet', label: 'Quiet night in' },
    ],
    selectedOptionId: 'fado',
    createdBy: AUTHOR,
  };

  const flightId = 'item-flight-tp841';
  const hotelId = 'item-hotel-casa-amarela';
  const tourId = 'item-tour-sintra';

  const items: Item[] = [
    // Fri Mar 12, arrive in Lisbon.
    makeItem(day1.id, {
      id: flightId,
      kind: 'booking',
      title: 'TP841 London Heathrow to Lisbon',
      startMin: 515,
      endMin: 685,
      leaveByBufferMin: 90,
      status: 'done',
      costAmount: 118,
      costCurrency: 'EUR',
      booking: {
        subtype: 'flight',
        provider: 'TAP Air Portugal',
        reference: 'TESTF1',
        address: 'Heathrow Terminal 2',
        cutoffs: [{ label: 'Online check in closes', atISO: '2027-03-12T07:35:00' }],
        carrier: 'TP',
        carrierName: 'TAP Air Portugal',
        flightNumber: 'TP841',
        fromCode: 'LHR',
        toCode: 'LIS',
        fromCity: 'London',
        toCity: 'Lisbon',
        terminal: '2',
        departureUtc: '2027-03-12T08:35:00.000Z',
        arrivalUtc: '2027-03-12T11:25:00.000Z',
      },
    }),
    makeItem(day1.id, {
      id: hotelId,
      kind: 'booking',
      title: 'Casa Amarela Lisboa, Chiado',
      costAmount: 276,
      costCurrency: 'EUR',
      booking: {
        subtype: 'hotel',
        provider: 'Booking.com',
        reference: 'TESTH2',
        address: 'Rua das Flores 24, Chiado, Lisbon',
        cutoffs: [{ label: 'Free cancellation before', atISO: '2027-03-10' }],
        checkInDate: '2027-03-12',
        checkOutDate: '2027-03-15',
        nights: 3,
        roomType: 'Double room, courtyard view',
      },
    }),
    makeItem(day1.id, {
      title: 'Metro from the airport to Baixa Chiado',
      startMin: 705,
      endMin: 750,
      notes: 'Red line to Alameda, green line to Baixa Chiado. The guesthouse is a four minute walk uphill.',
    }),
    makeItem(day1.id, {
      title: 'Lunch at a tasca near Chiado',
      startMin: 780,
      endMin: 840,
      status: 'done',
      costAmount: 22,
      costCurrency: 'EUR',
      notes: 'Soup, grilled fish of the day, and a coffee. Nothing booked, walk in.',
    }),
    makeItem(day1.id, {
      title: 'Check in and drop the bags',
      startMin: 900,
      endMin: 930,
      notes: 'Ask for a quiet room key and the rooftop access code.',
    }),
    makeItem(day1.id, {
      title: 'Sunset at Miradouro de Santa Catarina',
      startMin: 1080,
      endMin: 1140,
      costAmount: 14,
      costCurrency: 'EUR',
      notes: 'Kiosk drinks, musicians, view over the river. Bring the light jacket.',
    }),
    makeItem(day1.id, {
      kind: 'bench',
      title: 'Ride the Glória funicular up to Bairro Alto',
      durationMin: 30,
      conditions: { weather: 'dry', note: 'Short and steep. Skip if the queue runs past the pharmacy.' },
    }),
    makeItem(day1.id, {
      kind: 'bench',
      title: 'Graze the Time Out Market stalls',
      durationMin: 90,
      conditions: { weather: 'any', energy: 'low', note: 'The fallback dinner if nobody can decide. Croquettes first.' },
    }),

    // Sat Mar 13, Alfama and Belém.
    makeItem(day2.id, {
      title: 'Tram 28 from Martim Moniz',
      startMin: 600,
      endMin: 660,
      costAmount: 7,
      costCurrency: 'EUR',
      notes: 'Day pass loaded on the Viva Viagem card. Sit on the right side for the river views.',
    }),
    makeItem(day2.id, {
      title: 'Alfama wander from Portas do Sol',
      startMin: 690,
      endMin: 810,
      notes: 'Downhill only, through the Sé and the castle walls. No route, just drift toward the river.',
    }),
    makeItem(day2.id, {
      title: 'Lunch: grilled sardines in Alfama',
      startMin: 810,
      endMin: 870,
      costAmount: 28,
      costCurrency: 'EUR',
      notes: 'The place with the blue tiles on Rua de São Pedro. Cash for the tip.',
    }),
    // The cloisters sit on Saturday, not on the Monday departure
    // day: the monastery is closed on Mondays (slice 20 record, E6).
    makeItem(day2.id, {
      title: 'Jerónimos Monastery cloisters',
      startMin: 900,
      endMin: 990,
      notes: 'Cloisters before the church. Saturday is the last chance this trip: the monastery closes on Mondays.',
    }),
    makeItem(day2.id, {
      kind: 'bench',
      title: 'Museu do Fado',
      durationMin: 60,
      conditions: { weather: 'rain', note: 'The rainy hour plan. Small museum, good audio guide.' },
    }),
    makeItem(day2.id, {
      kind: 'bench',
      title: 'Picnic at Miradouro da Graça',
      durationMin: 45,
      conditions: { weather: 'dry', energy: 'any', note: 'Pastries from the bakery on the corner, shade under the pines.' },
    }),
    makeItem(day2.id, {
      title: 'Fado dinner at Clube do Vale',
      startMin: 1200,
      endMin: 1320,
      branchId: eveningBranch.id,
      branchOptionId: 'fado',
      costAmount: 45,
      costCurrency: 'EUR',
      notes: 'Table held under the name Rivera. Silence during the songs, applause after.',
    }),
    makeItem(day2.id, {
      kind: 'bench',
      title: 'Ginjinha tasting, then dinner at a Baixa tasca',
      durationMin: 120,
      branchId: eveningBranch.id,
      branchOptionId: 'baixa',
      notes: 'Cherry liqueur standing at the counter, dinner after. Lighter on the wallet than the fado set menu.',
    }),
    makeItem(day2.id, {
      title: 'Quiet night in: film and tea at the guesthouse',
      startMin: 1260,
      endMin: 1380,
      branchId: eveningBranch.id,
      branchOptionId: 'quiet',
      notes: 'The low energy branch. Sintra starts early tomorrow.',
    }),

    // Sun Mar 14, Sintra day trip.
    makeItem(day3.id, {
      title: 'Breakfast at the guesthouse',
      startMin: 480,
      endMin: 510,
      notes: 'Eat properly, the palace hill is a climb.',
    }),
    makeItem(day3.id, {
      id: tourId,
      kind: 'booking',
      title: 'Sintra palaces guided day trip',
      startMin: 540,
      endMin: 1020,
      costAmount: 64,
      costCurrency: 'EUR',
      booking: {
        subtype: 'tour',
        provider: 'Lisbon Day Trips Co.',
        reference: 'TESTT3',
        address: 'Rossio station, main hall, by the ticket gates',
        cutoffs: [{ label: 'Meet the guide by', atISO: '2027-03-14T08:45:00' }],
      },
      notes: 'Train, Pena Palace entry, and Regaleira entry included. Voucher sits in the documents vault.',
    }),
    makeItem(day3.id, {
      title: 'Pena Palace timed entry slot',
      startMin: 630,
      endMin: 750,
      notes: 'The tour holds the tickets. Terraces first, interiors if the queue is short.',
    }),
    makeItem(day3.id, {
      title: 'Coffee and travesseiros at the Piriquita bakery',
      startMin: 780,
      endMin: 810,
      costAmount: 9,
      costCurrency: 'EUR',
      notes: 'The almond pastry is the point of the stop. Eat it warm.',
    }),
    makeItem(day3.id, {
      title: 'Quinta da Regaleira gardens',
      startMin: 840,
      endMin: 960,
      notes: 'Initiation well, tunnels, and the grotto. Phone torch helps in the tunnels.',
    }),
    makeItem(day3.id, {
      kind: 'bench',
      title: 'Moorish Castle walls',
      durationMin: 90,
      conditions: { weather: 'dry', energy: 'high', note: 'Only with fresh legs and clear skies. The view runs to the coast.' },
    }),
    makeItem(day3.id, {
      kind: 'bench',
      title: 'Side trip to Cabo da Roca',
      durationMin: 120,
      conditions: { weather: 'dry', note: 'The westernmost point of mainland Europe. Bus from Sintra station, wind guaranteed.' },
    }),
    makeItem(day3.id, {
      title: 'Train back to Lisbon Rossio',
      startMin: 1050,
      endMin: 1110,
      notes: 'Covered by the tour ticket. Nap on the train is fully endorsed.',
    }),

    // Mon Mar 15, Belém and home.
    makeItem(day4.id, {
      title: 'Pastéis de Belém, warm from the oven',
      startMin: 570,
      endMin: 600,
      costAmount: 12,
      costCurrency: 'EUR',
      notes: 'Cinnamon and icing sugar on top. Takeaway line moves faster than the café line.',
    }),
    makeItem(day4.id, {
      title: 'Check out of Casa Amarela',
      startMin: 840,
      endMin: 870,
      notes: 'Bag stays at reception until the airport run.',
    }),
    makeItem(day4.id, {
      kind: 'bench',
      title: 'Browse the LX Factory shops',
      durationMin: 60,
      conditions: { energy: 'low', note: 'Sunday market energy on a Monday scale. The bookshop is the draw.' },
    }),
    makeItem(day4.id, {
      kind: 'bench',
      title: 'Pastel de nata rematch at Manteigaria',
      durationMin: 30,
      conditions: { weather: 'any', note: 'The rematch before the verdict: Belém or Manteigaria. Loser buys coffee.' },
    }),
    makeItem(day4.id, {
      title: 'Metro to the airport',
      startMin: 900,
      endMin: 960,
      leaveByBufferMin: 30,
      notes: 'Red line from São Sebastião. Flight home boards at 5:40 PM, no rush, no dawdling.',
    }),
  ];

  const checks: Check[] = [
    {
      id: 'check-entry-form',
      tripId: TRIP_ID,
      dayId: day1.id,
      itemId: null,
      title: 'Complete the online entry form and save the confirmation code',
      deadline: '2027-03-11',
      done: false,
      createdBy: AUTHOR,
      createdAtISO: CREATED,
    },
    {
      id: 'check-hotel-cancellation',
      tripId: TRIP_ID,
      dayId: day1.id,
      itemId: hotelId,
      title: 'Casa Amarela free cancellation ends, confirm the room is still right',
      deadline: '2027-03-10',
      done: false,
      createdBy: AUTHOR,
      createdAtISO: CREATED,
    },
  ];

  return {
    trip,
    days: [day1, day2, day3, day4],
    items,
    branches: [eveningBranch],
    checks,
  };
}
