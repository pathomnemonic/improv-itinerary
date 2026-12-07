// The "Gestures and shortcuts" card in Settings, plus a quiet one-time hint
// line that appears in a host once and never returns.
import { GESTURES, gestureHint, hintSeen, markHintSeen, resetHints } from '../core/gestures';

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);

export function gestureHelpHtml(): string {
  return (
    '<section class="card gesture-help"><h2>Gestures and shortcuts</h2>' +
    '<p class="muted">Every gesture has a mouse and keyboard way too.</p><dl class="gesture-help__list">' +
    GESTURES.map(
      (g) =>
        '<div class="gesture-help__row"><dt>' + esc(g.where) + '</dt><dd>Touch: ' + esc(g.touch) + '. Mouse: ' + esc(g.mouse) + '. Keyboard: ' + esc(g.keyboard) + '.</dd></div>',
    ).join('') +
    '</dl><p><button type="button" class="btn-tertiary" data-gesture-reset>Show the tips again</button></p></section>'
  );
}

export function wireGestureHelp(root: HTMLElement): void {
  root.querySelector('[data-gesture-reset]')?.addEventListener('click', (e) => {
    resetHints();
    (e.currentTarget as HTMLElement).textContent = 'Tips will show again';
  });
}

/** A one-time tip: shown the first time, marked seen as it appears. */
export function showHintOnce(host: HTMLElement, id: string): void {
  const text = gestureHint(id);
  if (!text || hintSeen(id)) return;
  markHintSeen(id);
  const p = document.createElement('p');
  p.className = 'gesture-hint muted';
  p.textContent = text;
  host.appendChild(p);
  setTimeout(() => p.remove(), 9000);
}
