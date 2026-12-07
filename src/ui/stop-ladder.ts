import { ladderStep } from '../core/stop-ladder';

export function attachStopLadder(root: HTMLElement): () => void {
  const onKey = (e: KeyboardEvent): void => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target as HTMLElement | null;
    const details = t?.closest?.('details.plan-row__details') as HTMLDetailsElement | null;
    if (!details) return;
    const summary = details.querySelector<HTMLElement>('summary');
    const inBody = !!t && t !== summary && !summary?.contains(t);
    if (inBody && t?.matches('input, textarea, select')) return;
    const step = ladderStep(e.key, details.open, inBody);
    if (!step) return;
    e.preventDefault();
    if (step === 'open') details.open = true;
    else if (step === 'close') {
      details.open = false;
      summary?.focus();
    } else {
      const all = Array.from(root.querySelectorAll<HTMLElement>('details.plan-row__details > summary'));
      const next = all[all.indexOf(summary as HTMLElement) + (step === 'next' ? 1 : -1)];
      next?.focus();
    }
  };
  root.addEventListener('keydown', onKey);
  return () => root.removeEventListener('keydown', onKey);
}
