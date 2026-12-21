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

export type FilmScene =
  | { kind: 'title'; heading: string; sub: string }
  | { kind: 'frame'; n: number; of: number; frame: FilmFrame }
  | { kind: 'end'; heading: string; sub: string };

/**
 * The nightly film: the roll of film played as scenes. A title, one scene per frame, and an end
 * card that says plainly how much of the day happened. Pure; the player only draws it.
 */
export function filmScenes(frames: readonly FilmFrame[], opts: { dateLabel: string; city: string | null }): FilmScene[] {
  if (frames.length === 0) return [];
  const went = frames.filter((f) => f.developed).length;
  const scenes: FilmScene[] = [
    { kind: 'title', heading: opts.city ? 'A day in ' + opts.city : 'Your day', sub: opts.dateLabel },
  ];
  frames.forEach((frame, i) => scenes.push({ kind: 'frame', n: i + 1, of: frames.length, frame }));
  scenes.push({
    kind: 'end',
    heading: went === frames.length ? 'That was the whole day.' : 'That was the day.',
    sub: went + ' of ' + frames.length + (frames.length === 1 ? ' stop' : ' stops') + ' done.',
  });
  return scenes;
}

/** How long a scene stays up on its own: titles and the end card a little longer than a frame. */
export function sceneMs(s: FilmScene): number {
  return s.kind === 'frame' ? 2400 : 3000;
}
