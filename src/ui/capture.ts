// Capture from anywhere: one box, reachable from every tab. Paste a
// confirmation email, type a question, jot a place. The box looks at what
// was entered and sends it to the right existing flow:
//   - something that looks like a booking confirmation goes to the paste box
//     on the Itinerary, where it is parsed and reviewed before anything is
//     added;
//   - anything else goes to the Itinerary search, which also answers plain
//     questions about the trip.
// Nothing is saved by the box itself.

import { EXTRAS_HTML } from './capture-extras';

export type CaptureKind = 'booking' | 'search';

const BOOKING_WORDS =
  /\b(confirmation|booking reference|reservation|itinerary|check-?in|check-?out|boarding|departs?|departure|arrival|flight|e-?ticket|order number)\b/i;

/** Pure: where should this text go. */
export function classifyCapture(text: string): CaptureKind {
  const t = text.trim();
  if (t.length >= 160 && BOOKING_WORDS.test(t)) return 'booking';
  if (t.split(/\n/).length >= 4 && BOOKING_WORDS.test(t)) return 'booking';
  return 'search';
}

export const CAPTURE_STRINGS = {
  fab: 'Add or ask',
  title: 'Add or ask',
  hint: 'Paste a booking confirmation, or type a question or a place.',
  placeholder: 'Paste or type here',
  bookingGo: 'Review this booking',
  searchGo: 'Search or ask',
  close: 'Close',
  bookingNote: 'Looks like a booking. You will review it before anything is added.',
  searchNote: 'This will search your trip, and answer plain questions.',
};

export function captureSheetHtml(): string {
  const S = CAPTURE_STRINGS;
  return (
    '<div class="capture-sheet" role="dialog" aria-modal="true" aria-label="' +
    S.title +
    '"><div class="capture-sheet__panel"><h2>' +
    S.title +
    '</h2><p class="muted">' +
    S.hint +
    '</p><textarea class="capture-sheet__text" rows="5" autocomplete="off" placeholder="' +
    S.placeholder +
    '" aria-label="' +
    S.placeholder +
    '"></textarea><p class="capture-sheet__note muted" aria-live="polite"></p>' +
    EXTRAS_HTML +
    '<p class="capture-sheet__photo" hidden><label class="btn-secondary capture-sheet__photo-btn">Photo of a paper itinerary<input type="file" accept="image/*" capture="environment" class="capture-sheet__photo-input" hidden /></label></p>' +
    '<p class="capture-sheet__actions"><button type="button" class="btn-primary capture-sheet__go" disabled>' +
    S.searchGo +
    '</button> <button type="button" class="btn-tertiary capture-sheet__close">' +
    S.close +
    '</button></p></div></div>'
  );
}
