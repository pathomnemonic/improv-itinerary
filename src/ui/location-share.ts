// Share where I am: one quiet sheet, opened from Today's "Share status" button
// (which names the moment when there is one), and the page the recipient
// opens. Presentation only: the rules live in core/location-share.ts.
import {
  describeLocation,
  distanceLabel,
  isValidFix,
  smsUrl,
  type Fix,
  type LocationPayload,
  type ShareEnd,
  type SharePrecision,
  type ShareSession,
  type Moment,
} from '../core/location-share';
import { registerBackClose } from './modal';
import { minutesToLabel } from '../core/time';
import type { LocationShareService } from '../services/location-share';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ---------- the page the recipient opens ----------

export function locationViewHtml(p: LocationPayload, nowMs: number): string {
  const v = describeLocation(p, nowMs);
  return (
    '<main class="locview locview--' + v.state + '"><section class="locview__card" aria-live="polite">' +
    '<p class="locview__kicker">Improv Itinerary</p>' +
    '<h1 class="locview__headline">' + esc(v.headline) + '</h1>' +
    (v.detail ? '<p class="locview__detail">' + esc(v.detail) + '</p>' : '') +
    (v.showMap
      ? '<p class="locview__actions"><a class="btn-primary" href="' + esc(v.mapUrl) + '" rel="noopener">Open in Maps</a>' +
        ' <a class="btn-secondary" href="' + esc(v.osmUrl) + '" rel="noopener">OpenStreetMap</a></p>'
      : '') +
    '<p class="locview__fine">This page was sent to you directly. It holds no account and nothing is stored; it expires by itself.</p>' +
    '</section></main>'
  );
}

export function locationErrorHtml(): string {
  return (
    '<main class="locview locview--expired"><section class="locview__card">' +
    '<p class="locview__kicker">Improv Itinerary</p><h1 class="locview__headline">This link cannot be opened</h1>' +
    '<p class="locview__detail">It may be cut short, edited, or too old. Ask the person to send it again.</p></section></main>'
  );
}

// ---------- the sheet ----------

export interface ShareContext {
  tripId: string;
  /** The stop the plan has them at, or the next one. */
  place: string | null;
  next: string | null;
  nextMin: number | null;
  /** Where "until I arrive" ends, when the next stop has a pin. */
  destination: (Fix | { lat: number; lng: number }) & { title?: string } | null;
  destinationTitle: string | null;
  dayEndMs: number | null;
  tzOffsetMin: number | null;
  from: string | null;
  contacts: { name: string; phone: string }[];
  moment: Moment | null;
  /** The plain status line, with no position (the original Share status). */
  statusText: string | null;
}

export interface ShareDeps {
  service: LocationShareService;
  /** An explicit tap may ask for permission. */
  getFix: () => Promise<Fix | null>;
  /** Estimated minutes to the next stop from here, or null. */
  etaFrom: (fix: Fix) => number | null;
  /** Hand text to the share sheet (or copy it). */
  deliver: (text: string, phone: string | null) => Promise<void>;
  newId: () => string;
  /** Called when the sheet closes, so Today can show the sharing state. */
  onClose?: () => void;
  context: () => ShareContext;
}

const LAST_KEY = 'improv-itinerary.location-share.prefs';

function readPrefs(): { end: ShareEnd; precision: SharePrecision; name: string; phone: string } {
  try {
    const p = JSON.parse(localStorage.getItem(LAST_KEY) ?? '{}') as Record<string, unknown>;
    return {
      end: p.end === 'hour' || p.end === 'day' || p.end === 'arrive' ? p.end : 'arrive',
      precision: p.precision === 'exact' ? 'exact' : 'area',
      name: typeof p.name === 'string' ? p.name : '',
      phone: typeof p.phone === 'string' ? p.phone : '',
    };
  } catch {
    return { end: 'arrive', precision: 'area', name: '', phone: '' };
  }
}
function savePrefs(p: { end: ShareEnd; precision: SharePrecision; name: string; phone: string }): void {
  try {
    localStorage.setItem(LAST_KEY, JSON.stringify(p));
  } catch {
    // Not remembered; the sheet still works.
  }
}

