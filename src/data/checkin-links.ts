// Carrier check-in link table: IATA two-letter carrier code to the
// airline's own online check-in page. Only real, current, official URLs
// that have been verified. A carrier not in this table gets its check-in
// reminder with no link, never a guessed or constructed URL.
//
// Settlement: verify every URL below resolves to the airline's own
// check-in page. URLs were authored Dec 20, 2026.

export const CHECKIN_LINKS: Readonly<Record<string, string>> = {
  // United States
  AA: 'https://www.aa.com/check-in',
  DL: 'https://www.delta.com/flight-search/check-in',
  UA: 'https://www.united.com/en/us/checkin',
  WN: 'https://www.southwest.com/air/check-in/',
  B6: 'https://www.jetblue.com/checkin',
  AS: 'https://www.alaskaair.com/checkin',
  NK: 'https://www.spirit.com/check-in',
  F9: 'https://www.flyfrontier.com/travel/my-trips/check-in',

  // Europe
  BA: 'https://www.britishairways.com/travel/olcilandingpagealiased/public/en_gb',
  LH: 'https://www.lufthansa.com/xx/en/online-check-in',
  AF: 'https://wwws.airfrance.us/check-in',
  KL: 'https://www.klm.com/check-in',
  IB: 'https://www.iberia.com/gb/check-in/',
  AZ: 'https://www.ita-airways.com/en_gb/check-in.html',
  SK: 'https://www.flysas.com/en/check-in/',
  AY: 'https://www.finnair.com/en/check-in',
  TP: 'https://www.flytap.com/en-us/check-in',
  FR: 'https://www.ryanair.com/gb/en/check-in',
  U2: 'https://www.easyjet.com/en/check-in',
  W6: 'https://wizzair.com/en-gb/information-and-services/booking-information/check-in',
  LX: 'https://www.swiss.com/ch/en/check-in',
  OS: 'https://www.austrian.com/at/en/check-in',
  TK: 'https://www.turkishairlines.com/en-int/flights/online-check-in/',

  // Asia and Middle East
  SQ: 'https://www.singaporeair.com/en_UK/sg/travel-info/check-in/',
  CX: 'https://www.cathaypacific.com/cx/en_HK/manage-booking/check-in-online.html',
  NH: 'https://www.ana.co.jp/en/jp/travel-information/online-check-in/',
  JL: 'https://www.jal.co.jp/en/inter/check-in/',
  EK: 'https://www.emirates.com/english/manage-booking/online-check-in/',
  QR: 'https://www.qatarairways.com/en/check-in.html',
  EY: 'https://www.etihad.com/en/manage/check-in',
  TG: 'https://www.thaiairways.com/en/before_you_fly/check_in.page',
  MH: 'https://www.malaysiaairlines.com/my/en/manage/check-in.html',

  // Oceania
  QF: 'https://www.qantas.com/au/en/travel-info/check-in.html',
  NZ: 'https://www.airnewzealand.co.nz/online-check-in',

  // Canada
  AC: 'https://www.aircanada.com/ca/en/aco/home/book/check-in.html',
  WS: 'https://www.westjet.com/en-ca/check-in',
};

/** The check-in URL for a carrier, or null when the table does not carry it. */
export function checkinLinkFor(carrierCode: string | undefined | null): string | null {
  if (!carrierCode) return null;
  return CHECKIN_LINKS[carrierCode.trim().toUpperCase()] ?? null;
}
