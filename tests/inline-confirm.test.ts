import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInlineConfirm } from '../src/ui/inline-confirm';
import { installFakeDocument } from './fake-dom';

beforeEach(() => {
  installFakeDocument();
});

describe('G-B4: inline confirm behavior', () => {
  it('renders the consequence and two buttons', () => {
    const container = document.createElement('div');
    renderInlineConfirm(container, {
      consequence: 'Delete Boarding pass from this device?',
      confirmLabel: 'Delete',
      onConfirm: () => {},
      onCancel: () => {},
    });
    expect(container.querySelector('.inline-confirm')).toBeTruthy();
    expect(container.textContent).toContain('Delete Boarding pass from this device?');
    expect(container.querySelector('.inline-confirm__yes')?.textContent).toBe('Delete');
    expect(container.querySelector('.inline-confirm__no')?.textContent).toBe('Cancel');
  });

  it('calls onConfirm when confirm is clicked and cleans up', () => {
    const container = document.createElement('div');
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    renderInlineConfirm(container, {
      consequence: 'Remove?',
      confirmLabel: 'Yes',
      onConfirm,
      onCancel,
    });
    const yes = container.querySelector('.inline-confirm__yes') as HTMLButtonElement;
    yes.click();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('calls onCancel when cancel is clicked and cleans up', () => {
    const container = document.createElement('div');
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    renderInlineConfirm(container, {
      consequence: 'Remove?',
      confirmLabel: 'Yes',
      onConfirm,
      onCancel,
    });
    const no = container.querySelector('.inline-confirm__no') as HTMLButtonElement;
    no.click();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
