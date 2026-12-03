// Lodging area guidance for the itinerary builder's "Where to sleep"
// step: for each catalog city, the area that best fits a first stay,
// in plain general travel knowledge. This is guidance, not inventory:
// no hotel names, no prices, no availability claims, and nothing here
// is copied into a trip until the traveler picks the area as their
// home base. The builder names the area and links out to browse stays
// there; the traveler books wherever they like and adds the
// reservation to the trip afterwards.

export interface LodgingArea {
  city: string;
  country: string;
  /** The neighborhood or district to aim for. */
  areaName: string;
  /** One line: why this area suits a first stay. */
  why: string;
  /** What the area is near: landmarks, stations, and sights. */
  near: string;
}

export const LODGING_AREAS: LodgingArea[] = [
  // ---- Lisbon, Portugal ----
  { city: 'Lisbon', country: 'Portugal', areaName: 'Baixa and Chiado', why: 'Flat, central streets where most sights are a walk away and every metro line is close.', near: 'Rossio station, the riverfront, and the lifts up to the castle hill.' },
  // ---- Kyoto, Japan ----
  { city: 'Kyoto', country: 'Japan', areaName: 'Downtown Kawaramachi', why: 'The bus and subway hub of the city, with Gion a short walk across the river.', near: 'Nishiki Market, the Kamo River, and Shijo station.' },
  // ---- Mexico City, Mexico ----
  { city: 'Mexico City', country: 'Mexico', areaName: 'Roma Norte', why: 'Tree lined streets full of cafés, calm at night, and an easy base for the whole city.', near: 'Chapultepec Park, the Insurgentes metro station, and the historic center a short ride away.' },
  // ---- Bangkok, Thailand ----
  { city: 'Bangkok', country: 'Thailand', areaName: 'Sukhumvit, near Asok', why: 'The one spot where the Skytrain and the subway cross, so every part of the city is one ride away.', near: 'Asok station, Terminal 21, and Benjakitti Park.' },
  // ---- Tokyo, Japan ----
  { city: 'Tokyo', country: 'Japan', areaName: 'Shinjuku', why: 'The biggest rail hub in the city, with direct trains to nearly everywhere you will go.', near: 'Shinjuku station, the government towers viewpoint, and the bar lanes of Golden Gai.' },
  // ---- London, United Kingdom ----
  { city: 'London', country: 'United Kingdom', areaName: 'Bloomsbury', why: 'Quiet garden squares on top of several tube lines, walkable to the West End and the river.', near: 'The British Museum, Russell Square station, and the Kings Cross and Euston stations.' },
  // ---- New York City, United States ----
  { city: 'New York City', country: 'United States', areaName: 'Midtown Manhattan', why: 'The middle of the subway map, with most first time sights a walk or one ride away.', near: 'Grand Central Terminal, Bryant Park, and Times Square.' },
  // ---- Barcelona, Spain ----
  { city: 'Barcelona', country: 'Spain', areaName: 'Eixample', why: 'Wide, calm avenues around the Gaudí houses, with metro lines crossing in every direction.', near: 'Passeig de Gràcia, Casa Batlló, and the old town a short walk south.' },
  // ---- Istanbul, Türkiye ----
  { city: 'Istanbul', country: 'Türkiye', areaName: 'Sultanahmet', why: 'You wake up inside the old city, steps from the great mosques and museums.', near: 'Hagia Sophia, the Blue Mosque, and the tram line to the rest of the city.' },
  // ---- Sydney, Australia ----
  { city: 'Sydney', country: 'Australia', areaName: 'The Rocks and Circular Quay', why: 'The harbor is your front yard, and ferries and trains leave from your door.', near: 'The Opera House, the Harbour Bridge, and Circular Quay station.' },
  // ---- Cape Town, South Africa ----
  { city: 'Cape Town', country: 'South Africa', areaName: 'Gardens and the City Bowl', why: 'At the foot of the mountain, with the center and its restaurants and museums around you.', near: 'The Table Mountain cableway, the Company Gardens, and Long Street.' },
  // ---- Rio de Janeiro, Brazil ----
  { city: 'Rio de Janeiro', country: 'Brazil', areaName: 'Ipanema', why: 'A lively beach neighborhood that feels local, with the metro making the rest of the city easy.', near: 'Ipanema Beach, the Lagoa lake, and General Osório station.' },
  // ---- Marrakech, Morocco ----
  { city: 'Marrakech', country: 'Morocco', areaName: 'The Medina, near Jemaa el Fnaa', why: 'Staying inside the old walls puts the square, the souks, and the palaces on your doorstep.', near: 'Jemaa el Fnaa square, the Koutoubia Mosque, and the souks.' },
  // ---- Reykjavik, Iceland ----
  { city: 'Reykjavik', country: 'Iceland', areaName: 'Downtown and the Old Town', why: 'The whole capital is walkable from here, and day tour buses leave from nearby stops.', near: 'Laugavegur, the main shopping street, the old harbor, and Hallgrímskirkja church.' },
  // ---- Singapore, Singapore ----
  { city: 'Singapore', country: 'Singapore', areaName: 'Bugis', why: 'A central crossroads of two MRT lines, lively at night and easier on the wallet than the marina.', near: 'Bugis MRT interchange, Kampong Glam, and Haji Lane.' },
  // ---- Hong Kong, China ----
  { city: 'Hong Kong', country: 'China', areaName: 'Tsim Sha Tsui', why: 'Harbor views and the ferry to the island, with the MTR under your feet.', near: 'The Star Ferry pier, the Avenue of Stars, and Tsim Sha Tsui station.' },
  // ---- Seoul, South Korea ----
  { city: 'Seoul', country: 'South Korea', areaName: 'Myeongdong', why: 'In the middle of the map, with the palaces to the north and airport buses at the door.', near: 'Myeongdong Cathedral, Seoul Station, and Gyeongbokgung Palace a short ride away.' },
  // ---- Mumbai, India ----
  { city: 'Mumbai', country: 'India', areaName: 'Colaba', why: 'The historic tip of the city, where the sights, the cafés, and the sea all meet.', near: 'The Gateway of India, Marine Drive, and Churchgate station.' },
  // ---- Cairo, Egypt ----
  { city: 'Cairo', country: 'Egypt', areaName: 'Zamalek', why: 'A leafy island district that is calmer than downtown, with cafés and gardens around.', near: 'The Nile Corniche, the Cairo Tower, and the Egyptian Museum a short ride across the bridge.' },
  // ---- Athens, Greece ----
  { city: 'Athens', country: 'Greece', areaName: 'Plaka', why: 'The old neighborhood under the Acropolis, where most of ancient Athens is a walk away.', near: 'The Acropolis and its museum, Syntagma Square, and the Monastiraki flea market.' },
  // ---- Amsterdam, Netherlands ----
  { city: 'Amsterdam', country: 'Netherlands', areaName: 'Jordaan', why: 'The prettiest canal streets in the city, quiet at night and close to everything.', near: 'The Anne Frank House, the Nine Streets shops, and Centraal Station a short walk east.' },
  // ---- Berlin, Germany ----
  { city: 'Berlin', country: 'Germany', areaName: 'Mitte', why: 'The historic center, where the museums, the river, and the main station all meet.', near: 'Museum Island, Unter den Linden, and Berlin Hauptbahnhof.' },
  // ---- San Francisco, United States ----
  { city: 'San Francisco', country: 'United States', areaName: 'Union Square', why: 'The transit center of the city, with BART, Muni, and the cable cars all at hand.', near: 'Powell Street station, Chinatown, and the Ferry Building a short ride away.' },
  // ---- Buenos Aires, Argentina ----
  { city: 'Buenos Aires', country: 'Argentina', areaName: 'Palermo Soho', why: 'Leafy streets of cafés and small shops, the neighborhood locals most like to live in.', near: 'Plaza Serrano, the Palermo parks, and Plaza Italia subte station.' },
  // ---- Paris, France ----
  { city: 'Paris', country: 'France', areaName: 'Le Marais', why: 'Central, walkable, and full of life, with metro lines crossing to every corner of Paris.', near: 'Place des Vosges, the Picasso Museum, and Notre Dame a short walk across the river.' },
  // ---- Rome, Italy ----
  { city: 'Rome', country: 'Italy', areaName: 'Centro Storico', why: 'Most of ancient and Renaissance Rome is a walk from your door, no transit needed.', near: 'The Pantheon, Piazza Navona, and Campo de Fiori.' },
];

export function lodgingAreaForCity(city: string): LodgingArea | null {
  return LODGING_AREAS.find((a) => a.city === city) ?? null;
}

/** A search link out to browse stays in the area on a mainstream
 * booking search. The app does not sell rooms: the traveler books
 * wherever they like and adds the reservation to the trip. */
export function browseStaysUrl(areaName: string, city: string): string {
  return (
    'https://www.booking.com/searchresults.html?ss=' +
    encodeURIComponent(areaName + ', ' + city)
  );
}
