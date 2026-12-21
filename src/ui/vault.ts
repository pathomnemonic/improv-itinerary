// Framework free view for the documents vault.

import type { Day, Item } from '../core/types';
import type { StorageStatus, VaultDocument, VaultService } from '../services/vault';
import { isVaultLockedError, type LockableVaultService } from '../services/vault-lock';
import { emptyArt } from './states';
import { buildDemo } from './empty-demos';
import { WALLET_STRINGS, nonTicketDocuments, walletEntries } from './wallet';
import { downloadBlob } from './download-file';
import { renderInlineConfirm } from './inline-confirm';
import { attachLongPressMenu } from './long-press-menu';

export const VAULT_STRINGS = {
  heading: 'Documents',
  attach: 'Attach document',
  loading: 'Loading documents…',
  empty: 'No documents yet.',
  open: 'Open',
  openDocument: 'Open document',
  delete: 'Delete',
  confirmDelete: 'Delete {name} from this device?',
  savedOffline: 'Saved offline',
  savedOfflineHint: 'These documents stay available without a connection.',
  notPersisted: 'Saved on this device',
  notPersistedHint: 'The browser may clear these documents if storage runs low.',
  statusUnavailable: 'Offline status unavailable',
  attachFailed: 'Could not save the document.',
  attachPartial: 'Saved {saved} of {total} documents. Could not save: {names}.',
  openFailed: 'Could not open the document.',
  deleteFailed: 'Could not delete the document.',
  loadFailed: 'Could not load documents.',
  lockedHeading: 'Documents are locked',
  lockedHint: 'Your documents are encrypted on this device. Unlock to view them.',
  unlockBiometric: 'Unlock with biometrics',
  unlock: 'Unlock',
  lock: 'Lock',
  // Defect 14: state specific messages. The old single definitive
  // "not available on this device" is replaced by honest messages
  // per biometric state. Only 'no_hardware' is definitive.
  unlockNoHardware: 'This app could not find a fingerprint or face unlock it can use here. Use your PIN.',
  unlockNotEnrolled: 'No fingerprint or face is set up on this device. You can add one in your device settings.',
  unlockLockedOut: 'Too many attempts. Try again in a moment, or use your PIN.',
  unlockBridgeError: 'The biometric check could not run. You can try again or use your PIN.',
  unlockUnavailable: 'Biometric unlock could not be checked right now. You can try again or use your PIN.',
  unlockFailed: 'Could not unlock the documents.',
  sizeUnits: ['B', 'KB', 'MB', 'GB'],
} as const;

export interface VaultViewOptions {
  createdBy?: string;
  // When set, attachments link to this day or item and the list filters to it.
  dayId?: string;
  itemId?: string;
  // When set (the trip level Documents view), ticket type documents
  // are grouped into the wallet section above the list, each row
  // opening its booking's in app ticket view; the list below keeps
  // only the documents that are not tickets.
  walletItems?: readonly Item[];
  walletDays?: readonly Day[];
}

export interface VaultView {
  refresh(): Promise<void>;
  destroy(): void;
}

