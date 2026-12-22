// Evening recap view: one day's recap line and counts, precomputed by
// src/core/recap.ts, plus the traveler's own additions: one journal
// line and one picked photo for the day. The stored record lives behind
// the callbacks (the app shell saves through the repo); this view only
// renders what it is handed and reports edits. Framework free. All text
// is written with textContent, never innerHTML, because the line is
// built from user content on shared trips.

import { draftJournalLine } from '../core/recap-draft';
import { formatTrackDistance } from '../core/day-track';
import { moneyTotalsLabel, type DayRecap, type RecapMoney } from '../core/recap';
import type { TomorrowBranchPrompt } from '../core/branch-decisions';
import type { ReadinessNext } from '../core/readiness-next';
import type { OfflineContract } from '../core/offline-contract';

export const EVENING_RECAP_STRINGS = {
  heading: 'Evening recap',
  photoPrompt: "Pick today's photo for the album.",
  placesDone: 'Places done',
  dropped: 'Removed',
  // Fork decision changes are "Switches" (iteration 8): the word
  // swap belongs to the swap slot mechanism alone.
  swaps: 'Switches',
  benchPromotions: 'Pulled from the bench',
  checks: 'Checks complete',
  checksValue: (completed: number, total: number) => completed + ' of ' + total,
  journalLabel: 'Journal',
  journalPlaceholder: 'One line about today, if you like.',
  journalSave: 'Save journal line',
  journalDraft: 'Draft it for me',
  shareDay: 'Share this day',
  journalEdit: 'Edit journal line',
  photoLabel: "Today's photo",
  photoPick: (name: string) => 'Pick ' + name + ' as today\u2019s photo',
  photoPicked: (name: string) => name + ' is today\u2019s photo.',
  photoUnavailable: 'That photo is no longer available.',
  readinessHeading: 'Ready for tomorrow',
  readinessNotSaved: 'Not saved',
  readinessDueTomorrow: 'Due tomorrow',
  offlineHeading: 'Offline for tomorrow',
  downloadTonight: 'Download tonight',
  offlineReady: 'Tomorrow is ready offline',
  onDeviceHeading: 'On this device (works with no connection)',
  needsConnectionHeading: 'Needs a connection',
  walkedToday: 'Walked today',
  spentToday: 'Spent today',
  stillDueTomorrow: 'Still due tomorrow',
  moneyMissingCurrency: (count: number) =>
    count +
    (count === 1 ? ' item has' : ' items have') +
    ' a cost but no currency, so it is not in the total above.',
  dueMissingCurrency: (count: number) =>
    count +
    (count === 1 ? ' booking has' : ' bookings have') +
    ' a balance due tomorrow but no currency for it, so it is not in the total above.',
  tomorrowDecisionHeading: "Tomorrow's first decision",
  chosenLabel: (label: string) => 'Going with: ' + label,
  swapTo: (optionLabel: string) => 'Switch to ' + optionLabel,
  resolveTomorrow: (optionLabel: string) => 'Resolve: go with ' + optionLabel,
};

const S = EVENING_RECAP_STRINGS;

// One of today's photos, as the recap card needs it: an id to pick, a
// name to label it, and a resolved URL when the caller could read the
// bytes (the picked photo renders as an image only with a URL; without
// one it renders as its name, never a broken image).
export interface EveningRecapPhoto {
  id: string;
  name: string;
  url?: string | null;
}

