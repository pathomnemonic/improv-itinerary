// Fictional three week, five city, four country sample used to check the app at length: day
// navigation, the Trip tab with many stays, offline readiness per city, 21 days of Today and
// Itinerary. Built from a small table so it stays honest and cheap to read. ALL DATA IS FICTIONAL:
// flights use the placeholder carrier ZZ ("Sample Air"), references use the SAMPLE- style, lodging
// names are invented, and nothing asserts opening hours.

import type { Day, Item, Trip } from '../core/types';
import type { FixtureData } from './fixture-andes';

const TRIP_ID = 'trip-sample-three-weeks';
const AUTHOR = 'demo-traveler';
const CREATED = '2027-08-01T00:00:00.000Z';

interface Leg {
  city: string;
  country: string;
  code: string;
  nights: number;
  area: string;
  spots: readonly string[];
}

const LEGS: readonly Leg[] = [
  { city: 'Lisbon', country: 'Portugal', code: 'LIS', nights: 5, area: 'Alfama, Lisbon', spots: ['Tile museum', 'Tram 28 ride', 'Belem pastries', 'Sunset at the miradouro', 'Day trip to Sintra'] },
  { city: 'Seville', country: 'Spain', code: 'SVQ', nights: 4, area: 'Santa Cruz, Seville', spots: ['Cathedral and tower', 'Tapas crawl', 'Flamenco evening', 'River walk'] },
  { city: 'Rome', country: 'Italy', code: 'FCO', nights: 5, area: 'Trastevere, Rome', spots: ['Forum morning', 'Pasta lunch', 'Vatican museums', 'Evening walk to the fountains', 'Quiet park day'] },
  { city: 'Athens', country: 'Greece', code: 'ATH', nights: 4, area: 'Plaka, Athens', spots: ['Acropolis at opening', 'Market lunch', 'Day trip to the coast', 'Rooftop dinner'] },
  { city: 'Istanbul', country: 'Türkiye', code: 'IST', nights: 3, area: 'Sultanahmet, Istanbul', spots: ['Old town mosques', 'Ferry across the strait', 'Bazaar and tea'] },
];

const pad = (n: number): string => String(n).padStart(2, '0');

function addDaysISO(iso: string, n: number): string {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
}

export function buildSampleThreeWeeks(): FixtureData {
  const start = '2027-09-04';
  const total = LEGS.reduce((n, l) => n + l.nights, 0);
  const end = addDaysISO(start, total - 1);
  const trip: Trip = {
    id: TRIP_ID,
    fixture: true,
    title: 'Three weeks, five cities (sample)',
    startDate: start,
    endDate: end,
    destinations: LEGS.map((l) => l.city),
    createdBy: AUTHOR,
    createdAtISO: CREATED,
  };
  const days: Day[] = [];
  const items: Item[] = [];
  let dayNo = 0;
  const base = (dayId: string, order: number, patch: Partial<Item>): Item => ({
    id: patch.id ?? 'item-' + dayId + '-' + order,
    tripId: TRIP_ID,
    dayId,
    kind: patch.kind ?? 'anchor',
    title: patch.title ?? '',
    notes: patch.notes ?? '',
    startMin: patch.startMin ?? null,
    endMin: patch.endMin ?? null,
    durationMin: patch.durationMin ?? null,
    leaveByBufferMin: null,
    conditions: patch.conditions ?? null,
    booking: patch.booking ?? null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: order,
    costAmount: patch.costAmount ?? null,
    costCurrency: patch.costCurrency ?? null,
    createdBy: AUTHOR,
    visibility: 'private',
    createdAtISO: CREATED,
  });
  LEGS.forEach((leg, li) => {
    for (let n = 0; n < leg.nights; n += 1) {
      const date = addDaysISO(start, dayNo);
      const dayId = 'day-three-' + date;
      days.push({ id: dayId, tripId: TRIP_ID, date, title: leg.city, note: '' });
      if (n === 0) {
        const prev = LEGS[li - 1];
        if (prev) {
          items.push(
            base(dayId, 10, {
              id: 'item-three-flight-' + li,
              kind: 'booking',
              title: 'Flight ' + prev.city + ' to ' + leg.city,
              startMin: 540,
              endMin: 660,
              booking: {
                subtype: 'flight',
                provider: 'Sample Air',
                reference: 'SAMPLE-3W-F' + pad(li),
                address: prev.city + ' airport',
                cutoffs: [],
                carrier: 'ZZ',
                carrierName: 'Sample Air',
                flightNumber: 'ZZ' + (300 + li),
                fromCode: prev.code,
                toCode: leg.code,
                fromCity: prev.city,
                toCity: leg.city,
              },
            }),
          );
        }
        items.push(
          base(dayId, 20, {
            id: 'item-three-hotel-' + li,
            kind: 'booking',
            title: 'Sample Stays ' + leg.city,
            startMin: 900,
            booking: {
              subtype: 'hotel',
              provider: 'Sample Stays',
              reference: 'SAMPLE-3W-H' + pad(li),
              address: leg.area,
              cutoffs: [],
              checkInDate: date,
              checkOutDate: addDaysISO(date, leg.nights),
              nights: leg.nights,
              roomType: 'Double room',
            },
          }),
        );
      }
      const spot = leg.spots[n % leg.spots.length] as string;
      items.push(base(dayId, 30, { title: spot, startMin: 600, durationMin: 120 }));
      items.push(base(dayId, 40, { title: 'Dinner nearby', startMin: 1170, durationMin: 90 }));
      items.push(base(dayId, 50, { kind: 'bench', title: 'Optional: ' + leg.city + ' wander', durationMin: 90 }));
      dayNo += 1;
    }
  });
  return { trip, days, items, branches: [], checks: [] };
}
