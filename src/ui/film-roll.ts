// The day as a roll of film: sprocket holes along both edges, a frame per stop.
// Developed frames (done stops) carry their category colour; unfinished ones stay
// pale. Scrolls sideways with a thumb or the arrow keys; every frame says its
// words, so colour is never the only signal.
import { filmScenes, sceneMs, type FilmFrame, type FilmScene } from '../core/film-roll';

export function filmRollCard(frames: readonly FilmFrame[], opts?: { dateLabel: string; city: string | null }): HTMLElement | null {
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
  if (opts) {
    const play = document.createElement('button');
    play.type = 'button';
    play.className = 'btn-secondary film__play';
    play.textContent = 'Play the day';
    play.addEventListener('click', () => playFilm(filmScenes(frames, opts)));
    card.appendChild(play);
  }
  return card;
}

function reducedMotion(): boolean {
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** The player: a full screen dialog that plays the scenes by itself (unless motion is reduced) and always answers to the keys. */
export function playFilm(scenes: readonly FilmScene[]): void {
  if (scenes.length === 0) return;
  const prevFocus = document.activeElement as HTMLElement | null;
  const dlg = document.createElement('div');
  dlg.className = 'film-player';
  dlg.setAttribute('role', 'dialog');
  dlg.setAttribute('aria-modal', 'true');
  dlg.setAttribute('aria-label', 'Your day, played back');
  const stage = document.createElement('div');
  stage.className = 'film-player__stage';
  stage.setAttribute('aria-live', 'polite');
  const bar = document.createElement('div');
  bar.className = 'film-player__bar';
  const mk = (label: string, cls: string): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn-secondary ' + cls;
    b.textContent = label;
    return b;
  };
  const prev = mk('Back', 'film-player__prev');
  const toggle = mk(reducedMotion() ? 'Play' : 'Pause', 'film-player__toggle');
  const next = mk('Next', 'film-player__next');
  const close = mk('Close', 'film-player__close');
  bar.append(prev, toggle, next, close);
  const progress = document.createElement('div');
  progress.className = 'film-player__progress';
  scenes.forEach(() => progress.appendChild(document.createElement('span')));
  dlg.append(progress, stage, bar);

  let i = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let playing = !reducedMotion();
  const clear = (): void => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  const show = (): void => {
    clear();
    const s = scenes[i];
    stage.replaceChildren();
    stage.dataset.kind = s.kind;
    const line = (cls: string, text: string): void => {
      const p = document.createElement('p');
      p.className = cls;
      p.textContent = text;
      stage.appendChild(p);
    };
    if (s.kind === 'frame') {
      stage.dataset.cat = s.frame.category;
      stage.classList.toggle('film-player__stage--developed', s.frame.developed);
      line('film-player__n', s.n + ' of ' + s.of);
      line('film-player__title', s.frame.title);
      if (s.frame.time) line('film-player__when', s.frame.time);
      line('film-player__state', s.frame.developed ? 'Done' : 'Planned, not marked done');
    } else {
      delete stage.dataset.cat;
      stage.classList.remove('film-player__stage--developed');
      line('film-player__title', s.heading);
      line('film-player__when', s.sub);
    }
    Array.from(progress.children).forEach((c, k) => c.classList.toggle('is-on', k <= i));
    prev.disabled = i === 0;
    next.disabled = i === scenes.length - 1;
    if (playing && i < scenes.length - 1) timer = setTimeout(() => go(1), sceneMs(s));
    else if (i === scenes.length - 1) {
      playing = false;
      toggle.textContent = 'Replay';
    }
  };
  const go = (d: number): void => {
    i = Math.max(0, Math.min(scenes.length - 1, i + d));
    show();
  };
  const shut = (): void => {
    clear();
    document.removeEventListener('keydown', onKey, true);
    dlg.remove();
    prevFocus?.focus?.();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      shut();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      go(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      go(-1);
    } else if (e.key === ' ' && document.activeElement?.tagName !== 'BUTTON') {
      e.preventDefault();
      toggle.click();
    }
  };
  toggle.addEventListener('click', () => {
    if (i === scenes.length - 1) i = 0;
    playing = toggle.textContent !== 'Pause';
    toggle.textContent = playing ? 'Pause' : 'Play';
    show();
  });
  prev.addEventListener('click', () => go(-1));
  next.addEventListener('click', () => go(1));
  close.addEventListener('click', shut);
  dlg.addEventListener('click', (e) => {
    if (e.target === stage) go(1);
  });
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(dlg);
  show();
  close.focus();
}
