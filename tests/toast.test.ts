import { beforeEach, describe, expect, it } from 'vitest';
import { showToast, dismissToast } from '../src/ui/toast';
import { installFakeDocument } from './fake-dom';

beforeEach(() => {
  installFakeDocument();
  dismissToast();
});

describe('G-B5: toast component', () => {
  it('renders a message with no action button', () => {
    showToast({ message: 'Copied to clipboard.' });
    const toast = document.querySelector('.toast');
    expect(toast).toBeTruthy();
    expect(toast?.textContent).toBe('Copied to clipboard.');
    expect(toast?.getAttribute('role')).toBe('status');
    // No button: a toast is read-only
    expect(toast?.querySelector('button')).toBeNull();
    dismissToast();
  });

  it('replaces the previous toast', () => {
    showToast({ message: 'First' });
    showToast({ message: 'Second' });
    const all = document.querySelectorAll('.toast');
    expect(all.length).toBe(1);
    expect(all[0].textContent).toBe('Second');
    dismissToast();
  });
});
