// Ticket wallet view: one booking's pass, rendered inside the app.
// Framework free. All text is written with textContent, never innerHTML,
// because titles, references, and addresses are user content on shared
// trips. A pass is shown to staff or a driver, not clicked through, so
// it carries almost no links: the single exception is a flight pass's
// "Check flight status" link out (see flightStatusUrl), the honest
// residue of the live status feed this round does not build. The
// document image, when the caller resolved one from the vault, is the
// document itself; without it the pass still carries the full booking
// details.

import type { Item } from '../core/types';
import { dateLabel, daysBetween, minutesToLabel, validCalendarDate } from '../core/time';
import { utcToLocal } from '../core/tz';

export const TICKET_STRINGS = {
  passLabel: 'Ticket',
  kindLabels: {
    flight: 'Flight ticket',
    stay: 'Stay ticket',
    generic: 'Ticket',
  },
  checkFlightStatus: 'Check flight status',
  documentLabel: 'Your document',
  documentAlt: 'Attached ticket document',
  noDocument:
    'This pass shows your booking details. No document is attached yet.',
  referenceBlockLabel: 'Booking reference',
  fieldLabels: {
    carrier: 'Carrier',
    route: 'Route',
    departs: 'Departs',
    arrives: 'Arrives',
    terminal: 'Terminal',
    reference: 'Reference',
    seat: 'Seat',
    property: 'Property',
    checkIn: 'Check in',
    checkOut: 'Check out',
    nights: 'Nights',
    provider: 'Provider',
    address: 'Address',
  },
};

const S = TICKET_STRINGS;

export type PassKind = 'flight' | 'stay' | 'generic';

export interface PassField {
  label: string;
  value: string;
}

export function passKind(item: Item): PassKind {
  const subtype = item.booking?.subtype;
  if (subtype === 'flight') return 'flight';
  if (subtype === 'hotel') return 'stay';
  return 'generic';
}

