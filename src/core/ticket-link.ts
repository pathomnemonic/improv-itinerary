// A ticket or reservation link written into an item's notes ("Tickets:
// https://..."). Used to give a fixed plan with a link but no booking a
// to-do ("Buy tickets: X") and to light the ticket tile on the itinerary.
// Map links never count.
const URL_RE = /https?:\/\/[^\s<>"']+/g;
const TICKET_RE = /\b(tickets?|book(?:ing)?|buy|reserve|reservations?|admission|entry)\b/i;
const MAP_RE = /google\.[a-z.]+\/maps|maps\.apple\.com|goo\.gl\/maps|openstreetmap\.org/i;

export function ticketUrlIn(notes: string): string | null {
  for (const line of notes.split('\n')) {
    for (const m of line.matchAll(URL_RE)) {
      const url = m[0].replace(/[.,;)]+$/, '');
      if (MAP_RE.test(url)) continue;
      if (TICKET_RE.test(line) || TICKET_RE.test(url)) return url;
    }
  }
  return null;
}
