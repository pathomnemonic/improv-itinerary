// A segmented control for two or three short choices: one radiogroup of
// buttons, the chosen one marked aria-checked, arrow keys moving the
// choice. The group element reports its choice as .value (and
// data-value), so a form that reads a select's value reads this the
// same way. Styles are the shared .seg rules.
import { selectionChangedHaptic } from '../services/haptics-capacitor';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function segmentedGroupHtml(
  id: string,
  label: string,
  value: string,
  options: readonly (readonly [string, string])[],
  extraAttr = '',
): string {
  return (
    '<span class="seg-field"><span class="seg-field__label" id="' + id + '-label">' + esc(label) + '</span>' +
    '<span class="seg" role="radiogroup" id="' + id + '" aria-labelledby="' + id + '-label" data-value="' + esc(value) + '" data-seg-group' + (extraAttr ? ' ' + extraAttr : '') + '>' +
    options
      .map(([v, t]) =>
        '<button type="button" role="radio" class="seg__opt" data-seg="' + esc(v) + '" aria-checked="' + (v === value ? 'true' : 'false') + '" tabindex="' + (v === value ? '0' : '-1') + '">' + esc(t) + '</button>')
      .join('') +
    '</span></span>'
  );
}

/** Wires every [data-seg-group] under root: click and arrow keys choose, .value reads the choice. */
export function wireSegmentedGroups(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>('[data-seg-group]').forEach((group) => {
    if ((group as HTMLElement & { __segWired?: boolean }).__segWired) return;
    (group as HTMLElement & { __segWired?: boolean }).__segWired = true;
    Object.defineProperty(group, 'value', { get: () => group.dataset.value ?? '', configurable: true });
    const opts = (): HTMLElement[] => Array.from(group.querySelectorAll<HTMLElement>('.seg__opt'));
    const pick = (btn: HTMLElement | null, focus = false): void => {
      if (!btn || btn.dataset.seg === undefined) return;
      opts().forEach((b) => {
        const on = b === btn;
        b.setAttribute('aria-checked', on ? 'true' : 'false');
        b.tabIndex = on ? 0 : -1;
      });
      group.dataset.value = btn.dataset.seg;
      if (focus) btn.focus();
      void selectionChangedHaptic();
      group.dispatchEvent(new Event('change', { bubbles: true }));
    };
    group.addEventListener('click', (e) => pick((e.target as HTMLElement).closest('.seg__opt')));
    group.addEventListener('keydown', (e) => {
      const k = (e as KeyboardEvent).key;
      if (k !== 'ArrowRight' && k !== 'ArrowLeft' && k !== 'ArrowDown' && k !== 'ArrowUp') return;
      const list = opts();
      const at = list.findIndex((b) => b.getAttribute('aria-checked') === 'true');
      const step = k === 'ArrowRight' || k === 'ArrowDown' ? 1 : -1;
      e.preventDefault();
      pick(list[(at + step + list.length) % list.length], true);
    });
  });
}
