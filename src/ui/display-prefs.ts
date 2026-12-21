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
  const flag = (name: string, on: boolean, value: string): void => {
    if (on) el.setAttribute(name, value);
    else el.removeAttribute(name);
  };
  flag('data-contrast', p.contrast === 'high', 'high');
  flag('data-motion', p.motion === 'calm', 'calm');
  flag('data-surfaces', p.surfaces === 'plain', 'plain');
  flag('data-targets', p.targets === 'large', 'large');
  if (p.quiet) el.setAttribute('data-quiet', 'on');
  else el.removeAttribute('data-quiet');
}
