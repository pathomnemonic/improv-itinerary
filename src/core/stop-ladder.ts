// The stop row ladder, by keyboard: a stop is closed (one line), open (its
// tiles, notes and actions), and on a wide screen also read in the detail
// pane. The same few keys climb and descend it everywhere.
export type LadderStep = 'next' | 'prev' | 'open' | 'close' | null;

export function ladderStep(key: string, isOpen: boolean, inBody: boolean): LadderStep {
  if (inBody) return key === 'Escape' ? 'close' : null;
  if (key === 'ArrowDown') return 'next';
  if (key === 'ArrowUp') return 'prev';
  if (key === 'ArrowRight' && !isOpen) return 'open';
  if ((key === 'ArrowLeft' || key === 'Escape') && isOpen) return 'close';
  return null;
}