export interface EveningRecapOptions {
  recap: DayRecap;
  /** Precomputed one sentence summary, from recapLine in core/recap.ts. */
  line: string;
  /** Today's photos, for the pick. Omitted or empty: no picker, and a
   *  picked photo renders by name only when the caller names it here. */
  photos?: readonly EveningRecapPhoto[];
  /** Called with the trimmed journal line when the traveler saves it.
   *  Omitted: the journal line renders read only, with no editor. */
  onSaveJournal?: (line: string) => void;
  /** Titles of what was done today, in order. With them, the journal editor
   *  offers a drafted line the traveler can edit. */
  doneTitles?: readonly string[];
  /** Called with a short text when the traveler shares the day. Omitted:
   *  no share button. */
  onShare?: (text: string) => void;
  /** Called with the photo id when the traveler picks one of today's
   *  photos. Omitted: today's photos render without pick actions. */
  onPickPhoto?: (photoId: string) => void;
  /** The Ready for tomorrow section, precomputed by
   *  buildReadinessNext in core/readiness-next.ts. Omitted or null:
   *  the card is exactly the card it was before the section existed. */
  readiness?: ReadinessNext | null;
  /** The offline readiness contract for tomorrow, precomputed by
   *  buildOfflineContract in core/offline-contract.ts. Omitted or
   *  null (and no download callback): no offline section is shown. */
  offlineContract?: OfflineContract | null;
  /** Runs the bundle preparation for tomorrow (the shell wires this
   *  to services/tomorrow-bundle prepareTomorrowBundle and a re
   *  render, so the contract above is rebuilt from the fresh
   *  manifest). Omitted: no Download tonight button is shown. */
  onDownloadTonight?: () => void;
  /** True while a download tonight run is in flight. */
  offlineBusy?: boolean;
  /** The recap money reconciliation, precomputed by buildRecapMoney
   *  in core/recap.ts: spent today and balances still due tomorrow.
   *  There is no day plan figure, so no over or under is ever shown.
   *  Omitted or null: no money rows. */
  money?: RecapMoney | null;
  /** Fog of war: the day's walked distance in kilometres, from the
   *  day's recorded track. Omitted, null or 0: no walked row. */
  walkedKm?: number | null;
  /** Fog of war: the walked row's label. The host passes the
   *  recorded route wording when the day's movement was not walking
   *  (background capture includes transit and driving). Omitted: the
   *  walked today wording. */
  walkedLabel?: string;
  /** Tomorrow's first branch decision prompt, precomputed by
   *  firstBranchPrompt in core/branch-decisions.ts. Omitted or null:
   *  no decision section. */
  tomorrowDecision?: TomorrowBranchPrompt | null;
  /** Swaps a resolved tomorrow decision to the named option (the
   *  shell applies core swapBranchResolution). Offered only while the
   *  prompt says the resolution is still reversible. Omitted: the
   *  decision renders without swap actions. */
  onSwapTomorrowDecision?: (branchId: string, optionId: string) => void;
  /** Resolves an unresolved tomorrow decision to the named option,
   *  through the same evening resolution the pack offers. Omitted:
   *  the decision renders without resolve actions. */
  onResolveTomorrowDecision?: (branchId: string, optionId: string) => void;
}

export interface EveningRecapHandle {
  update: (next: EveningRecapOptions) => void;
  destroy: () => void;
}

