import { describe, expect, it } from 'vitest';
import {
  documentToText,
  looksLikeItineraryDocument,
  parseItineraryDocument,
} from '../src/parse/doc-import';
import { applyDocumentImport } from '../src/parse/apply-doc';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';

// A fully fictional itinerary document: invented travelers, an
// invented Portugal loop, invented references. It is shaped the way
// a real planning doc is shaped: a title block with the date range,
// day headings with places, timed and untimed entries, prose, and
// the bookings written into the days they belong to.
const PORTUGAL_DOC = [
  'Portugal Loop',
  'Sat, Jun 5, 2027 to Mon, Jun 14, 2027',
  'A slow loop by train and one short flight, planned with Ines.',
  '',
  'Sat, Jun 5 — Lisbon',
  'Casa das Janelas Verdes',
  'Check-in: Sat, Jun 5, 2027',
  'Check-out: Tue, Jun 8, 2027',
  '3 nights',
  'Booking reference: PTL8842',
  '- 15:00 Drop bags and freshen up',
  '- Evening stroll through Alfama with no plan beyond finding dinner',
  '',
  'Sun, Jun 6 — Lisbon',
  '- 09:30 Tram 28 up to Graca',
  '- 11:00 - 12:30 Belem: tower, monastery cloister, custard tarts',
  'The miradouro at Portas do Sol is best near sunset, and the little ginjinha bar by Rossio only takes cash, so keep coins aside for it.',
  '',
  'Mon, Jun 7 — Lisbon',
  'Free morning. Maybe the tile museum if energy allows.',
  '',
  'Tue, Jun 8 — Sintra',
  '- 08:40 Walk to Rossio station for the Sintra train',
  'Pena Palace first, then the old town. Bus 434 loops the hill sights and a day ticket is worth it if the queue for singles is long, which it usually is by mid morning in June.',
  '',
  'Wed, Jun 9 — Porto',
  'TP841 Lisbon (LIS) to Porto (OPO)',
  'Wed, Jun 9, 2027 10:05 AM - 11:05 AM',
  'Booking reference: QL7ZK2',
  '- 14:00 Port tasting across the river in Gaia',
  '',
  'Thu, Jun 10 — Porto',
  '- 10:00 Livraria Lello early entry',
  '- Douro boat under the six bridges',
  '',
  'Mon, Jun 14 — Lisbon',
  'Fly home in the evening. Nothing planned but the airport run.',
].join('\n');

