// The PIN pad: a number pad you tap, or type on a keyboard. Used to unlock the
// documents vault and the ticket wallet when the device check is not there.
import { PIN_MAX, PIN_MIN, type PinPrompt } from '../services/vault-pin';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export const promptPin: PinPrompt = (opts) =>
  new Promise((resolve) => {
    const host = el('div', 'pinpad');
    const backdrop = el('div', 'pinpad__backdrop');
    const panel = el('section', 'pinpad__panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'pinpad-title');
    const title = el('h2', undefined, opts.mode === 'set' ? 'Set a PIN' : 'Enter your PIN');
    title.id = 'pinpad-title';
    const note = el('p', 'pinpad__note muted', opts.note);
    const dots = el('div', 'pinpad__dots');
    dots.setAttribute('aria-hidden', 'true');
    const status = el('p', 'pinpad__status');
    status.setAttribute('role', 'alert');
    const pad = el('div', 'pinpad__keys');
    const actions = el('p', 'pinpad__actions');

    let pin = '';
    let first: string | null = null;
    const draw = (): void => {
      dots.replaceChildren(...Array.from({ length: Math.max(PIN_MIN, pin.length) }, (_, i) => el('i', i < pin.length ? 'is-on' : '')));
      ok.disabled = pin.length < PIN_MIN;
    };
    const finish = (v: string | null): void => {
      document.removeEventListener('keydown', onKey, true);
      host.remove();
      resolve(v);
    };
    const submit = async (): Promise<void> => {
      if (pin.length < PIN_MIN) return;
      if (opts.mode === 'set') {
        if (first === null) {
          first = pin;
          pin = '';
          title.textContent = 'Type it once more';
          status.textContent = '';
          draw();
          return;
        }
        if (first !== pin) {
          first = null;
          pin = '';
          title.textContent = 'Set a PIN';
          status.textContent = 'Those did not match. Start again.';
          draw();
          return;
        }
        finish(pin);
        return;
      }
      ok.disabled = true;
      const good = opts.verify ? await opts.verify(pin) : true;
      if (good) finish(pin);
      else {
        pin = '';
        status.textContent = 'That PIN is not right.';
        draw();
      }
    };
    const add = (d: string): void => {
      if (pin.length >= PIN_MAX) return;
      pin += d;
      status.textContent = '';
      draw();
    };
    const back = (): void => {
      pin = pin.slice(0, -1);
      draw();
    };
    const onKey = (e: KeyboardEvent): void => {
      if (/^\d$/.test(e.key)) add(e.key);
      else if (e.key === 'Backspace') back();
      else if (e.key === 'Enter') void submit();
      else if (e.key === 'Escape') finish(null);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };

    for (const d of ['1', '2', '3', '4', '5', '6', '7', '8', '9']) {
      const b = el('button', 'pinpad__key', d);
      b.type = 'button';
      b.addEventListener('click', () => add(d));
      pad.append(b);
    }
    const del = el('button', 'pinpad__key pinpad__key--quiet', 'Delete');
    del.type = 'button';
    del.addEventListener('click', back);
    const zero = el('button', 'pinpad__key', '0');
    zero.type = 'button';
    zero.addEventListener('click', () => add('0'));
    const ok = el('button', 'pinpad__key pinpad__key--go', opts.mode === 'set' ? 'Next' : 'Unlock');
    ok.type = 'button';
    ok.addEventListener('click', () => void submit());
    pad.append(del, zero, ok);

    const cancel = el('button', 'btn-tertiary', 'Cancel');
    cancel.type = 'button';
    cancel.addEventListener('click', () => finish(null));
    actions.append(cancel);
    if (opts.mode === 'enter' && opts.onForgot) {
      const forgot = el('button', 'btn-tertiary', 'Forgot PIN');
      forgot.type = 'button';
      forgot.addEventListener('click', () => {
        forgot.disabled = true;
        void (async () => {
          const result = await (opts.onForgot?.() ?? Promise.resolve<true | string>(true)).catch(
            () => 'Could not confirm it is you. Try again.',
          );
          if (result === true) {
            finish(null);
            status.textContent = '';
            return;
          }
          forgot.disabled = false;
          status.textContent = result;
        })();
      });
      actions.append(forgot);
    }
    panel.append(title, note, dots, status, pad, actions);
    host.append(backdrop, panel);
    document.body.appendChild(host);
    document.addEventListener('keydown', onKey, true);
    draw();
    ok.focus();
  });
