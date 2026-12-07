import { describe, expect, it } from 'vitest';
import { ladderStep } from '../src/core/stop-ladder';

describe('stop ladder keys', () => {
  it('moves between rows and opens or closes', () => {
    expect(ladderStep('ArrowDown', false, false)).toBe('next');
    expect(ladderStep('ArrowUp', true, false)).toBe('prev');
    expect(ladderStep('ArrowRight', false, false)).toBe('open');
    expect(ladderStep('ArrowRight', true, false)).toBeNull();
    expect(ladderStep('ArrowLeft', true, false)).toBe('close');
    expect(ladderStep('Escape', true, false)).toBe('close');
  });
  it('only Escape acts from inside an open body', () => {
    expect(ladderStep('Escape', true, true)).toBe('close');
    expect(ladderStep('ArrowDown', true, true)).toBeNull();
  });
});