describe('parseItineraryDocument: the Portugal loop', () => {
  const parsed = parseItineraryDocument(PORTUGAL_DOC);

  it('takes the title and the trip dates from the document, never asking', () => {
    expect(parsed.title).toBe('Portugal Loop');
    expect(parsed.startDate).toBe('2027-06-05');
    expect(parsed.endDate).toBe('2027-06-14');
    // The range is the document's stated one (weekday names and all),
    // not the day heading fallback: no fallback note is recorded.
    expect(parsed.notes).toEqual([]);
  });

  it('splits the document into its days with their places', () => {
    expect(parsed.days.map((d) => d.date)).toEqual([
      '2027-06-05',
      '2027-06-06',
      '2027-06-07',
      '2027-06-08',
      '2027-06-09',
      '2027-06-10',
      '2027-06-14',
    ]);
    expect(parsed.days.map((d) => d.city)).toEqual([
      'Lisbon',
      'Lisbon',
      'Lisbon',
      'Sintra',
      'Porto',
      'Porto',
      'Lisbon',
    ]);
    expect(parsed.destinations).toEqual(['Lisbon', 'Sintra', 'Porto']);
  });

  it('reads timed entries with their times and ranges', () => {
    const day = parsed.days[1];
    expect(day.date).toBe('2027-06-06');
    expect(day.items).toEqual([
      { title: 'Tram 28 up to Graca', startMin: 570, endMin: null },
      { title: 'Belem: tower, monastery cloister, custard tarts', startMin: 660, endMin: 750 },
    ]);
  });

  it('reads untimed entries as untimed items on their day', () => {
    const first = parsed.days[0];
    expect(first.items).toContainEqual({
      title: 'Evening stroll through Alfama with no plan beyond finding dinner',
      startMin: null,
      endMin: null,
    });
    expect(first.items).toContainEqual({
      title: 'Drop bags and freshen up',
      startMin: 900,
      endMin: null,
    });
    const sintra = parsed.days[3];
    expect(sintra.items).toEqual([
      { title: 'Walk to Rossio station for the Sintra train', startMin: 520, endMin: null },
    ]);
  });

  it('extracts the stay with its reference from the day it is written into', () => {
    const stays = parsed.bookings.filter((b) => b.kind === 'hotel');
    expect(stays).toHaveLength(1);
    const stay = stays[0];
    if (stay.kind !== 'hotel') throw new Error('expected a stay');
    expect(stay.propertyName).toBe('Casa das Janelas Verdes');
    expect(stay.checkInDate).toBe('2027-06-05');
    expect(stay.checkOutDate).toBe('2027-06-08');
    expect(stay.reference).toBe('PTL8842');
    // The stay's own lines are not read again as plain entries.
    const first = parsed.days[0];
    expect(first.items.map((i) => i.title)).not.toContain('3 nights');
    expect(first.items.map((i) => i.title)).not.toContain('Casa das Janelas Verdes');
  });

  it('extracts the flight with its reference', () => {
    const flights = parsed.bookings.filter((b) => b.kind === 'flight');
    expect(flights).toHaveLength(1);
    const flight = flights[0];
    if (flight.kind !== 'flight') throw new Error('expected a flight');
    expect(flight.flightNumber).toBe('TP841');
    expect(flight.fromCode).toBe('LIS');
    expect(flight.toCode).toBe('OPO');
    expect(flight.dateIso).toBe('2027-06-09');
    expect(flight.reference).toBe('QL7ZK2');
    // The flight day keeps only its plain entry.
    const porto = parsed.days[4];
    expect(porto.items).toEqual([
      { title: 'Port tasting across the river in Gaia', startMin: 840, endMin: null },
    ]);
  });

  it('carries prose as a note on the day it sits under, never dropping it', () => {
    const lisbon = parsed.days[1];
    expect(lisbon.notes.join('\n')).toContain('ginjinha');
    const sintra = parsed.days[3];
    expect(sintra.notes.join('\n')).toContain('Bus 434');
  });

  it('lists what it could not place, from the preamble', () => {
    expect(parsed.unparsed).toEqual([
      'A slow loop by train and one short flight, planned with Ines.',
    ]);
  });

  it('recognizes the document as an itinerary document', () => {
    expect(looksLikeItineraryDocument(PORTUGAL_DOC)).toBe(true);
  });
});

describe('parseItineraryDocument: date shapes', () => {
  it('inherits the year across a December to January range', () => {
    const doc = [
      'Winter in Japan',
      'Dec 27 to Jan 5, 2027',
      '',
      'Sun, Dec 27 — Tokyo',
      '- Land and find the hotel',
      '',
      'Mon, Dec 28 — Tokyo',
      '- TeamLab in the morning',
      '',
      'Tue, Jan 5 — Tokyo',
      '- Fly home',
    ].join('\n');
    const parsed = parseItineraryDocument(doc);
    expect(parsed.startDate).toBe('2026-12-27');
    expect(parsed.endDate).toBe('2027-01-05');
    expect(parsed.days.map((d) => d.date)).toEqual([
      '2026-12-27',
      '2026-12-28',
      '2027-01-05',
    ]);
  });

  it('falls back to the first and last day headings when no range is stated', () => {
    const doc = [
      'Highland Weekend',
      '',
      'Fri, Oct 1, 2027 — Inverness',
      '- Arrive by train',
      '',
      'Sun, Oct 3, 2027 — Inverness',
      '- Loch boat if the weather holds',
    ].join('\n');
    const parsed = parseItineraryDocument(doc);
    expect(parsed.startDate).toBe('2027-10-01');
    expect(parsed.endDate).toBe('2027-10-03');
    expect(parsed.notes.join('\n')).toContain('does not state a trip date range');
  });

  it('returns no dates for a document that states none, and imports nothing', async () => {
    const parsed = parseItineraryDocument('Some notes about a trip we might take one day.');
    expect(parsed.startDate).toBeNull();
    expect(parsed.endDate).toBeNull();
    const repo = new Repo(new MemoryStore());
    await expect(applyDocumentImport(repo, parsed, 'local')).rejects.toThrow(/no trip dates/i);
    expect(await repo.listTrips()).toHaveLength(0);
  });

  it('does not mistake a single confirmation for an itinerary document', () => {
    const confirmation = [
      'ZZ Airways booking confirmation',
      'Booking reference: TESTF9',
      'ZZ200 Porto (OPO) to Lisbon (LIS)',
      'Sat, May 15, 2027 8:00 AM - 9:40 AM',
    ].join('\n');
    expect(looksLikeItineraryDocument(confirmation)).toBe(false);
  });
});

