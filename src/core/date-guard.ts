// Time zone and date line guard. Pure. A flight that lands on another calendar date than it left,
// and a hotel night booked for the wrong date, are the mistakes that cost a night's room. Everything
// here is arithmetic on stated instants and airport zones; a flight whose airports the app does
// not know a zone for is skipped, never guessed.

import { utcToLocal } from './tz';
import type { Item } from './types';

export type DateGuardKind = 'lands-next-day' | 'lands-earlier-date' | 'hotel-date-mismatch';

export interface DateFinding {
  kind: DateGuardKind;
  severity: 'warn' | 'note';
  itemIds: string[];
  text: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function dateWords(iso: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(iso);
  return m ? MONTHS[Number(m[1]) - 1] + ' ' + Number(m[2]) : iso;
}

function dayDiff(a: string, b: string): number {
  const pa = a.split('-').map(Number);
  const pb = b.split('-').map(Number);
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
}

interface Landing {
  item: Item;
  departDate: string;
  arriveDate: string;
  toCity: string;
}

function landings(items: readonly Item[]): Landing[] {
  const out: Landing[] = [];
  for (const i of items) {
    const b = i.booking;
    if (i.kind !== 'booking' || b?.subtype !== 'flight' || i.status !== 'planned') continue;
    if (!b.fromCode || !b.toCode || !b.departureUtc || !b.arrivalUtc) continue;
    const dep = utcToLocal(b.fromCode, b.departureUtc);
    const arr = utcToLocal(b.toCode, b.arrivalUtc);
    if (!dep || !arr) continue;
    out.push({ item: i, departDate: dep.dateIso, arriveDate: arr.dateIso, toCity: b.toCity || b.toCode });
  }
  return out.sort((a, b) => (a.item.booking?.departureUtc ?? '').localeCompare(b.item.booking?.departureUtc ?? ''));
}

export function dateGuard(items: readonly Item[]): DateFinding[] {
  const out: DateFinding[] = [];
  const lands = landings(items);
  for (const l of lands) {
    const d = dayDiff(l.departDate, l.arriveDate);
    const name = l.item.title.trim() || 'Your flight';
    if (d > 0) {
      out.push({ kind: 'lands-next-day', severity: 'note', itemIds: [l.item.id], text: name + ' leaves ' + dateWords(l.departDate) + ' and lands ' + dateWords(l.arriveDate) + ' local time, so the first night in ' + l.toCity + ' is ' + dateWords(l.arriveDate) + '.' });
    } else if (d < 0) {
      out.push({ kind: 'lands-earlier-date', severity: 'note', itemIds: [l.item.id], text: name + ' lands on ' + dateWords(l.arriveDate) + ', a day before it leaves by the local calendar. Crossing the date line does that.' });
    }
  }
  // A stay that starts on a different date than the flight in front of it lands.
  const stays = items.filter((i) => i.kind === 'booking' && i.booking?.subtype === 'hotel' && i.status === 'planned' && i.booking.checkInDate);
  for (const l of lands) {
    const to = (l.item.booking?.toCity ?? '').toLowerCase();
    for (const s of stays) {
      const city = (s.booking?.address ?? '').toLowerCase() + ' ' + s.title.toLowerCase();
      if (!to || !city.includes(to)) continue;
      const checkIn = s.booking?.checkInDate as string;
      const gap = dayDiff(l.arriveDate, checkIn);
      // Landing late at night legitimately books the night before; otherwise a day or more off is suspect.
      if (Math.abs(gap) === 1) {
        out.push({
          kind: 'hotel-date-mismatch',
          severity: 'warn',
          itemIds: [l.item.id, s.id],
          text: 'You land in ' + l.toCity + ' on ' + dateWords(l.arriveDate) + ' but ' + (s.title.trim() || 'your stay') + ' starts ' + dateWords(checkIn) + '.',
        });
      }
    }
  }
  return out;
}
