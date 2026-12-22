import { describe, expect, it } from 'vitest';
import { isPlannerKey, stepId } from '../src/core/planner-keys';

const ids = ['a', 'b', 'c'];
describe('planner keys', () => {
  it('steps down and up and stops at the ends', () => {
    expect(stepId(ids, 'a', 'ArrowDown')).toBe('b');
    expect(stepId(ids, 'c', 'ArrowDown')).toBeNull();
    expect(stepId(ids, 'b', 'ArrowUp')).toBe('a');
    expect(stepId(ids, 'a', 'ArrowUp')).toBeNull();
  });
  it('jumps with Home and End', () => {
    expect(stepId(ids, 'b', 'Home')).toBe('a');
    expect(stepId(ids, 'b', 'End')).toBe('c');
    expect(stepId(ids, 'a', 'Home')).toBeNull();
  });
  it('starts from an end when nothing is current', () => {
    expect(stepId(ids, null, 'ArrowDown')).toBe('a');
    expect(stepId(ids, null, 'ArrowUp')).toBe('c');
    expect(stepId([], null, 'ArrowDown')).toBeNull();
  });
  it('knows its keys', () => {
    expect(isPlannerKey('Home')).toBe(true);
    expect(isPlannerKey('a')).toBe(false);
  });
});
