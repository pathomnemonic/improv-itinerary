// Shared two-step arm-and-confirm: the action arms in place with its
// consequence written out, and a second tap confirms. Used wherever a
// browser window.confirm was used before. The helper renders into a
// container element and calls back on confirm or cancel.

export interface InlineConfirmOptions {
  /** The consequence message shown after arming. */
  consequence: string;
  /** Label for the confirm button. */
  confirmLabel: string;
  /** Label for the cancel button. */
  cancelLabel?: string;
  /** Called when the user confirms (second tap). */
  onConfirm: () => void;
  /** Called when the user cancels. */
  onCancel: () => void;
}

/** Render the armed state into the given container. Returns a cleanup function. */
export function renderInlineConfirm(
  container: HTMLElement,
  options: InlineConfirmOptions,
): () => void {
  const wrapper = document.createElement('div');
  wrapper.className = 'inline-confirm';
  wrapper.setAttribute('role', 'status');

  const msg = document.createElement('p');
  msg.className = 'inline-confirm__consequence';
  msg.textContent = options.consequence;

  const actions = document.createElement('p');
  actions.className = 'inline-confirm__actions';

  const confirmBtn = document.createElement('button');
  confirmBtn.type = 'button';
  confirmBtn.className = 'btn-danger inline-confirm__yes';
  confirmBtn.textContent = options.confirmLabel;
  confirmBtn.addEventListener('click', () => {
    cleanup();
    options.onConfirm();
  });

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'btn-tertiary inline-confirm__no';
  cancelBtn.textContent = options.cancelLabel ?? 'Cancel';
  cancelBtn.addEventListener('click', () => {
    cleanup();
    options.onCancel();
  });

  actions.append(confirmBtn, cancelBtn);
  wrapper.append(msg, actions);
  container.replaceChildren(wrapper);

  const cleanup = (): void => {
    wrapper.remove();
  };

  return cleanup;
}
