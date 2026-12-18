// The passport check on the Trip tab: one date the traveler types in (it stays on this device and
// never syncs or shares), and the plain-word findings from the passport watch beneath it.

import { passportFindings } from '../core/passport-watch';

const KEY = 'improv-itinerary.passport-expiry';

function store(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function readPassportExpiry(s: Pick<Storage, 'getItem'> | null = store()): string {
  try {
    const v = s?.getItem(KEY) ?? '';
    return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
  } catch {
    return '';
  }
}

export function savePassportExpiry(v: string, s: Pick<Storage, 'setItem' | 'removeItem'> | null = store()): void {
  try {
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) s?.setItem(KEY, v);
    else s?.removeItem(KEY);
  } catch {
    // A device that refuses storage keeps no date.
  }
}

export function passportCard(trip: { endDate: string; destinations: readonly string[] }, onChange: () => void): HTMLElement {
  const card = document.createElement('section');
  card.className = 'card passport-card';
  const h = document.createElement('h2');
  h.textContent = 'Is your passport good enough?';
  card.appendChild(h);
  const expiry = readPassportExpiry();
  const lines = document.createElement('div');
  lines.className = 'passport-card__lines';
  const found = expiry ? passportFindings({ expiryISO: expiry, tripEndISO: trip.endDate, destinations: trip.destinations }) : [];
  const say = (text: string, cls: string): void => {
    const p = document.createElement('p');
    p.className = cls;
    p.textContent = text;
    lines.appendChild(p);
  };
  if (!expiry) say('Enter the date your passport expires and we will check it against this trip. It stays on this device.', 'muted');
  else if (!found.length) say('Your passport covers this trip with room to spare.', 'passport-card__ok');
  else for (const f of found) say(f.text, 'passport-card__' + f.severity);
  card.appendChild(lines);
  const label = document.createElement('label');
  label.className = 'passport-card__field';
  label.textContent = 'Passport expiry date';
  const input = document.createElement('input');
  input.type = 'date';
  input.value = expiry;
  input.setAttribute('autocomplete', 'off');
  label.appendChild(input);
  card.appendChild(label);
  input.addEventListener('change', () => {
    savePassportExpiry(input.value);
    onChange();
  });
  return card;
}
