// One hold-to-preview card for every list row that is not a plan stop: an idea,
// a to-do, a packing line. The card is built from what the row already says, so
// it never invents a field and cannot drift from the row: its title, its quiet
// line, and the row's own buttons as the actions. Pure: takes plain data.
export interface PeekRowFacts {
  /** The row's visible heading text. */
  title: string;
  /** The row's quiet line (duration, deadline, count), or ''. */
  meta: string;
  /** The row's own buttons, in order: the label a person would read, and its index. */
  buttons: { label: string; index: number }[];
}

export interface PeekCard {
  title: string;
  meta: string;
  actions: { label: string; index: number }[];
}

const MAX_TITLE = 80;
const MAX_ACTIONS = 3;

function clean(s: string, max: number): string {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
}

/** Null when there is nothing worth lifting (no title). */
export function peekCardFor(facts: PeekRowFacts): PeekCard | null {
  const title = clean(facts.title, MAX_TITLE);
  if (!title) return null;
  const seen = new Set<string>();
  const actions: PeekCard['actions'] = [];
  for (const b of facts.buttons) {
    const label = clean(b.label, 40);
    if (!label || seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    actions.push({ label, index: b.index });
    if (actions.length === MAX_ACTIONS) break;
  }
  return { title, meta: clean(facts.meta, 100), actions };
}
