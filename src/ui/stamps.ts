// The stamp page on the Trip tab, and the small celebration when a new city's stamp is earned.
// Everything is built with textContent (city names can come from imported bookings).

import type { Stamp } from '../core/stamps';
import { cityKey } from '../core/trails';

export const STAMP_STRINGS = {
  heading: 'Your stamps',
  empty: 'Stamps appear as your route takes shape.',
  nextCaption: 'Next stamp',
  newStamp: (city: string): string => 'New stamp: ' + city,
  dates: (a: string, b: string): string => (a === b ? fmt(a) : fmt(a) + ' to ' + fmt(b)),
};

function fmt(iso: string): string {
  const d = new Date(iso + 'T00:00:00Z');
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export function stampElement(s: Stamp): HTMLElement {
  const el = document.createElement('li');
  el.className = 'stamp stamp--' + s.shape + ' is-' + s.status + (s.current ? ' is-current' : '');
  el.style.setProperty('--stamp-hue', String(s.hue));
  el.style.setProperty('--stamp-tilt', s.tilt + 'deg');
  const city = document.createElement('span');
  city.className = 'stamp__city';
  city.textContent = s.city;
  const dates = document.createElement('span');
  dates.className = 'stamp__dates';
  dates.textContent = s.status === 'earned' ? STAMP_STRINGS.dates(s.startISO, s.endISO) : s.status === 'next' ? STAMP_STRINGS.nextCaption : fmt(s.startISO);
  el.append(city, dates);
  // The state is words as well as ink: an assistive reader hears it, and so does a reader with no colour.
  el.setAttribute('aria-label', s.city + ', ' + (s.status === 'earned' ? 'visited ' : s.status === 'next' ? 'next, ' : 'later, ') + dates.textContent);
  return el;
}

export function mountStamps(container: HTMLElement, stamps: readonly Stamp[]): void {
  const sec = document.createElement('section');
  sec.className = 'card stamps';
  const h = document.createElement('h2');
  h.textContent = STAMP_STRINGS.heading;
  sec.appendChild(h);
  if (stamps.length === 0) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = STAMP_STRINGS.empty;
    sec.appendChild(p);
  } else {
    const ul = document.createElement('ul');
    ul.className = 'stamps__page plain';
    for (const s of stamps) ul.appendChild(stampElement(s));
    sec.appendChild(ul);
  }
  container.appendChild(sec);
}

const CONFETTI_COLORS = ['#e8503a', '#ffc83d', '#1fb5c4', '#2a7fd4', '#7bc96f', '#f27ab0'];

function reduced(): boolean {
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** A short burst of confetti. Decoration only: skipped entirely for reduced motion. */
export function confetti(host: HTMLElement, pieces = 28): void {
  if (reduced()) return;
  const layer = document.createElement('div');
  layer.className = 'confetti';
  layer.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < pieces; i++) {
    const p = document.createElement('i');
    p.className = 'confetti__piece';
    p.style.setProperty('--x', String(Math.round(Math.random() * 100)));
    p.style.setProperty('--drift', String(Math.round(Math.random() * 120 - 60)));
    p.style.setProperty('--delay', Math.round(Math.random() * 250) + 'ms');
    p.style.setProperty('--spin', String(Math.round(Math.random() * 720 - 360)));
    p.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
    layer.appendChild(p);
  }
  host.appendChild(layer);
  setTimeout(() => layer.remove(), 2200);
}

const SEEN_KEY = 'improv-itinerary.stamps-celebrated';

export function readCelebrated(tripId: string): Set<string> {
  try {
    const raw = (globalThis as { localStorage?: Storage }).localStorage?.getItem(SEEN_KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, string[]>) : {};
    return new Set(Array.isArray(all[tripId]) ? all[tripId] : []);
  } catch {
    return new Set();
  }
}

export function markCelebrated(tripId: string, city: string): void {
  try {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    if (!store) return;
    const raw = store.getItem(SEEN_KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, string[]>) : {};
    const set = new Set(Array.isArray(all[tripId]) ? all[tripId] : []);
    set.add(cityKey(city));
    all[tripId] = [...set];
    store.setItem(SEEN_KEY, JSON.stringify(all));
  } catch {
    // Without storage the stamp simply celebrates again next time.
  }
}

/** The "new stamp" toast: the stamp itself, a line of words, a puff of confetti. Taps away. */
export function celebrateStamp(host: HTMLElement, s: Stamp): void {
  const toast = document.createElement('div');
  toast.className = 'stamp-toast';
  toast.setAttribute('role', 'status');
  const ul = document.createElement('ul');
  ul.className = 'stamps__page plain';
  ul.appendChild(stampElement({ ...s, status: 'earned' }));
  const text = document.createElement('p');
  text.className = 'stamp-toast__text';
  text.textContent = STAMP_STRINGS.newStamp(s.city);
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'stamp-toast__close btn-secondary';
  close.textContent = 'Nice';
  close.addEventListener('click', () => toast.remove());
  toast.append(ul, text, close);
  host.appendChild(toast);
  confetti(host);
  setTimeout(() => toast.remove(), 4500);
}
