// "Deleted. Undo": an action happens at once and a bar offers to take it
// back for a few seconds, instead of asking "are you sure?" first. It
// lives on document.body so a re render of the app never removes it.
// One bar at a time: a new one commits the previous action.
import { poseForVoice } from '../core/voice';
import { mascotFigure } from './mascot';


export const UNDO_MS = 8000;

export interface UndoBarOptions {
  message: string;
  /** Restores what was removed. */
  onUndo: () => void | Promise<void>;
  /** Runs once when the window closes without an undo (may be a no op). */
  onCommit?: () => void | Promise<void>;
  ms?: number;
}

interface Active {
  el: HTMLElement;
  timer: ReturnType<typeof setTimeout>;
  commit: () => void;
}

let active: Active | null = null;

/** Close the current bar as committed (used on a new bar and on pagehide). */
export function commitUndoBar(): void {
  active?.commit();
}

export function showUndoBar(opts: UndoBarOptions): void {
  commitUndoBar();
  const el = document.createElement('div');
  el.className = 'undo-bar';
  el.setAttribute('role', 'status');
  const text = document.createElement('span');
  text.className = 'undo-bar__text';
  text.textContent = opts.message;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'undo-bar__btn';
  btn.textContent = 'Undo';
  // The same traveler as every other note, standing the way a changed plan stands.
  const art = mascotFigure(poseForVoice('change'));
  art.classList.add('undo-bar__art');
  el.append(art, text, btn);
  document.body.append(el);
  let done = false;
  const close = (): void => {
    done = true;
    clearTimeout(timer);
    el.remove();
    if (active && active.el === el) active = null;
  };
  const commit = (): void => {
    if (done) return;
    close();
    void opts.onCommit?.();
  };
  const timer = setTimeout(commit, opts.ms ?? UNDO_MS);
  btn.addEventListener('click', () => {
    if (done) return;
    close();
    void opts.onUndo();
  });
  active = { el, timer, commit };
}
