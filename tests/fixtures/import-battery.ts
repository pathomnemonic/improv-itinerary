// A battery of fictional confirmations in the shapes travelers really
// receive (airline and hotel emails, PDF ticket text, plain pastes,
// calendar invites, rail, ferry and bus bookings), with varied date
// and time conventions and several languages. Every name, reference
// and number is invented for this file. Each fixture carries the
// result it should produce; tests/import-battery.test.ts runs the
// import path against all of them and tracks every miss.

export interface BatteryExpect {
  /** The kind of booking that must come out. */
  kind: 'flight' | 'hotel' | 'train' | 'event' | 'transport' | 'ics';
  /** Fields that must match exactly on the first booking of that kind. */
  fields: Record<string, string | number>;
  /** How many bookings of that kind to expect; default 1. */
  count?: number;
}

export interface BatteryFixture {
  id: string;
  format: string;
  language: string;
  text: string;
  expect: BatteryExpect[];
}

const lines = (...l: string[]): string => l.join('\n');

export const IMPORT_BATTERY: BatteryFixture[] = [
  {
    id: 'air-en-12h-long',
    format: 'airline email',
    language: 'en',
    text: lines(
      'Subject: Your flight confirmation',
      'Booking reference: TESTAA1',
      'LH400 Frankfurt (FRA) to New York (JFK)',
      'Sat, Jun 5, 2027 10:55 AM - 1:35 PM, Terminal 1',
      'Passenger: Sam Example',
    ),
    expect: [{ kind: 'flight', fields: { flightNumber: 'LH400', fromCode: 'FRA', toCode: 'JFK', dateIso: '2027-06-05', departMin: 655, reference: 'TESTAA1' } }],
  },
  {
    id: 'air-en-24h-dmy',
    format: 'airline email',
    language: 'en',
    text: lines(
      'Booking confirmation',
      'Booking reference: TESTAB2',
      'BA548 London Heathrow (LHR) to Rome Fiumicino (FCO)',
      'Departs 14/06/2027 06:45  Arrives 10:05',
    ),
    expect: [{ kind: 'flight', fields: { flightNumber: 'BA548', fromCode: 'LHR', toCode: 'FCO', dateIso: '2027-06-14', departMin: 405 } }],
  },
  {
    id: 'air-de',
    format: 'airline email',
    language: 'de',
    text: lines(
      'Ihre Buchungsbestätigung',
      'Buchungscode: TESTAC3',
      'Flug LH1234 München (MUC) nach Berlin (BER)',
      'Datum: 14.06.2027, Abflug 07:30 Uhr, Ankunft 08:40 Uhr',
    ),
    expect: [{ kind: 'flight', fields: { flightNumber: 'LH1234', fromCode: 'MUC', toCode: 'BER', dateIso: '2027-06-14', departMin: 450, reference: 'TESTAC3' } }],
  },
  {
    id: 'air-es',
    format: 'airline email',
    language: 'es',
    text: lines(
      'Confirmación de su reserva',
      'Código de reserva: TESTAD4',
      'Vuelo IB3216 Madrid (MAD) - Lisboa (LIS)',
      '15 de junio de 2027, salida 08:15, llegada 08:45',
    ),
    expect: [{ kind: 'flight', fields: { flightNumber: 'IB3216', fromCode: 'MAD', toCode: 'LIS', dateIso: '2027-06-15', departMin: 495 } }],
  },
  {
    id: 'air-fr',
    format: 'airline email',
    language: 'fr',
    text: lines(
      'Confirmation de réservation',
      'Référence de réservation : TESTAE5',
      'Vol AF1680 Paris (CDG) → Nice (NCE)',
      'le 16 juin 2027 à 09h20, arrivée à 11h00',
    ),
    expect: [{ kind: 'flight', fields: { flightNumber: 'AF1680', fromCode: 'CDG', toCode: 'NCE', dateIso: '2027-06-16', departMin: 560 } }],
  },
  {
    id: 'air-it',
    format: 'airline email',
    language: 'it',
    text: lines(
      'Conferma della prenotazione',
      'Codice prenotazione: TESTAF6',
      'Volo AZ1601 Roma (FCO) - Milano (MXP)',
      'Data: 17/06/2027  Partenza 18:10  Arrivo 19:20',
    ),
    expect: [{ kind: 'flight', fields: { flightNumber: 'AZ1601', fromCode: 'FCO', toCode: 'MXP', dateIso: '2027-06-17', departMin: 1090 } }],
  },
  {
    id: 'air-ja',
    format: 'airline email',
    language: 'ja',
    text: lines(
      '予約確認',
      '予約番号 TESTAG7',
      '便名 NH112 東京(HND) → 大阪(ITM)',
      '2027年6月5日 08:00 - 09:15',
    ),
    expect: [{ kind: 'flight', fields: { flightNumber: 'NH112', fromCode: 'HND', toCode: 'ITM', dateIso: '2027-06-05', departMin: 480 } }],
  },
  {
    id: 'air-overnight',
    format: 'airline email',
    language: 'en',
    text: lines(
      'Booking reference: TESTAH8',
      'QR921 Doha (DOH) to Bangkok (BKK)',
      'Mon, Jul 5, 2027 11:55 PM - 9:35 AM +1',
    ),
    expect: [{ kind: 'flight', fields: { flightNumber: 'QR921', fromCode: 'DOH', toCode: 'BKK', dateIso: '2027-07-05', departMin: 1435, arriveDateIso: '2027-07-06' } }],
  },
  {
    id: 'air-two-legs',
    format: 'airline email',
    language: 'en',
    text: lines(
      'Booking reference: TESTAJ9',
      'KL1002 Lisbon (LIS) to Amsterdam (AMS)',
      'Fri, Jul 9, 2027 6:20 AM - 10:05 AM',
      'KL871 Amsterdam (AMS) to Seoul (ICN)',
      'Fri, Jul 9, 2027 12:30 PM - 6:50 AM +1',
    ),
    expect: [{ kind: 'flight', count: 2, fields: { flightNumber: 'KL1002', fromCode: 'LIS', toCode: 'AMS' } }],
  },
  {
    id: 'air-pdf-columns',
    format: 'PDF ticket text',
    language: 'en',
    text: lines(
      'E-TICKET RECEIPT',
      'Booking reference TESTAK1',
      'Flight BA 548',
      'From LHR London Heathrow   To FCO Rome Fiumicino',
      'Date 14JUN27   Dep 0645   Arr 1005',
    ),
    expect: [{ kind: 'flight', fields: { flightNumber: 'BA548', fromCode: 'LHR', toCode: 'FCO', dateIso: '2027-06-14', departMin: 405 } }],
  },
  {
    id: 'hotel-en-labels',
    format: 'hotel email',
    language: 'en',
    text: lines(
      'Reservation confirmation',
      'Hotel Aurora Lisbon',
      'Confirmation number: 556677889',
      'Check-in: Mon, Jun 14, 2027',
      'Check-out: Thu, Jun 17, 2027',
      '3 nights',
      'Deluxe Double Room',
    ),
    expect: [{ kind: 'hotel', fields: { propertyName: 'Hotel Aurora Lisbon', checkInDate: '2027-06-14', checkOutDate: '2027-06-17', nights: 3 } }],
  },
  {
    id: 'hotel-iso',
    format: 'hotel email',
    language: 'en',
    text: lines(
      'Your stay at Casa Verde Porto',
      'Reservation 4455667',
      'Check-in 2027-06-20 from 15:00',
      'Check-out 2027-06-23 until 11:00',
    ),
    expect: [{ kind: 'hotel', fields: { checkInDate: '2027-06-20', checkOutDate: '2027-06-23', nights: 3 } }],
  },
  {
    id: 'hotel-it',
    format: 'hotel email',
    language: 'it',
    text: lines(
      'Conferma di prenotazione',
      'Hotel Roma Centro',
      'Numero di prenotazione: 123456789',
      'Check-in: 20/06/2027',
      'Check-out: 23/06/2027',
      '3 notti',
    ),
    expect: [{ kind: 'hotel', fields: { checkInDate: '2027-06-20', checkOutDate: '2027-06-23', nights: 3 } }],
  },
  {
    id: 'hotel-de',
    format: 'hotel email',
    language: 'de',
    text: lines(
      'Buchungsbestätigung',
      'Hotel Berliner Hof',
      'Buchungsnummer: 998877',
      'Anreise: 14.06.2027',
      'Abreise: 16.06.2027',
      '2 Nächte',
    ),
    expect: [{ kind: 'hotel', fields: { checkInDate: '2027-06-14', checkOutDate: '2027-06-16', nights: 2 } }],
  },
  {
    id: 'hotel-pt',
    format: 'hotel email',
    language: 'pt',
    text: lines(
      'Confirmação de reserva',
      'Pousada do Rio Porto',
      'Reserva: 9999111',
      'Check-in: 12/06/2027',
      'Check-out: 15/06/2027',
      '3 noites',
    ),
    expect: [{ kind: 'hotel', fields: { checkInDate: '2027-06-12', checkOutDate: '2027-06-15', nights: 3 } }],
  },
  {
    id: 'hotel-range-no-year-labels',
    format: 'hotel email',
    language: 'en',
    text: lines(
      'Seaview Guesthouse Split',
      'Jun 12 to Jun 15, 2027',
      '3 nights',
      'Booking reference: 7788-990011',
    ),
    expect: [{ kind: 'hotel', fields: { checkInDate: '2027-06-12', checkOutDate: '2027-06-15', nights: 3 } }],
  },
  {
    id: 'rail-en',
    format: 'rail booking',
    language: 'en',
    text: lines(
      'Your Eurostar booking',
      'Booking reference: TESTRA1',
      'London St Pancras to Paris Gare du Nord',
      'Sat 12 Jun 2027  07:01 - 10:17',
      'Coach 7 Seat 41',
    ),
    expect: [{ kind: 'train', fields: { dateIso: '2027-06-12' } }],
  },
  {
    id: 'rail-de',
    format: 'rail booking',
    language: 'de',
    text: lines(
      'Ihre Fahrkarte',
      'Auftragsnummer: TESTRB2',
      'ICE 1234 Berlin Hbf → München Hbf',
      '14.06.2027  08:00 - 12:30',
      'Wagen 5 Platz 62',
    ),
    expect: [{ kind: 'train', fields: { dateIso: '2027-06-14' } }],
  },
  {
    id: 'rail-nl',
    format: 'rail booking',
    language: 'nl',
    text: lines(
      'Je ticket',
      'Reserveringsnummer: TESTRC3',
      'Amsterdam Centraal naar Rotterdam Centraal',
      '14 juni 2027, vertrek 08:12, aankomst 08:55',
    ),
    expect: [{ kind: 'train', fields: { dateIso: '2027-06-14' } }],
  },
  {
    id: 'ferry-en',
    format: 'ferry booking',
    language: 'en',
    text: lines(
      'Blue Star Ferries booking',
      'Booking reference: TESTFE1',
      'Ferry Piraeus to Naxos',
      'Fri 18 Jun 2027  07:25 - 12:45',
    ),
    expect: [{ kind: 'transport', fields: { dateIso: '2027-06-18' } }],
  },
  {
    id: 'bus-en',
    format: 'bus booking',
    language: 'en',
    text: lines(
      'FlixBus e-ticket',
      'Booking reference: TESTBU1',
      'Berlin ZOB to Prague ÚAN',
      'Mon 21 Jun 2027  09:00 - 13:20',
    ),
    expect: [{ kind: 'transport', fields: { dateIso: '2027-06-21' } }],
  },
  {
    id: 'event-ticket',
    format: 'event ticket',
    language: 'en',
    text: lines(
      'Your tickets',
      'Order number: TESTEV1',
      'Summer Concert at Royal Albert Hall',
      'Fri 2 Jul 2027, doors 6:30 PM, show 7:30 PM',
      'Stalls Row F Seat 12',
    ),
    expect: [{ kind: 'event', fields: { dateIso: '2027-07-02' } }],
  },
  {
    id: 'ics-single',
    format: 'calendar invite',
    language: 'en',
    text: lines(
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:battery-1@example.test',
      'DTSTART:20270522T193000',
      'DTEND:20270522T213000',
      'SUMMARY:Dinner at Trattoria Verde',
      'LOCATION:Via Roma 10\\, Florence',
      'END:VEVENT',
      'END:VCALENDAR',
    ),
    expect: [{ kind: 'ics', fields: { summary: 'Dinner at Trattoria Verde' } }],
  },
  {
    id: 'ics-all-day-two',
    format: 'calendar invite',
    language: 'en',
    text: lines(
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:battery-2@example.test',
      'DTSTART;VALUE=DATE:20270601',
      'DTEND;VALUE=DATE:20270604',
      'SUMMARY:Hiking weekend',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:battery-3@example.test',
      'DTSTART;TZID=Europe/Lisbon:20270605T100000',
      'DTEND;TZID=Europe/Lisbon:20270605T113000',
      'SUMMARY:Pastry class',
      'END:VEVENT',
      'END:VCALENDAR',
    ),
    expect: [{ kind: 'ics', count: 2, fields: { summary: 'Hiking weekend' } }],
  },
  {
    id: 'eml-qp-flight',
    format: 'saved email',
    language: 'en',
    text: lines(
      'From: Sample Airlines <noreply@air.test>',
      'Subject: Your booking TESTEM1',
      'Date: Mon, 3 May 2027 10:00:00 +0000',
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=utf-8',
      'Content-Transfer-Encoding: quoted-printable',
      '',
      'Booking reference: TESTEM1',
      'LH400 Frankfurt (FRA) to New York (JFK)',
      'Sat, Jun 5, 2027 10:55 AM - 1:35 PM',
    ),
    expect: [{ kind: 'flight', fields: { flightNumber: 'LH400', dateIso: '2027-06-05' } }],
  },
  {
    id: 'combined-flight-hotel',
    format: 'pasted plain text',
    language: 'en',
    text: lines(
      'Trip confirmation TESTCB1',
      'LH400 Frankfurt (FRA) to New York (JFK)',
      'Sat, Jun 5, 2027 10:55 AM - 1:35 PM',
      'Hotel Hudson View',
      'Check-in: Sat, Jun 5, 2027',
      'Check-out: Tue, Jun 8, 2027',
      '3 nights',
    ),
    expect: [
      { kind: 'flight', fields: { flightNumber: 'LH400' } },
      { kind: 'hotel', fields: { checkInDate: '2027-06-05', checkOutDate: '2027-06-08' } },
    ],
  },
  {
    id: 'forwarded-headers',
    format: 'pasted plain text',
    language: 'en',
    text: lines(
      '---------- Forwarded message ---------',
      'From: bookings@air.test',
      'Date: Tue, 4 May 2027 at 09:12',
      'Subject: Fwd: Your flight confirmation',
      '',
      'Booking reference: TESTFW1',
      'LH400 Frankfurt (FRA) to New York (JFK)',
      'Sat, Jun 5, 2027 10:55 AM - 1:35 PM',
    ),
    expect: [{ kind: 'flight', fields: { flightNumber: 'LH400', dateIso: '2027-06-05', reference: 'TESTFW1' } }],
  },
];
