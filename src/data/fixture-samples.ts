// Fictional first run sample trips, one per world region:
//   (1) Lisbon and Porto long weekend (Europe)
//   (2) Kyoto and Osaka, five days (East Asia)
//   (3) Mexico City, four days (Latin America)
// Shape follows the data model in core/types.ts and the fixture
// conventions in fixture-andes.ts:
// Adapted from the GenAI panel draft in docs/panel/39-sample-trips.md
// (chat 7119cf77), checked against the current core/types.ts.
//   - Fixed items are anchors or bookings, and optionals are bench items.
//   - Choices are Branch records joined through branchId and branchOptionId.
//   - Untimed errands are Checks.
//   - Day start and end times are never stored. They derive from items.
//   - startMin and endMin are local wall clock minutes where the event happens.
//     For a flight, startMin is the departure local time at the origin.
//   - For flights, departureUtc and arrivalUtc are authoritative.
//
// ALL DATA IS FICTIONAL. The traveler is an invented demo account. Booking
// references use the SAMPLE- test style. Lodging and tour providers are
// invented names marked "Sample". Flights use the placeholder carrier code ZZ
// ("Sample Air"), so no real flight is implied. Real place names are public
// geography only. Costs are illustrative. Opening hours and schedules are not
// asserted; notes tell the user to confirm them.

import type { Branch, Check, Day, Item, Trip } from '../core/types';
import type { FixtureData } from './fixture-andes';

const SAMPLE_AUTHOR = 'demo-traveler';

// Per trip builders, so sortOrder counters never leak between trips.
function createBuilders(tripId: string, createdAtISO: string) {
  const orderByDay = new Map<string, number>();

  function nextOrder(dayId: string): number {
    const next = (orderByDay.get(dayId) ?? 0) + 10;
    orderByDay.set(dayId, next);
    return next;
  }

  function item(dayId: string, patch: Partial<Item>): Item {
    const order = nextOrder(dayId);
    return {
      id: patch.id ?? 'item-' + dayId + '-' + order,
      tripId,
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
      createdBy: SAMPLE_AUTHOR,
      visibility: 'private',
      createdAtISO,
    };
  }

  // Every sample check passes an explicit id.
  function check(patch: Partial<Check> & { id: string }): Check {
    return {
      id: patch.id,
      tripId,
      dayId: patch.dayId ?? null,
      itemId: patch.itemId ?? null,
      title: patch.title ?? '',
      deadline: patch.deadline ?? '',
      done: false,
      createdBy: SAMPLE_AUTHOR,
      createdAtISO,
    };
  }

  return { item, check };
}