describe('documentToText', () => {
  it('reduces an HTML export to the same lines the parser reads', () => {
    const html =
      '<html><body><h1>Portugal Loop</h1>' +
      '<p>Sat, Jun 5, 2027 to Mon, Jun 14, 2027</p>' +
      '<p>Sat, Jun 5 — Lisbon</p>' +
      '<ul><li>15:00 Drop bags</li></ul>' +
      '<p>Sun, Jun 6 — Lisbon</p>' +
      '<p>- 09:30 Tram 28 up to Graca</p>' +
      '</body></html>';
    const parsed = parseItineraryDocument(html);
    expect(parsed.title).toBe('Portugal Loop');
    expect(parsed.startDate).toBe('2027-06-05');
    expect(parsed.days.map((d) => d.date)).toEqual(['2027-06-05', '2027-06-06']);
    expect(parsed.days[0].items).toEqual([{ title: 'Drop bags', startMin: 900, endMin: null }]);
    expect(documentToText('plain text, no tags')).toBe('plain text, no tags');
  });
});

describe('applyDocumentImport', () => {
  it('builds the whole trip in one pass: days, entries, bookings, carried notes', async () => {
    const repo = new Repo(new MemoryStore());
    const parsed = parseItineraryDocument(PORTUGAL_DOC);
    const result = await applyDocumentImport(repo, parsed, 'local');

    const trips = await repo.listTrips();
    expect(trips).toHaveLength(1);
    expect(trips[0].title).toBe('Portugal Loop');
    expect(trips[0].startDate).toBe('2027-06-05');
    expect(trips[0].endDate).toBe('2027-06-14');
    expect(trips[0].destinations).toEqual(['Lisbon', 'Sintra', 'Porto']);
    expect(result.trip.id).toBe(trips[0].id);

    // Every date in the range has a day, including the quiet ones
    // the document gives no section.
    const days = await repo.listDays(trips[0].id);
    expect(days.map((d) => d.date).sort()).toEqual([
      '2027-06-05',
      '2027-06-06',
      '2027-06-07',
      '2027-06-08',
      '2027-06-09',
      '2027-06-10',
      '2027-06-11',
      '2027-06-12',
      '2027-06-13',
      '2027-06-14',
    ]);

    const byDate = new Map(days.map((d) => [d.date, d]));
    // The heading's place labels the day; the unparsed preamble rides
    // on the first day's note.
    expect(byDate.get('2027-06-05')?.title).toBe('Lisbon');
    expect(byDate.get('2027-06-05')?.note).toContain('planned with Ines');
    // Prose sits on its own day's note.
    expect(byDate.get('2027-06-08')?.note).toContain('Bus 434');

    const items = await repo.listTripItems(trips[0].id);
    const anchors = items.filter((i) => i.kind === 'anchor');
    expect(anchors.length).toBe(result.itemCount);
    expect(result.itemCount).toBe(10);
    const tram = anchors.find((i) => i.title.includes('Tram 28'));
    expect(tram?.startMin).toBe(570);
    expect(tram?.dayId).toBe(byDate.get('2027-06-06')?.id);

    const bookings = items.filter((i) => i.kind === 'booking');
    const flight = bookings.find((i) => i.booking?.flightNumber === 'TP841');
    expect(flight?.booking?.reference).toBe('QL7ZK2');
    expect(flight?.dayId).toBe(byDate.get('2027-06-09')?.id);
    const stay = bookings.find((i) => i.booking?.subtype === 'hotel');
    expect(stay?.title).toBe('Casa das Janelas Verdes');
    expect(stay?.booking?.reference).toBe('PTL8842');
  });
});

