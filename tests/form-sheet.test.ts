// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { openFormSheet } from '../src/ui/form-sheet';
import { closeTopOverlay } from '../src/ui/modal';

describe('form sheet', () => {
  it('opens over the page with the form inside and focus in it', () => {
    const s = openFormSheet({ title: 'Edit stop', bodyHtml: '<form><input name="t"></form>' });
    expect(document.querySelector('.form-sheet [role="dialog"]')?.getAttribute('aria-label')).toBe('Edit stop');
    expect(document.activeElement?.getAttribute('name')).toBe('t');
    s.close();
    expect(document.querySelector('.form-sheet')).toBeNull();
  });
  it('closes on the system back button, Escape and the scrim, once each', () => {
    const onClose = vi.fn();
    openFormSheet({ title: 'a', bodyHtml: '<button>x</button>', onClose });
    expect(closeTopOverlay()).toBe(true);
    expect(document.querySelector('.form-sheet')).toBeNull();
    expect(closeTopOverlay()).toBe(false);

    const b = openFormSheet({ title: 'b', bodyHtml: '<button>x</button>', onClose });
    b.panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('.form-sheet')).toBeNull();

    openFormSheet({ title: 'c', bodyHtml: '<button>x</button>', onClose });
    (document.querySelector('[data-sheet-scrim]') as HTMLElement).click();
    expect(document.querySelector('.form-sheet')).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(3);
  });
  it('escapes the title', () => {
    const s = openFormSheet({ title: '"><b>x', bodyHtml: '' });
    expect(s.panel.querySelector('b')).toBeNull();
    s.close();
  });
});