function nonEmpty(value: string | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

// The other end of a flight, passed to flightTimeLabel so the arrival
// label can state the day change against the departure's local date.
export interface FlightTimeReference {
  iso: string | undefined;
  airportCode: string | undefined;
  city: string | undefined;
}

// Flight instants are stored in UTC. A pass shows each one as a formatted
// local time at the airport it belongs to: departure in the origin
// airport's zone, arrival in the destination's, resolved through the same
// tz machinery (utcToLocal) the rest of the app uses. When the airport's
// zone cannot be resolved, no conversion is invented: the row names the
// city only, and falls back to the airport code when no city is known.
//
// When a reference end is given and the two local dates differ, the
// label carries an explicit day change marker in the same style
// ("· +1 day", "· -1 day" across the date line): the date itself is
// already in the label with its weekday, and the marker is what keeps
// a traveler from reading the arrival as the same day. Same day
// arrivals, and labels with no reference end, stay byte identical.
export function flightTimeLabel(
  iso: string | undefined,
  airportCode: string | undefined,
  city: string | undefined,
  relativeTo?: FlightTimeReference,
): string {
  const instant = nonEmpty(iso);
  if (!instant) return '';
  const code = nonEmpty(airportCode);
  const local = code ? utcToLocal(code, instant) : null;
  if (local) {
    let label = dateLabel(local.dateIso) + ' · ' + local.label;
    if (relativeTo) {
      const refIso = nonEmpty(relativeTo.iso);
      const refCode = nonEmpty(relativeTo.airportCode);
      const ref = refIso && refCode ? utcToLocal(refCode, refIso) : null;
      if (ref) {
        const delta = daysBetween(ref.dateIso, local.dateIso);
        if (delta !== 0) {
          label +=
            ' · ' +
            (delta > 0 ? '+' + delta : String(delta)) +
            (Math.abs(delta) === 1 ? ' day' : ' days');
        }
      }
    }
    return label;
  }
  return nonEmpty(city) || code;
}

// A flight status lookup URL, built at render time from the booking's
// carrier code and flight number only, and never stored on the booking:
// no field carries it, so it can enter no share or edition payload (the
// share and edition builders read stored fields field by field, and
// there is no stored field to read). The pattern is a search query URL,
// not a per flight deep link: tracker deep links key on the ICAO form
// of the carrier code, which the booking does not carry (it carries
// the IATA code the confirmation printed), and guessing that conversion
// could land on a different flight's page. A search for the printed
// designation plus "flight status" resolves through the search
// provider's own flight status card when it knows the flight, and
// degrades to an ordinary search results page when it does not: never
// to a wrong flight. Either field missing (or blank) produces no URL
// and therefore no action: a partial designation is not searched.
//
// The stored flight number usually already carries the carrier code
// (the parser stores carrier + number as one designation, "BA502"),
// while a hand entered one may not ("502" beside carrier "BA"): the
// designation is the number as stored when it already starts with the
// code, and code + number otherwise, so the code is never doubled.
// Two guards keep a stored pair from becoming a designation nobody
// printed: a number carrying a different carrier's code as its prefix
// (a codeshare stored under the marketing carrier, "AA1234" beside
// carrier "BA") is itself the printed designation and is searched
// verbatim, never merged into a doubled code; and a number with no
// digit in it is not a flight number at all, so it produces no URL.
// A number carrying a three letter prefix ("BAW502" beside carrier
// "BA") already carries the carrier's ICAO form, the form trackers
// key on: it is likewise the printed designation, searched verbatim,
// never merged into a doubled "BABAW502".
export function flightStatusUrl(
  carrier: string | undefined,
  flightNumber: string | undefined,
): string | null {
  const code = nonEmpty(carrier).toUpperCase().replace(/[\s-]/g, '');
  const number = nonEmpty(flightNumber).toUpperCase().replace(/[\s-]/g, '');
  if (!code || !number) return null;
  if (!/\d/.test(number)) return null;
  let designation: string;
  if (number.startsWith(code) || /^\d+$/.test(number)) {
    designation = number.startsWith(code) ? number : code + number;
  } else if (/^[A-Z0-9]{2}\d/.test(number) && /[A-Z]/.test(number.slice(0, 2))) {
    designation = number;
  } else if (/^[A-Z]{3}\d/.test(number)) {
    designation = number;
  } else {
    designation = code + number;
  }
  return 'https://www.google.com/search?q=' + encodeURIComponent(designation + ' flight status');
}

// A cutoff's atISO is typed as an ISO datetime or ISO date (see
// BookingCutoff in core/types). Some surfaces below read a seat out
// of that field, a repurposing taken knowingly when no seat field
// existed; the guard that keeps it honest is that a value which
// parses as an ISO date or datetime is a moment, never a seat and
// never a raw value to print: it renders as its formatted date and
// time, the way the expansion's cutoff labels print it.
interface IsoValue {
  /** The YYYY-MM-DD date part. */
  date: string;
  /** Minutes after midnight of the time part, or null for a bare date. */
  minutes: number | null;
  /** True when the value carries no zone designator, so its stored
   *  wall fields are the reading (never a Date.parse conversion). */
  offsetless: boolean;
}

function parseIsoValue(value: string): IsoValue | null {
  const m =
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(\s*(?:Z|[+-]\d{2}:?\d{2}))?)?$/.exec(
      value,
    );
  if (!m) return null;
  if (!validCalendarDate(Number(m[1]), Number(m[2]), Number(m[3]))) return null;
  const date = m[1] + '-' + m[2] + '-' + m[3];
  if (m[4] === undefined) return { date, minutes: null, offsetless: true };
  const hh = Number(m[4]);
  const mm = Number(m[5]);
  if (hh > 23 || mm > 59 || (m[6] !== undefined && Number(m[6]) > 59)) return null;
  return { date, minutes: hh * 60 + mm, offsetless: m[7] === undefined };
}