// ---------------------------------------------------------------------------
// Trip 1: Lisbon and Porto long weekend, Fri May 14 to Mon May 17, 2027.
// London and Lisbon are both UTC+1 in May (BST and WEST).
// ---------------------------------------------------------------------------
export function buildSampleLisbonPorto(): FixtureData {
  const TRIP_ID = 'trip-sample-lisbon-porto';
  const CREATED = '2027-04-01T00:00:00.000Z';
  const { item, check } = createBuilders(TRIP_ID, CREATED);

  const trip: Trip = {
    id: TRIP_ID,
    fixture: true,
    title: 'Lisbon and Porto long weekend (sample)',
    startDate: '2027-05-14',
    endDate: '2027-05-17',
    destinations: ['Lisbon', 'Porto'],
    createdBy: SAMPLE_AUTHOR,
    createdAtISO: CREATED,
  };

  const d1: Day = { id: 'day-lisporto-2027-05-14', tripId: TRIP_ID, date: '2027-05-14', title: 'Arrive Lisbon, Alfama evening', note: '' };
  const d2: Day = {
    id: 'day-lisporto-2027-05-15',
    tripId: TRIP_ID,
    date: '2027-05-15',
    title: 'Belém and the riverside',
    note: 'The afternoon follows the weather: river walk if dry, museum if wet.',
  };
  const d3: Day = {
    id: 'day-lisporto-2027-05-16',
    tripId: TRIP_ID,
    date: '2027-05-16',
    title: 'Porto day trip by train',
    note: 'Long day. Both train legs are booked ahead.',
  };
  const d4: Day = { id: 'day-lisporto-2027-05-17', tripId: TRIP_ID, date: '2027-05-17', title: 'Last Lisbon morning', note: '' };

  const afternoonBranch: Branch = {
    id: 'branch-lisporto-belem-afternoon',
    tripId: TRIP_ID,
    dayId: d2.id,
    label: 'Belém afternoon, by weather',
    scope: 'block',
    options: [
      { id: 'river', label: 'Riverside walk (if dry)' },
      { id: 'museum', label: 'MAAT museum (if wet)' },
    ],
    selectedOptionId: null,
    createdBy: SAMPLE_AUTHOR,
  };

  const items: Item[] = [
    // Fri May 14
    item(d1.id, {
      kind: 'booking',
      title: 'ZZ214 London Heathrow to Lisbon',
      startMin: 520,
      endMin: 680,
      leaveByBufferMin: 150,
      notes: 'Sample flight. Departure time is London local; arrival is Lisbon local.',
      costAmount: 142,
      costCurrency: 'GBP',
      booking: {
        subtype: 'flight',
        provider: 'Sample Air',
        reference: 'SAMPLE-LIS-F001',
        address: 'London Heathrow',
        cutoffs: [
          { label: 'At the airport by', atISO: '2027-05-14T06:40:00' },
          { label: 'Bag drop closes', atISO: '2027-05-14T07:55:00' },
        ],
        carrier: 'ZZ',
        carrierName: 'Sample Air',
        flightNumber: 'ZZ214',
        fromCode: 'LHR',
        toCode: 'LIS',
        fromCity: 'London',
        toCity: 'Lisbon',
        departureUtc: '2027-05-14T07:40:00.000Z',
        arrivalUtc: '2027-05-14T10:20:00.000Z',
      },
    }),
    item(d1.id, {
      title: 'Metro from the airport toward Alfama',
      startMin: 720,
      notes: 'Load a rechargeable transit card at the airport station.',
    }),
    item(d1.id, {
      kind: 'booking',
      title: 'Sample Guesthouse, Alfama',
      notes: 'Night 1 of 3.',
      costAmount: 390,
      costCurrency: 'EUR',
      booking: {
        subtype: 'hotel',
        provider: 'Sample Stays',
        reference: 'SAMPLE-LIS-H001',
        address: 'Alfama, Lisbon',
        cutoffs: [{ label: 'Free cancellation until', atISO: '2027-05-10' }],
        checkInDate: '2027-05-14',
        checkOutDate: '2027-05-17',
        nights: 3,
        roomType: 'Double room, shared terrace',
      },
    }),
    item(d1.id, { title: 'Check in and drop bags', startMin: 780 }),
    item(d1.id, {
      kind: 'bench',
      title: 'Miradouro de Santa Luzia at golden hour',
      durationMin: 45,
      notes: 'Short uphill walk from the guesthouse.',
      conditions: { weather: 'dry', energy: 'any', note: 'Skip if it is overcast or the travel day was rough.' },
    }),
    item(d1.id, {
      kind: 'bench',
      title: 'Early night with a bifana from a corner café',
      durationMin: 30,
      conditions: { weather: 'any', energy: 'low', note: 'The low energy alternative to a late dinner out.' },
    }),

    // Sat May 15
    item(d2.id, {
      kind: 'bench',
      title: 'Feira da Ladra flea market',
      startMin: 540,
      endMin: 600,
      notes: 'Confirm the current market days before going.',
      conditions: { weather: 'dry', energy: 'any', dayOfWeek: 'Saturday' },
    }),
    item(d2.id, { title: 'Tram or train to Belém', startMin: 630 }),
    item(d2.id, {
      id: 'item-lisporto-jeronimos',
      title: 'Jerónimos Monastery',
      startMin: 660,
      endMin: 750,
      notes: 'Timed ticket. Confirm current hours and closure days before the trip.',
    }),
    item(d2.id, {
      kind: 'bench',
      title: 'Pastel de nata stop in Belém',
      durationMin: 30,
      conditions: { weather: 'any', energy: 'any', note: 'Go elsewhere if the queue looks longer than 20 minutes.' },
    }),
    item(d2.id, {
      kind: 'bench',
      title: 'LX Factory',
      durationMin: 90,
      notes: 'An old factory village under the 25 de Abril bridge, on the way back from Belém: bookshops, cafés, and street art.',
      conditions: { weather: 'any', energy: 'any' },
    }),
    item(d2.id, {
      kind: 'bench',
      title: 'Miradouro da Senhora do Monte',
      durationMin: 45,
      conditions: { weather: 'dry', energy: 'any', note: 'A sunset stop above Graça: only worth it on a clear evening, before dinner.' },
    }),
    item(d2.id, {
      kind: 'bench',
      title: 'São Jorge Castle',
      durationMin: 120,
      notes: 'The hilltop castle above Alfama, on the way back toward dinner.',
      conditions: { weather: 'dry', energy: 'high', note: 'An uphill climb and a full circuit of the walls: only with energy to spare.' },
    }),
    item(d2.id, {
      kind: 'bench',
      title: 'Riverside walk to Belém Tower and the Padrão dos Descobrimentos',
      startMin: 810,
      durationMin: 120,
      branchId: afternoonBranch.id,
      branchOptionId: 'river',
      conditions: { weather: 'dry', energy: 'high' },
    }),
    item(d2.id, {
      kind: 'bench',
      title: 'MAAT museum',
      startMin: 810,
      durationMin: 120,
      branchId: afternoonBranch.id,
      branchOptionId: 'museum',
      notes: 'Indoor option on the same riverfront. Confirm hours.',
      conditions: { weather: 'rain', energy: 'low' },
    }),
    item(d2.id, {
      kind: 'booking',
      title: 'Fado dinner in Alfama',
      startMin: 1230,
      endMin: 1350,
      costAmount: 60,
      costCurrency: 'EUR',
      booking: {
        subtype: 'other',
        provider: 'Sample Fado House',
        reference: 'SAMPLE-LIS-O001',
        address: 'Alfama, Lisbon',
        cutoffs: [{ label: 'Table held until', atISO: '2027-05-15T20:45:00' }],
      },
    }),

    // Sun May 16
    item(d3.id, {
      id: 'item-lisporto-train-out',
      kind: 'booking',
      title: 'Train Lisbon Santa Apolónia to Porto Campanhã',
      startMin: 480,
      endMin: 650,
      costAmount: 32,
      costCurrency: 'EUR',
      booking: {
        subtype: 'transport',
        provider: 'Sample Rail Tickets',
        reference: 'SAMPLE-LIS-T001',
        address: 'Santa Apolónia station, Lisbon',
        cutoffs: [],
      },
    }),
    item(d3.id, { title: 'Ribeira riverfront walk', startMin: 690, endMin: 750 }),
    item(d3.id, {
      title: 'Cross the Dom Luís I Bridge to Vila Nova de Gaia',
      startMin: 750,
      endMin: 780,
      notes: 'Upper deck for the view, lower deck if it is windy.',
    }),
    item(d3.id, {
      kind: 'booking',
      title: 'Port lodge cellar tour and tasting',
      startMin: 840,
      endMin: 930,
      costAmount: 25,
      costCurrency: 'EUR',
      booking: {
        subtype: 'tour',
        provider: 'Sample Cellar Tours',
        reference: 'SAMPLE-LIS-R001',
        address: 'Vila Nova de Gaia',
        cutoffs: [{ label: 'Arrive by', atISO: '2027-05-16T13:50:00' }],
      },
    }),
    item(d3.id, {
      kind: 'bench',
      title: 'Livraria Lello bookshop',
      durationMin: 45,
      notes: 'Usually needs a timed ticket. Confirm before going.',
      conditions: { weather: 'any', energy: 'high', note: 'Only if the tasting ends on time.' },
    }),
    item(d3.id, {
      kind: 'booking',
      title: 'Train Porto Campanhã to Lisbon Santa Apolónia',
      startMin: 1080,
      endMin: 1250,
      costAmount: 32,
      costCurrency: 'EUR',
      booking: {
        subtype: 'transport',
        provider: 'Sample Rail Tickets',
        reference: 'SAMPLE-LIS-T002',
        address: 'Campanhã station, Porto',
        cutoffs: [],
      },
    }),

    // Mon May 17
    item(d4.id, { title: 'Check out, leave bags at the desk', startMin: 660 }),
    item(d4.id, {
      kind: 'bench',
      title: 'Lunch at a Cais do Sodré food hall',
      durationMin: 60,
      conditions: { weather: 'any', energy: 'low' },
    }),
    item(d4.id, {
      title: 'Head to the airport',
      notes: 'The return flight is not in this sample. Add it as a booking to see leave by times.',
    }),
  ];

  const checks: Check[] = [
    check({
      id: 'check-lisporto-train-tickets',
      title: 'Buy both Lisbon and Porto train tickets',
      deadline: '2027-05-07',
      dayId: d3.id,
      itemId: 'item-lisporto-train-out',
    }),
    check({
      id: 'check-lisporto-jeronimos-ticket',
      title: 'Buy the timed entry for Jerónimos Monastery',
      deadline: '2027-05-12',
      dayId: d2.id,
      itemId: 'item-lisporto-jeronimos',
    }),
  ];

  return { trip, days: [d1, d2, d3, d4], items, branches: [afternoonBranch], checks };
}

