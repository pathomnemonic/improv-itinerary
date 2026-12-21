// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { filmRollFor } from '../src/core/film-roll';
import { filmRollCard } from '../src/ui/film-roll';

const it_ = (id: string, title: string, startMin: number | null, sortOrder: number, status = 'planned', kind = 'stop') =>
  ({ id, title, startMin, sortOrder, status, kind, dayId: 'd', category: 'food' }) as never;

describe('film roll', () => {
  const items = [
    it_('c', 'Late bite', 1200, 3),
    it_('a', 'Walk', 540, 1, 'done'),
    it_('x', 'Gone', 600, 2, 'dropped'),
    it_('u', 'Wander', null, 5),
    it_('b', 'Idea', 700, 4, 'planned', 'bench'),
  ];
  it('orders timed then untimed, skips dropped and bench', () => {
    const f = filmRollFor(items);
    expect(f.map((x) => x.id)).toEqual(['a', 'c', 'u']);
    expect(f[0].developed).toBe(true);
    expect(f[2].time).toBe('');
  });
  it('draws a labelled, focusable strip and nothing for one frame', () => {
    const card = filmRollCard(filmRollFor(items))!;
    expect(card.querySelectorAll('li.film__frame').length).toBe(3);
    expect(card.querySelector('ol')!.tabIndex).toBe(0);
    expect(card.textContent).toContain('Done');
    expect(filmRollCard(filmRollFor([items[0]]))).toBeNull();
  });
});
