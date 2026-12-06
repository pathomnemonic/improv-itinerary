// Arrival mode: remembers what was shown (so each arrival appears once, however
// it was detected), watches the two triggers, and sends the notification.
// Everything is local to this device.
import { alreadyShown, arrivalNotification, deviceArrival, dueScheduledArrival, scheduledArrivals, type Arrival } from '../core/arrival';
import type { LatLng } from '../core/day-map';
import type { Day, Item, Trip } from '../core/types';
import type { KeyValue } from './location-share';
import type { NotifyService } from './capabilities';

export const ARRIVAL_KEY = 'improv-itinerary.arrival';

interface State {
  shown: string[];
  scheduled: string[];
  dismissed: string[];
  lastCity: Record<string, string>;
  /** The arrival now offered on Today, until dismissed or a day passes. */
  active: Arrival | null;
}

const fresh = (): State => ({ shown: [], scheduled: [], dismissed: [], lastCity: {}, active: null });

export class ArrivalService {
  constructor(
    private readonly kv: KeyValue,
    private readonly notify: NotifyService,
    private readonly now: () => number = () => Date.now(),
    /** True on a native build, where a notification can be scheduled ahead. */
    private readonly canSchedule: boolean = false,
  ) {}

  private load(): State {
    try {
      const raw = this.kv.getItem(ARRIVAL_KEY);
      if (!raw) return fresh();
      const p = JSON.parse(raw) as Partial<State>;
      const arr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(-200) : []);
      return {
        shown: arr(p.shown),
        scheduled: arr(p.scheduled),
        dismissed: arr(p.dismissed),
        lastCity: p.lastCity && typeof p.lastCity === 'object' ? (p.lastCity as Record<string, string>) : {},
        active: p.active && typeof p.active === 'object' && typeof (p.active as Arrival).key === 'string' ? (p.active as Arrival) : null,
      };
    } catch {
      return fresh();
    }
  }
  private save(s: State): void {
    try {
      this.kv.setItem(ARRIVAL_KEY, JSON.stringify(s));
    } catch {
      // Not remembered: the arrival may show again, which is harmless.
    }
  }

  /** The arrival to offer on Today for this trip, or null. */
  active(tripId: string): Arrival | null {
    const s = this.load();
    const a = s.active;
    if (!a || a.tripId !== tripId || s.dismissed.includes(a.key)) return null;
    return this.now() - a.atMs > 36 * 3_600_000 ? null : a;
  }

  dismiss(key: string): void {
    const s = this.load();
    s.dismissed.push(key);
    this.save(s);
  }

  private async fire(s: State, a: Arrival): Promise<Arrival> {
    s.shown.push(a.key);
    s.active = a;
    this.save(s);
    const m = arrivalNotification(a.city);
    await this.notify.notify({ ...m, route: '#/trip/' + a.tripId + '/arrive' });
    return a;
  }

  /**
   * Run both triggers. Returns the arrival that just fired, if any. On a native
   * build the itinerary's upcoming arrivals are also scheduled as notifications,
   * so one arrives even when the app is closed.
   */
  async check(input: {
    trip: Trip;
    days: readonly Day[];
    items: readonly Item[];
    fix: LatLng | null;
    todayIso: string;
    cityExtra: (city: string) => LatLng[];
  }): Promise<Arrival | null> {
    const s = this.load();
    const nowMs = this.now();
    const shown = new Set(s.shown);
    const arrivals = scheduledArrivals(input.trip, input.days, input.items);

    if (this.canSchedule) {
      for (const a of arrivals) {
        if (a.atMs > nowMs && !s.scheduled.includes(a.key)) {
          s.scheduled.push(a.key);
          const m = arrivalNotification(a.city);
          await this.notify.notify({ ...m, atISO: new Date(a.atMs).toISOString(), route: '#/trip/' + a.tripId + '/arrive' });
        }
      }
    }

    // The device: only with a fix (the caller reads one only when location is on).
    if (input.fix) {
      const cities = [...new Set(arrivals.map((a) => a.city))].map((city) => ({ city, extra: input.cityExtra(city) }));
      const last = s.lastCity[input.trip.id] ?? null;
      const d = deviceArrival({ tripId: input.trip.id, fix: input.fix, cities, lastCity: last, todayIso: input.todayIso, nowMs });
      if (d.city) s.lastCity[input.trip.id] = d.city;
      // A city the traveler has been in for days is not an arrival: the itinerary
      // must say they reach it about now.
      const near = (a: Arrival): boolean =>
        a.city.toLowerCase() === d.arrival?.city.toLowerCase() && Math.abs(Date.parse(a.dateIso) - Date.parse(input.todayIso)) <= 86_400_000;
      if (d.arrival && arrivals.some(near) && !alreadyShown(d.arrival, shown)) return this.fire(s, d.arrival);
      this.save(s);
    }

    const due = dueScheduledArrival(arrivals, nowMs, shown);
    if (due && !alreadyShown(due, shown)) return this.fire(s, due);
    this.save(s);
    return null;
  }
}