// ---------------------------------------------------------------------------
// Trip 2: Kyoto and Osaka, Mon Apr 5 to Fri Apr 9, 2027.
// Singapore is UTC+8 and Japan is UTC+9. A single Kyoto stay covers the trip;
// Osaka is a day trip.
// ---------------------------------------------------------------------------
export function buildSampleKyotoOsaka(): FixtureData {
  const TRIP_ID = 'trip-sample-kyoto-osaka';
  const CREATED = '2027-03-01T00:00:00.000Z';
  const { item, check } = createBuilders(TRIP_ID, CREATED);

  const trip: Trip = {
    id: TRIP_ID,
    fixture: true,
    title: 'Kyoto and Osaka (sample)',
    startDate: '2027-04-05',
    endDate: '2027-04-09',
    destinations: ['Kyoto', 'Osaka'],
    createdBy: SAMPLE_AUTHOR,
    createdAtISO: CREATED,
  };

  const d1: Day = { id: 'day-kyoto-2027-04-05', tripId: TRIP_ID, date: '2027-04-05', title: 'Land Kansai, rail to Kyoto', note: '' };
  const d2: Day = {
    id: 'day-kyoto-2027-04-06',
    tripId: TRIP_ID,
    date: '2027-04-06',
    title: 'Higashiyama temples and tea',
    note: 'The early start is optional; the tea ceremony is the fixed point.',
  };
  const d3: Day = {
    id: 'day-kyoto-2027-04-07',
    tripId: TRIP_ID,
    date: '2027-04-07',
    title: 'Arashiyama or a rain day',
    note: 'Pick the morning the night before, from the forecast.',
  };
  const d4: Day = { id: 'day-kyoto-2027-04-08', tripId: TRIP_ID, date: '2027-04-08', title: 'Osaka day trip', note: '' };
  const d5: Day = { id: 'day-kyoto-2027-04-09', tripId: TRIP_ID, date: '2027-04-09', title: 'Last Kyoto morning', note: '' };

  const morningBranch: Branch = {
    id: 'branch-kyoto-wed-morning',
    tripId: TRIP_ID,
    dayId: d3.id,
    label: 'Wednesday morning, by weather',
    scope: 'block',
    options: [
      { id: 'arashiyama', label: 'Arashiyama bamboo grove and Tenryu-ji (if dry)' },
      { id: 'railmuseum', label: 'Kyoto Railway Museum (if wet)' },
    ],
    selectedOptionId: null,
    createdBy: SAMPLE_AUTHOR,
  };

  const items: Item[] = [
    // Mon Apr 5
    item(d1.id, {
      kind: 'booking',
      title: 'ZZ618 Singapore to Osaka Kansai',
      startMin: 510,
      endMin: 970,
      leaveByBufferMin: 180,
      notes: 'Sample flight. Departure time is Singapore local; arrival is Japan local.',
      costAmount: 520,
      costCurrency: 'SGD',
      booking: {
        subtype: 'flight',
        provider: 'Sample Air',
        reference: 'SAMPLE-KIX-F001',
        address: 'Singapore Changi',
        cutoffs: [
          { label: 'Online check in closes', atISO: '2027-04-05T06:30:00' },
          { label: 'At the airport by', atISO: '2027-04-05T06:30:00' },
        ],
        carrier: 'ZZ',
        carrierName: 'Sample Air',
        flightNumber: 'ZZ618',
        fromCode: 'SIN',
        toCode: 'KIX',
        fromCity: 'Singapore',
        toCity: 'Osaka',
        terminal: '1',
        departureUtc: '2027-04-05T00:30:00.000Z',
        arrivalUtc: '2027-04-05T07:10:00.000Z',
      },
    }),
    item(d1.id, {
      title: 'Immigration, IC transit card, airport express to Kyoto',
      startMin: 1000,
      endMin: 1090,
    }),
    item(d1.id, {
      kind: 'booking',
      title: 'Sample Machiya Inn, Higashiyama',
      notes: 'Night 1 of 4. Base for the whole trip; Osaka is a day trip.',
      costAmount: 88000,
      costCurrency: 'JPY',
      booking: {
        subtype: 'hotel',
        provider: 'Sample Stays',
        reference: 'SAMPLE-KIX-H001',
        address: 'Higashiyama, Kyoto',
        cutoffs: [{ label: 'Late check in must be announced by', atISO: '2027-04-05T18:00:00' }],
        checkInDate: '2027-04-05',
        checkOutDate: '2027-04-09',
        nights: 4,
        roomType: 'Tatami room, futon',
      },
    }),
    item(d1.id, { title: 'Check in', startMin: 1140 }),
    item(d1.id, {
      kind: 'bench',
      title: 'Ramen near Kyoto Station',
      durationMin: 45,
      conditions: { weather: 'any', energy: 'low' },
    }),

    // Tue Apr 6
    item(d2.id, {
      kind: 'bench',
      title: 'Fushimi Inari torii gates at dawn',
      startMin: 390,
      durationMin: 150,
      notes: 'Early start beats the crowds. Turn back at any point; the full loop is long.',
      conditions: { weather: 'dry', energy: 'high', note: 'Only after a decent night of sleep.' },
    }),
    item(d2.id, {
      title: 'Kiyomizu-dera',
      startMin: 600,
      endMin: 690,
      notes: 'Confirm current hours before going.',
    }),
    item(d2.id, { title: 'Walk Sannenzaka and Ninenzaka', startMin: 690, endMin: 750 }),
    item(d2.id, {
      id: 'item-kyoto-tea',
      kind: 'booking',
      title: 'Tea ceremony experience',
      startMin: 900,
      endMin: 960,
      costAmount: 5500,
      costCurrency: 'JPY',
      booking: {
        subtype: 'tour',
        provider: 'Sample Tea House',
        reference: 'SAMPLE-KIX-R001',
        address: 'Gion, Kyoto',
        cutoffs: [{ label: 'Arrive by', atISO: '2027-04-06T14:50:00' }],
      },
    }),
    item(d2.id, {
      kind: 'bench',
      title: 'Gion and Shirakawa evening walk',
      durationMin: 60,
      notes: 'Be respectful: no photos on private lanes or of residents.',
      conditions: { weather: 'dry', energy: 'any' },
    }),

    // Wed Apr 7
    item(d3.id, {
      kind: 'bench',
      title: 'Arashiyama bamboo grove and Tenryu-ji',
      startMin: 510,
      durationMin: 180,
      branchId: morningBranch.id,
      branchOptionId: 'arashiyama',
      conditions: { weather: 'dry', energy: 'high' },
    }),
    item(d3.id, {
      kind: 'bench',
      title: 'Kyoto Railway Museum',
      startMin: 570,
      durationMin: 150,
      branchId: morningBranch.id,
      branchOptionId: 'railmuseum',
      notes: 'Indoor option. Confirm hours and closure days.',
      conditions: { weather: 'rain', energy: 'low' },
    }),
    item(d3.id, { title: 'Nishiki Market late lunch', startMin: 810, endMin: 870 }),
    item(d3.id, {
      kind: 'bench',
      title: 'Soak at a neighborhood sento',
      durationMin: 60,
      notes: 'Check the bathhouse etiquette and the tattoo policy before going.',
      conditions: { weather: 'any', energy: 'low' },
    }),

    // Thu Apr 8
    item(d4.id, { title: 'Train Kyoto to Osaka', startMin: 540, endMin: 570 }),
    item(d4.id, { title: 'Osaka Castle grounds', startMin: 600, endMin: 690 }),
    item(d4.id, {
      kind: 'bench',
      title: 'Kuromon Market grazing lunch',
      durationMin: 60,
      conditions: { weather: 'any', energy: 'any' },
    }),
    item(d4.id, {
      kind: 'bench',
      title: 'Umeda Sky Building observatory',
      durationMin: 75,
      conditions: { weather: 'dry', energy: 'high', note: 'Skip on a hazy day; the view is the point.' },
    }),
    item(d4.id, { title: 'Dotonbori street food evening', startMin: 1080, endMin: 1200 }),
    item(d4.id, { title: 'Train back to Kyoto', startMin: 1230, endMin: 1260 }),

    // Fri Apr 9
    item(d5.id, { title: 'Check out, forward or carry bags', startMin: 600 }),
    item(d5.id, {
      kind: 'bench',
      title: 'Last matcha near the inn',
      durationMin: 30,
      conditions: { weather: 'any', energy: 'low' },
    }),
    item(d5.id, {
      title: 'Rail to Kansai Airport',
      notes: 'The return flight is not in this sample. Add it as a booking to see leave by times.',
    }),
  ];

  const checks: Check[] = [
    check({
      id: 'check-kyoto-tea-booking',
      title: 'Confirm the tea ceremony slot and the arrival instructions',
      deadline: '2027-03-29',
      dayId: d2.id,
      itemId: 'item-kyoto-tea',
    }),
    check({
      id: 'check-kyoto-forecast',
      title: 'Check the forecast and pick the Wednesday morning option',
      deadline: '2027-04-06',
      dayId: d3.id,
    }),
  ];

  return { trip, days: [d1, d2, d3, d4, d5], items, branches: [morningBranch], checks };
}

