import { describe, expect, it } from 'vitest';
import { reorderSteps } from '../src/ui/reorder-drag';

const rows = [0, 1, 2, 3].map((i) => ({ top: i * 50, bottom: i * 50 + 48 }));

describe('reorderSteps', () => {
  it('stays when released inside its own slot', () => {
    expect(reorderSteps(1, 75, rows)).toBe(0);
  });
  it('moves down past the middle of the next rows', () => {
    expect(reorderSteps(0, 80, rows)).toBe(1);
    expect(reorderSteps(0, 190, rows)).toBe(3);
  });
  it('moves up past the middle of earlier rows', () => {
    expect(reorderSteps(3, 20, rows)).toBe(-3);
    expect(reorderSteps(3, 100, rows)).toBe(-1);
  });
  it('is safe on bad input', () => {
    expect(reorderSteps(9, 10, rows)).toBe(0);
    expect(reorderSteps(0, 10, [])).toBe(0);
  });
});