export function formatSize(bytes: number): string {
  const units = VAULT_STRINGS.sizeUnits;
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  const shown = unit === 0 || value >= 10 ? Math.round(value) : Math.round(value * 10) / 10;
  return shown + ' ' + units[unit];
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function mount(
  container: HTMLElement,
  vault: VaultService,
  tripId: string,
  options: VaultViewOptions = {},
): VaultView {
  let destroyed = false;
  // Locking is optional: plain VaultService callers keep the original
  // view, a LockableVaultService gets the lock screen and Lock button.
  const lockable: LockableVaultService | null =
    typeof (vault as LockableVaultService).isUnlocked === 'function' &&
    typeof (vault as LockableVaultService).unlock === 'function'
      ? (vault as LockableVaultService)
      : null;
  const root = el('section', 'vault');
  const header = el('div', 'vault-header');
  const heading = el('h2', 'vault-heading', VAULT_STRINGS.heading);
  const status = el('span', 'vault-status');
  status.setAttribute('aria-live', 'polite');
  const lockButton = el('button', 'vault-lock', VAULT_STRINGS.lock);
  lockButton.type = 'button';
  lockButton.hidden = true;
  header.append(heading, status, lockButton);
  const lockScreen = el('div', 'vault-locked');
  lockScreen.hidden = true;
  const lockedHeading = el('p', 'vault-locked-heading', VAULT_STRINGS.lockedHeading);
  const lockedHint = el('p', 'vault-locked-hint', VAULT_STRINGS.lockedHint);
  const unlockButton = el('button', 'vault-unlock', VAULT_STRINGS.unlockBiometric);
  unlockButton.type = 'button';
  const unlockNote = el('p', 'vault-unlock-note', '');
  unlockNote.hidden = true;
  lockScreen.append(lockedHeading, lockedHint, unlockButton, unlockNote);
  const input = el('input');
  input.type = 'file';
  input.multiple = true;
  input.hidden = true;
  const attachButton = el('button', 'vault-attach', VAULT_STRINGS.attach);
  attachButton.type = 'button';
  const error = el('p', 'vault-error');
  error.setAttribute('role', 'alert');
  error.hidden = true;
  const walletSection = el('section', 'vault-wallet');
  walletSection.hidden = true;
  const list = el('ul', 'vault-list');

  root.append(header, lockScreen, attachButton, input, error, walletSection, list);
  container.replaceChildren(root);

  // --- fix/vault-attach-busy-guard: single in-progress flag ---
  // One flag guards every attach entry point (the header button and
  // the empty state's attachFirst alike). While a batch runs, all
  // attach triggers are disabled or ignored, and the flag, the button
  // state, and the input reset are owned by the single running batch.
  let attachInProgress = false;

  // B8: the documents the list currently shows, by id, so the
  // long-press menu can resolve a row back to its document.
  const docsById = new Map<string, VaultDocument>();
  // B4: the document currently armed for inline confirm delete.
  let deleteArmId: string | null = null;

  function renderLocked(): void {
    lockScreen.hidden = false;
    attachButton.hidden = true;
    walletSection.hidden = true;
    list.replaceChildren();
    lockButton.hidden = true;
    status.textContent = '';
    showError(null);
    unlockButton.textContent = VAULT_STRINGS.unlockBiometric;
    unlockNote.hidden = true;
    if (lockable) {
      // Defect 14: use the full biometric status to pick the right
      // message. Never print a definitive "not available on this device"
      // when the check was inconclusive.
      void lockable
        .biometricStatus()
        .then((bs) => {
          if (destroyed || lockable.isUnlocked()) return;
          if (bs.state === 'available') return;
          // Not available: relabel the button and show the right note.
          unlockButton.textContent = VAULT_STRINGS.unlock;
          switch (bs.state) {
            case 'no_hardware':
              unlockNote.textContent = VAULT_STRINGS.unlockNoHardware;
              break;
            case 'not_enrolled':
              unlockNote.textContent = VAULT_STRINGS.unlockNotEnrolled;
              break;
            case 'locked_out':
              unlockNote.textContent = VAULT_STRINGS.unlockLockedOut;
              break;
            case 'bridge_error':
              unlockNote.textContent = VAULT_STRINGS.unlockBridgeError;
              break;
            default:
              // 'unavailable' or any future state
              unlockNote.textContent = VAULT_STRINGS.unlockUnavailable;
              break;
          }
          unlockNote.hidden = false;
        })
        .catch(() => undefined);
    }
  }

  function renderUnlockedChrome(): void {
    lockScreen.hidden = true;
    attachButton.hidden = false;
    lockButton.hidden = !lockable;
  }

  function showError(message: string | null): void {
    error.textContent = message ?? '';
    error.hidden = message === null;
  }

  function renderStatus(s: StorageStatus | null): void {
    // The state class is assigned through className, not classList:
    // the whole class is derived from the state, so one assignment
    // keeps the pill and its state from ever drifting apart.
    let stateClass = 'vault-status';
    if (!s || !s.supported) {
      status.textContent = VAULT_STRINGS.statusUnavailable;
      status.title = '';
      stateClass += ' is-unavailable';
    } else if (s.persisted) {
      status.textContent = VAULT_STRINGS.savedOffline;
      status.title = VAULT_STRINGS.savedOfflineHint;
      stateClass += ' is-persisted';
    } else {
      status.textContent = VAULT_STRINGS.notPersisted;
      status.title = VAULT_STRINGS.notPersistedHint;
      stateClass += ' is-not-persisted';
    }
    status.className = stateClass;
  }

  // Synchronise the disabled state of every attach trigger that
  // currently exists in the DOM with the attachInProgress flag.
  function syncAttachDisabled(): void {
    attachButton.disabled = attachInProgress;
    // The empty state's attachFirst button is re-created on every
    // renderList call, so we find whatever instance is live now.
    const attachFirst = list.querySelector('.vault-attach-first') as HTMLButtonElement | null;
    if (attachFirst) attachFirst.disabled = attachInProgress;
  }

  function renderList(docs: VaultDocument[]): void {
    docsById.clear();
    for (const d of docs) docsById.set(d.id, d);
    let rest = docs;
    if (options.walletItems) {
      const entries = walletEntries(docs, options.walletItems, options.walletDays ?? []);
      rest = nonTicketDocuments(docs, options.walletItems);
      renderWallet(entries);
    } else {
      walletSection.hidden = true;
      walletSection.replaceChildren();
    }
    if (rest.length === 0) {
      if (docs.length === 0) {
        // The empty state carries its first action beside the
        // explanation: attaching the first document, through the
        // same file input as the header's Attach button.
        const empty = el('li', 'vault-empty empty-state empty-state--no-documents');
        const art = el('span', 'vault-empty-art');
        art.innerHTML = emptyArt('no-documents');
        const text = el('span', 'vault-empty-text empty-state__body', VAULT_STRINGS.empty);
        const attachFirst = el('button', 'vault-attach-first', VAULT_STRINGS.attach);
        attachFirst.type = 'button';
        attachFirst.addEventListener('click', () => input.click());
        empty.append(art, text, attachFirst);
        list.replaceChildren(empty);
        const demo = buildDemo('no-documents', empty);
        if (demo) empty.appendChild(demo);
      } else {
        list.replaceChildren();
      }
      // Keep every freshly rendered attach trigger in sync with
      // the in-progress flag (the attachFirst button just created
      // must be disabled when a batch is already running).
      syncAttachDisabled();
      return;
    }
    list.replaceChildren(...rest.map(renderRow));
    syncAttachDisabled();
  }

  // The wallet section: one row per ticket, its booking named, and the
  // primary action opening the booking's in app ticket view (the same
  // renderTicket route the booking expansion uses). Opening the raw
  // document and deleting it stay available as secondary actions, so
  // no vault capability is lost by the grouping. An unlinked ticket
  // has no booking to render a pass from, so its primary action opens
  // the document itself.
  function renderWallet(entries: ReturnType<typeof walletEntries>): void {
    walletSection.replaceChildren();
    walletSection.hidden = false;
    const heading = el('h3', 'vault-wallet-heading', WALLET_STRINGS.heading);
    if (entries.length === 0) {
      // The wallet section keeps its home on the Documents page even
      // before the first ticket lands: an empty state in place, so
      // the traveler learns where passes will live.
      const empty = el('p', 'vault-wallet-empty', WALLET_STRINGS.empty);
      walletSection.append(heading, empty);
      return;
    }
    const rows = el('ul', 'vault-wallet-list');
    for (const entry of entries) {
      const row = el('li', 'vault-wallet-row');
      row.dataset.id = entry.doc.id;
      const name = el('span', 'vault-wallet-name', entry.doc.name);
      const booking = el(
        'span',
        'vault-wallet-booking',
        entry.item ? entry.item.title : WALLET_STRINGS.noBooking,
      );
      row.append(name, booking);
      if (entry.item) {
        // The pass action names the pass itself: a flight booking's
        // pass is its boarding pass, every other booking's is its
        // ticket. Never a generic Open where a pass is meant.
        const open = el(
          'a',
          'vault-wallet-open',
          entry.item.booking?.subtype === 'flight'
            ? WALLET_STRINGS.openBoardingPass
            : WALLET_STRINGS.openTicket,
        );
        open.setAttribute(
          'href',
          '#/trip/' + tripId + '/ticket/' + entry.item.id,
        );
        row.append(open);
      }
      const openButton = el('button', 'vault-open', VAULT_STRINGS.openDocument);
      openButton.type = 'button';
      openButton.addEventListener('click', () => void openDoc(entry.doc));
      const deleteButton = el('button', 'vault-delete', VAULT_STRINGS.delete);
      deleteButton.type = 'button';
      deleteButton.addEventListener('click', () => void deleteDoc(entry.doc));
      row.append(openButton, deleteButton);
      rows.append(row);
    }
    walletSection.append(heading, rows);
  }

  function renderRow(doc: VaultDocument): HTMLLIElement {
    const row = el('li', 'vault-row');
    row.dataset.id = doc.id;
    // B8: data attribute for long-press menu identification
    row.dataset.vaultDoc = doc.id;
    const name = el('span', 'vault-name', doc.name);
    const size = el('span', 'vault-size', formatSize(doc.sizeBytes));

    const openButton = el('button', 'vault-open', VAULT_STRINGS.open);
    openButton.type = 'button';
    openButton.addEventListener('click', () => void openDoc(doc));

    const deleteButton = el('button', 'vault-delete', VAULT_STRINGS.delete);
    deleteButton.type = 'button';
    deleteButton.addEventListener('click', () => void deleteDoc(doc));

    // B8: visible affordance for the long-press menu
    const moreBtn = el('button', 'vault-row__more');
    moreBtn.type = 'button';
    moreBtn.textContent = '\u22ef';
    moreBtn.setAttribute('aria-label', 'Actions for ' + doc.name);
    moreBtn.dataset.vaultMore = doc.id;

    row.append(name, size, moreBtn, openButton, deleteButton);
    return row;
  }

  // Refresh generation: a refresh that resolves after a newer one
  // started (the Lock button fires its own) must not render over
  // the newer state.
  let refreshGen = 0;

  async function refresh(): Promise<void> {
    if (destroyed) return;
    if (lockable && !lockable.isUnlocked()) {
      renderLocked();
      return;
    }
    renderUnlockedChrome();
    const gen = ++refreshGen;
    try {
      const [docs, s] = await Promise.all([
        vault.list({ tripId, dayId: options.dayId, itemId: options.itemId }),
        vault.storageStatus().catch(() => null),
      ]);
      if (destroyed || gen !== refreshGen) return;
      // A lock that landed while this fetch was in flight wins:
      // the documents it fetched are metadata a locked view must
      // never show (slice 14b claim 1). The locking service also
      // rechecks and throws on this path; this guard covers a
      // lockable view over a service that does not.
      if (lockable && !lockable.isUnlocked()) {
        renderLocked();
        return;
      }
      // FIX: clear any standing load error on success so a stale
      // "Could not load documents." never sits beside a fresh list.
      // Only the load error is cleared: a fresher outcome line (an
      // attach result set just before this refresh) must stand.
      if (error.textContent === VAULT_STRINGS.loadFailed) showError(null);
      renderList(docs);
      renderStatus(s);
    } catch (err) {
      if (destroyed || gen !== refreshGen) return;
      // FIX: clear the previous list and wallet so stale rows with
      // live controls never stand beside a load-failure error.
      list.replaceChildren();
      walletSection.hidden = true;
      walletSection.replaceChildren();
      if (isVaultLockedError(err)) renderLocked();
      else showError(VAULT_STRINGS.loadFailed);
    }
  }

  async function unlockVault(): Promise<void> {
    if (!lockable) return;
    showError(null);
    unlockButton.disabled = true;
    try {
      await lockable.unlock();
    } catch {
      showError(VAULT_STRINGS.unlockFailed);
    } finally {
      unlockButton.disabled = false;
    }
    await refresh();
  }

  async function attachFiles(files: FileList): Promise<void> {
    // fix/vault-attach-busy-guard: if a batch is already running,
    // ignore this call entirely – the input's change handler or
    // a second click must not start a competing batch.
    if (attachInProgress) return;
    attachInProgress = true;
    showError(null);
    syncAttachDisabled();
    const batch = Array.from(files);
    let saved = 0;
    let locked = false;
    const failedNames: string[] = [];
    try {
      // One file's failure never abandons the rest of the batch
      // (slice 14b claim 5): every file is attempted, and the
      // outcome is reported per file below.
      for (const file of batch) {
        try {
          await vault.attach(file, {
            tripId,
            dayId: options.dayId ?? null,
            itemId: options.itemId ?? null,
            createdBy: options.createdBy ?? 'local',
          });
          saved++;
        } catch (err) {
          // A locked vault is not a per file failure: the batch is
          // reported as a lock below, not as files that failed.
          if (isVaultLockedError(err)) locked = true;
          else failedNames.push(file.name);
        }
      }
    } finally {
      attachInProgress = false;
      syncAttachDisabled();
      input.value = '';
      // The honest outcome line goes up before the refresh: the
      // refresh renders the saved files into the list, and its own
      // error handling (a load failure, a lock) replaces this
      // message when a fresher fact exists.
      if (locked) {
        renderLocked();
      } else if (failedNames.length > 0) {
        showError(
          batch.length === 1
            ? VAULT_STRINGS.attachFailed
            : VAULT_STRINGS.attachPartial
                .replace('{saved}', String(saved))
                .replace('{total}', String(batch.length))
                .replace('{names}', failedNames.join(', ')),
        );
      }
      await refresh();
    }
  }

  async function openDoc(doc: VaultDocument): Promise<void> {
    showError(null);
    try {
      const blob = await vault.open(doc.id);
      const ok = downloadBlob(doc.name, blob);
      if (!ok) {
        showError(VAULT_STRINGS.openFailed);
      }
    } catch {
      showError(VAULT_STRINGS.openFailed);
    }
  }

  // --- code review pass 3, slice 17, finding 2: delete guard ---
  // A delete in flight leaves its button live (the list re renders
  // only when the refresh after the delete lands), so a double tap
  // used to run deleteDoc twice: a second confirm, and a second
  // delete call whose failure could surface deleteFailed right after
  // the first delete had already succeeded. One in flight set guards
  // every delete entry point, mirroring the attach guard above.
  const deletionsInFlight = new Set<string>();

  async function deleteDoc(doc: VaultDocument): Promise<void> {
    if (deletionsInFlight.has(doc.id)) return;
    // B4: the two-step in app confirm replaces the browser dialog. The
    // first tap arms the row with its consequence written out; only the
    // armed confirm's own Delete button deletes. Further taps on the
    // row's Delete button while armed are ignored, so a double tap can
    // never delete (the pass 3 double tap guard, kept under the new
    // flow; the hand back's second tap confirms variant was not landed
    // for exactly this reason).
    if (deleteArmId === doc.id) return;
    deleteArmId = doc.id;
    const row = list.querySelector('[data-vault-doc="' + doc.id + '"]') as HTMLElement | null;
    if (!row) {
      deleteArmId = null;
      return;
    }
    const confirmHost = el('div', 'vault-row__confirm');
    renderInlineConfirm(confirmHost, {
      consequence: VAULT_STRINGS.confirmDelete.replace('{name}', doc.name),
      confirmLabel: VAULT_STRINGS.delete,
      cancelLabel: 'Cancel',
      onConfirm: () => {
        deleteArmId = null;
        void (async () => {
          if (deletionsInFlight.has(doc.id)) return;
          deletionsInFlight.add(doc.id);
          showError(null);
          try {
            await vault.delete(doc.id);
          } catch {
            showError(VAULT_STRINGS.deleteFailed);
          } finally {
            deletionsInFlight.delete(doc.id);
          }
          await refresh();
        })();
      },
      onCancel: () => {
        deleteArmId = null;
        confirmHost.remove();
      },
    });
    row.append(confirmHost);
  }

  unlockButton.addEventListener('click', () => void unlockVault());
  lockButton.addEventListener('click', () => {
    lockable?.lock();
    void refresh();
  });
  attachButton.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    if (input.files && input.files.length > 0) void attachFiles(input.files);
  });

  // B8: document rows carry the long-press menu with their existing
  // actions (open, delete), opened by long press or the row's visible
  // more button. The row's own buttons keep working as before.
  const detachDocMenu = attachLongPressMenu(list, {
    rowSelector: '[data-vault-doc]',
    affordanceSelector: '[data-vault-more]',
    actionsFor: (row) => {
      const doc = docsById.get(row.dataset.vaultDoc ?? '');
      if (!doc) return [];
      return [
        { label: VAULT_STRINGS.open, action: () => void openDoc(doc) },
        { label: VAULT_STRINGS.delete, danger: true, action: () => void deleteDoc(doc) },
      ];
    },
  });

  list.replaceChildren(el('li', 'vault-loading', VAULT_STRINGS.loading));
  void refresh();

  return {
    refresh,
    destroy(): void {
      destroyed = true;
      detachDocMenu();
      container.replaceChildren();
    },
  };
}
