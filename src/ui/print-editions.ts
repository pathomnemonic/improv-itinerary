// Print and save: one branded paper sheet, four editions.
//
//   lost       Lost phone or lost documents: what is where, who to call.
//   essentials Lost sheet plus every booking reference.
//   complete   Everything, the day by day itinerary and safety notes too.
//   custom     The traveler ticks the sections.
//
// Pure HTML builders, no DOM. The page prints via window.print() (the
// system dialog also offers Save as PDF); there is no clipboard path.

import type { EmergencyNumber } from '../data/essentials-content';

export type PrintEditionId = 'lost' | 'essentials' | 'complete' | 'custom';
export type PrintSectionId = 'lost' | 'bookings' | 'itinerary' | 'safety';

export const PRINT_EDITIONS: readonly { id: PrintEditionId; label: string; hint: string }[] = [
  { id: 'lost', label: 'Lost phone or documents', hint: 'One page: what to do, your document list, emergency and embassy numbers.' },
  { id: 'essentials', label: 'Essentials', hint: 'The lost-phone page plus every booking and reference.' },
  { id: 'complete', label: 'Complete', hint: 'Everything: itinerary day by day, bookings, safety notes.' },
  { id: 'custom', label: 'Pick what to include', hint: 'Tick the sections you want.' },
];

export const PRINT_SECTIONS: readonly { id: PrintSectionId; label: string }[] = [
  { id: 'lost', label: 'Lost phone or documents page' },
  { id: 'bookings', label: 'Bookings and references' },
  { id: 'itinerary', label: 'Day by day itinerary' },
  { id: 'safety', label: 'Safety and health notes' },
];

export function sectionsForEdition(
  id: PrintEditionId,
  custom: Partial<Record<PrintSectionId, boolean>> = {},
): PrintSectionId[] {
  if (id === 'lost') return ['lost'];
  if (id === 'essentials') return ['lost', 'bookings'];
  if (id === 'complete') return ['lost', 'bookings', 'itinerary', 'safety'];
  return PRINT_SECTIONS.map((s) => s.id).filter((s) => custom[s]);
}

export interface PrintCountry {
  country: string;
  emergency: readonly EmergencyNumber[];
  safetyNotes: readonly string[];
  healthNotes: readonly string[];
  embassies: readonly { name: string; city: string; phone?: string }[];
}

export interface PrintBookingLine {
  title: string;
  when: string;
  provider: string;
  reference: string;
  ticketNumber: string;
}

export interface PrintSheetInput {
  tripTitle: string;
  dates: string;
  /** Days on the trip, for the cover stat. 0 hides it. */
  dayCount?: number;
  sections: readonly PrintSectionId[];
  documents: readonly string[];
  contacts: readonly string[];
  countries: readonly PrintCountry[];
  bookings: readonly PrintBookingLine[];
  /** Already escaped HTML of the day by day itinerary. */
  itineraryHtml: string;
}

const esc = (v: string): string =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const PHONE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25c1.1.37 2.3.57 3.6.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z" fill="currentColor"/></svg>';

function sectionHead(n: string, kicker: string, title: string): string {
  return '<div class="ps-head"><span class="ps-head__n">' + n + '</span><div><span class="ps-head__k">' + esc(kicker) + '</span><h3>' + esc(title) + '</h3></div></div>';
}

function lostHtml(i: PrintSheetInput): string {
  const sos = i.countries
    .map(
      (c) =>
        '<div class="ps-sos"><h4>' + esc(c.country) + '</h4><div class="ps-sos__tiles">' +
        c.emergency
          .map((e) => '<div class="ps-tile"><span class="ps-tile__label">' + esc(e.label) + '</span><span class="ps-tile__num">' + esc(e.number) + '</span></div>')
          .join('') +
        '</div>' +
        (c.embassies.length
          ? '<ul class="ps-embassy">' +
            c.embassies.map((m) => '<li><b>' + esc(m.name) + '</b><span>' + esc(m.city) + '</span>' + (m.phone ? '<span class="ps-embassy__tel">' + PHONE + esc(m.phone) + '</span>' : '') + '</li>').join('') +
            '</ul>'
          : '') +
        '</div>',
    )
    .join('');
  const docs = i.documents.length
    ? '<ul class="ps-checks">' + i.documents.map((d) => '<li><i></i>' + esc(d) + '</li>').join('') + '</ul>'
    : '<p class="ps-empty">No documents are saved in the app yet. Add passports, visas and insurance to the Wallet before you go.</p>';
  const contacts = i.contacts.length
    ? '<ul class="ps-people">' + i.contacts.map((c) => '<li>' + esc(c) + '</li>').join('') + '</ul>'
    : '<p class="ps-empty">No emergency contacts saved. Add them in the Trip tab.</p>';
  return (
    '<section class="ps-sec ps-sec--lost">' +
    sectionHead('!', 'Keep this page', 'If your phone or documents are lost') +
    '<ol class="ps-steps">' +
    '<li><b>Stay calm and get somewhere safe.</b></li>' +
    '<li><b>Lost phone.</b> From a friend’s phone or a computer, lock it and sign out of your accounts, then call your carrier.</li>' +
    '<li><b>Lost passport.</b> Report it to local police, get a written report, then call your embassy.</li>' +
    '<li><b>Lost cards.</b> Call the number on the back, or your bank, to freeze them.</li>' +
    '<li><b>Tell someone.</b> Message one person below where you are.</li></ol>' +
    '<div class="ps-cols"><div><h4 class="ps-h4">Documents saved in the app</h4>' + docs + '</div><div><h4 class="ps-h4">People to tell</h4>' + contacts + '</div></div>' +
    '<h4 class="ps-h4">Emergency and embassy numbers</h4>' + (sos || '<p class="ps-empty">No country numbers for this trip yet.</p>') +
    '</section>'
  );
}

