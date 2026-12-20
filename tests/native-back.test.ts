import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { handleBack } from '../src/services/native-back';
import { attachOverlayBehavior, closeTopOverlay } from '../src/ui/modal';
import { FakeElement, installFakeDocument } from './fake-dom';

function deps(over: Partial<Parameters<typeof handleBack>[0]> = {}) {
  return { closeTopOverlay: vi.fn(() => false), canGoBack: false, goBack: vi.fn(), exit: vi.fn(), ...over };
}

describe('handleBack order', () => {
  it('closes an open sheet first and does nothing else', () => {
    const d = deps({ closeTopOverlay: vi.fn(() => true), canGoBack: true });
    expect(handleBack(d)).toBe('closed-overlay');
    expect(d.goBack).not.toHaveBeenCalled();
    expect(d.exit).not.toHaveBeenCalled();
  });
  it('goes back a screen when nothing is open', () => {
    const d = deps({ canGoBack: true });
    expect(handleBack(d)).toBe('went-back');
    expect(d.goBack).toHaveBeenCalledOnce();
    expect(d.exit).not.toHaveBeenCalled();
  });
  it('leaves the app only from the first screen with nothing open', () => {
    const d = deps();
    expect(handleBack(d)).toBe('exited');
    expect(d.exit).toHaveBeenCalledOnce();
  });
});

describe('overlay stack', () => {
  it('closes the newest overlay first and forgets one that closed itself', () => {
    installFakeDocument();
    const closed: string[] = [];
    const mk = (name: string) => {
      const panel = new FakeElement('div');
      panel.append(new FakeElement('button'));
      const h = attachOverlayBehavior(panel as unknown as HTMLElement, { onClose: () => { closed.push(name); h.close(); } });
      return h;
    };
    mk('a');
    mk('b');
    expect(closeTopOverlay()).toBe(true);
    expect(closed).toEqual(['b']);
    expect(closeTopOverlay()).toBe(true);
    expect(closed).toEqual(['b', 'a']);
    expect(closeTopOverlay()).toBe(false);
  });
  it('an overlay closed by its own button is no longer on the stack', () => {
    installFakeDocument();
    const panel = new FakeElement('div');
    panel.append(new FakeElement('button'));
    const h = attachOverlayBehavior(panel as unknown as HTMLElement, { onClose: () => undefined });
    h.close();
    expect(closeTopOverlay()).toBe(false);
  });
});

describe('wiring', () => {
  it('main installs the back button at startup', () => {
    expect(readFileSync('src/main.ts', 'utf8')).toContain('installBackButton');
  });
});

import { registerBackClose } from '../src/ui/modal';
describe('self-managed sheets', () => {
  it('registerBackClose lets the back button close a sheet that handles its own keys', () => {
    let open = true;
    const off = registerBackClose(() => {
      open = false;
      off();
    });
    expect(closeTopOverlay()).toBe(true);
    expect(open).toBe(false);
    expect(closeTopOverlay()).toBe(false);
  });
  it('the location sheet registers itself', () => {
    expect(readFileSync('src/ui/location-share.ts', 'utf8')).toContain('registerBackClose(close)');
  });
});
