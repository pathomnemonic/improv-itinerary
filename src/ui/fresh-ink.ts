// Ink that dries: a stop title that was just added or changed shows a moment of
// wet ink, then settles. No save path is wired; the module compares what the
// page drew last time for the same screen with what it draws now, so the first
// draw of a screen is always dry and only a later change is wet.
const seen = new Map<string, Map<string, string>>();

export function dryTheInk(root: ParentNode, screen: string = typeof location === 'undefined' ? '' : location.hash.split('?')[0]): number {
  const rows = Array.from(root.querySelectorAll<HTMLElement>('details[data-item]'));
  const now = new Map<string, string>();
  const before = seen.get(screen);
  let wet = 0;
  for (const row of rows) {
    const id = row.dataset.item;
    const title = row.querySelector<HTMLElement>('.plan-row__summary .title');
    if (!id || !title) continue;
    const text = (title.textContent ?? '').trim();
    now.set(id, text);
    if (before && before.get(id) !== text) {
      title.classList.add('ink-wet');
      wet++;
    }
  }
  if (rows.length > 0) seen.set(screen, now);
  return wet;
}
