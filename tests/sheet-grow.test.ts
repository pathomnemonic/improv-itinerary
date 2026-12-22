import { describe, it, expect } from 'vitest';
import { growFrom, worthGrowing, growKeyframes } from '../src/core/sheet-grow';

const panel = { left: 0, top: 400, width: 400, height: 500 };
describe('sheet grow', () => {
  it('starts centred on the opener at its size', () => {
    const g = growFrom({ left: 20, top: 100, width: 200, height: 50 }, panel)!;
    expect(g.translateX).toBe(120 - 200);
    expect(g.translateY).toBe(125 - 650);
    expect(g.scaleX).toBe(0.5);
    expect(g.scaleY).toBe(0.1);
  });
  it('never scales up and ignores empty boxes', () => {
    expect(growFrom({ left: 0, top: 0, width: 900, height: 900 }, panel)!.scaleX).toBe(1);
    expect(growFrom({ left: 0, top: 0, width: 0, height: 10 }, panel)).toBeNull();
  });
  it('skips off-screen openers', () => {
    expect(worthGrowing({ left: 0, top: -200, width: 10, height: 10 }, 800)).toBe(false);
    expect(worthGrowing({ left: 0, top: 100, width: 10, height: 10 }, 800)).toBe(true);
  });
  it('ends at rest', () => {
    const [, end] = growKeyframes(growFrom({ left: 0, top: 0, width: 10, height: 10 }, panel)!);
    expect(end.transform).toBe('none');
  });
});
