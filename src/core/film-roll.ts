// The day as a roll of film: one frame per stop, in the order the day went, so an
// evening reads as a strip you can run a thumb along. Frames come straight from
// the day's own items (timed first, then untimed in plan order); a dropped stop
// is not a frame, a skipped-in-the-moment one is not either. Nothing invented.
import { categoryOf } from './item-category';
import type { Item, ItemCategory } from './types';
import { minutesToLabel } from './time';

export interface FilmFrame {
  id: string;
  title: string;
  /** "9:40 AM", or '' for an untimed stop. */
  time: string;
  category: ItemCategory;
  /** A finished stop is "developed"; a planned one is still blank. */
  developed: boolean;
}

export function filmRollFor(dayItems: readonly Item[]): FilmFrame[] {
  const live = dayItems.filter((i) => i.status !== 'dropped' && i.kind !== 'bench');
  const timed = live.filter((i) => i.startMin !== null).sort((a, b) => (a.startMin as number) - (b.startMin as number) || a.sortOrder - b.sortOrder);
  const untimed = live.filter((i) => i.startMin === null).sort((a, b) => a.sortOrder - b.sortOrder);
  return [...timed, ...untimed].map((i) => ({
    id: i.id,
    title: i.title,
    time: i.startMin === null ? '' : minutesToLabel(i.startMin),
    category: categoryOf(i),
    developed: i.status === 'done',
  }));
}