function bookingsHtml(i: PrintSheetInput): string {
  const body = i.bookings.length
    ? '<ul class="ps-tickets">' +
      i.bookings
        .map(
          (b) =>
            '<li class="ps-ticket"><div class="ps-ticket__when">' + esc(b.when || '—') + '</div><div class="ps-ticket__main"><b>' + esc(b.title) + '</b>' +
            (b.provider ? '<span>' + esc(b.provider) + '</span>' : '') + '</div><div class="ps-ticket__ref">' +
            (b.reference ? '<small>Reference</small><code>' + esc(b.reference) + '</code>' : '') +
            (b.ticketNumber ? '<small>Ticket</small><code>' + esc(b.ticketNumber) + '</code>' : '') + '</div></li>',
        )
        .join('') +
      '</ul>'
    : '<p class="ps-empty">No bookings yet.</p>';
  return '<section class="ps-sec">' + sectionHead('2', 'Everything booked', 'Bookings and references') + body + '</section>';
}

function safetyHtml(i: PrintSheetInput): string {
  if (!i.countries.length) return '';
  return (
    '<section class="ps-sec">' + sectionHead('4', 'Know before you go', 'Safety and health') +
    i.countries
      .map(
        (c) =>
          '<h4 class="ps-h4">' + esc(c.country) + '</h4><div class="ps-cols"><ul class="ps-notes">' +
          c.safetyNotes.map((n) => '<li>' + esc(n) + '</li>').join('') +
          '</ul><ul class="ps-notes ps-notes--health">' + c.healthNotes.map((n) => '<li>' + esc(n) + '</li>').join('') + '</ul></div>',
      )
      .join('') +
    '</section>'
  );
}

/** The printable sheet: a cover, then the chosen sections. */
export function printSheetHtml(i: PrintSheetInput): string {
  if (!i.sections.length) return '<p class="muted">Tick at least one section to print.</p>';
  const stats: string[] = [];
  if (i.dayCount) stats.push('<div><b>' + i.dayCount + '</b><span>' + (i.dayCount === 1 ? 'day' : 'days') + '</span></div>');
  if (i.countries.length) stats.push('<div><b>' + i.countries.length + '</b><span>' + (i.countries.length === 1 ? 'country' : 'countries') + '</span></div>');
  if (i.bookings.length) stats.push('<div><b>' + i.bookings.length + '</b><span>' + (i.bookings.length === 1 ? 'booking' : 'bookings') + '</span></div>');
  return (
    '<article class="print-sheet"><header class="ps-cover"><div class="ps-cover__top"><span class="ps-cover__brand">Improv Itinerary</span><span class="ps-cover__tag">Travel pack</span></div>' +
    '<h2>' + esc(i.tripTitle) + '</h2><p class="ps-cover__dates">' + esc(i.dates) + '</p>' +
    (i.countries.length ? '<p class="ps-cover__places">' + i.countries.map((c) => esc(c.country)).join(' · ') + '</p>' : '') +
    (stats.length ? '<div class="ps-cover__stats">' + stats.join('') + '</div>' : '') + '</header>' +
    (i.sections.includes('lost') ? lostHtml(i) : '') +
    (i.sections.includes('bookings') ? bookingsHtml(i) : '') +
    (i.sections.includes('itinerary') ? '<section class="ps-sec ps-sec--itin">' + sectionHead('3', 'Day by day', 'Itinerary') + i.itineraryHtml + '</section>' : '') +
    (i.sections.includes('safety') ? safetyHtml(i) : '') +
    '<footer class="ps-foot"><span>Improv Itinerary</span><span>Confirm details with each provider before you rely on them.</span></footer></article>'
  );
}

/** The picker: edition cards plus, for Pick, the section boxes. */
export function printPickerHtml(edition: PrintEditionId, custom: Partial<Record<PrintSectionId, boolean>>): string {
  return (
    '<div class="print-picker" role="radiogroup" aria-label="Edition">' +
    PRINT_EDITIONS.map(
      (e) =>
        '<label class="print-picker__opt"><input type="radio" name="print-edition" value="' + e.id + '"' +
        (e.id === edition ? ' checked' : '') + '><span><b>' + esc(e.label) + '</b><small>' + esc(e.hint) + '</small></span></label>',
    ).join('') +
    '</div>' +
    (edition === 'custom'
      ? '<fieldset class="print-picker__sections"><legend>Include</legend>' +
        PRINT_SECTIONS.map(
          (s) =>
            '<label class="share-section"><input type="checkbox" data-print-section="' + s.id + '"' +
            (custom[s.id] ? ' checked' : '') + '> <span class="share-section__label">' + esc(s.label) + '</span></label>',
        ).join('') +
        '</fieldset>'
      : '')
  );
}