// ---------------------------------------------------------------------------
// Trip 3: Mexico City, Thu Nov 11 to Sun Nov 14, 2027.
// Bogotá is UTC-5 and Mexico City is UTC-6 (no daylight saving time).
// ---------------------------------------------------------------------------
export function buildSampleMexicoCity(): FixtureData {
  const TRIP_ID = 'trip-sample-mexico-city';
  const CREATED = '2027-10-01T00:00:00.000Z';
  const { item, check } = createBuilders(TRIP_ID, CREATED);

  const trip: Trip = {
    id: TRIP_ID,
    fixture: true,
    title: 'Four days in Mexico City (sample)',
    startDate: '2027-11-11',
    endDate: '2027-11-14',
    destinations: ['Mexico City', 'Teotihuacan'],
    createdBy: SAMPLE_AUTHOR,
    createdAtISO: CREATED,
  };

  const d1: Day = {
    id: 'day-cdmx-2027-11-11',
    tripId: TRIP_ID,
    date: '2027-11-11',
    title: 'Arrive, settle into Roma Norte',
    note: 'The city sits at high altitude. Keep the first day easy and drink water.',
  };
  const d2: Day = { id: 'day-cdmx-2027-11-12', tripId: TRIP_ID, date: '2027-11-12', title: 'Centro Histórico and lucha libre', note: '' };
  const d3: Day = { id: 'day-cdmx-2027-11-13', tripId: TRIP_ID, date: '2027-11-13', title: 'Teotihuacan day', note: 'Early pickup.' };
  const d4: Day = {
    id: 'day-cdmx-2027-11-14',
    tripId: TRIP_ID,
    date: '2027-11-14',
    title: 'Sunday choice, then depart',
    note: 'One big morning, then the airport.',
  };

  const sundayBranch: Branch = {
    id: 'branch-cdmx-sunday',
    tripId: TRIP_ID,
    dayId: d4.id,
    label: 'Sunday morning: one neighborhood only',
    scope: 'block',
    options: [
      { id: 'coyoacan', label: 'Coyoacán and the Frida Kahlo Museum' },
      { id: 'chapultepec', label: 'Chapultepec and the National Museum of Anthropology' },
    ],
    selectedOptionId: null,
    createdBy: SAMPLE_AUTHOR,
  };

  const items: Item[] = [
    // Thu Nov 11
    item(d1.id, {
      kind: 'booking',
      title: 'ZZ903 Bogotá to Mexico City',
      startMin: 435,
      endMin: 605,
      leaveByBufferMin: 180,
      notes: 'Sample flight. Departure time is Bogotá local; arrival is Mexico City local.',
      costAmount: 1350000,
      costCurrency: 'COP',
      booking: {
        subtype: 'flight',
        provider: 'Sample Air',
        reference: 'SAMPLE-MEX-F001',
        address: 'Bogotá El Dorado',
        cutoffs: [{ label: 'At the airport by', atISO: '2027-11-11T04:45:00' }],
        carrier: 'ZZ',
        carrierName: 'Sample Air',
        flightNumber: 'ZZ903',
        fromCode: 'BOG',
        toCode: 'MEX',
        fromCity: 'Bogotá',
        toCity: 'Mexico City',
        departureUtc: '2027-11-11T12:15:00.000Z',
        arrivalUtc: '2027-11-11T16:05:00.000Z',
      },
    }),
    item(d1.id, {
      title: 'Authorized airport taxi or ride app to Roma Norte',
      startMin: 650,
      notes: 'Pay for an authorized taxi at the official booth inside the terminal.',
    }),
    item(d1.id, {
      kind: 'booking',
      title: 'Sample Casa Roma Norte',
      notes: 'Night 1 of 3.',
      costAmount: 7200,
      costCurrency: 'MXN',
      booking: {
        subtype: 'hotel',
        provider: 'Sample Stays',
        reference: 'SAMPLE-MEX-H001',
        address: 'Roma Norte, Mexico City',
        cutoffs: [{ label: 'Free cancellation until', atISO: '2027-11-08' }],
        checkInDate: '2027-11-11',
        checkOutDate: '2027-11-14',
        nights: 3,
        roomType: 'Queen room, courtyard side',
      },
    }),
    item(d1.id, { title: 'Check in, rest', startMin: 720 }),
    item(d1.id, {
      kind: 'bench',
      title: 'Slow loop of Parque México',
      durationMin: 60,
      conditions: { weather: 'dry', energy: 'low', note: 'An easy first walk while getting used to the altitude.' },
    }),
    item(d1.id, { title: 'Tacos al pastor dinner nearby', startMin: 1170, endMin: 1230 }),

    // Fri Nov 12
    item(d2.id, { title: 'Zócalo and the Metropolitan Cathedral', startMin: 570, endMin: 660 }),
    item(d2.id, {
      title: 'Templo Mayor',
      startMin: 660,
      endMin: 750,
      notes: 'Confirm current hours and closure days before going.',
    }),
    item(d2.id, {
      kind: 'bench',
      title: 'Palacio de Bellas Artes murals',
      durationMin: 60,
      conditions: { weather: 'any', energy: 'any' },
    }),
    item(d2.id, {
      kind: 'bench',
      title: 'Churros and hot chocolate break',
      durationMin: 30,
      conditions: { weather: 'any', energy: 'low' },
    }),
    item(d2.id, {
      kind: 'booking',
      title: 'Lucha libre night at Arena México',
      startMin: 1230,
      endMin: 1380,
      notes: 'Confirm the card for the date when booking.',
      costAmount: 600,
      costCurrency: 'MXN',
      booking: {
        subtype: 'other',
        provider: 'Sample Ticket Desk',
        reference: 'SAMPLE-MEX-O001',
        address: 'Colonia Doctores, Mexico City',
        cutoffs: [{ label: 'At the gate by', atISO: '2027-11-12T20:15:00' }],
      },
    }),

    // Sat Nov 13
    item(d3.id, {
      id: 'item-cdmx-teotihuacan',
      kind: 'booking',
      title: 'Teotihuacan small group tour',
      startMin: 420,
      endMin: 900,
      notes: 'Hat, sunscreen, and water. The climbs are exposed.',
      costAmount: 1400,
      costCurrency: 'MXN',
      booking: {
        subtype: 'tour',
        provider: 'Sample Tours',
        reference: 'SAMPLE-MEX-R001',
        address: 'Pickup in Roma Norte',
        cutoffs: [{ label: 'Pickup', atISO: '2027-11-13T07:00:00' }],
      },
    }),
    item(d3.id, {
      kind: 'bench',
      title: 'Sunrise hot air balloon add on',
      durationMin: 180,
      notes: 'Booked separately and very early. It replaces the tour pickup time if taken.',
      conditions: { weather: 'dry', energy: 'high', note: 'Only on a clear forecast.' },
    }),
    item(d3.id, {
      kind: 'bench',
      title: 'Mezcal tasting in Condesa',
      durationMin: 90,
      conditions: { weather: 'any', energy: 'any', note: 'Only if the tour day leaves energy for it.' },
    }),

    // Sun Nov 14
    item(d4.id, { title: 'Check out, leave bags at the desk', startMin: 540 }),
    item(d4.id, {
      id: 'item-cdmx-frida',
      kind: 'bench',
      title: 'Frida Kahlo Museum, timed entry',
      startMin: 600,
      endMin: 690,
      branchId: sundayBranch.id,
      branchOptionId: 'coyoacan',
      notes: 'Usually needs a timed ticket bought ahead. Confirm before the trip.',
      conditions: { weather: 'any', energy: 'any' },
    }),
    item(d4.id, {
      kind: 'bench',
      title: 'Coyoacán plaza and market lunch',
      startMin: 690,
      endMin: 780,
      branchId: sundayBranch.id,
      branchOptionId: 'coyoacan',
      conditions: { weather: 'any', energy: 'low' },
    }),
    item(d4.id, {
      kind: 'bench',
      title: 'National Museum of Anthropology',
      startMin: 600,
      endMin: 780,
      branchId: sundayBranch.id,
      branchOptionId: 'chapultepec',
      notes: 'Large museum. Pick two halls rather than trying to see everything.',
      conditions: { weather: 'any', energy: 'high' },
    }),
    item(d4.id, { title: 'Collect bags', startMin: 810 }),
    item(d4.id, {
      title: 'Head to the airport',
      notes: 'The return flight is not in this sample. Add it as a booking to see leave by times.',
    }),
  ];

  const checks: Check[] = [
    check({
      id: 'check-cdmx-teotihuacan-confirm',
      title: 'Reconfirm the Teotihuacan pickup time with the operator',
      deadline: '2027-11-11',
      dayId: d3.id,
      itemId: 'item-cdmx-teotihuacan',
    }),
    check({
      id: 'check-cdmx-frida-tickets',
      title: 'Buy Frida Kahlo Museum timed tickets if Coyoacán is the Sunday pick',
      deadline: '2027-10-28',
      dayId: d4.id,
      itemId: 'item-cdmx-frida',
    }),
  ];

  return { trip, days: [d1, d2, d3, d4], items, branches: [sundayBranch], checks };
}

// First run entry point: one sample trip per region.
export function buildSampleTrips(): FixtureData[] {
  return [buildSampleLisbonPorto(), buildSampleKyotoOsaka(), buildSampleMexicoCity()];
}
