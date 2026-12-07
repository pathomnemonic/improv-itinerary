import { describe, expect, it } from 'vitest';
import { nextRowIndex, shortcutFor } from '../src/ui/shortcuts';

const k = (key: string, extra: object = {}) => shortcutFor({ key, typing: false, ...extra });

describe('shortcutFor', () => {
  it('maps 1 to 5 to tabs', () => {
    expect(k('1')).toEqual({ kind: 'tab', index: 0 });
    expect(k('5')).toEqual({ kind: 'tab', index: 4 });
    expect(k('6')).toBeNull();
    expect(k('0')).toBeNull();
  });
  it('maps / to search and j/k to rows', () => {
    expect(k('/')).toEqual({ kind: 'search' });
    expect(k('j')).toEqual({ kind: 'row', delta: 1 });
    expect(k('k')).toEqual({ kind: 'row', delta: -1 });
  });
  it('ignores typing and modified keys', () => {
    expect(k('1', { typing: true })).toBeNull();
    expect(k('j', { ctrlKey: true })).toBeNull();
    expect(k('/', { metaKey: true })).toBeNull();
    expect(k('k', { altKey: true })).toBeNull();
  });
});

describe('nextRowIndex', () => {
  it('starts at the ends and clamps', () => {
    expect(nextRowIndex(-1, 4, 1)).toBe(0);
    expect(nextRowIndex(-1, 4, -1)).toBe(3);
    expect(nextRowIndex(3, 4, 1)).toBe(3);
    expect(nextRowIndex(0, 4, -1)).toBe(0);
    expect(nextRowIndex(1, 4, 1)).toBe(2);
    expect(nextRowIndex(0, 0, 1)).toBe(-1);
  });
});

describe('day arrows', () => {
  it('maps arrows to day steps', () => {
    expect(k('ArrowRight')).toEqual({ kind: 'day', delta: 1 });
    expect(k('ArrowLeft')).toEqual({ kind: 'day', delta: -1 });
  });
});

import { isDismissDrag } from '../src/ui/modal';
describe('swipe down to dismiss', () => {
  it('needs a long mostly downward drag', () => {
    expect(isDismissDrag(0, 140)).toBe(true);
    expect(isDismissDrag(0, 60)).toBe(false);
    expect(isDismissDrag(120, 130)).toBe(false);
    expect(isDismissDrag(10, -150)).toBe(false);
  });
});

describe('capture key', () => {
  it('n opens the capture box', () => {
    expect(k('n')).toEqual({ kind: 'capture' });
    expect(k('n', { typing: true })).toBeNull();
  });
});

describe('command bar shortcut', () => {
  it('Ctrl+K and Cmd+K open capture, even while typing', () => {
    expect(shortcutFor({ key: 'k', ctrlKey: true, typing: true })).toEqual({ kind: 'capture' });
    expect(shortcutFor({ key: 'K', metaKey: true, typing: false })).toEqual({ kind: 'capture' });
    expect(shortcutFor({ key: 'k', ctrlKey: true, altKey: true, typing: false })).toBeNull();
  });
});
