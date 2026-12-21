// Lock screen lifeline view: one day's lifeline image, offered as a
// download the traveler sets as wallpaper themselves.
// Framework free, following the trails poster download pattern
// (src/ui/trails.ts): the serialized SVG from core/lifeline.ts is
// handed over through the platform download helper
// (src/ui/download-file.ts), which uses the native share sheet on
// Capacitor and a programmatic anchor click on the web. The app
// never claims to set the wallpaper; the copy says the setting step
// is the traveler's own.

import {
  lifelineFilename,
  lifelineTextFilename,
  renderLifelineText,
  type Lifeline,
} from '../core/lifeline';
import type { Day } from '../core/types';
import { downloadFile } from './download-file';

export const LIFELINE_STRINGS = {
  heading: 'Lock screen lifeline',
  note: 'Your day on one image: the anchors, tonight\u2019s lodging, and the emergency numbers for the country you are in. Download it and set it as your lock screen wallpaper yourself, so it is there even at 1 percent battery.',
  download: 'Download the lifeline (SVG)',
  downloadText: 'Download the lifeline as text (TXT)',
  textNote:
    'The same lifeline as plain text, for a printed slip or a notes app: the anchors, tonight\u2019s lodging and address, and the emergency numbers, with nothing added.',
  aboutSummary: 'About the lifeline',
};

const S = LIFELINE_STRINGS;

export interface LifelineOptions {
  lifeline: Lifeline;
  day: Day;
}

export interface LifelineHandle {
  update: (next: LifelineOptions) => void;
  destroy: () => void;
}

export function mount(container: HTMLElement, options: LifelineOptions): LifelineHandle {
  let state = options;
  let destroyed = false;

  const root = document.createElement('section');
  root.className = 'lifeline';
  root.setAttribute('aria-label', S.heading);
  container.appendChild(root);

  function render(): void {
    if (destroyed) return;
    root.replaceChildren();
    root.dataset.date = state.lifeline.date;

    const heading = document.createElement('h3');
    heading.textContent = S.heading;
    root.appendChild(heading);

    // Inline preview of the rendered lifeline image.
    const preview = document.createElement('div');
    preview.className = 'lifeline__preview';
    preview.innerHTML = state.lifeline.svg;
    root.appendChild(preview);

    const download = document.createElement('button');
    download.type = 'button';
    download.className = 'btn-secondary lifeline__download';
    download.textContent = S.download;
    download.addEventListener('click', () => {
      downloadFile(
        lifelineFilename(state.day),
        state.lifeline.svg,
        'image/svg+xml',
      );
    });
    root.appendChild(download);

    const downloadText = document.createElement('button');
    downloadText.type = 'button';
    downloadText.className = 'btn-secondary lifeline__download-text';
    downloadText.textContent = S.downloadText;
    downloadText.addEventListener('click', () => {
      downloadFile(
        lifelineTextFilename(state.day),
        renderLifelineText(state.lifeline),
        'text/plain',
      );
    });
    root.appendChild(downloadText);

    const details = document.createElement('details');
    details.className = 'lifeline__details';

    const summary = document.createElement('summary');
    summary.textContent = S.aboutSummary;
    details.appendChild(summary);

    const note = document.createElement('p');
    note.className = 'lifeline__note muted';
    note.textContent = S.note;
    details.appendChild(note);

    const textNote = document.createElement('p');
    textNote.className = 'lifeline__text-note muted';
    textNote.textContent = S.textNote;
    details.appendChild(textNote);

    root.appendChild(details);
  }

  render();
  return {
    update(next) {
      if (destroyed) return;
      state = next;
      render();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      root.remove();
    },
  };
}
