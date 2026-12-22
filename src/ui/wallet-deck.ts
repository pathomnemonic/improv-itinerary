// The ticket wallet view: a stack of pass cards (soonest on top) and a full
// screen pass view. Framework free, built with createElement so the text is
// never parsed as markup. All ordering, grouping and wording come from
// core/wallet.ts; this module only draws them.
//
// Privacy: the ticket bytes are read from the local vault into an object URL
// on this device and drawn. Nothing here sends, uploads or shares a ticket,
// and no ticket field reaches the share or export builders. The pass is
// handed to the person only as a link to their own blob, which they open.
//
// (src/ui/wallet.ts is the older grouping used by the Documents list; this
// module is the stacked wallet that sits beside it.)

import type { Day, Item } from '../core/types';
import {
  buildWallet,
  docPositionLabel,
  passForItem,
  passMedia,
  walletItemIds,
  walletNowFrom,
  passUnderway,
  type WalletNow,
  type WalletPass,
} from '../core/wallet';
import {
  PluginScreenBrightnessService,
  WakeLockScreenAwakeService,
  type ScreenAwakeService,
  type ScreenBrightnessService,
} from '../services/capabilities';
import type { VaultService } from '../services/vault';
import { isVaultLockedError } from '../services/vault-lock';
import { attachTiltSheen } from './tilt-sheen';
import { askPermission } from './permission-ask';
import { getPermissionsPort } from '../services/permissions';
import { mountWindowSeat, type WindowSeatFlight } from './window-seat';

export const WALLET_DECK_STRINGS = {
  heading: 'Wallet',
  lead: 'Your next tickets, soonest on top. They stay on this device.',
  emptyTitle: 'No tickets ahead',
  empty:
    'Boarding passes and event tickets for upcoming bookings land here once you add them to Documents.',
  emptyLink: 'Go to Documents',
  refLabel: 'Ref',
  showPass: 'Show pass',
  close: 'Back to wallet',
  closeAria: 'Close pass and go back to the wallet',
  keepOn: 'Keep screen on',
  keepOnUnavailable: 'Not available on this device',
  keepOnHeld: 'Screen stays on while this pass is open',
  opening: 'Opening ticket…',
  openFailed: 'This ticket could not be opened. It may have been removed from Documents.',
  openOriginal: 'Open original',
  openOriginalHint: 'This file cannot be shown here. Open it in your viewer.',
  pdfFallback: 'Your phone cannot show this PDF here.',
  notFound: 'That pass is not in the wallet. It may be past, or its ticket removed.',
  imageAlt: 'Ticket for ',
  previousTicket: 'Previous ticket',
  nextTicket: 'Next ticket',
  stackLabel: 'Tickets, soonest first',
  lockedTitle: 'Tickets are locked',
  lockedHint: 'Your tickets are encrypted on this device. Unlock to see them.',
  unlock: 'Unlock',
  unlockFailed: 'Could not unlock. Try again.',
  passLabel: 'Pass',
} as const;

const S = WALLET_DECK_STRINGS;

const tornShown = new Set<string>();

export interface WalletDeckOptions {
  tripId: string;
  /** The wallet passes, built by core/wallet.ts buildWallet. */
  passes: readonly WalletPass[];
  /** Only the vault's open() is used. */
  vault: Pick<VaultService, 'open'>;
  awake: ScreenAwakeService;
  brightness?: ScreenBrightnessService;
  /** When set, the full screen pass for this booking opens over the stack. */
  openItemId?: string | null;
  /** Set when the vault is locked: the wallet offers Unlock instead of a
   *  stack. Resolves when unlocked; the caller then redraws. */
  locked?: { unlock: () => Promise<unknown>; onUnlocked: () => void };
  /** Injected for tests; default URL.createObjectURL. */
  createObjectUrl?: (blob: Blob) => string;
  revokeObjectUrl?: (url: string) => void;
}

export interface WalletDeckHandle {
  destroy(): void;
}

export interface WalletRouteOptions {
  tripId: string;
  vault: Pick<VaultService, 'open' | 'list'> & { unlock?: () => Promise<unknown> };
  items: readonly Item[];
  days: readonly Day[];
  openItemId?: string | null;
  /** Injected for tests; default is the device clock. */
  now?: WalletNow;
  awake?: ScreenAwakeService;
  brightness?: ScreenBrightnessService;
  /** Called after a successful Unlock so the caller can redraw. */
  onUnlocked?: () => void;
}

/**
 * The app's one entry point: reads the trip's ticket documents from the
 * vault, builds the stack with the core, and mounts it. A vault that cannot
 * list (locked, stubbed) reads as an empty wallet, never a broken screen.
 */
