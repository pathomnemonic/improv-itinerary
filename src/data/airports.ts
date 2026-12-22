// Airport cards: a short, plain "getting from the airport to town" note for busy airports. Authored
// from general knowledge in Dec 2026, so every line is a source and not a verification: times are
// "about", services change, and the card always says to check the operator before relying on it.
// Only the main rail or metro options are named; fares and timetables are deliberately left out.

export interface AirportCard {
  iata: string;
  name: string;
  city: string;
  country: string;
  /** Latitude in degrees, north positive. */
  lat: number;
  /** Longitude in degrees, east positive, west negative. */
  lon: number;
  /** Main ways into town, best first, each one plain line. */
  into: readonly string[];
  /** One practical tip for this airport. */
  tip: string;
  /** The month this card was written, as YYYY-MM. The cards are general
   * knowledge, not a verification, so the section shows this date beside
   * its general knowledge line and the traveler can tell how old the
   * content is, the way the entry rules show their checked date. */
  writtenAt: string;
}

export const AIRPORTS: readonly AirportCard[] = [
  { iata: 'LIS', name: 'Humberto Delgado Airport', city: 'Lisbon', country: 'Portugal', lat: 38.7742, lon: -9.1341, into: ['Metro red line from the terminal, about 20 minutes to the centre.', 'Aerobus or taxi if you carry a lot.'], writtenAt: '2026-12', tip: 'The metro station is a short walk from arrivals, and a rechargeable card works on metro, buses and trams.' },
  { iata: 'OPO', name: 'Francisco Sá Carneiro Airport', city: 'Porto', country: 'Portugal', lat: 41.2481, lon: -8.6814, into: ['Metro line E from the terminal, about 30 minutes to the centre.', 'Taxi or ride share is short and straightforward.'], writtenAt: '2026-12', tip: 'Buy the Andante card at the airport station and validate it at the gate.' },
  { iata: 'LHR', name: 'Heathrow Airport', city: 'London', country: 'United Kingdom', lat: 51.4700, lon: -0.4543, into: ['Elizabeth line, direct to central London.', 'Heathrow Express to Paddington, about 15 minutes.', 'Piccadilly line on the Underground is slower and cheaper.'], writtenAt: '2026-12', tip: 'Tap in and out with a contactless card; you rarely need a paper ticket.' },
  { iata: 'CDG', name: 'Paris Charles de Gaulle', city: 'Paris', country: 'France', lat: 49.0097, lon: 2.5479, into: ['RER B train to central Paris, about 35 minutes.', 'Taxi has a fixed fare to the centre.'], writtenAt: '2026-12', tip: 'Keep your ticket until you leave the station; inspectors check at the exits.' },
  { iata: 'AMS', name: 'Schiphol Airport', city: 'Amsterdam', country: 'Netherlands', lat: 52.3086, lon: 4.7639, into: ['Train from the station under the terminal to Amsterdam Centraal, about 15 to 20 minutes.'], writtenAt: '2026-12', tip: 'Trains leave every few minutes, so you rarely need to book anything.' },
  { iata: 'FRA', name: 'Frankfurt Airport', city: 'Frankfurt', country: 'Germany', lat: 50.0379, lon: 8.5622, into: ['S-Bahn (S8 or S9) to the central station, about 15 minutes.', 'Long distance trains leave from the separate airport station.'], writtenAt: '2026-12', tip: 'Check which of the two airport stations your train leaves from.' },
  { iata: 'MUC', name: 'Munich Airport', city: 'Munich', country: 'Germany', lat: 48.3537, lon: 11.7750, into: ['S-Bahn (S1 or S8) to the centre, about 40 minutes.'], writtenAt: '2026-12', tip: 'The ticket machines sell a day ticket that also covers city transport.' },
  { iata: 'FCO', name: 'Leonardo da Vinci Fiumicino Airport', city: 'Rome', country: 'Italy', lat: 41.8003, lon: 12.2389, into: ['Leonardo Express train to Termini, about 30 minutes.', 'Regional train is cheaper and stops more often.'], writtenAt: '2026-12', tip: 'Validate paper tickets in the machine before boarding.' },
  { iata: 'BCN', name: 'Josep Tarradellas Barcelona-El Prat', city: 'Barcelona', country: 'Spain', lat: 41.2971, lon: 2.0785, into: ['Metro line L9 Sud from the terminals.', 'Aerobus to Plaça de Catalunya, about 35 minutes.'], writtenAt: '2026-12', tip: 'The metro airport fare is separate from the normal ticket.' },
  { iata: 'MAD', name: 'Adolfo Suárez Madrid-Barajas', city: 'Madrid', country: 'Spain', lat: 40.4983, lon: -3.5676, into: ['Metro line 8 to Nuevos Ministerios, about 15 minutes.', 'Airport Express bus runs through the night.'], writtenAt: '2026-12', tip: 'The metro airport supplement is added to the ticket price.' },
  { iata: 'HND', name: 'Haneda Airport', city: 'Tokyo', country: 'Japan', lat: 35.5494, lon: 139.7798, into: ['Keikyu line or Tokyo Monorail, about 20 to 30 minutes to central stations.'], writtenAt: '2026-12', tip: 'A contactless transit card, loaded on a phone or bought at the station, works on nearly all trains.' },
  { iata: 'NRT', name: 'Narita International Airport', city: 'Tokyo', country: 'Japan', lat: 35.7647, lon: 140.3864, into: ['Narita Express or Keisei Skyliner, about 40 to 60 minutes.', 'Limousine buses go to major hotels.'], writtenAt: '2026-12', tip: 'Narita is far from town. Leave extra time on departure day.' },
  { iata: 'KIX', name: 'Kansai International Airport', city: 'Osaka', country: 'Japan', lat: 34.4347, lon: 135.2440, into: ['Nankai Rapi:t to Namba, about 40 minutes.', 'Haruka limited express to Kyoto, about 75 minutes.'], writtenAt: '2026-12', tip: 'The Haruka is the simplest way to Kyoto.' },
  { iata: 'ICN', name: 'Incheon International Airport', city: 'Seoul', country: 'South Korea', lat: 37.4602, lon: 126.4407, into: ['AREX airport railroad to Seoul Station, about 45 to 60 minutes.', 'Airport buses cover many districts.'], writtenAt: '2026-12', tip: 'Pick the express trains for Seoul Station and the all stops trains for everything else.' },
  { iata: 'BKK', name: 'Suvarnabhumi Airport', city: 'Bangkok', country: 'Thailand', lat: 13.6900, lon: 100.7501, into: ['Airport Rail Link to Phaya Thai, about 30 minutes.', 'Metered taxis from the official queue.'], writtenAt: '2026-12', tip: 'Use the official taxi queue and ask for the meter.' },
  { iata: 'SIN', name: 'Changi Airport', city: 'Singapore', country: 'Singapore', lat: 1.3644, lon: 103.9915, into: ['MRT from Changi Airport station, about 30 minutes to the centre.', 'Taxis and ride share are plentiful.'], writtenAt: '2026-12', tip: 'Contactless bank cards work on the MRT.' },
  { iata: 'JFK', name: 'John F. Kennedy International Airport', city: 'New York', country: 'United States', lat: 40.6413, lon: -73.7781, into: ['AirTrain to the subway or the Long Island Rail Road, about an hour in total.', 'Taxi to Manhattan has a flat fare.'], writtenAt: '2026-12', tip: 'Allow extra time at rush hour either way.' },
  { iata: 'ORD', name: "O'Hare International Airport", city: 'Chicago', country: 'United States', lat: 41.9742, lon: -87.9073, into: ['Blue Line train to the Loop, about 45 minutes.'], writtenAt: '2026-12', tip: 'The Blue Line runs all night.' },
  { iata: 'IST', name: 'Istanbul Airport', city: 'Istanbul', country: 'Türkiye', lat: 41.2753, lon: 28.7519, into: ['Metro line M11 to Gayrettepe, then onward.', 'Havaist airport buses to several districts.'], writtenAt: '2026-12', tip: 'Istanbul Airport is far out; plan the trip into town with extra time.' },
  { iata: 'DXB', name: 'Dubai International Airport', city: 'Dubai', country: 'United Arab Emirates', lat: 25.2532, lon: 55.3657, into: ['Metro Red Line from Terminals 1 and 3.', 'Taxis are easy to find outside arrivals.'], writtenAt: '2026-12', tip: 'Metro stations have a short walk from the terminal buildings.' },
  { iata: 'SYD', name: 'Sydney Airport', city: 'Sydney', country: 'Australia', lat: -33.9461, lon: 151.1772, into: ['Airport Link train to Central, about 15 minutes.'], writtenAt: '2026-12', tip: 'Stations at the airport add an access fee to the ticket.' },
  { iata: 'ARN', name: 'Stockholm Arlanda Airport', city: 'Stockholm', country: 'Sweden', lat: 59.6519, lon: 17.9186, into: ['Arlanda Express to the central station, about 20 minutes.', 'Regional trains and buses cost less and take longer.'], writtenAt: '2026-12', tip: 'The express runs every 10 to 15 minutes.' },
  { iata: 'OSL', name: 'Oslo Airport', city: 'Oslo', country: 'Norway', lat: 60.1976, lon: 11.1004, into: ['Flytoget airport express, about 20 minutes to Oslo S.', 'Regional trains are slower and cheaper.'], writtenAt: '2026-12', tip: 'Buy tickets in the Ruter or Flytoget apps or at the machines.' },
  { iata: 'CPH', name: 'Copenhagen Airport', city: 'Copenhagen', country: 'Denmark', lat: 55.6180, lon: 12.6561, into: ['Metro line M2 or a train to the central station, about 15 minutes.'], writtenAt: '2026-12', tip: 'The metro runs through the night.' },
  { iata: 'DUB', name: 'Dublin Airport', city: 'Dublin', country: 'Ireland', lat: 53.4264, lon: -6.2499, into: ['Airport buses to the city centre; there is no train at the airport.'], writtenAt: '2026-12', tip: 'Buses leave from outside arrivals; pay by card or app.' },
  { iata: 'ATH', name: 'Athens International Airport', city: 'Athens', country: 'Greece', lat: 37.9364, lon: 23.9445, into: ['Metro line 3 to the centre, about 40 minutes.', 'Express buses to central squares.'], writtenAt: '2026-12', tip: 'A single ticket covers the metro from the airport to the city.' },
  { iata: 'VIE', name: 'Vienna International Airport', city: 'Vienna', country: 'Austria', lat: 48.1103, lon: 16.5697, into: ['Train (S7 or the City Airport Train) to the centre, about 15 to 25 minutes.'], writtenAt: '2026-12', tip: 'Check the train type before you buy; fares differ.' },
  { iata: 'ZRH', name: 'Zurich Airport', city: 'Zurich', country: 'Switzerland', lat: 47.4582, lon: 8.5555, into: ['Train to the main station, about 10 minutes.'], writtenAt: '2026-12', tip: 'Trains run every few minutes and need no advance ticket.' },
];

const BY_IATA = new Map(AIRPORTS.map((a) => [a.iata, a]));
const BY_CITY = new Map<string, AirportCard[]>();
for (const a of AIRPORTS) BY_CITY.set(a.city.toLowerCase(), [...(BY_CITY.get(a.city.toLowerCase()) ?? []), a]);

/** Look up a single airport by its IATA code, or undefined if not in the table. */
export function airportByCode(code: string): AirportCard | undefined {
  return BY_IATA.get(code.toUpperCase());
}

/** Airports a booking's "from" or "to" text points to: an IATA code anywhere in it, else the city name. */
export function airportsFor(text: string | undefined): AirportCard[] {
  if (!text) return [];
  const out: AirportCard[] = [];
  const add = (a: AirportCard | undefined): void => {
    if (a && !out.includes(a)) out.push(a);
  };
  for (const m of text.toUpperCase().match(/\b[A-Z]{3}\b/g) ?? []) add(BY_IATA.get(m));
  if (out.length) return out;
  const t = text.toLowerCase().trim();
  for (const [city, list] of BY_CITY) if (t === city || t.startsWith(city + ',') || t.startsWith(city + ' ')) for (const a of list) add(a);
  return out;
}
