// Where more airports are, for the window seat view and nothing else. The airport cards in
// airports.ts carry written arrival notes, so they stay a short authored list; this table is only
// a position per airport (degrees, two or three decimals, enough for a globe) and carries no
// advice. Looked up after the cards, so a card's position always wins.
import { airportByCode } from './airports';

export interface AirportPosition {
  iata: string;
  name: string;
  lat: number;
  lon: number;
}

const p = (iata: string, name: string, lat: number, lon: number): AirportPosition => ({ iata, name, lat, lon });

export const AIRPORT_POSITIONS: readonly AirportPosition[] = [
  // Europe
  p('LGW', 'London Gatwick', 51.148, -0.19), p('STN', 'London Stansted', 51.885, 0.235), p('MAN', 'Manchester', 53.354, -2.275),
  p('EDI', 'Edinburgh', 55.95, -3.363), p('BRU', 'Brussels', 50.901, 4.484), p('ORY', 'Paris Orly', 48.723, 2.379),
  p('BER', 'Berlin Brandenburg', 52.362, 13.501), p('HAM', 'Hamburg', 53.63, 9.988), p('DUS', 'Dusseldorf', 51.289, 6.767),
  p('GVA', 'Geneva', 46.238, 6.109), p('LUX', 'Luxembourg', 49.626, 6.211), p('NCE', 'Nice', 43.665, 7.215),
  p('LYS', 'Lyon', 45.726, 5.091), p('MXP', 'Milan Malpensa', 45.63, 8.723), p('VCE', 'Venice', 45.505, 12.352),
  p('BLQ', 'Bologna', 44.535, 11.289), p('FLR', 'Florence', 43.81, 11.205), p('NAP', 'Naples', 40.886, 14.291),
  p('CTA', 'Catania', 37.467, 15.066), p('MLA', 'Malta', 35.857, 14.419), p('PMI', 'Palma de Mallorca', 39.552, 2.739),
  p('AGP', 'Malaga', 36.675, -4.499), p('SVQ', 'Seville', 37.418, -5.893), p('VLC', 'Valencia', 39.489, -0.482),
  p('TFS', 'Tenerife South', 28.044, -16.572), p('LPA', 'Gran Canaria', 27.932, -15.387), p('FAO', 'Faro', 37.017, -7.966),
  p('KEF', 'Reykjavik Keflavik', 63.985, -22.605), p('HEL', 'Helsinki', 60.317, 24.963), p('BGO', 'Bergen', 60.294, 5.218),
  p('GOT', 'Gothenburg', 57.663, 12.28), p('TLL', 'Tallinn', 59.413, 24.833), p('RIX', 'Riga', 56.924, 23.971),
  p('VNO', 'Vilnius', 54.634, 25.286), p('WAW', 'Warsaw', 52.166, 20.967), p('PRG', 'Prague', 50.101, 14.26),
  p('BUD', 'Budapest', 47.437, 19.262), p('OTP', 'Bucharest', 44.572, 26.102), p('SOF', 'Sofia', 42.695, 23.407),
  p('BEG', 'Belgrade', 44.818, 20.309), p('ZAG', 'Zagreb', 45.743, 16.069), p('SPU', 'Split', 43.539, 16.298),
  p('DBV', 'Dubrovnik', 42.561, 18.268), p('SKG', 'Thessaloniki', 40.52, 22.971), p('JTR', 'Santorini', 36.399, 25.479),
  p('HER', 'Heraklion', 35.34, 25.18), p('LCA', 'Larnaca', 34.875, 33.625),
  // Middle East and Africa
  p('TLV', 'Tel Aviv', 32.011, 34.887), p('AMM', 'Amman', 31.722, 35.993), p('DOH', 'Doha', 25.273, 51.608),
  p('AUH', 'Abu Dhabi', 24.433, 54.651), p('RUH', 'Riyadh', 24.958, 46.699), p('MCT', 'Muscat', 23.593, 58.284),
  p('CAI', 'Cairo', 30.122, 31.406), p('CMN', 'Casablanca', 33.367, -7.59), p('RAK', 'Marrakech', 31.607, -8.036),
  p('TUN', 'Tunis', 36.851, 10.227), p('ADD', 'Addis Ababa', 8.978, 38.799), p('NBO', 'Nairobi', 1.319, 36.926),
  p('LOS', 'Lagos', 6.577, 3.321), p('JNB', 'Johannesburg', -26.139, 28.246), p('CPT', 'Cape Town', -33.969, 18.602),
  p('MRU', 'Mauritius', -20.43, 57.683), p('MLE', 'Male', 4.192, 73.529),
  // Asia and the Pacific
  p('DEL', 'Delhi', 28.556, 77.1), p('BOM', 'Mumbai', 19.089, 72.868), p('BLR', 'Bengaluru', 13.199, 77.706),
  p('CMB', 'Colombo', 7.18, 79.884), p('KTM', 'Kathmandu', 27.696, 85.359), p('DAC', 'Dhaka', 23.844, 90.397),
  p('KUL', 'Kuala Lumpur', 2.746, 101.71), p('CGK', 'Jakarta', -6.126, 106.656), p('DPS', 'Bali Denpasar', -8.748, 115.167),
  p('MNL', 'Manila', 14.509, 121.02), p('SGN', 'Ho Chi Minh City', 10.819, 106.652), p('HAN', 'Hanoi', 21.221, 105.807),
  p('HKG', 'Hong Kong', 22.308, 113.915), p('PVG', 'Shanghai Pudong', 31.144, 121.805), p('PEK', 'Beijing Capital', 40.08, 116.585),
  p('TPE', 'Taipei Taoyuan', 25.078, 121.233), p('PUS', 'Busan', 35.18, 128.938), p('MEL', 'Melbourne', -37.673, 144.843),
  p('BNE', 'Brisbane', -27.384, 153.117), p('PER', 'Perth', -31.94, 115.967), p('AKL', 'Auckland', -37.008, 174.792),
  p('CHC', 'Christchurch', -43.489, 172.532), p('NAN', 'Nadi', -17.755, 177.443), p('HNL', 'Honolulu', 21.319, -157.922),
  // The Americas
  p('LAX', 'Los Angeles', 33.942, -118.408), p('SFO', 'San Francisco', 37.619, -122.375), p('SEA', 'Seattle', 47.45, -122.309),
  p('LAS', 'Las Vegas', 36.084, -115.154), p('DEN', 'Denver', 39.856, -104.674), p('DFW', 'Dallas Fort Worth', 32.897, -97.038),
  p('IAH', 'Houston', 29.984, -95.341), p('ATL', 'Atlanta', 33.641, -84.428), p('MIA', 'Miami', 25.796, -80.287),
  p('BOS', 'Boston', 42.364, -71.005), p('EWR', 'Newark', 40.69, -74.175), p('LGA', 'New York LaGuardia', 40.777, -73.874),
  p('IAD', 'Washington Dulles', 38.947, -77.46), p('YYZ', 'Toronto', 43.677, -79.631), p('YVR', 'Vancouver', 49.195, -123.184),
  p('YUL', 'Montreal', 45.471, -73.741), p('MEX', 'Mexico City', 19.436, -99.072), p('CUN', 'Cancun', 21.037, -86.877),
  p('BOG', 'Bogota', 4.702, -74.147), p('LIM', 'Lima', -12.022, -77.114), p('SCL', 'Santiago', -33.393, -70.786),
  p('EZE', 'Buenos Aires Ezeiza', -34.822, -58.536), p('GRU', 'Sao Paulo Guarulhos', -23.435, -46.473),
  p('GIG', 'Rio de Janeiro Galeao', -22.81, -43.25), p('PTY', 'Panama City Tocumen', 9.071, -79.383),
  p('SJO', 'San Jose Costa Rica', 9.994, -84.209), p('HAV', 'Havana', 22.989, -82.409), p('SJU', 'San Juan', 18.439, -66.002),
];

const BY_CODE = new Map(AIRPORT_POSITIONS.map((a) => [a.iata, a]));

/** Where an airport is: the authored card's position if there is one, else this table, else null. */
export function airportPosition(code: string): { lat: number; lon: number } | null {
  const c = code.toUpperCase();
  const card = airportByCode(c);
  if (card) return { lat: card.lat, lon: card.lon };
  const o = BY_CODE.get(c);
  return o ? { lat: o.lat, lon: o.lon } : null;
}
