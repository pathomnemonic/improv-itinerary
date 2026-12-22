// Moments: the app's small celebrations, drawn IN the page as a card that is part of the screen, not a
// pop-up. A card belongs to a state (the day has ended, you arrived somewhere new, everything is
// packed), so it is there whenever that is true and gone when it is not: nothing to dismiss, nothing
// that blocks. Confetti is a one-time puff, skipped for reduced motion and for the Quiet and Off
// celebration settings. The words always state the facts behind the mood.

import { getPrefs } from '../core/prefs';
import type { Stamp } from '../core/stamps';
import { mascotFigure, type MascotPose } from './mascot';
import { playHaptic } from '../services/haptics-capacitor';
import { confetti, stampElement } from './stamps';

export interface MomentCardOptions {
  pose: MascotPose;
  title: string;
  detail?: string;
  /** Mood accent: great and arrival glow warm, tired and rough stay soft and cool. */
  tone?: 'bright' | 'soft';
  stamp?: Stamp;
  href?: string;
  hrefLabel?: string;
}

export function celebrationsOn(): boolean {
  return getPrefs().celebrations !== 'off' && !getPrefs().quiet;
}

export function momentCard(o: MomentCardOptions): HTMLElement {
  const card = document.createElement('section');
  card.className = 'moment-card moment-card--' + (o.tone ?? 'bright');
  card.setAttribute('aria-label', o.title);
  const art = document.createElement('div');
  art.className = 'moment-card__art';
  if (o.stamp) {
    const ul = document.createElement('ul');
    ul.className = 'stamps__page plain';
    ul.appendChild(stampElement({ ...o.stamp, status: 'earned' }));
    art.appendChild(ul);
  } else {
    art.appendChild(mascotFigure(o.pose));
  }
  const words = document.createElement('div');
  words.className = 'moment-card__words';
  const h = document.createElement('h2');
  h.className = 'moment-card__title';
  h.textContent = o.title;
  words.appendChild(h);
  if (o.detail) {
    const p = document.createElement('p');
    p.className = 'moment-card__detail';
    p.textContent = o.detail;
    words.appendChild(p);
  }
  if (o.href && o.hrefLabel) {
    const a = document.createElement('a');
    a.className = 'moment-card__link';
    a.href = o.href;
    a.textContent = o.hrefLabel;
    words.appendChild(a);
  }
  card.append(art, words);
  return card;
}

const SEEN = 'improv-itinerary.moments-seen';

function seen(): Set<string> {
  try {
    const raw = (globalThis as { localStorage?: Storage }).localStorage?.getItem(SEEN);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

/** A single puff of confetti the first time a moment is shown on this device. */
export function puffOnce(key: string, host: HTMLElement): void {
  try {
    if (getPrefs().celebrations !== 'full') return;
    const done = seen();
    if (done.has(key)) return;
    done.add(key);
    (globalThis as { localStorage?: Storage }).localStorage?.setItem(SEEN, JSON.stringify([...done].slice(-200)));
    landStamp(host);
    confetti(host);
  } catch {
    // Decoration only.
  }
}

/** A new stamp presses into the page: it drops from above, lands with a squash, the ink spreads and
 *  settles, a ring spreads in the paper, and the phone gives one soft thump at the moment of contact.
 *  Only on the first showing (the caller's seen key), so a redraw never replays it; with reduced motion
 *  the stamp is simply there, and no thump is played. */
export function landStamp(host: HTMLElement): void {
  const stamp = host.querySelector<HTMLElement>('.stamp');
  if (!stamp) return;
  try {
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  } catch {
    return;
  }
  stamp.classList.add('stamp--landing');
  host.classList.add('moment-card--landing');
  setTimeout(() => void playHaptic('arrival'), STAMP_CONTACT_MS);
}

/** When, in the landing animation, the stamp touches the paper (ms). Keep in step with stamp-land in the stylesheet. */
export const STAMP_CONTACT_MS = 400;
