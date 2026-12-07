// Small celebrations: a card with the walking backpacker and a puff of confetti, for the moments a
// trip is worth a smile (day done, all packed, to-dos cleared, day one). Decoration only: never
// blocks, taps away, skips confetti for reduced motion, and never fires twice for the same key.

import { mascotFigure, type MascotPose } from './mascot';
import { confetti } from './stamps';

export interface Moment {
  /** Stable key; a moment with the same key is shown once per device. */
  key: string;
  text: string;
  pose?: MascotPose;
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

export function showMoment(m: Moment): boolean {
  try {
    const done = seen();
    if (done.has(m.key) || document.querySelector('.stamp-toast')) return false;
    done.add(m.key);
    // Keep the record short: the newest 200 are plenty.
    (globalThis as { localStorage?: Storage }).localStorage?.setItem(SEEN, JSON.stringify([...done].slice(-200)));
    const toast = document.createElement('div');
    toast.className = 'stamp-toast day-done';
    toast.setAttribute('role', 'status');
    const text = document.createElement('p');
    text.className = 'stamp-toast__text';
    text.textContent = m.text;
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'stamp-toast__close btn-secondary';
    close.textContent = 'Nice';
    close.addEventListener('click', () => toast.remove());
    toast.append(mascotFigure(m.pose ?? 'finished'), text, close);
    document.body.appendChild(toast);
    confetti(document.body);
    setTimeout(() => toast.remove(), 5000);
    return true;
  } catch {
    return false;
  }
}