describe('applyDocumentImport guards', () => {
  const base = () => parseItineraryDocument(PORTUGAL_DOC);

  it('refuses a reversed range and saves no trip', async () => {
    const repo = new Repo(new MemoryStore());
    const parsed = { ...base(), startDate: '2027-06-14', endDate: '2027-06-05' };
    await expect(applyDocumentImport(repo, parsed, 'local')).rejects.toThrow(/before its start/i);
    expect(await repo.listTrips()).toHaveLength(0);
  });

  it('refuses a parse with no days and no bookings', async () => {
    const repo = new Repo(new MemoryStore());
    const parsed = { ...base(), days: [], bookings: [] };
    await expect(applyDocumentImport(repo, parsed, 'local')).rejects.toThrow(/nothing/i);
    expect(await repo.listTrips()).toHaveLength(0);
  });

  it('prebuilds exactly 366 days for a very long range', async () => {
    const repo = new Repo(new MemoryStore());
    const parsed = { ...base(), startDate: '2027-01-01', endDate: '2031-01-01', days: [], unparsed: [], bookings: base().bookings.slice(0, 1) };
    const { trip } = await applyDocumentImport(repo, parsed, 'local');
    const days = await repo.listDays(trip.id);
    expect(days.length).toBeLessThanOrEqual(367); // a booking past the cap may add its own day
    expect(days.filter((d) => d.date >= '2027-01-01' && d.date <= '2028-01-01').length).toBe(366);
  });

  it('puts the preamble on the earliest day even when days arrive out of order', async () => {
    const repo = new Repo(new MemoryStore());
    const p = base();
    const parsed = { ...p, days: [...p.days].reverse(), unparsed: ['Pack light'] };
    const { trip } = await applyDocumentImport(repo, parsed, 'local');
    const days = (await repo.listDays(trip.id)).sort((a, b) => a.date.localeCompare(b.date));
    const first = days.find((d) => d.note.includes('Pack light'));
    expect(first?.date).toBe(p.days.map((d) => d.date).sort()[0]);
  });

  it('removes the half built trip when the import fails midway', async () => {
    const repo = new Repo(new MemoryStore());
    const parsed = base();
    const orig = repo.saveItem.bind(repo);
    let calls = 0;
    repo.saveItem = async (item) => {
      if (++calls === 2) throw new Error('disk full');
      return orig(item);
    };
    await expect(applyDocumentImport(repo, parsed, 'local')).rejects.toThrow(/disk full/);
    expect(await repo.listTrips()).toHaveLength(0);
  });
});

describe('doc import parser fixes', () => {
  it('reads an hour-only AM/PM range end', () => {
    const doc = 'Trip\nJun 5, 2027 to Jun 6, 2027\n\nJun 5 Lisbon\n7 PM - 9 PM Dinner at the tasca\n';
    const parsed = parseItineraryDocument(doc);
    const item = parsed.days[0]?.items.find((i) => i.title.startsWith('Dinner'));
    expect(item?.startMin).toBe(19 * 60);
    expect(item?.endMin).toBe(21 * 60);
  });

  it('keeps same-title same-start entries with different ends apart', () => {
    const doc = 'Trip\nJun 5, 2027 to Jun 6, 2027\n\nJun 5 Lisbon\n10:00 - 11:00 Walk\n10:00 - 12:00 Walk\n';
    const parsed = parseItineraryDocument(doc);
    expect(parsed.days[0].items.filter((i) => i.title === 'Walk')).toHaveLength(2);
  });

  it('decodes hex entities', () => {
    expect(documentToText('<p>Caf&#xE9; stop</p>')).toContain('Café stop');
  });

  it('reads a yearless heading against the nearest year of the range', () => {
    const doc = 'Trip\nDec 28, 2027 to Jan 3, 2028\n\nDec 29 Oslo\n10:00 Walk\n\nJan 1 Oslo\n10:00 Swim\n';
    const parsed = parseItineraryDocument(doc);
    expect(parsed.days.map((d) => d.date)).toEqual(['2027-12-29', '2028-01-01']);
  });
});