export function readShareRecipient(): string | null {
  return readPrefs().name.trim() || null;
}

/** A short, quiet notice that clears itself. */
export function flashNotice(text: string): void {
  const el = document.createElement('p');
  el.className = 'locnotice';
  el.setAttribute('role', 'status');
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 7000);
}

function sessionLine(s: ShareSession): string {
  const until = new Date(Date.parse(s.endsAtISO));
  const hhmm = until.getHours() * 60 + until.getMinutes();
  const who = s.recipientName ? ' with ' + s.recipientName : '';
  const how = s.end === 'arrive' && s.destination ? 'until you reach ' + s.destination.title + ' (or ' + minutesToLabel(hhmm) + ')' : 'until ' + minutesToLabel(hhmm);
  return 'Sharing' + who + ' ' + how + '.';
}

export function sheetHtml(ctx: ShareContext, active: ShareSession | null, note: string): string {
  const prefs = readPrefs();
  const canArrive = ctx.destination !== null && ctx.destinationTitle !== null;
  const end: ShareEnd = prefs.end === 'arrive' && !canArrive ? 'hour' : prefs.end;
  const chip = (group: string, val: string, label: string, on: boolean): string =>
    '<label class="locsheet__chip"><input type="radio" name="' + group + '" value="' + val + '"' + (on ? ' checked' : '') + ' /><span>' + esc(label) + '</span></label>';
  const contactOptions = ctx.contacts
    .map((c) => '<option value="' + esc(c.phone) + '" data-name="' + esc(c.name) + '">' + esc(c.name) + '</option>')
    .join('');
  return (
    '<div class="locsheet__backdrop" data-loc-close></div>' +
    '<section class="locsheet__panel" role="dialog" aria-modal="true" aria-labelledby="locsheet-title">' +
    '<header class="locsheet__head"><h2 id="locsheet-title">Share where I am</h2>' +
    '<button type="button" class="btn-tertiary" data-loc-close aria-label="Close">Close</button></header>' +
    (note ? '<p class="locsheet__note" role="status">' + esc(note) + '</p>' : '') +
    (active
      ? '<p class="locsheet__active">' + esc(sessionLine(active)) + '</p>' +
        '<p class="locsheet__row"><button type="button" class="btn-primary" data-loc-update>Send an update</button> ' +
        '<button type="button" class="btn-secondary" data-loc-stop>Stop sharing</button></p>'
      : '<p class="muted locsheet__lead">Your phone makes a link with where you are. It stays on this page and the one you send it to; nothing is uploaded, and it expires by itself.</p>' +
        (ctx.moment
          ? '<p class="locsheet__row"><button type="button" class="btn-secondary" data-loc-moment>' + esc(ctx.moment.label) + '</button></p>'
          : '') +
        '<fieldset class="locsheet__group"><legend>For how long</legend>' +
        (canArrive ? chip('end', 'arrive', 'Until I reach ' + (ctx.destinationTitle as string), end === 'arrive') : '') +
        chip('end', 'hour', 'One hour', end === 'hour') +
        chip('end', 'day', 'Rest of today', end === 'day') +
        '</fieldset>' +
        '<fieldset class="locsheet__group"><legend>How exact</legend>' +
        chip('precision', 'area', 'Nearby (about 1 km)', prefs.precision === 'area') +
        chip('precision', 'exact', 'Exactly where I am', prefs.precision === 'exact') +
        '</fieldset>' +
        '<div class="locsheet__who"><label>For <input type="text" id="locsheet-name" autocomplete="off" maxlength="60" placeholder="Name (optional)" value="' + esc(prefs.name) + '" /></label>' +
        (ctx.contacts.length
          ? '<label>From your contacts <select id="locsheet-contact" autocomplete="off"><option value="">Choose</option>' + contactOptions + '</select></label>'
          : '') +
        '<label>Number for a text <input type="tel" id="locsheet-phone" autocomplete="off" maxlength="30" placeholder="Optional" value="' + esc(prefs.phone) + '" /></label></div>' +
        '<p class="locsheet__row"><button type="button" class="btn-primary" data-loc-start>Send my location</button></p>' +
        (ctx.statusText
          ? '<p class="locsheet__row"><button type="button" class="btn-tertiary" data-loc-status>Send only a status, no location</button></p>'
          : '')) +
    '</section>'
  );
}

