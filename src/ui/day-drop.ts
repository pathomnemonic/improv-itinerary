// Drag a stop onto a day chip in the Itinerary's day rail to move it to that
// day. Mouse drag and drop; touch and keyboard use "Move to another day" in
// the stop's quick actions. Bookings are never draggable.
export function attachDayDrop(root: HTMLElement, onDrop: (itemId: string, dayId: string) => void): () => void {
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
  };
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
  return () => {
    root.removeEventListener('pointerdown', arm as EventListener);
    root.removeEventListener('dragstart', start as EventListener);
    root.removeEventListener('dragover', over as EventListener);
    root.removeEventListener('dragleave', leave as EventListener);
    root.removeEventListener('drop', drop as EventListener);
  };
}
