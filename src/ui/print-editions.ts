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

function lostHtml(i: PrintSheetInput): string {
  const docs = i.documents.length
    ? '<ul class="print-sheet__list">' + i.documents.map((d) => '<li>' + esc(d) + '</li>').join('') + '</ul>'
    : '<p>No documents are stored in the app yet. Add passports, visas and insurance to the Wallet before you go.</p>';
  const contacts = i.contacts.length
    ? '<ul class="print-sheet__list">' + i.contacts.map((c) => '<li>' + esc(c) + '</li>').join('') + '</ul>'
    : '<p>No emergency contacts saved. Add them in the Trip tab.</p>';
  const countries = i.countries
    .map(
      (c) =>
        '<div class="print-sheet__country"><h4>' + esc(c.country) + '</h4><ul class="print-sheet__list">' +
        c.emergency.map((e) => '<li><b>' + esc(e.label) + '</b> ' + esc(e.number) + '</li>').join('') +
        c.embassies.map((m) => '<li><b>' + esc(m.name) + '</b>, ' + esc(m.city) + (m.phone ? ' ' + esc(m.phone) : '') + '</li>').join('') +
        '</ul></div>',
    )
    .join('');
  return (
    '<section class="print-sheet__sec"><h3>If your phone or documents are lost</h3><ol class="print-sheet__steps">' +
    '<li>Stay calm and go somewhere safe.</li>' +
    '<li>Lost phone: use a friend’s phone or a computer to lock it and sign out of your accounts, then call your carrier.</li>' +
    '<li>Lost passport: report it to local police, get a written report, then call your embassy.</li>' +
    '<li>Lost cards: call the number on the back, or your bank, to freeze them.</li>' +
    '<li>Tell one of your contacts below where you are.</li></ol>' +
    '<h4>Documents saved in the app</h4>' + docs +
    '<h4>People to tell</h4>' + contacts +
    '<h4>Emergency and embassy numbers</h4>' + (countries || '<p>No country numbers for this trip yet.</p>') +
    '</section>'
  );
}

function bookingsHtml(i: PrintSheetInput): string {
  if (!i.bookings.length) return '<section class="print-sheet__sec"><h3>Bookings</h3><p>No bookings yet.</p></section>';
  return (
    '<section class="print-sheet__sec"><h3>Bookings and references</h3><ul class="print-sheet__list">' +
    i.bookings
      .map(
        (b) =>
          '<li><b>' + esc(b.title) + '</b>' + (b.when ? ' · ' + esc(b.when) : '') +
          (b.provider ? ' · ' + esc(b.provider) : '') +
          (b.reference ? ' · Ref ' + esc(b.reference) : '') +
          (b.ticketNumber ? ' · Ticket ' + esc(b.ticketNumber) : '') + '</li>',
      )
      .join('') +
    '</ul></section>'
  );
}

function safetyHtml(i: PrintSheetInput): string {
  if (!i.countries.length) return '';
  return (
    '<section class="print-sheet__sec"><h3>Safety and health</h3>' +
    i.countries
      .map(
        (c) =>
          '<h4>' + esc(c.country) + '</h4><ul class="print-sheet__list">' +
          [...c.safetyNotes, ...c.healthNotes].map((n) => '<li>' + esc(n) + '</li>').join('') +
          '</ul>',
      )
      .join('') +
    '</section>'
  );
}

/** The printable sheet, headed with the app's name and the trip. */
export function printSheetHtml(i: PrintSheetInput): string {
  if (!i.sections.length) return '<p class="muted">Tick at least one section to print.</p>';
  return (
    '<article class="print-sheet"><header class="print-sheet__head"><span class="print-sheet__brand">Improv Itinerary</span>' +
    '<h2>' + esc(i.tripTitle) + '</h2><p>' + esc(i.dates) + '</p></header>' +
    (i.sections.includes('lost') ? lostHtml(i) : '') +
    (i.sections.includes('bookings') ? bookingsHtml(i) : '') +
    (i.sections.includes('itinerary') ? '<section class="print-sheet__sec"><h3>Itinerary</h3>' + i.itineraryHtml + '</section>' : '') +
    (i.sections.includes('safety') ? safetyHtml(i) : '') +
    '<footer class="print-sheet__foot">Printed from Improv Itinerary. Confirm details with the provider before you rely on them.</footer></article>'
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