/** Open the sheet. Returns a function that closes it. */
export function openShareSheet(deps: ShareDeps): () => void {
  const host = document.createElement('div');
  host.className = 'locsheet';
  document.body.appendChild(host);
  let note = '';
  const close = (): void => {
    if (!host.isConnected) return;
    host.remove();
    deps.onClose?.();
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('hashchange', close);
    unregisterBack();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);
  window.addEventListener('hashchange', close);
  const unregisterBack = registerBackClose(close);

  const draw = (): void => {
    host.innerHTML = sheetHtml(deps.context(), deps.service.current(), note);
    host.querySelector<HTMLElement>('button, input')?.focus();
  };

  const radio = (name: string): string =>
    (host.querySelector<HTMLInputElement>('input[name="' + name + '"]:checked')?.value ?? '') as string;

  const sendNow = async (s: ShareSession, text0?: string): Promise<void> => {
    const ctx = deps.context();
    const fix = await deps.getFix();
    if (!isValidFix(fix)) {
      note = 'No location yet. Check that location is allowed for this app, then try again.';
      draw();
      return;
    }
    const eta = deps.etaFrom(fix);
    const r = await deps.service.send(s, fix, {
      from: ctx.from,
      place: ctx.place,
      next: ctx.next,
      nextMin: ctx.nextMin,
      etaMin: eta,
      tzOffsetMin: ctx.tzOffsetMin,
    });
    if (!r) {
      note = 'Could not build the message.';
      draw();
      return;
    }
    await deps.deliver(text0 ? text0 + '\n' + r.text : r.text, s.recipientPhone);
    note = 'Sent. It expires by itself; you can stop it any time.';
    draw();
  };

  host.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-loc-close]')) {
      close();
      return;
    }
    const ctx = deps.context();
    if (t.closest('[data-loc-stop]')) {
      deps.service.stop();
      note = 'Stopped. The last link still opens until it expires, but it will not update.';
      draw();
      return;
    }
    if (t.closest('[data-loc-update]')) {
      const s = deps.service.current();
      if (s) await sendNow(s);
      return;
    }
    if (t.closest('[data-loc-status]') && ctx.statusText) {
      await deps.deliver(ctx.statusText, null);
      return;
    }
    if (t.closest('[data-loc-start]') || t.closest('[data-loc-moment]')) {
      const asMoment = !!t.closest('[data-loc-moment]');
      const end = (radio('end') || 'hour') as ShareEnd;
      const precision = (radio('precision') || 'area') as SharePrecision;
      const name = host.querySelector<HTMLInputElement>('#locsheet-name')?.value.trim() ?? '';
      const phone = host.querySelector<HTMLInputElement>('#locsheet-phone')?.value.trim() ?? '';
      savePrefs({ end: end === 'arrive' || end === 'day' || end === 'hour' ? end : 'hour', precision, name, phone });
      const dest = ctx.destination && ctx.destinationTitle
        ? { lat: ctx.destination.lat, lng: ctx.destination.lng, title: ctx.destinationTitle }
        : null;
      const s = deps.service.start({
        id: deps.newId(),
        tripId: ctx.tripId,
        dayEndMs: ctx.dayEndMs,
        end,
        precision,
        destination: dest,
        recipientName: name || null,
        recipientPhone: phone || null,
      });
      await sendNow(s, asMoment && ctx.moment ? ctx.moment.text : undefined);
      return;
    }
  });
  host.addEventListener('change', (e) => {
    const sel = e.target as HTMLSelectElement;
    if (sel.id !== 'locsheet-contact') return;
    const opt = sel.selectedOptions[0];
    const name = host.querySelector<HTMLInputElement>('#locsheet-name');
    const phone = host.querySelector<HTMLInputElement>('#locsheet-phone');
    if (opt && opt.value) {
      if (phone) phone.value = opt.value;
      if (name && !name.value) name.value = opt.dataset.name ?? '';
    }
  });
  draw();
  return close;
}

// A small helper the app uses for the "text it" route.
export { smsUrl, distanceLabel };
