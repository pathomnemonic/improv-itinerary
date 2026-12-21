// Puts the traveler's spacing and quiet choices on the page as attributes the
// stylesheet reads. Call at startup and whenever either changes.
import { getPrefs } from '../core/prefs';

export function applyDisplayPrefs(doc: Document | undefined = (globalThis as { document?: Document }).document): void {
  if (!doc) return;
  const p = getPrefs();
  const el = doc.documentElement;
  if (!el) return;
  if (p.density === 'standard') el.removeAttribute('data-density');
  else el.setAttribute('data-density', p.density);
  if (p.textSize === 'standard') el.removeAttribute('data-text');
  else el.setAttribute('data-text', p.textSize);
  if (p.quiet) el.setAttribute('data-quiet', 'on');
  else el.removeAttribute('data-quiet');
}
