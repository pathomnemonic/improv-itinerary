// A small popup that says what a marker means, opened by a tap, a click
// or Enter/Space on any element carrying data-tip. One document level
// listener serves every surface, so a lock beside a stop, a tag on a
// card or any later marker only needs the attribute. The popup closes on
// the next tap anywhere, on Escape, or on scroll. Presentation only.

let installed = false;
let open: HTMLElement | null = null;

function close(): void {
  if (open) {
    open.remove();
    open = null;
  }
}

function show(anchor: HTMLElement, text: string): void {
  close();
  const tip = document.createElement('div');
  tip.className = 'tip-pop';
  tip.setAttribute('role', 'status');
  tip.textContent = text;
  document.body.appendChild(tip);
  const r = anchor.getBoundingClientRect();
  const w = tip.offsetWidth || 220;
  const vw = document.documentElement.clientWidth || 360;
  const left = Math.max(8, Math.min(vw - w - 8, r.left + r.width / 2 - w / 2));
  const below = r.bottom + 8;
  tip.style.left = left + 'px';
  tip.style.top = below + 'px';
  if (below + (tip.offsetHeight || 48) > (window.innerHeight || 800) - 8) {
    tip.style.top = Math.max(8, r.top - (tip.offsetHeight || 48) - 8) + 'px';
  }
  open = tip;
}

export function installTips(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  document.addEventListener(
    'click',
    (e) => {
      const el = (e.target as HTMLElement | null)?.closest?.('[data-tip]') as HTMLElement | null;
      if (!el) {
        close();
        return;
      }
      // The marker sits inside tappable cards: it explains itself and
      // does not also open or toggle the card.
      e.stopPropagation();
      e.preventDefault();
      if (open && open.dataset.for === el.dataset.tip && open.isConnected) {
        close();
        return;
      }
      show(el, el.getAttribute('data-tip') ?? '');
      if (open) open.dataset.for = el.dataset.tip ?? '';
    },
    true,
  );
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') {
        close();
        return;
      }
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const el = (e.target as HTMLElement | null)?.closest?.('[data-tip]') as HTMLElement | null;
      if (!el) return;
      e.preventDefault();
      e.stopPropagation();
      el.click();
    },
    true,
  );
  window.addEventListener('scroll', close, true);
}