// A stored cutoff value as the pass prints it: a non ISO value (a
// seat string, a reference fragment) prints verbatim; an ISO date
// prints as its date label; an ISO datetime prints as its date and
// time, in UTC when it carries a zone (the stored instant's own
// frame, now explicitly marked 'UTC') and in its stored wall fields
// when it does not.
function cutoffValueLabel(value: string): string {
  const parsed = parseIsoValue(value);
  if (!parsed) return value;
  if (parsed.minutes === null) return dateLabel(parsed.date);
  if (parsed.offsetless) {
    return dateLabel(parsed.date) + ' · ' + minutesToLabel(parsed.minutes);
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return (
    dateLabel(d.toISOString().slice(0, 10)) +
    ' · ' +
    minutesToLabel(d.getUTCHours() * 60 + d.getUTCMinutes()) +
    ' UTC'
  );
}

// The seat a single seat labelled cutoff carries: the seat written
// into the label itself ("Seat 14A"), else the stored value when it
// is a seat string ("14A"). A stored ISO date or datetime is the
// moment the seat was recorded, not the seat, and resolves to no
// seat at all rather than printing as one.
function seatFromCutoff(label: string, atISO: string): string {
  const rest = label.replace(/^seat:?\s*/i, '').trim();
  if (rest) return rest;
  const value = atISO.trim();
  return parseIsoValue(value) ? '' : value;
}

// The seat lives only in a cutoff whose label says so (for example a
// cutoff labelled "Seat" whose value is the seat, or one labelled
// "Seat 14A"). Notes are never parsed for it.
function seatValue(item: Item): string {
  for (const cutoff of item.booking?.cutoffs ?? []) {
    const label = cutoff.label.trim();
    if (!/^seat\b/i.test(label)) continue;
    return seatFromCutoff(label, cutoff.atISO);
  }
  return '';
}

export function passFields(item: Item): PassField[] {
  const booking = item.booking;
  if (!booking) return [];
  const L = S.fieldLabels;
  const fields: PassField[] = [];
  const push = (label: string, value: string) => {
    if (value) fields.push({ label, value });
  };

  if (booking.subtype === 'flight') {
    const carrier = nonEmpty(booking.carrierName) || nonEmpty(booking.carrier);
    push(L.carrier, [carrier, nonEmpty(booking.flightNumber)].filter(Boolean).join(' '));
    const from = nonEmpty(booking.fromCode);
    const to = nonEmpty(booking.toCode);
    push(L.route, from && to ? from + ' → ' + to : from || to);
    push(L.departs, flightTimeLabel(booking.departureUtc, booking.fromCode, booking.fromCity));
    push(
      L.arrives,
      flightTimeLabel(booking.arrivalUtc, booking.toCode, booking.toCity, {
        iso: booking.departureUtc,
        airportCode: booking.fromCode,
        city: booking.fromCity,
      }),
    );
    push(L.terminal, nonEmpty(booking.terminal));
    push(L.reference, nonEmpty(booking.reference));
    push(L.seat, seatValue(item));
    return fields;
  }

  if (booking.subtype === 'hotel') {
    push(L.property, item.title.trim());
    // Stay dates format the same way the flight pass formats its
    // dates (dateLabel: "Fri, May 14"), never as raw ISO.
    push(L.checkIn, nonEmpty(booking.checkInDate) ? dateLabel(nonEmpty(booking.checkInDate)) : '');
    push(L.checkOut, nonEmpty(booking.checkOutDate) ? dateLabel(nonEmpty(booking.checkOutDate)) : '');
    if (typeof booking.nights === 'number' && Number.isFinite(booking.nights)) {
      fields.push({ label: L.nights, value: String(booking.nights) });
    }
    push(L.reference, nonEmpty(booking.reference));
    push(L.address, nonEmpty(booking.address));
    return fields;
  }

  push(L.provider, nonEmpty(booking.provider));
  push(L.reference, nonEmpty(booking.reference));
  push(L.address, nonEmpty(booking.address));
  for (const cutoff of booking.cutoffs) {
    const label = cutoff.label.trim();
    const value = cutoff.atISO.trim();
    if (!label || !value) continue;
    if (/^seat\b/i.test(label)) {
      // A seat cutoff resolves like the flight pass's seat: an ISO
      // value under a bare "Seat" label is a moment, not a seat,
      // and the row is omitted rather than printing it as one.
      const seat = seatFromCutoff(label, cutoff.atISO);
      if (seat) fields.push({ label, value: seat });
      continue;
    }
    fields.push({ label, value: cutoffValueLabel(value) });
  }
  return fields;
}

// --- Screen wake lock ---------------------------------------------------
// The listing says tickets render "at full brightness". There is no
// brightness API on the web platform: page code cannot raise the screen
// brightness, in a browser or in Capacitor's webview. The truthful
// mechanism available is the Screen Wake Lock API (navigator.wakeLock):
// while the lock is held, the screen stays on and does not dim, which is
// what a traveler holding a pass up at a gate actually needs. The lock is
// requested when the ticket opens, released when the ticket closes or
// the page hides, and reacquired if the page becomes visible again while
// the ticket is still open. Where the API is unavailable (older
// webviews, desktop) the request fails silently and the pass renders
// exactly as before.

export interface WakeLockSentinelLike {
  release: () => Promise<void>;
  addEventListener?: (type: 'release', listener: () => void) => void;
}

export interface WakeLockHost {
  /** navigator.wakeLock.request, when the platform offers it. */
  requestWakeLock?: (type: 'screen') => Promise<WakeLockSentinelLike>;
  /** document.visibilityState, when readable. */
  visibilityState?: () => string;
  /** Subscribe to visibility changes; may return an unsubscribe function. */
  onVisibilityChange?: (listener: () => void) => (() => void) | void;
}

export class ScreenWakeLock {
  private sentinel: WakeLockSentinelLike | null = null;
  private held = false;
  private requesting = false;
  // Set when a visibility return requests acquisition while a request is
  // already in flight. When the in-flight request settles, acquire()
  // services the retry if the lock is still held and the page is visible.
  private retryOnSettle = false;
  private unsubscribeVisibility: (() => void) | null = null;

  constructor(private readonly host: WakeLockHost) {}

  start(): void {
    if (this.held) return;
    this.held = true;
    if (this.host.onVisibilityChange) {
      this.unsubscribeVisibility =
        this.host.onVisibilityChange(() => this.handleVisibility()) ?? null;
    }
    void this.acquire();
  }

  private handleVisibility(): void {
    if (!this.held) return;
    // The platform releases the lock when the page hides; only reacquire
    // once the page is visible again.
    if (this.host.visibilityState && this.host.visibilityState() !== 'visible') return;
    // If a request is already in flight, remember that a visibility
    // return asked for reacquisition so acquire() can service the
    // retry when the pending request settles.
    if (this.requesting) {
      this.retryOnSettle = true;
      return;
    }
    void this.acquire();
  }

  private async acquire(): Promise<void> {
    if (!this.held || this.requesting || this.sentinel) return;
    const request = this.host.requestWakeLock;
    if (!request) return;
    this.requesting = true;
    try {
      const sentinel = await request('screen');
      if (!this.held) {
        // Stopped while the request was in flight: hand it straight back.
        try {
          await sentinel.release();
        } catch {
          // Releasing is best effort; a failed release is not an error
          // worth surfacing on a pass.
        }
        return;
      }
      this.sentinel = sentinel;
      sentinel.addEventListener?.('release', () => {
        if (this.sentinel === sentinel) this.sentinel = null;
      });
    } catch {
      // Unavailable or denied: fail silently. The ticket still renders.
    } finally {
      this.requesting = false;
      // A visibility return asked for reacquisition while this request
      // was in flight. Service the retry now that the request has
      // settled, but only when the lock is still held and the page is
      // visible — a plain denial with no pending visibility request is
      // not retried, preserving the best-effort contract.
      if (this.retryOnSettle) {
        this.retryOnSettle = false;
        if (
          this.held &&
          !this.sentinel &&
          (!this.host.visibilityState || this.host.visibilityState() === 'visible')
        ) {
          void this.acquire();
        }
      }
    }
  }

  async stop(): Promise<void> {
    this.held = false;
    this.retryOnSettle = false;
    this.unsubscribeVisibility?.();
    this.unsubscribeVisibility = null;
    const sentinel = this.sentinel;
    this.sentinel = null;
    if (sentinel) {
      try {
        await sentinel.release();
      } catch {
        // Best effort, as in acquire.
      }
    }
  }
}

interface NavigatorWakeLock {
  request: (type: 'screen') => Promise<WakeLockSentinelLike>;
}

function browserWakeLockHost(): WakeLockHost {
  const host: WakeLockHost = {};
  if (typeof navigator !== 'undefined') {
    const wakeLock = (navigator as unknown as { wakeLock?: NavigatorWakeLock }).wakeLock;
    if (wakeLock && typeof wakeLock.request === 'function') {
      host.requestWakeLock = (type) => wakeLock.request(type);
    }
  }
  if (
    typeof document !== 'undefined' &&
    typeof document.addEventListener === 'function' &&
    typeof document.removeEventListener === 'function'
  ) {
    host.visibilityState = () => document.visibilityState;
    host.onVisibilityChange = (listener) => {
      document.addEventListener('visibilitychange', listener);
      return () => document.removeEventListener('visibilitychange', listener);
    };
  }
  return host;
}

export interface TicketOptions {
  item: Item;
  /** Object URL for the vault document image, resolved by the caller. */
  documentUrl?: string;
  /**
   * The vault document's own name. When given it captions the image, so
   * the label says which document this is instead of a generic claim.
   */
  documentName?: string;
}

export interface TicketHandle {
  update: (next: TicketOptions) => void;
  destroy: () => void;
}

export function mount(container: HTMLElement, options: TicketOptions): TicketHandle {
  let state: TicketOptions = { ...options };
  let destroyed = false;

  const wakeLock = new ScreenWakeLock(browserWakeLockHost());
  wakeLock.start();

  const root = document.createElement('section');
  root.className = 'ticket-pass';
  root.setAttribute('aria-label', S.passLabel);
  container.appendChild(root);

  function renderNoDocumentFallback(item: Item): void {
    const placeholder = document.createElement('p');
    placeholder.className = 'ticket-pass__no-document';
    placeholder.textContent = S.noDocument;
    root.appendChild(placeholder);
    // With no document image to show, the booking reference is the
    // part of the pass a gate agent can actually use: they can type
    // it. Give it a prominent block of its own in the pass body.
    const reference = nonEmpty(item.booking?.reference);
    if (reference) {
      const block = document.createElement('div');
      block.className = 'ticket-pass__reference-block';
      const label = document.createElement('span');
      label.className = 'ticket-pass__reference-label';
      label.textContent = S.referenceBlockLabel;
      const value = document.createElement('span');
      value.className = 'ticket-pass__reference-value';
      value.textContent = reference;
      block.append(label, value);
      root.appendChild(block);
    }
  }

  function render(): void {
    if (destroyed) return;
    const { item } = state;
    const kind = passKind(item);
    const fields = passFields(item);
    root.replaceChildren();
    root.dataset.passKind = kind;

    const header = document.createElement('header');
    header.className = 'ticket-pass__header';
    const kindLabel = document.createElement('span');
    kindLabel.className = 'ticket-pass__kind';
    kindLabel.textContent = S.kindLabels[kind];
    header.appendChild(kindLabel);
    const heading = document.createElement('h2');
    heading.className = 'ticket-pass__title';
    if (kind === 'flight') {
      const carrierField = fields.find((f) => f.label === S.fieldLabels.carrier);
      heading.textContent = carrierField ? carrierField.value : item.title;
    } else {
      heading.textContent = item.title;
    }
    header.appendChild(heading);
    if (kind === 'flight') {
      const routeField = fields.find((f) => f.label === S.fieldLabels.route);
      if (routeField) {
        const route = document.createElement('p');
        route.className = 'ticket-pass__route';
        route.textContent = routeField.value;
        header.appendChild(route);
      }
    }
    root.appendChild(header);

    if (fields.length > 0) {
      const list = document.createElement('dl');
      list.className = 'ticket-pass__fields';
      for (const field of fields) {
        const row = document.createElement('div');
        row.className =
          'ticket-pass__field' +
          (field.label === S.fieldLabels.reference ? ' ticket-pass__field--reference' : '');
        const dt = document.createElement('dt');
        dt.textContent = field.label;
        const dd = document.createElement('dd');
        dd.textContent = field.value;
        row.append(dt, dd);
        list.appendChild(row);
      }
      root.appendChild(list);
    }

    // The flight status link out: flight passes only, and only when
    // the booking's carrier code and flight number build a URL. It is
    // a plain anchor out, exactly as the app's other links out render
    // (the expansion's join fallback, the place view's Directions);
    // its label promises a check elsewhere, never live data in here.
    if (kind === 'flight') {
      const statusUrl = flightStatusUrl(item.booking?.carrier, item.booking?.flightNumber);
      if (statusUrl) {
        const link = document.createElement('a');
        link.className = 'ticket-pass__status-link';
        link.href = statusUrl;
        link.textContent = S.checkFlightStatus;
        root.appendChild(link);
      }
    }

    if (state.documentUrl) {
      const figure = document.createElement('figure');
      figure.className = 'ticket-pass__document';
      const img = document.createElement('img');
      img.src = state.documentUrl;
      img.alt = S.documentAlt;
      // On load failure the figure is replaced by the no-document
      // placeholder and the prominent booking reference block, so a
      // failed image degrades to the same pass the no-document state
      // already shows.
      img.addEventListener('error', () => {
        figure.remove();
        renderNoDocumentFallback(item);
      });
      const caption = document.createElement('figcaption');
      caption.textContent = state.documentName?.trim() || S.documentLabel;
      figure.append(img, caption);
      root.appendChild(figure);
    } else {
      renderNoDocumentFallback(item);
    }
  }

  render();
  return {
    update(next) {
      if (destroyed) return;
      state = { ...next };
      render();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      void wakeLock.stop();
      root.remove();
    },
  };
}
