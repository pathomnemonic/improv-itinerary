// Handoffs to the traveler's own AI. The app never calls an AI: it builds a
// short plain text prompt the traveler copies into the chat they already use.
// Pure. Only what the traveler would show a friend goes in: titles, days,
// times and notes. Booking references, ticket numbers, prices paid and
// document contents never do.

import { minutesToLabel } from '../core/time';
import type { Day, Item, Trip } from '../core/types';

const NOTE_MAX = 160;

function line(i: Item): string {
  const time = i.startMin !== null ? minutesToLabel(i.startMin) + (i.endMin !== null ? ' to ' + minutesToLabel(i.endMin) : '') : 'no set time';
  const kind = i.kind === 'booking' ? 'booked' : i.kind === 'bench' ? 'idea' : 'planned';
  const note = (i.notes ?? '').replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX);
  return '- ' + time + ', ' + i.title + ' (' + kind + (i.status === 'dropped' ? ', dropped' : '') + ')' + (note ? ': ' + note : '');
}

function dayBlock(day: Day, items: readonly Item[]): string {
  const mine = items
    .filter((i) => i.dayId === day.id)
    .sort((a, b) => (a.startMin ?? 1e9) - (b.startMin ?? 1e9) || a.sortOrder - b.sortOrder);
  return day.date + (day.title ? ' (' + day.title + ')' : '') + '\n' + (mine.length ? mine.map(line).join('\n') : '- nothing planned');
}

/** Advice for one day that is not going to plan. Read in the chat; nothing is pasted back. */
export function adjustDayHandoff(trip: Pick<Trip, 'title' | 'destinations'>, day: Day, items: readonly Item[], nowMin: number | null): string {
  return [
    'I am travelling (' + trip.title + (trip.destinations.length ? ', ' + trip.destinations.join(', ') : '') + ') and today is not going to plan. Here is today as I planned it' + (nowMin !== null ? '; it is now ' + minutesToLabel(nowMin) + ' local time' : '') + '.',
    '',
    dayBlock(day, items),
    '',
    'Tell me what you would do with the rest of the day. Name what to keep (anything booked cannot move), what to move, and what to drop, with a reason for each. Check opening hours and closing days, and travel time between stops. If you are not sure of something, say so instead of guessing. I will make any changes in my app myself.',
  ].join('\n');
}

/** A review of the whole plan. Read in the chat; nothing is pasted back. */
export function tripCheckHandoff(trip: Pick<Trip, 'title' | 'destinations' | 'startDate' | 'endDate'>, days: readonly Day[], items: readonly Item[]): string {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  return [
    'Please check my trip plan like a careful friend who knows the places. The trip is "' + trip.title + '"' + (trip.destinations.length ? ' (' + trip.destinations.join(', ') + ')' : '') + ', ' + trip.startDate + ' to ' + trip.endDate + '.',
    '',
    sorted.map((d) => dayBlock(d, items)).join('\n\n'),
    '',
    'Look for, in this order: things that cannot work (overlaps, a stop on a day it is closed, too little time to travel between stops, a booking too close to the one before it), days that are too heavy or too empty, things I would regret missing nearby, and deadlines I should act on before the trip. For each problem say which day and stop, what is wrong and what you would change. Mark anything you are not sure of as "check this" rather than stating it as fact. Do not rewrite my plan; I will decide what to change.',
  ].join('\n');
}
