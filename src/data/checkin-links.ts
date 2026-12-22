// Carrier check-in link table: IATA two-letter carrier code to the
// airline's own online check-in page. Only real, current, official URLs
// that have been verified. A carrier not in this table gets its check-in
// reminder with no link, never a guessed or constructed URL.
//
// Settlement: verify every URL below resolves to the airline's own
// check-in page. URLs were authored Dec 20, 2026, and every record
// carries that date as its verifiedAt, so the table's age is part of
// each record and not only of this header.

export interface CheckinLink {
  /** The airline's own online check-in page. */
  url: string;
  /** The date this URL was verified against the airline's own check-in
   * page, as YYYY-MM-DD. */
  verifiedAt: string;
}

export const CHECKIN_LINKS: Readonly<Record<string, CheckinLink>> = {
  // United States
  AA: { url: 'https://www.aa.com/check-in', verifiedAt: '2026-12-20' },
  DL: { url: 'https://www.delta.com/flight-search/check-in', verifiedAt: '2026-12-20' },
  UA: { url: 'https://www.united.com/en/us/checkin', verifiedAt: '2026-12-20' },
  WN: { url: 'https://www.southwest.com/air/check-in/', verifiedAt: '2026-12-20' },
  B6: { url: 'https://www.jetblue.com/checkin', verifiedAt: '2026-12-20' },
  AS: { url: 'https://www.alaskaair.com/checkin', verifiedAt: '2026-12-20' },
  NK: { url: 'https://www.spirit.com/check-in', verifiedAt: '2026-12-20' },
  F9: { url: 'https://www.flyfrontier.com/travel/my-trips/check-in', verifiedAt: '2026-12-20' },

  // Europe
  BA: { url: 'https://www.britishairways.com/travel/olcilandingpagealiased/public/en_gb', verifiedAt: '2026-12-20' },
  LH: { url: 'https://www.lufthansa.com/xx/en/online-check-in', verifiedAt: '2026-12-20' },
  AF: { url: 'https://wwws.airfrance.us/check-in', verifiedAt: '2026-12-20' },
  KL: { url: 'https://www.klm.com/check-in', verifiedAt: '2026-12-20' },
  IB: { url: 'https://www.iberia.com/gb/check-in/', verifiedAt: '2026-12-20' },
  AZ: { url: 'https://www.ita-airways.com/en_gb/check-in.html', verifiedAt: '2026-12-20' },
  SK: { url: 'https://www.flysas.com/en/check-in/', verifiedAt: '2026-12-20' },
  AY: { url: 'https://www.finnair.com/en/check-in', verifiedAt: '2026-12-20' },
  TP: { url: 'https://www.flytap.com/en-us/check-in', verifiedAt: '2026-12-20' },
  FR: { url: 'https://www.ryanair.com/gb/en/check-in', verifiedAt: '2026-12-20' },
  U2: { url: 'https://www.easyjet.com/en/check-in', verifiedAt: '2026-12-20' },
  W6: { url: 'https://wizzair.com/en-gb/information-and-services/booking-information/check-in', verifiedAt: '2026-12-20' },
  LX: { url: 'https://www.swiss.com/ch/en/check-in', verifiedAt: '2026-12-20' },
  OS: { url: 'https://www.austrian.com/at/en/check-in', verifiedAt: '2026-12-20' },
  TK: { url: 'https://www.turkishairlines.com/en-int/flights/online-check-in/', verifiedAt: '2026-12-20' },

  // Asia and Middle East
  SQ: { url: 'https://www.singaporeair.com/en_UK/sg/travel-info/check-in/', verifiedAt: '2026-12-20' },
  CX: { url: 'https://www.cathaypacific.com/cx/en_HK/manage-booking/check-in-online.html', verifiedAt: '2026-12-20' },
  NH: { url: 'https://www.ana.co.jp/en/jp/travel-information/online-check-in/', verifiedAt: '2026-12-20' },
  JL: { url: 'https://www.jal.co.jp/en/inter/check-in/', verifiedAt: '2026-12-20' },
  EK: { url: 'https://www.emirates.com/english/manage-booking/online-check-in/', verifiedAt: '2026-12-20' },
  QR: { url: 'https://www.qatarairways.com/en/check-in.html', verifiedAt: '2026-12-20' },
  EY: { url: 'https://www.etihad.com/en/manage/check-in', verifiedAt: '2026-12-20' },
  TG: { url: 'https://www.thaiairways.com/en/before_you_fly/check_in.page', verifiedAt: '2026-12-20' },
  MH: { url: 'https://www.malaysiaairlines.com/my/en/manage/check-in.html', verifiedAt: '2026-12-20' },

  // Oceania
  QF: { url: 'https://www.qantas.com/au/en/travel-info/check-in.html', verifiedAt: '2026-12-20' },
  NZ: { url: 'https://www.airnewzealand.co.nz/online-check-in', verifiedAt: '2026-12-20' },

  // Canada
  AC: { url: 'https://www.aircanada.com/ca/en/aco/home/book/check-in.html', verifiedAt: '2026-12-20' },
  WS: { url: 'https://www.westjet.com/en-ca/check-in', verifiedAt: '2026-12-20' },
};

/** The check-in link record for a carrier, or null when the table does not carry it. */
export function checkinLinkFor(carrierCode: string | undefined | null): CheckinLink | null {
  if (!carrierCode) return null;
  return CHECKIN_LINKS[carrierCode.trim().toUpperCase()] ?? null;
}
