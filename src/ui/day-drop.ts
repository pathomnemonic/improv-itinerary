// Drag a stop onto a day chip in the Itinerary's day rail to move it to that
// day. Mouse drag and drop; touch and keyboard use "Move to another day" in
// the stop's quick actions. Bookings are never draggable.
const TRAY_TARGETS: readonly { key: 'item-demote' | 'item-drop'; label: string }[] = [
  { key: 'item-demote', label: 'Backup plans' },
  { key: 'item-drop', label: 'Remove' },
];

export function attachDayDrop(root: HTMLElement, onDrop: (itemId: string, dayId: string) => void): () => void {
  // While a stop is being dragged, a tray offers the two other places it can go. A drop presses the
  // very button the row already has (Move to backup plans, Remove), so undo and the consequence line
  // behave exactly as they do from the row. The keyboard and touch way to the same two actions is the
  // row's own buttons and the long press peek.
  let tray: HTMLElement | null = null;
  const showTray = (): void => {
    if (tray || typeof document === 'undefined') return;
    tray = document.createElement('div');
    tray.className = 'drop-tray';
    tray.setAttribute('aria-hidden', 'true');
    for (const t of TRAY_TARGETS) {
      const z = document.createElement('div');
      z.className = 'drop-tray__target drop-tray__target--' + t.key.replace('item-', '');
      z.dataset.tray = t.key;
      z.textContent = t.label;
      tray.append(z);
    }
    document.body.append(tray);
  };
  const hideTray = (): void => {
    tray?.remove();
    tray = null;
  };
  const trayOf = (e: DragEvent): HTMLElement | null =>
    ((e.target as HTMLElement | null)?.closest?.('.drop-tray__target') as HTMLElement | null) ?? null;
  const trayOver = (e: DragEvent): void => {
    const z = trayOf(e);
    if (!z || !e.dataTransfer?.types.includes('text/x-improv-item')) return;
    e.preventDefault();
    z.classList.add('drop-tray__target--over');
  };
  const trayLeave = (e: DragEvent): void => trayOf(e)?.classList.remove('drop-tray__target--over');
  const trayDrop = (e: DragEvent): void => {
    const z = trayOf(e);
    const id = e.dataTransfer?.getData('text/x-improv-item');
    if (!z || !id) return;
    e.preventDefault();
    hideTray();
    const row = document.getElementById('item-' + id);
    (row?.querySelector('[data-action="' + z.dataset.tray + '"]') as HTMLElement | null)?.click();
  };

  const over = (e: DragEvent): void => {
    const chip = (e.target as HTMLElement | null)?.closest?.('.plan-day-rail__day');
    if (!chip || !e.dataTransfer?.types.includes('text/x-improv-item')) return;
    e.preventDefault();
    chip.classList.add('plan-day-rail__day--drop');
  };
  const leave = (e: DragEvent): void => {
    (e.target as HTMLElement | null)?.closest?.('.plan-day-rail__day')?.classList.remove('plan-day-rail__day--drop');
  };
  const drop = (e: DragEvent): void => {
    const chip = (e.target as HTMLElement | null)?.closest?.('.plan-day-rail__day') as HTMLElement | null;
    chip?.classList.remove('plan-day-rail__day--drop');
    const id = e.dataTransfer?.getData('text/x-improv-item');
    if (!chip || !id || !chip.dataset.day) return;
    e.preventDefault();
    onDrop(id, chip.dataset.day);
  };
  const start = (e: DragEvent): void => {
    const row = (e.target as HTMLElement | null)?.closest?.('li.plan-row[draggable="true"]') as HTMLElement | null;
    if (!row || !e.dataTransfer) return;
    e.dataTransfer.setData('text/x-improv-item', row.id.replace(/^item-/, ''));
    e.dataTransfer.effectAllowed = 'move';
    showTray();
  };
  const end = (): void => hideTray();
  // Only a mouse press on a stop's summary (not the time grip) arms the drag, so touch scrolling,
  // the long press and the time drag keep working.
  const arm = (e: PointerEvent): void => {
    const t = e.target as HTMLElement | null;
    const row = t?.closest?.('li.plan-row:not(.plan-row--booking)') as HTMLElement | null;
    if (!row) return;
    const ok = e.pointerType === 'mouse' && !!t?.closest('.plan-row__summary') && !t.closest('.plan-row__grip') && !row.classList.contains('done');
    if (ok) row.setAttribute('draggable', 'true');
    else row.removeAttribute('draggable');
  };
  root.addEventListener('pointerdown', arm as EventListener);
  root.addEventListener('dragstart', start as EventListener);
  root.addEventListener('dragover', over as EventListener);
  root.addEventListener('dragleave', leave as EventListener);
  root.addEventListener('drop', drop as EventListener);
  root.addEventListener('dragend', end);
  document.addEventListener('dragover', trayOver as EventListener);
  document.addEventListener('dragleave', trayLeave as EventListener);
  document.addEventListener('drop', trayDrop as EventListener);
  return () => {
    hideTray();
    root.removeEventListener('dragend', end);
    document.removeEventListener('dragover', trayOver as EventListener);
    document.removeEventListener('dragleave', trayLeave as EventListener);
    document.removeEventListener('drop', trayDrop as EventListener);
    root.removeEventListener('pointerdown', arm as EventListener);
    root.removeEventListener('dragstart', start as EventListener);
    root.removeEventListener('dragover', over as EventListener);
    root.removeEventListener('dragleave', leave as EventListener);
    root.removeEventListener('drop', drop as EventListener);
  };
}
