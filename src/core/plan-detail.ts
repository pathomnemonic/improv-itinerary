// What the detail pane on a wide Itinerary says about the selected stop, in
// plain words. Never carries a booking reference.
import { formatMinutes } from './glance';
import type { Item } from './types';

export interface PlanDetail {
  title: string;
  when: string;
  kindLabel: string;
  notes: string;
  hasBooking: boolean;
}

export function planDetailFor(item: Item): PlanDetail {
  let when = 'No time set';
  if (item.startMin !== null) {
    when = formatMinutes(item.startMin) + (item.endMin !== null ? ' to ' + formatMinutes(item.endMin) : '');
  }
  return {
    title: item.title,
    when,
    kindLabel: item.kind === 'bench' ? 'Idea' : item.booking ? 'Booking' : 'Planned stop',
    notes: item.notes.trim(),
    hasBooking: !!item.booking,
  };
}
