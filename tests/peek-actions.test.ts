import { describe, expect, it } from 'vitest';
import { peekActionsFor } from '../src/core/peek-actions';

const all = new Set(['item-edit', 'item-promote', 'item-demote', 'item-drop']);
describe('peekActionsFor', () => {
  it('anchor: edit, move to ideas, remove', () => {
    expect(peekActionsFor({ kind: 'anchor', status: 'planned' }, all)).toEqual(['item-edit', 'item-demote', 'item-drop']);
  });
  it('idea leads with placing it', () => {
    expect(peekActionsFor({ kind: 'bench', status: 'planned' }, all)[0]).toBe('item-promote');
  });
  it('booking only opens', () => {
    expect(peekActionsFor({ kind: 'booking', status: 'planned' }, all)).toEqual(['item-edit']);
  });
  it('done and dropped stops offer nothing; missing buttons are skipped; empty set is empty', () => {
    expect(peekActionsFor({ kind: 'anchor', status: 'done' }, all)).toEqual([]);
    expect(peekActionsFor({ kind: 'anchor', status: 'planned' }, new Set(['item-drop']))).toEqual(['item-drop']);
    expect(peekActionsFor({ kind: 'anchor', status: 'planned' }, new Set())).toEqual([]);
  });
});
