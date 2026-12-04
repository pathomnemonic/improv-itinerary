// The picker behind "Find a photo": a few open licence candidates for an
// item, shown as thumbnails with their credit; the traveler taps one to
// keep it. Nothing is chosen for them and nothing downloads but the small
// previews until they tap.

import type { PhotoCandidate } from '../services/openverse-photos';

export interface PhotoFinderOptions {
  query: string;
  search: (query: string) => Promise<PhotoCandidate[] | 'network'>;
  /** Saves the picked candidate; resolves to the result word. */
  pick: (candidate: PhotoCandidate) => Promise<'added' | 'too-large' | 'network' | 'save'>;
  onDone: () => void;
}

export function mountPhotoFinder(host: HTMLElement, opts: PhotoFinderOptions): HTMLElement {
  const root = document.createElement('section');
  root.className = 'photo-finder';
  root.setAttribute('aria-label', 'Find a photo');
  const head = document.createElement('p');
  head.className = 'photo-finder__head';
  head.textContent = 'Pick a photo for this place';
  const status = document.createElement('p');
  status.className = 'photo-finder__status muted';
  status.setAttribute('role', 'status');
  status.textContent = 'Looking…';
  const grid = document.createElement('div');
  grid.className = 'photo-finder__grid';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'btn-secondary photo-finder__close';
  close.textContent = 'Close';
  close.addEventListener('click', () => {
    root.remove();
    opts.onDone();
  });
  root.append(head, status, grid, close);
  host.after(root);

  void opts.search(opts.query).then((found) => {
    if (!root.isConnected) return;
    if (found === 'network') {
      status.textContent = 'No connection. Try again when you are online.';
      return;
    }
    if (found.length === 0) {
      status.textContent = 'No openly licensed photos found. You can add your own instead.';
      return;
    }
    status.textContent = 'Tap the one you want.';
    for (const c of found) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'photo-finder__pick';
      b.setAttribute('aria-label', 'Use photo: ' + c.title);
      const img = document.createElement('img');
      img.alt = '';
      img.loading = 'lazy';
      img.src = c.thumbUrl;
      const cap = document.createElement('span');
      cap.className = 'photo-finder__credit';
      cap.textContent = c.credit + ' · ' + c.license;
      b.append(img, cap);
      b.addEventListener('click', () => {
        grid.querySelectorAll('button').forEach((x) => ((x as HTMLButtonElement).disabled = true));
        status.textContent = 'Saving…';
        void opts.pick(c).then((r) => {
          if (r === 'added') {
            root.remove();
            opts.onDone();
            return;
          }
          grid.querySelectorAll('button').forEach((x) => ((x as HTMLButtonElement).disabled = false));
          status.textContent =
            r === 'too-large' ? 'That photo is too large. Pick another.' : r === 'network' ? 'Could not download it. Try again.' : 'Could not save it. Pick another.';
        });
      });
      grid.appendChild(b);
    }
  });
  return root;
}
