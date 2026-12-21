// The day as a roll of film: sprocket holes along both edges, a frame per stop.
// Developed frames (done stops) carry their category colour; unfinished ones stay
// pale. Scrolls sideways with a thumb or the arrow keys; every frame says its
// words, so colour is never the only signal.
import type { FilmFrame } from '../core/film-roll';

export function filmRollCard(frames: readonly FilmFrame[]): HTMLElement | null {
  if (frames.length < 2) return null;
  const card = document.createElement('section');
  card.className = 'film';
  card.setAttribute('aria-label', 'Your day, frame by frame');
  const h = document.createElement('p');
  h.className = 'film__label';
  h.textContent = 'Your day, frame by frame';
  const strip = document.createElement('ol');
  strip.className = 'film__strip';
  strip.tabIndex = 0;
  strip.setAttribute('aria-label', frames.length + ' frames');
  frames.forEach((f, i) => {
    const li = document.createElement('li');
    li.className = 'film__frame' + (f.developed ? ' film__frame--developed' : '');
    li.dataset.cat = f.category;
    const n = document.createElement('span');
    n.className = 'film__n';
    n.textContent = String(i + 1);
    const t = document.createElement('span');
    t.className = 'film__title';
    t.textContent = f.title;
    li.append(n, t);
    if (f.time) {
      const when = document.createElement('span');
      when.className = 'film__when';
      when.textContent = f.time;
      li.appendChild(when);
    }
    if (f.developed) {
      const done = document.createElement('span');
      done.className = 'film__state';
      done.textContent = 'Done';
      li.appendChild(done);
    }
    strip.appendChild(li);
  });
  strip.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      strip.scrollBy({ left: (e.key === 'ArrowRight' ? 1 : -1) * 160, behavior: 'smooth' });
    }
  });
  card.append(h, strip);
  return card;
}
