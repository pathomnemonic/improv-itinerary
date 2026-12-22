// Builds what the share sheet and Today's button need from the day's plan.
// Plan facts only; the position comes separately, from the traveler's tap.
import type { Item } from '../core/types';
import { haversineM } from '../core/day-map';
import { buildStatusMessage } from '../core/status-share';
import { suggestMoment, type Fix, type Moment } from '../core/location-share';
import type { ShareContext } from './location-share';

const WALK_M_PER_MIN = 75; // about 4.5 km/h

export function stopsForMoment(items: readonly Item[]): {
  title: string; startMin: number; endMin: number | null; done: boolean; isStay: boolean;
}[] {
  return items
    .filter((i) => i.startMin !== null && i.status !== 'dropped')
    .map((i) => ({
      title: i.title,
      startMin: i.startMin as number,
      endMin: i.endMin,
      done: i.status === 'done',
      isStay: i.kind === 'booking' && i.booking?.subtype === 'hotel',
    }))
    .sort((a, b) => a.startMin - b.startMin);
}

export function momentFor(items: readonly Item[], nowMin: number, recipient: string | null): Moment | null {
  return suggestMoment({ nowMin, stops: stopsForMoment(items), recipient });
}

export function walkEtaMin(from: Fix, to: { lat: number; lng: number }): number {
  return Math.max(1, Math.round(haversineM(from, to) / WALK_M_PER_MIN));
}

export function buildShareContext(input: {
  tripId: string;
  items: readonly Item[];
  nowMin: number;
  dayEndMs: number | null;
  tzOffsetMin: number | null;
  from: string | null;
  contacts: { name: string; phone: string }[];
  recipient: string | null;
}): ShareContext {
  const timed = input.items
    .filter((i) => i.startMin !== null && i.status !== 'done' && i.status !== 'dropped')
    .sort((a, b) => (a.startMin as number) - (b.startMin as number));
  const current = timed.find((i) => (i.startMin as number) <= input.nowMin && input.nowMin < (i.endMin ?? (i.durationMin != null ? (i.startMin as number) + i.durationMin : (i.startMin as number) + 60)));
  const next = timed.find((i) => (i.startMin as number) > input.nowMin) ?? null;
  const target = next ?? current ?? null;
  const dest = target?.coords ? { lat: target.coords.lat, lng: target.coords.lng } : null;
  return {
    tripId: input.tripId,
    place: current && !(current.kind === 'booking' && current.booking?.subtype !== 'hotel' && current.booking?.subtype !== 'tour') ? current.title : null,
    next: next?.title ?? null,
    nextMin: next ? (next.startMin as number) : null,
    destination: dest,
    destinationTitle: dest && target ? target.title : null,
    dayEndMs: input.dayEndMs,
    tzOffsetMin: input.tzOffsetMin,
    from: input.from,
    contacts: input.contacts,
    moment: momentFor(input.items, input.nowMin, input.recipient),
    statusText: next
      ? buildStatusMessage({ title: next.title, startMin: next.startMin, started: false })
      : current
        ? buildStatusMessage({ title: current.title, startMin: current.startMin, started: true })
        : null,
  };
}