export function mount(container: HTMLElement, options: EveningRecapOptions): EveningRecapHandle {
  let state: EveningRecapOptions = {
    recap: options.recap,
    line: options.line,
    photos: options.photos ?? [],
    onSaveJournal: options.onSaveJournal,
    doneTitles: options.doneTitles ?? [],
    onShare: options.onShare,
    onPickPhoto: options.onPickPhoto,
    readiness: options.readiness ?? null,
    offlineContract: options.offlineContract ?? null,
    onDownloadTonight: options.onDownloadTonight,
    offlineBusy: options.offlineBusy ?? false,
    money: options.money ?? null,
    walkedKm: options.walkedKm ?? null,
    walkedLabel: options.walkedLabel,
    tomorrowDecision: options.tomorrowDecision ?? null,
    onSwapTomorrowDecision: options.onSwapTomorrowDecision,
    onResolveTomorrowDecision: options.onResolveTomorrowDecision,
  };
  // The journal draft: while the traveler is editing, re renders (for
  // example after a photo pick saves) must not clobber what they typed.
  let editingJournal = false;
  let journalDraft: string | null = null;
  const root = document.createElement('section');
  root.className = 'evening-recap';
  root.setAttribute('aria-label', S.heading);
  const heading = document.createElement('h2');
  heading.textContent = S.heading;
  const body = document.createElement('div');
  root.append(heading, body);
  container.appendChild(root);
  let destroyed = false;

  function countRow(label: string, value: string): HTMLElement {
    const li = document.createElement('li');
    li.className = 'evening-recap__count';
    const name = document.createElement('span');
    name.className = 'evening-recap__count-label';
    name.textContent = label;
    const val = document.createElement('span');
    val.className = 'evening-recap__count-value';
    val.textContent = value;
    li.append(name, val);
    return li;
  }

  function renderJournal(parent: HTMLElement): void {
    const recap = state.recap;
    // No journal line and no way to write one: the card is exactly the
    // card it was before journal lines existed.
    if (recap.journalLine === null && !state.onSaveJournal) return;
    const wrap = document.createElement('div');
    wrap.className = 'evening-recap__journal';
    const label = document.createElement('p');
    label.className = 'evening-recap__journal-label';
    label.textContent = S.journalLabel;
    wrap.appendChild(label);
    if (recap.journalLine !== null && !editingJournal) {
      const text = document.createElement('p');
      text.className = 'evening-recap__journal-line';
      text.textContent = recap.journalLine;
      wrap.appendChild(text);
    }
    if (state.onSaveJournal) {
      if (editingJournal || recap.journalLine === null) {
        const input = document.createElement('textarea');
        input.className = 'evening-recap__journal-input';
        input.setAttribute('aria-label', S.journalLabel);
        input.setAttribute('placeholder', S.journalPlaceholder);
        input.setAttribute('autocomplete', 'off');
        input.value = journalDraft ?? recap.journalLine ?? '';
        input.addEventListener('input', () => {
          journalDraft = input.value;
        });
        const save = document.createElement('button');
        save.type = 'button';
        save.className = 'evening-recap__journal-save';
        save.textContent = S.journalSave;
        save.addEventListener('click', () => {
          const line = (journalDraft ?? input.value).trim();
          editingJournal = false;
          journalDraft = null;
          state.onSaveJournal?.(line);
        });
        const draftLine = draftJournalLine(state.doneTitles ?? []);
        if (draftLine) {
          const draft = document.createElement('button');
          draft.type = 'button';
          draft.className = 'evening-recap__journal-draft btn-tertiary';
          draft.textContent = S.journalDraft;
          draft.addEventListener('click', () => {
            journalDraft = draftLine;
            input.value = draftLine;
            input.focus();
          });
          wrap.append(input, draft, save);
        } else {
          wrap.append(input, save);
        }
      } else {
        const edit = document.createElement('button');
        edit.type = 'button';
        edit.className = 'evening-recap__journal-edit';
        edit.textContent = S.journalEdit;
        edit.addEventListener('click', () => {
          editingJournal = true;
          journalDraft = recap.journalLine;
          render();
        });
        wrap.appendChild(edit);
      }
    }
    const shareText = recap.journalLine ?? draftJournalLine(state.doneTitles ?? []);
    if (state.onShare && shareText) {
      const share = document.createElement('button');
      share.type = 'button';
      share.className = 'evening-recap__share btn-secondary';
      share.textContent = S.shareDay;
      share.addEventListener('click', () => state.onShare?.(shareText));
      wrap.appendChild(share);
    }
    parent.appendChild(wrap);
  }

  function renderPhoto(parent: HTMLElement): void {
    const recap = state.recap;
    const photos = state.photos ?? [];
    const picked = recap.recapPhotoId
      ? photos.find((p) => p.id === recap.recapPhotoId) ?? null
      : null;
    if (recap.recapPhotoId !== null && (!picked || !picked.url)) {
      // The picked photo is gone from the caller's list, or carries
      // no url: say so plainly instead of rendering a bare figure
      // whose only content is a caption naming nothing.
      const note = document.createElement('p');
      note.className = 'evening-recap__photo-unavailable muted';
      note.textContent = S.photoUnavailable;
      parent.appendChild(note);
    } else if (recap.recapPhotoId !== null) {
      const figure = document.createElement('figure');
      figure.className = 'evening-recap__photo';
      if (picked && picked.url) {
        const img = document.createElement('img');
        img.className = 'evening-recap__photo-img';
        img.src = picked.url;
        img.alt = picked.name;
        figure.appendChild(img);
      }
      const caption = document.createElement('figcaption');
      caption.className = 'evening-recap__photo-caption';
      caption.textContent = S.photoPicked(picked ? picked.name : S.photoLabel);
      figure.appendChild(caption);
      parent.appendChild(figure);
    } else if (recap.photoPrompt.needed) {
      const prompt = document.createElement('p');
      prompt.className = 'evening-recap__photo-prompt';
      prompt.textContent = S.photoPrompt;
      parent.appendChild(prompt);
    }
    if (state.onPickPhoto && photos.length > 0) {
      const picker = document.createElement('div');
      picker.className = 'evening-recap__photo-picker';
      const pickerLabel = document.createElement('p');
      pickerLabel.className = 'evening-recap__photo-picker-label';
      pickerLabel.textContent = S.photoLabel;
      picker.appendChild(pickerLabel);
      for (const photo of photos) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className =
          'evening-recap__photo-option' +
          (photo.id === recap.recapPhotoId ? ' is-picked' : '');
        button.setAttribute('aria-label', S.photoPick(photo.name));
        if (photo.url) {
          const img = document.createElement('img');
          img.className = 'evening-recap__photo-thumb';
          img.src = photo.url;
          img.alt = '';
          button.appendChild(img);
        }
        const name = document.createElement('span');
        name.className = 'evening-recap__photo-name';
        name.textContent = photo.name;
        button.appendChild(name);
        button.addEventListener('click', () => {
          state.onPickPhoto?.(photo.id);
        });
        picker.appendChild(button);
      }
      parent.appendChild(picker);
    }
  }

  function renderReadiness(parent: HTMLElement): void {
    const readiness = state.readiness;
    if (!readiness) return;
    const wrap = document.createElement('div');
    wrap.className = 'evening-recap__readiness';
    const line = document.createElement('p');
    line.className = 'evening-recap__readiness-line';
    line.textContent = readiness.readyLine;
    wrap.appendChild(line);
    if (readiness.tripEnds) {
      parent.appendChild(wrap);
      return;
    }
    const missing = readiness.saved?.missingNames ?? [];
    // The quiet case (everything saved, nothing due) still carries
    // the first commitment and the preparation line below: they are
    // the section's purpose, not noise. Quiet means only that the
    // misses and dues lists are absent.
    if (missing.length > 0) {
      const list = document.createElement('ul');
      list.className = 'evening-recap__readiness-missing';
      for (const name of missing) {
        const li = document.createElement('li');
        li.className = 'evening-recap__readiness-missing-item';
        li.textContent = S.readinessNotSaved + ': ' + name;
        list.appendChild(li);
      }
      wrap.appendChild(list);
    }
    if (readiness.dueTomorrow.length > 0) {
      const list = document.createElement('ul');
      list.className = 'evening-recap__readiness-due';
      for (const check of readiness.dueTomorrow) {
        const li = document.createElement('li');
        li.className = 'evening-recap__readiness-due-item';
        li.textContent = S.readinessDueTomorrow + ': ' + check.title;
        list.appendChild(li);
      }
      wrap.appendChild(list);
    }
    if (readiness.firstCommitmentLine) {
      const first = document.createElement('p');
      first.className = 'evening-recap__readiness-first';
      first.textContent = readiness.firstCommitmentLine;
      wrap.appendChild(first);
    }
    const prep = document.createElement('p');
    prep.className = 'evening-recap__readiness-prep';
    prep.textContent = readiness.preparationLine;
    wrap.appendChild(prep);
    parent.appendChild(wrap);
  }

  function renderOffline(parent: HTMLElement): void {
    const contract = state.offlineContract ?? null;
    if (!contract && !state.onDownloadTonight) return;
    // No tomorrow: the readiness line already says it is the last day, and
    // there is nothing to keep offline for a day that does not exist.
    if (contract?.tripEnds) return;
    const wrap = document.createElement('div');
    wrap.className = 'evening-recap__offline';
    const heading = document.createElement('p');
    heading.className = 'evening-recap__offline-heading';
    heading.textContent = S.offlineHeading;
    wrap.appendChild(heading);
    if (state.onDownloadTonight) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'evening-recap__offline-download';
      button.textContent = S.downloadTonight;
      if (state.offlineBusy) button.disabled = true;
      button.addEventListener('click', () => {
        state.onDownloadTonight?.();
      });
      wrap.appendChild(button);
    }
    if (contract) {
      const confirmation = document.createElement('p');
      confirmation.className = 'evening-recap__offline-confirmation';
      confirmation.textContent = contract.confirmationLine;
      wrap.appendChild(confirmation);
      const renderList = (
        listHeading: string,
        items: readonly string[],
        listClass: string,
        itemClass: string,
      ): void => {
        if (items.length === 0) return;
        const h = document.createElement('p');
        h.className = 'evening-recap__offline-list-heading';
        h.textContent = listHeading;
        wrap.appendChild(h);
        const list = document.createElement('ul');
        list.className = listClass;
        for (const item of items) {
          const li = document.createElement('li');
          li.className = itemClass;
          li.textContent = item;
          list.appendChild(li);
        }
        wrap.appendChild(list);
      };
      renderList(
        S.onDeviceHeading,
        contract.onDevice,
        'evening-recap__offline-on-device',
        'evening-recap__offline-on-device-item',
      );
      renderList(
        S.needsConnectionHeading,
        contract.needsConnection,
        'evening-recap__offline-needs-connection',
        'evening-recap__offline-needs-connection-item',
      );
    }
    parent.appendChild(wrap);
  }

  function renderMoney(parent: HTMLElement): void {
    const money = state.money;
    if (!money) return;
    const hasSpent = money.spentToday.totals.length > 0;
    const hasDue = money.dueTomorrow.length > 0;
    const hasMissing =
      money.spentToday.missingCurrencyItemIds.length > 0 ||
      money.dueTomorrowMissingCurrencyItemIds.length > 0;
    if (!hasSpent && !hasDue && !hasMissing) return;
    const wrap = document.createElement('div');
    wrap.className = 'evening-recap__money';
    const counts = document.createElement('ul');
    counts.className = 'evening-recap__money-counts';
    if (hasSpent) {
      counts.appendChild(countRow(S.spentToday, moneyTotalsLabel(money.spentToday.totals)));
    }
    if (hasDue) {
      counts.appendChild(countRow(S.stillDueTomorrow, moneyTotalsLabel(money.dueTomorrow)));
    }
    if (counts.children.length > 0) wrap.appendChild(counts);
    if (money.spentToday.missingCurrencyItemIds.length > 0) {
      const note = document.createElement('p');
      note.className = 'evening-recap__money-note';
      note.textContent = S.moneyMissingCurrency(money.spentToday.missingCurrencyItemIds.length);
      wrap.appendChild(note);
    }
    if (money.dueTomorrowMissingCurrencyItemIds.length > 0) {
      const note = document.createElement('p');
      note.className = 'evening-recap__money-note';
      note.textContent = S.dueMissingCurrency(money.dueTomorrowMissingCurrencyItemIds.length);
      wrap.appendChild(note);
    }
    parent.appendChild(wrap);
  }

  function renderTomorrowDecision(parent: HTMLElement): void {
    const prompt = state.tomorrowDecision;
    if (!prompt) return;
    const wrap = document.createElement('div');
    wrap.className = 'evening-recap__tomorrow-decision';
    const heading = document.createElement('p');
    heading.className = 'evening-recap__tomorrow-decision-heading';
    heading.textContent = S.tomorrowDecisionHeading;
    wrap.appendChild(heading);
    const question = document.createElement('p');
    question.className = 'evening-recap__tomorrow-decision-question';
    question.textContent = prompt.question;
    wrap.appendChild(question);
    if (prompt.resolved) {
      if (prompt.selectedLabel) {
        const chosen = document.createElement('p');
        chosen.className = 'evening-recap__tomorrow-decision-chosen';
        chosen.textContent = S.chosenLabel(prompt.selectedLabel);
        wrap.appendChild(chosen);
      }
      if (!prompt.reversible && prompt.refusalReason) {
        const reason = document.createElement('p');
        reason.className = 'evening-recap__tomorrow-decision-refusal';
        reason.textContent = prompt.refusalReason;
        wrap.appendChild(reason);
      }
      if (prompt.reversible && state.onSwapTomorrowDecision) {
        const onSwap = state.onSwapTomorrowDecision;
        for (const option of prompt.options) {
          if (option.optionId === prompt.selectedOptionId) continue;
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'evening-recap__tomorrow-decision-swap';
          button.textContent = S.swapTo(option.label);
          button.dataset.branch = prompt.branchId;
          button.dataset.option = option.optionId;
          button.addEventListener('click', () => onSwap(prompt.branchId, option.optionId));
          wrap.appendChild(button);
        }
      }
    } else if (state.onResolveTomorrowDecision) {
      const onResolve = state.onResolveTomorrowDecision;
      for (const option of prompt.options) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'evening-recap__tomorrow-decision-resolve';
        button.textContent = S.resolveTomorrow(option.label);
        button.dataset.branch = prompt.branchId;
        button.dataset.option = option.optionId;
        button.addEventListener('click', () => onResolve(prompt.branchId, option.optionId));
        wrap.appendChild(button);
      }
    }
    parent.appendChild(wrap);
  }

  function render(): void {
    if (destroyed) return;
    body.replaceChildren();
    const recap = state.recap;
    const line = document.createElement('p');
    line.className = 'evening-recap__line';
    line.textContent = state.line;
    body.appendChild(line);
    const counts = document.createElement('ul');
    counts.className = 'evening-recap__counts';
    counts.appendChild(countRow(S.placesDone, String(recap.itemsDone)));
    counts.appendChild(countRow(S.dropped, String(recap.itemsDropped)));
    counts.appendChild(countRow(S.swaps, String(recap.swaps)));
    counts.appendChild(countRow(S.benchPromotions, String(recap.benchPromotions)));
    // "0 of 0" is an empty state, not a result: no row until there is a check.
    if (recap.checksTotal > 0) {
      counts.appendChild(
        countRow(S.checks, S.checksValue(recap.checksCompleted, recap.checksTotal)),
      );
    }
    if (state.walkedKm != null && state.walkedKm > 0) {
      counts.appendChild(countRow(state.walkedLabel ?? S.walkedToday, formatTrackDistance(state.walkedKm)));
    }
    body.appendChild(counts);
    renderMoney(body);
    renderJournal(body);
    renderPhoto(body);
    renderTomorrowDecision(body);
    renderReadiness(body);
    renderOffline(body);
  }

  render();
  return {
    update(next) {
      if (destroyed) return;
      state = {
        recap: next.recap,
        line: next.line,
        photos: next.photos ?? [],
        onSaveJournal: next.onSaveJournal,
        doneTitles: next.doneTitles ?? [],
        onShare: next.onShare,
        onPickPhoto: next.onPickPhoto,
        readiness: next.readiness ?? null,
        offlineContract: next.offlineContract ?? null,
        onDownloadTonight: next.onDownloadTonight,
        offlineBusy: next.offlineBusy ?? false,
        money: next.money ?? null,
        tomorrowDecision: next.tomorrowDecision ?? null,
        onSwapTomorrowDecision: next.onSwapTomorrowDecision,
        onResolveTomorrowDecision: next.onResolveTomorrowDecision,
      };
      render();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      root.remove();
    },
  };
}