export async function mountWallet(
  container: HTMLElement,
  options: WalletRouteOptions,
): Promise<WalletDeckHandle> {
  let lockedOut = false;
  const docs = await Promise.resolve()
    .then(() => options.vault.list({ tripId: options.tripId }))
    .catch((err: unknown) => {
      lockedOut = isVaultLockedError(err);
      return [];
    });
  const unlock = options.vault.unlock?.bind(options.vault);
  const passes = buildWallet(
    docs,
    options.items,
    options.days,
    options.now ?? walletNowFrom(new Date()),
  );
  return mount(container, {
    tripId: options.tripId,
    passes,
    vault: options.vault,
    awake: options.awake ?? new WakeLockScreenAwakeService(),
    brightness: options.brightness ?? new PluginScreenBrightnessService(),
    openItemId: options.openItemId,
    locked:
      lockedOut && unlock
        ? { unlock, onUnlocked: options.onUnlocked ?? (() => undefined) }
        : undefined,
  });
}

/** Item ids with a wallet pass, for gating "Open in wallet" on Today. */
export async function walletItemIdsFor(
  vault: Pick<VaultService, 'list'>,
  tripId: string,
  items: readonly Item[],
  days: readonly Day[],
): Promise<Set<string>> {
  const docs = await Promise.resolve()
    .then(() => vault.list({ tripId }))
    .catch(() => []);
  return walletItemIds(docs, items, days, walletNowFrom(new Date()));
}

export function walletHref(tripId: string, itemId?: string): string {
  return '#/trip/' + tripId + '/wallet' + (itemId ? '/' + itemId : '');
}

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

