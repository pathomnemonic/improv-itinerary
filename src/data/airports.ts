// Airport cards: a short, plain "getting from the airport to town" note for busy airports. Authored
// from general knowledge in Dec 2026, so every line is a source and not a verification: times are
// "about", services change, and the card always says to check the operator before relying on it.
// Only the main rail or metro options are named; fares and timetables are deliberately left out.

export interface AirportCard {
  iata: string;
  name: string;
  city: string;
  country: string;
  /** Main ways into town, best first, each one plain line. */
  into: readonly string[];
  /** One practical tip for this airport. */
  tip: string;
}

export const AIRPORTS: readonly AirportCard[] = [
  { iata: 'LIS', name: 'Humberto Delgado Airport', city: 'Lisbon', country: 'Portugal', into: ['Metro red line from the terminal, about 20 minutes to the centre.', 'Aerobus or taxi if you carry a lot.'], tip: 'The metro station is a short walk from arrivals, and a rechargeable card works on metro, buses and trams.' },
  { iata: 'OPO', name: 'Francisco Sá Carneiro Airport', city: 'Porto', country: 'Portugal', into: ['Metro line E from the terminal, about 30 minutes to the centre.', 'Taxi or ride share is short and straightforward.'], tip: 'Buy the Andante card at the airport station and validate it at the gate.' },
  { iata: 'LHR', name: 'Heathrow Airport', city: 'London', country: 'United Kingdom', into: ['Elizabeth line, direct to central London.', 'Heathrow Express to Paddington, about 15 minutes.', 'Piccadilly line on the Underground is slower and cheaper.'], tip: 'Tap in and out with a contactless card; you rarely need a paper ticket.' },
  { iata: 'CDG', name: 'Paris Charles de Gaulle', city: 'Paris', country: 'France', into: ['RER B train to central Paris, about 35 minutes.', 'Taxi has a fixed fare to the centre.'], tip: 'Keep your ticket until you leave the station; inspectors check at the exits.' },
  { iata: 'AMS', name: 'Schiphol Airport', city: 'Amsterdam', country: 'Netherlands', into: ['Train from the station under the terminal to Amsterdam Centraal, about 15 to 20 minutes.'], tip: 'Trains leave every few minutes, so you rarely need to book anything.' },
  { iata: 'FRA', name: 'Frankfurt Airport', city: 'Frankfurt', country: 'Germany', into: ['S-Bahn (S8 or S9) to the central station, about 15 minutes.', 'Long distance trains leave from the separate airport station.'], tip: 'Check which of the two airport stations your train leaves from.' },
  { iata: 'MUC', name: 'Munich Airport', city: 'Munich', country: 'Germany', into: ['S-Bahn (S1 or S8) to the centre, about 40 minutes.'], tip: 'The ticket machines sell a day ticket that also covers city transport.' },
  { iata: 'FCO', name: 'Leonardo da Vinci Fiumicino Airport', city: 'Rome', country: 'Italy', into: ['Leonardo Express train to Termini, about 30 minutes.', 'Regional train is cheaper and stops more often.'], tip: 'Validate paper tickets in the machine before boarding.' },
  { iata: 'BCN', name: 'Josep Tarradellas Barcelona-El Prat', city: 'Barcelona', country: 'Spain', into: ['Metro line L9 Sud from the terminals.', 'Aerobus to Plaça de Catalunya, about 35 minutes.'], tip: 'The metro airport fare is separate from the normal ticket.' },
  { iata: 'MAD', name: 'Adolfo Suárez Madrid-Barajas', city: 'Madrid', country: 'Spain', into: ['Metro line 8 to Nuevos Ministerios, about 15 minutes.', 'Airport Express bus runs through the night.'], tip: 'The metro airport supplement is added to the ticket price.' },
  { iata: 'HND', name: 'Haneda Airport', city: 'Tokyo', country: 'Japan', into: ['Keikyu line or Tokyo Monorail, about 20 to 30 minutes to central stations.'], tip: 'A contactless transit card, loaded on a phone or bought at the station, works on nearly all trains.' },
  { iata: 'NRT', name: 'Narita International Airport', city: 'Tokyo', country: 'Japan', into: ['Narita Express or Keisei Skyliner, about 40 to 60 minutes.', 'Limousine buses go to major hotels.'], tip: 'Narita is far from town. Leave extra time on departure day.' },
  { iata: 'KIX', name: 'Kansai International Airport', city: 'Osaka', country: 'Japan', into: ['Nankai Rapi:t to Namba, about 40 minutes.', 'Haruka limited express to Kyoto, about 75 minutes.'], tip: 'The Haruka is the simplest way to Kyoto.' },
  { iata: 'ICN', name: 'Incheon International Airport', city: 'Seoul', country: 'South Korea', into: ['AREX airport railroad to Seoul Station, about 45 to 60 minutes.', 'Airport buses cover many districts.'], tip: 'Pick the express trains for Seoul Station and the all stops trains for everything else.' },
  { iata: 'BKK', name: 'Suvarnabhumi Airport', city: 'Bangkok', country: 'Thailand', into: ['Airport Rail Link to Phaya Thai, about 30 minutes.', 'Metered taxis from the official queue.'], tip: 'Use the official taxi queue and ask for the meter.' },
  { iata: 'SIN', name: 'Changi Airport', city: 'Singapore', country: 'Singapore', into: ['MRT from Changi Airport station, about 30 minutes to the centre.', 'Taxis and ride share are plentiful.'], tip: 'Contactless bank cards work on the MRT.' },
  { iata: 'JFK', name: 'John F. Kennedy International Airport', city: 'New York', country: 'United States', into: ['AirTrain to the subway or the Long Island Rail Road, about an hour in total.', 'Taxi to Manhattan has a flat fare.'], tip: 'Allow extra time at rush hour either way.' },
  { iata: 'ORD', name: "O'Hare International Airport", city: 'Chicago', country: 'United States', into: ['Blue Line train to the Loop, about 45 minutes.'], tip: 'The Blue Line runs all night.' },
  { iata: 'IST', name: 'Istanbul Airport', city: 'Istanbul', country: 'Türkiye', into: ['Metro line M11 to Gayrettepe, then onward.', 'Havaist airport buses to several districts.'], tip: 'Istanbul Airport is far out; plan the trip into town with extra time.' },
  { iata: 'DXB', name: 'Dubai International Airport', city: 'Dubai', country: 'United Arab Emirates', into: ['Metro Red Line from Terminals 1 and 3.', 'Taxis are easy to find outside arrivals.'], tip: 'Metro stations have a short walk from the terminal buildings.' },
  { iata: 'SYD', name: 'Sydney Airport', city: 'Sydney', country: 'Australia', into: ['Airport Link train to Central, about 15 minutes.'], tip: 'Stations at the airport add an access fee to the ticket.' },
  { iata: 'ARN', name: 'Stockholm Arlanda Airport', city: 'Stockholm', country: 'Sweden', into: ['Arlanda Express to the central station, about 20 minutes.', 'Regional trains and buses cost less and take longer.'], tip: 'The express runs every 10 to 15 minutes.' },
  { iata: 'OSL', name: 'Oslo Airport', city: 'Oslo', country: 'Norway', into: ['Flytoget airport express, about 20 minutes to Oslo S.', 'Regional trains are slower and cheaper.'], tip: 'Buy tickets in the Ruter or Flytoget apps or at the machines.' },
  { iata: 'CPH', name: 'Copenhagen Airport', city: 'Copenhagen', country: 'Denmark', into: ['Metro line M2 or a train to the central station, about 15 minutes.'], tip: 'The metro runs through the night.' },
  { iata: 'DUB', name: 'Dublin Airport', city: 'Dublin', country: 'Ireland', into: ['Airport buses to the city centre; there is no train at the airport.'], tip: 'Buses leave from outside arrivals; pay by card or app.' },
  { iata: 'ATH', name: 'Athens International Airport', city: 'Athens', country: 'Greece', into: ['Metro line 3 to the centre, about 40 minutes.', 'Express buses to central squares.'], tip: 'A single ticket covers the metro from the airport to the city.' },
  { iata: 'VIE', name: 'Vienna International Airport', city: 'Vienna', country: 'Austria', into: ['Train (S7 or the City Airport Train) to the centre, about 15 to 25 minutes.'], tip: 'Check the train type before you buy; fares differ.' },
  { iata: 'ZRH', name: 'Zurich Airport', city: 'Zurich', country: 'Switzerland', into: ['Train to the main station, about 10 minutes.'], tip: 'Trains run every few minutes and need no advance ticket.' },
];

const BY_IATA = new Map(AIRPORTS.map((a) => [a.iata, a]));
const BY_CITY = new Map<string, AirportCard[]>();
for (const a of AIRPORTS) BY_CITY.set(a.city.toLowerCase(), [...(BY_CITY.get(a.city.toLowerCase()) ?? []), a]);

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
