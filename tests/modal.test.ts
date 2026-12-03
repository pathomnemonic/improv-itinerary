// Shared modal behavior (ui/modal.ts, accessibility finding 5.1):
// focus moves in on open, Tab cycles inside, Escape closes, and
// closing returns focus to the opener. Runs against the fake DOM,
// whose focus() records the active element on the document.

import { describe, expect, it, vi } from 'vitest';
import { attachOverlayBehavior, focusableWithin, holdWakeLock } from '../src/ui/modal';
import { FakeElement, installFakeDocument } from './fake-dom';

function key(keyName: string, shiftKey = false): Record<string, unknown> {
  return {
    key: keyName,
    shiftKey,
    defaultPrevented: false,
    preventDefault(this: { defaultPrevented: boolean }) {
      this.defaultPrevented = true;
    },
  };
}

function buildPanel(): {
  doc: { activeElement?: unknown };
  opener: FakeElement;
  panel: FakeElement;
  first: FakeElement;
  last: FakeElement;
} {
  const doc = installFakeDocument() as unknown as { activeElement?: unknown };
  const opener = new FakeElement('button');
  const panel = new FakeElement('div');
  const first = new FakeElement('input');
  const middle = new FakeElement('button');
  const last = new FakeElement('button');
  panel.append(first, middle, last);
  return { doc, opener, panel, first, last };
}

describe('attachOverlayBehavior', () => {
  it('moves focus to the first focusable element on open', () => {
    const { doc, opener, panel, first } = buildPanel();
    attachOverlayBehavior(panel as unknown as HTMLElement, {
      onClose: () => {},
      opener: opener as unknown as HTMLElement,
    });
    expect(doc.activeElement).toBe(first);
  });

  it('honors an explicit initial focus target', () => {
    const { doc, panel, last } = buildPanel();
    attachOverlayBehavior(panel as unknown as HTMLElement, {
      onClose: () => {},
      initialFocus: last as unknown as HTMLElement,
    });
    expect(doc.activeElement).toBe(last);
  });

  it('wraps Tab from the last element back to the first', () => {
    const { doc, panel, first, last } = buildPanel();
    attachOverlayBehavior(panel as unknown as HTMLElement, { onClose: () => {} });
    last.focus();
    expect(doc.activeElement).toBe(last);
    panel.dispatch('keydown', key('Tab'));
    expect(doc.activeElement).toBe(first);
  });

  it('wraps Shift+Tab from the first element to the last', () => {
    const { doc, panel, first, last } = buildPanel();
    attachOverlayBehavior(panel as unknown as HTMLElement, { onClose: () => {} });
    expect(doc.activeElement).toBe(first);
    panel.dispatch('keydown', key('Tab', true));
    expect(doc.activeElement).toBe(last);
  });

  it('calls onClose on Escape and leaves other keys alone', () => {
    const { panel } = buildPanel();
    const onClose = vi.fn();
    attachOverlayBehavior(panel as unknown as HTMLElement, { onClose });
    panel.dispatch('keydown', key('Enter'));
    expect(onClose).not.toHaveBeenCalled();
    panel.dispatch('keydown', key('Escape'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('returns focus to the opener on close, and only once', () => {
    const { doc, opener, panel } = buildPanel();
    const handle = attachOverlayBehavior(panel as unknown as HTMLElement, {
      onClose: () => {},
      opener: opener as unknown as HTMLElement,
    });
    handle.close();
    expect(doc.activeElement).toBe(opener);
    // A second close is a no-op: no error, no focus change.
    const other = new FakeElement('button');
    other.focus();
    handle.close();
    expect(doc.activeElement).toBe(other);
  });

  it('stops trapping after close', () => {
    const { doc, panel, first, last } = buildPanel();
    const handle = attachOverlayBehavior(panel as unknown as HTMLElement, {
      onClose: () => {},
    });
    handle.close();
    last.focus();
    panel.dispatch('keydown', key('Tab'));
    expect(doc.activeElement).toBe(last);
    expect(first).not.toBe(doc.activeElement);
  });
});

describe('focusableWithin', () => {
  it('finds enabled controls in tree order and skips disabled and hidden ones', () => {
    installFakeDocument();
    const panel = new FakeElement('div');
    const a = new FakeElement('button');
    const disabled = new FakeElement('button');
    disabled.disabled = true;
    const hidden = new FakeElement('input');
    hidden.hidden = true;
    const wrap = new FakeElement('div');
    const link = new FakeElement('a');
    link.setAttribute('href', '#/today');
    wrap.appendChild(link);
    panel.append(a, disabled, hidden, wrap);
    expect(focusableWithin(panel as unknown as HTMLElement)).toEqual([
      a as unknown as HTMLElement,
      link as unknown as HTMLElement,
    ]);
  });

  it('excludes input type=hidden', () => {
    installFakeDocument();
    const panel = new FakeElement('div');
    const visible = new FakeElement('input');
    const hiddenInput = new FakeElement('input');
    hiddenInput.setAttribute('type', 'hidden');
    panel.append(visible, hiddenInput);
    expect(focusableWithin(panel as unknown as HTMLElement)).toEqual([
      visible as unknown as HTMLElement,
    ]);
  });

  it('excludes native controls with tabindex="-1"', () => {
    installFakeDocument();
    const panel = new FakeElement('div');
    const btn = new FakeElement('button');
    const negTabBtn = new FakeElement('button');
    negTabBtn.setAttribute('tabindex', '-1');
    const input = new FakeElement('input');
    const negTabInput = new FakeElement('input');
    negTabInput.setAttribute('tabindex', '-1');
    panel.append(btn, negTabBtn, input, negTabInput);
    expect(focusableWithin(panel as unknown as HTMLElement)).toEqual([
      btn as unknown as HTMLElement,
      input as unknown as HTMLElement,
    ]);
  });

  it('skips descendants inside a hidden subtree', () => {
    installFakeDocument();
    const panel = new FakeElement('div');
    const before = new FakeElement('button');
    const hiddenContainer = new FakeElement('div');
    hiddenContainer.hidden = true;
    const trapped = new FakeElement('button');
    hiddenContainer.appendChild(trapped);
    const after = new FakeElement('button');
    panel.append(before, hiddenContainer, after);
    expect(focusableWithin(panel as unknown as HTMLElement)).toEqual([
      before as unknown as HTMLElement,
      after as unknown as HTMLElement,
    ]);
  });
});

describe('holdWakeLock', () => {
  it('is a safe no-op where the Wake Lock API does not exist', () => {
    const release = holdWakeLock();
    expect(() => release()).not.toThrow();
  });
});
