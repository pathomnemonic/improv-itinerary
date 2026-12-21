// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { EMPTY_TRY, emptyArt, type EmptyKind } from '../src/ui/states';

const KINDS = Object.keys(EMPTY_TRY) as EmptyKind[];

describe('empty state practice', () => {
  it('touching the art plays it and says the real move', () => {
    document.body.innerHTML = emptyArt('no-tasks');
    const btn = document.querySelector<HTMLButtonElement>('.es-art-btn')!;
    const say = document.querySelector<HTMLElement>('.es-try')!;
    expect(say.hidden).toBe(true);
    btn.click();
    expect(btn.getAttribute('data-done')).toBe('true');
    expect(say.hidden).toBe(false);
    expect(say.textContent).toBe(EMPTY_TRY['no-tasks'].said);
  });
  it('every answer is a plain sentence with no exclamation or dash', () => {
    for (const k of KINDS) {
      expect(EMPTY_TRY[k].said).not.toMatch(/!|\u2014|\u2013/);
      expect(EMPTY_TRY[k].said.length).toBeLessThan(90);
    }
  });
});
