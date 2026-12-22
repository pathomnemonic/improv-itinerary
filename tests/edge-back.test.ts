import { describe, it, expect } from 'vitest';
import { startsAtEdge, edgeAxis, edgeBackCommits, edgeBackProgress, isPushedRoute } from '../src/core/edge-back';
import { tabIndexForHash } from '../src/ui/nav-direction';

describe('edge back decisions', () => {
  it('only starts at the left edge', () => {
    expect(startsAtEdge(6)).toBe(true);
    expect(startsAtEdge(60)).toBe(false);
  });
  it('picks the axis, and leaves vertical drags to scrolling', () => {
    expect(edgeAxis(3, 2)).toBe('undecided');
    expect(edgeAxis(30, 5)).toBe('back');
    expect(edgeAxis(10, 40)).toBe('other');
    expect(edgeAxis(-30, 0)).toBe('other');
  });
  it('commits on distance or on a quick flick', () => {
    expect(edgeBackCommits(150, 0, 390)).toBe(true);
    expect(edgeBackCommits(80, 0, 390)).toBe(false);
    expect(edgeBackCommits(60, 0.8, 390)).toBe(true);
    expect(edgeBackCommits(20, 0.9, 390)).toBe(false);
  });
  it('progress stays between 0 and 1', () => {
    expect(edgeBackProgress(-5, 390)).toBe(0);
    expect(edgeBackProgress(195, 390)).toBe(0.5);
    expect(edgeBackProgress(900, 390)).toBe(1);
  });
  it('treats tabs and the trips list as roots, the rest as pushed', () => {
    expect(isPushedRoute('#/trip/t1/kit', tabIndexForHash)).toBe(false);
    expect(isPushedRoute('#/', tabIndexForHash)).toBe(false);
    expect(isPushedRoute('#/settings/account', tabIndexForHash)).toBe(true);
    expect(isPushedRoute('#/trip/t1/book', tabIndexForHash)).toBe(true);
  });
});
