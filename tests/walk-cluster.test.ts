import { describe, expect, it } from 'vitest';
import { companionsNear, companionsWords } from '../src/core/walk-cluster';

const idea = (id: string, lat: number | null, lng: number | null, dur: number | null = 60, status = 'planned') =>
  ({ id, title: id, kind: 'bench', status, durationMin: dur, ...(lat === null ? {} : { coords: { lat, lng } }) }) as never;

describe('walkable together', () => {
  const pick = idea('Castle', 38.7139, -9.1334);
  it('finds ideas a short walk away that still fit, nearest first', () => {
    const near = idea('Viewpoint', 38.7150, -9.1334); // ~120 m
    const mid = idea('Cafe', 38.7190, -9.1334); // ~560 m
    const far = idea('Beach', 38.6500, -9.2000);
    const r = companionsNear(pick, [pick, far, mid, near], 180);
    expect(r.map((c) => c.item.id)).toEqual(['Viewpoint', 'Cafe']);
    expect(r[0].walkMin).toBeLessThan(r[1].walkMin);
  });
  it('respects the time left, counting the pick itself', () => {
    const a = idea('A', 38.7150, -9.1334, 90);
    expect(companionsNear(pick, [a], 120)).toEqual([]);
    expect(companionsNear(pick, [a], 150)).toHaveLength(1);
  });
  it('never places an idea with no position, or a dropped one', () => {
    expect(companionsNear(pick, [idea('NoPos', null, null), idea('Gone', 38.7150, -9.1334, 60, 'dropped')], 240)).toEqual([]);
    expect(companionsNear(idea('Lost', null, null), [idea('A', 38.7150, -9.1334)], 240)).toEqual([]);
  });
  it('words it plainly, or says nothing', () => {
    expect(companionsWords([])).toBeNull();
    const r = companionsNear(pick, [idea('Viewpoint', 38.7150, -9.1334)], 180);
    expect(companionsWords(r)).toContain('Viewpoint');
    expect(companionsWords(r)).toContain('min on foot');
  });
});
