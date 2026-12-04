// Lock screen lifeline view: one day's lifeline image, offered as a
// download the traveler sets as wallpaper themselves.
// Framework free, following the trails poster download pattern
// (src/ui/trails.ts): the serialized SVG from core/lifeline.ts is
// handed over as an object URL where the platform offers one, a data
// URI elsewhere. The app never claims to set the wallpaper; the copy
// says the setting step is the traveler's own.

import {
  lifelineFilename,
  lifelineTextFilename,
  renderLifelineText,
  type Lifeline,
} from '../core/lifeline';
import type { Day } from '../core/types';

export const LIFELINE_STRINGS = {
  heading: 'Lock screen lifeline',
  note: 'Your day on one image: the anchors, tonight\u2019s lodging, and the local emergency number. Download it and set it as your lock screen wallpaper yourself, so it is there even at 1 percent battery.',
  download: 'Download the lifeline (SVG)',
  downloadText: 'Download the lifeline as text (TXT)',
  textNote:
    'The same lifeline as plain text, for a printed slip or a notes app: the anchors, tonight\u2019s lodging and address, and the emergency numbers, with nothing added.',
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
  let objectUrls: string[] = [];

  const root = document.createElement('section');
  root.className = 'lifeline';
  root.setAttribute('aria-label', S.heading);
  container.appendChild(root);

  function dropObjectUrl(): void {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      for (const url of objectUrls) URL.revokeObjectURL(url);
    }
    objectUrls = [];
  }

  function blobHref(content: string, type: string, dataPrefix: string): string {
    if (
      typeof Blob !== 'undefined' &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function'
    ) {
      const url = URL.createObjectURL(new Blob([content], { type }));
      objectUrls.push(url);
      return url;
    }
    return dataPrefix + encodeURIComponent(content);
  }

  function downloadHref(svg: string): string {
    return blobHref(svg, 'image/svg+xml', 'data:image/svg+xml;charset=utf-8,');
  }

  function downloadTextHref(text: string): string {
    return blobHref(text, 'text/plain', 'data:text/plain;charset=utf-8,');
  }

  function render(): void {
    if (destroyed) return;
    dropObjectUrl();
    root.replaceChildren();
    root.dataset.date = state.lifeline.date;

    const heading = document.createElement('h3');
    heading.textContent = S.heading;
    root.appendChild(heading);

    const note = document.createElement('p');
    note.className = 'lifeline__note muted';
    note.textContent = S.note;
    root.appendChild(note);

    const download = document.createElement('a');
    download.className = 'lifeline__download';
    download.textContent = S.download;
    download.setAttribute('download', lifelineFilename(state.day));
    download.setAttribute('href', downloadHref(state.lifeline.svg));
    root.appendChild(download);

    const textNote = document.createElement('p');
    textNote.className = 'lifeline__text-note muted';
    textNote.textContent = S.textNote;
    root.appendChild(textNote);

    const downloadText = document.createElement('a');
    downloadText.className = 'lifeline__download-text';
    downloadText.textContent = S.downloadText;
    downloadText.setAttribute('download', lifelineTextFilename(state.day));
    downloadText.setAttribute('href', downloadTextHref(renderLifelineText(state.lifeline)));
    root.appendChild(downloadText);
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
      dropObjectUrl();
      root.remove();
    },
  };
}
