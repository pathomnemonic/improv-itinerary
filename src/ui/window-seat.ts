// The view from a window seat, drawn while a flight is in the air: a rounded window
// frame, the sky for the hour, slow clouds, the wing, and a small plane on an arc from
// where you took off to where you land. Decoration with the one fact that matters
// (time left); reduced motion keeps it still.
import type { WindowSeat } from '../core/window-seat';

const SKY: Record<WindowSeat['light'], [string, string]> = {
  dawn: ['#f4b58c', '#7fa6c9'],
  day: ['#9fd0f2', '#4f93d1'],
  dusk: ['#f08a5d', '#3b3a74'],
  night: ['#1b2a4a', '#0a1020'],
};

function left(min: number): string {
  if (min >= 120) return Math.floor(min / 60) + ' h ' + (min % 60 ? (min % 60) + ' min' : '').trim();
  return min + ' min';
}

let seatSerial = 0;

export function windowSeatCard(w: WindowSeat): HTMLElement {
  const [top, bottom] = SKY[w.light];
  const uid = 'wseat-' + ++seatSerial;
  const card = document.createElement('section');
  card.className = 'wseat wseat--' + w.light;
  const route = w.from && w.to ? w.from + ' to ' + w.to : w.item.title;
  card.setAttribute('aria-label', 'In the air, ' + route + ', ' + left(w.minutesLeft) + ' to go');
  const x = (8 + w.progress * 84).toFixed(1);
  const y = (30 - Math.sin(w.progress * Math.PI) * 18).toFixed(1);
  card.innerHTML =
    '<svg class="wseat__window" viewBox="0 0 100 64" aria-hidden="true">' +
    '<defs><linearGradient id="' + uid + '-sky" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="' + top + '"/><stop offset="1" stop-color="' + bottom + '"/></linearGradient>' +
    '<clipPath id="' + uid + '-pane"><rect x="26" y="4" width="48" height="56" rx="22"/></clipPath></defs>' +
    '<rect class="wseat__frame" x="22" y="0" width="56" height="64" rx="26"/>' +
    '<g clip-path="url(#' + uid + '-pane)"><rect x="26" y="4" width="48" height="56" fill="url(#' + uid + '-sky)"/>' +
    '<g class="wseat__clouds"><ellipse cx="38" cy="22" rx="10" ry="3"/><ellipse cx="46" cy="20" rx="7" ry="3"/><ellipse cx="62" cy="36" rx="11" ry="3"/><ellipse cx="55" cy="34" rx="6" ry="2.5"/></g>' +
    (w.light === 'night' ? '<g class="wseat__stars"><circle cx="34" cy="14" r=".7"/><circle cx="52" cy="10" r=".6"/><circle cx="66" cy="18" r=".7"/><circle cx="44" cy="28" r=".5"/></g>' : '') +
    '<path class="wseat__wing" d="M26 60 L26 50 Q46 44 74 40 L74 60 Z"/></g>' +
    '<rect class="wseat__shade" x="30" y="4" width="40" height="10" rx="4"/></svg>' +
    '<div class="wseat__words"><p class="wseat__kicker">In the air</p><p class="wseat__route"></p><p class="wseat__left"></p>' +
    '<svg class="wseat__arc" viewBox="0 0 100 36" aria-hidden="true"><path d="M8 30 Q50 -6 92 30"/><circle cx="' + x + '" cy="' + y + '" r="3"/></svg></div>';
  (card.querySelector('.wseat__route') as HTMLElement).textContent = route;
  (card.querySelector('.wseat__left') as HTMLElement).textContent = left(w.minutesLeft) + ' to go';
  return card;
}