export function mount(container: HTMLElement, options: WalletDeckOptions): WalletDeckHandle {
  let destroyed = false;
  const cleanups: Array<() => void> = [];
  const createUrl =
    options.createObjectUrl ??
    ((blob: Blob) => (typeof URL !== 'undefined' ? URL.createObjectURL(blob) : ''));
  const revokeUrl =
    options.revokeObjectUrl ??
    ((url: string) => {
      if (typeof URL !== 'undefined' && url) URL.revokeObjectURL(url);
    });

  const root = make('section', 'wallet');
  root.setAttribute('aria-label', S.heading);
  container.appendChild(root);

  // ---- The stack ----
  if (options.locked) {
    const locked = options.locked;
    // The same lock screen as the documents vault: a lock mark, a short
    // line, one button, so the two places read as one feature.
    const box = make('div', 'card wallet__locked vault-locked');
    box.appendChild(make('p', 'vault-locked-heading wallet__empty-title', S.lockedTitle));
    box.appendChild(make('p', 'vault-locked-hint', S.lockedHint));
    const button = make('button', 'btn-primary wallet__unlock', S.unlock);
    button.type = 'button';
    const note = make('p', 'muted wallet__unlock-note');
    note.setAttribute('role', 'status');
    button.addEventListener('click', () => {
      button.disabled = true;
      void locked
        .unlock()
        .then(() => {
          if (!destroyed) locked.onUnlocked();
        })
        .catch(() => {
          if (destroyed) return;
          button.disabled = false;
          note.textContent = S.unlockFailed;
        });
    });
    box.append(button, note);
    root.appendChild(box);
  } else if (options.passes.length === 0) {
    const empty = make('div', 'wallet__empty');
    empty.appendChild(make('h2', 'wallet__empty-title', S.emptyTitle));
    empty.appendChild(make('p', 'muted', S.empty));
    const link = make('a', 'button wallet__empty-link', S.emptyLink);
    link.setAttribute('href', '#/trip/' + options.tripId + '/vault');
    empty.appendChild(link);
    root.appendChild(empty);
  } else {
    // The lead's ordering claim ("soonest on top") is true only
    // here, where passes are shown: it renders with the stack,
    // not above the locked and empty states, where no pass is
    // on top of anything.
    root.appendChild(make('p', 'wallet__lead muted', S.lead));
    const list = make('ul', 'wallet__stack plain');
    list.setAttribute('aria-label', S.stackLabel);
    const nowForPasses = walletNowFrom(new Date());
    options.passes.forEach((pass, index) => {
      const li = make('li', 'wallet__slot');
      // The stack paints later cards over earlier ones; the z order is a
      // plain inline integer so it needs no extra rule per position.
      li.style.zIndex = String(index + 1);
      const card = make('a', 'wallet-pass');
      card.setAttribute('href', walletHref(options.tripId, pass.item.id));
      card.dataset.kind = pass.item.booking?.subtype ?? 'other';
      card.dataset.itemId = pass.item.id;
      if (passUnderway(pass.item, pass.day, nowForPasses)) {
        card.classList.add('wallet-pass--torn');
        // The stub drops away once per pass per session; after that it simply stays torn.
        if (!tornShown.has(pass.item.id)) {
          tornShown.add(pass.item.id);
          card.dataset.tearing = 'true';
        }
      }
      card.style.setProperty('--wallet-delay', String(Math.min(index, 6) * 60) + 'ms');

      const top = make('span', 'wallet-pass__top');
      top.appendChild(make('span', 'wallet-pass__kind', pass.kindLabel));
      top.appendChild(make('span', 'wallet-pass__when', pass.whenLabel));
      card.appendChild(top);
      card.appendChild(make('span', 'wallet-pass__title', pass.title));

      const foot = make('span', 'wallet-pass__foot');
      if (pass.reference) {
        foot.appendChild(make('span', 'wallet-pass__ref-label', S.refLabel));
        foot.appendChild(make('span', 'wallet-pass__ref', pass.reference));
      }
      foot.appendChild(make('span', 'wallet-pass__cta', S.showPass));
      card.appendChild(foot);
      li.appendChild(card);
      list.appendChild(li);
    });
    root.appendChild(list);
    cleanups.push(attachTiltSheen(root, '.wallet-pass'));
    // Phones that gate motion behind a permission (iPhone): offer it here, in context, never on open.
    void getPermissionsPort().state('motion').then((st) => {
      if (st !== 'prompt' || !root.isConnected) return;
      const shine = make('button', 'wallet__shine', 'Let passes shine as you tilt');
      shine.setAttribute('type', 'button');
      shine.addEventListener('click', () => void askPermission('motion').then(() => shine.remove()));
      root.insertBefore(shine, list);
    });
  }

  // ---- The full screen pass ----
  if (options.openItemId) {
    openSheet(options.openItemId);
  }

  function openSheet(itemId: string): void {
    const pass = passForItem(options.passes, itemId);
    const sheet = make('div', 'wallet-sheet');
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', pass ? S.passLabel + ': ' + pass.title : S.passLabel);

    const bar = make('div', 'wallet-sheet__bar');
    const close = make('a', 'wallet-sheet__close', S.close);
    close.setAttribute('href', walletHref(options.tripId));
    close.setAttribute('aria-label', S.closeAria);
    bar.appendChild(close);
    sheet.appendChild(bar);
    root.appendChild(sheet);
    cleanups.push(() => sheet.remove());

    if (!pass) {
      sheet.appendChild(make('p', 'wallet-sheet__note', S.notFound));
      return;
    }

    const head = make('header', 'wallet-sheet__head');
    head.appendChild(make('span', 'wallet-sheet__kind', pass.kindLabel));
    head.appendChild(make('h2', 'wallet-sheet__title', pass.title));
    head.appendChild(make('p', 'wallet-sheet__when', pass.whenLabel));
    if (pass.reference) {
      const ref = make('p', 'wallet-sheet__ref');
      ref.appendChild(make('span', 'wallet-sheet__ref-label', S.refLabel));
      ref.appendChild(make('span', 'wallet-sheet__ref-value', pass.reference));
      head.appendChild(ref);
    }
    sheet.appendChild(head);
    // --- MOUNT: window seat view on a flight pass ---
    if (pass.item.booking?.subtype === 'flight' && pass.item.booking.fromCode && pass.item.booking.toCode && pass.item.booking.departureUtc && pass.item.booking.arrivalUtc) {
      const wsHost = make('div', 'window-seat-host');
      sheet.appendChild(wsHost);
      const wsHandle = mountWindowSeat(wsHost, { fromCode: pass.item.booking.fromCode, toCode: pass.item.booking.toCode, departureUtc: pass.item.booking.departureUtc, arrivalUtc: pass.item.booking.arrivalUtc });
      cleanups.push(() => wsHandle.destroy());
    }

    // The ticket on a white, high contrast ground: scanners read dark on
    // light, and the ground is the same in every palette on purpose.
    const ground = make('div', 'wallet-sheet__ground');
    sheet.appendChild(ground);

    const actions = make('div', 'wallet-sheet__actions');
    const originalSlot = make('div', 'wallet-sheet__original-slot');
    actions.appendChild(originalSlot);
    sheet.appendChild(actions);

    let docIndex = 0;
    let currentUrl: string | null = null;
    let loadSeq = 0;

    const switcher = make('div', 'wallet-sheet__switch');
    const prev = make('button', 'btn-secondary wallet-sheet__step', S.previousTicket);
    prev.type = 'button';
    const position = make('span', 'wallet-sheet__position');
    position.setAttribute('aria-live', 'polite');
    const next = make('button', 'btn-secondary wallet-sheet__step', S.nextTicket);
    next.type = 'button';
    if (pass.docs.length > 1) {
      switcher.append(prev, position, next);
      actions.appendChild(switcher);
    }

    function releaseUrl(): void {
      if (currentUrl) revokeUrl(currentUrl);
      currentUrl = null;
    }
    cleanups.push(releaseUrl);

    async function loadDoc(): Promise<void> {
      const seq = ++loadSeq;
      const doc = pass!.docs[docIndex];
      position.textContent = docPositionLabel(docIndex, pass!.docs.length);
      prev.disabled = docIndex === 0;
      next.disabled = docIndex === pass!.docs.length - 1;
      releaseUrl();
      ground.replaceChildren(make('p', 'wallet-sheet__status', S.opening));
      let url: string;
      try {
        const blob = await options.vault.open(doc.id);
        if (destroyed || seq !== loadSeq) return;
        url = createUrl(blob);
      } catch {
        if (destroyed || seq !== loadSeq) return;
        ground.replaceChildren(make('p', 'wallet-sheet__status', S.openFailed));
        return;
      }
      currentUrl = url;
      const media = passMedia(doc.mimeType);
      const original = make('a', 'button wallet-sheet__original', S.openOriginal);
      original.setAttribute('href', url);
      original.setAttribute('target', '_blank');
      original.setAttribute('rel', 'noopener');

      if (media === 'image') {
        const img = make('img', 'wallet-sheet__image');
        img.src = url;
        img.alt = S.imageAlt + pass!.title;
        ground.replaceChildren(img);
      } else if (media === 'pdf') {
        const obj = make('object', 'wallet-sheet__pdf');
        obj.setAttribute('type', 'application/pdf');
        obj.setAttribute('data', url);
        obj.setAttribute('aria-label', doc.name);
        // Shown only where the viewer cannot embed a PDF.
        const fallback = make('div', 'wallet-sheet__fallback');
        fallback.appendChild(make('p', undefined, S.pdfFallback));
        obj.appendChild(fallback);
        ground.replaceChildren(obj);
      } else {
        const fallback = make('div', 'wallet-sheet__fallback');
        fallback.appendChild(make('p', undefined, doc.name));
        fallback.appendChild(make('p', 'muted', S.openOriginalHint));
        ground.replaceChildren(fallback);
      }
      // A clear Open original for anything that is not a plain image.
      originalSlot.replaceChildren();
      if (media !== 'image') originalSlot.appendChild(original);
    }

    prev.addEventListener('click', () => {
      if (docIndex > 0) {
        docIndex -= 1;
        void loadDoc();
      }
    });
    next.addEventListener('click', () => {
      if (docIndex < pass.docs.length - 1) {
        docIndex += 1;
        void loadDoc();
      }
    });

    // Keep screen on. The switch starts on where the platform can hold it,
    // because a pass is held up at a gate; it states plainly when it cannot.
    const keep = make('button', 'wallet-sheet__keep');
    keep.type = 'button';
    keep.setAttribute('role', 'switch');
    const keepLabel = make('span', 'wallet-sheet__keep-label', S.keepOn);
    const keepHint = make('span', 'wallet-sheet__keep-hint muted');
    const track = make('span', 'wallet-sheet__keep-track');
    track.setAttribute('aria-hidden', 'true');
    keep.append(keepLabel, track, keepHint);
    actions.appendChild(keep);

    let on = false;
    const supported = options.awake.isSupported();
    function paintKeep(): void {
      keep.setAttribute('aria-checked', on ? 'true' : 'false');
      keep.dataset.on = on ? 'true' : 'false';
      keepHint.textContent = !supported ? S.keepOnUnavailable : on ? S.keepOnHeld : '';
    }
    keep.disabled = !supported;
    paintKeep();
    keep.addEventListener('click', () => {
      if (!supported) return;
      if (on) {
        on = false;
        paintKeep();
        void options.awake.release();
      } else {
        void options.awake.keepOn().then((held) => {
          if (destroyed) return;
          on = held;
          paintKeep();
        });
      }
    });
    if (supported) {
      void options.awake.keepOn().then((held) => {
        if (destroyed) {
          void options.awake.release();
          return;
        }
        on = held;
        paintKeep();
      });
    }
    cleanups.push(() => {
      void options.awake.release();
    });
    // A pass is scanned off the screen: full brightness while it is open.
    if (options.brightness?.isSupported()) {
      const brightness = options.brightness;
      void brightness.boost().then(() => {
        if (destroyed) void brightness.restore();
      });
      cleanups.push(() => {
        void brightness.restore();
      });
    }

    void loadDoc();
    close.focus();
  }

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      for (const fn of cleanups.splice(0)) fn();
      root.remove();
    },
  };
}
