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

import { filmScenes, sceneMs } from '../src/core/film-roll';
import { playFilm } from '../src/ui/film-roll';

describe('nightly film', () => {
  const frames = filmRollFor([it_('a', 'Walk', 540, 1, 'done'), it_('c', 'Dinner', 1200, 2)]);
  it('builds title, one scene per frame and an honest end card', () => {
    const s = filmScenes(frames, { dateLabel: 'Fri, May 14', city: 'Lisbon' });
    expect(s.map((x) => x.kind)).toEqual(['title', 'frame', 'frame', 'end']);
    expect(s[0]).toMatchObject({ heading: 'A day in Lisbon' });
    expect(s[3]).toMatchObject({ sub: '1 of 2 stops done.' });
    expect(sceneMs(s[1])).toBeLessThan(sceneMs(s[0]) + 1);
    expect(filmScenes([], { dateLabel: '', city: null })).toEqual([]);
  });
  it('plays on keys, never auto-advances when motion is reduced, and closes on Escape', () => {
    (globalThis as { matchMedia?: unknown }).matchMedia = () => ({ matches: true });
    playFilm(filmScenes(frames, { dateLabel: 'd', city: null }));
    const dlg = document.querySelector('.film-player')!;
    expect(dlg.getAttribute('role')).toBe('dialog');
    expect(dlg.querySelector('.film-player__title')!.textContent).toBe('Your day');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(dlg.querySelector('.film-player__title')!.textContent).toBe('Walk');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('.film-player')).toBeNull();
  });
});
