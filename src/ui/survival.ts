// Survival phrases view: a quiet Essentials home for the bundled phrase
// packs. Framework free. All text is written with textContent, never
// innerHTML, following the today-checks view idiom.
//
// Show this mode (ideal form round 1, proposal 33): tapping a phrase
// opens a full screen, high contrast show view rendered entirely from
// the bundled pack data (fully offline). The local phrase is the
// dominant text, its translation sits smaller beneath it, and a reply
// strip of large tappable rows (Yes, No, and the pack's numbers, as
// resolved by src/core/phrase-show.ts) lets the other person point to
// an answer; tapping one opens that phrase in the same show view.
// Entries a pack does not have are omitted, never invented.

import {
  PHRASE_CATEGORIES,
  languageNoteFor,
  phrasesFor,
  type CountryPhrases,
  type Phrase,
  type PhraseCategory,
} from '../data/phrases';
import { resolvePhraseShow } from '../core/phrase-show';
import { renderShowCard } from './show-card';
import { attachOverlayBehavior, focusableWithin, holdWakeLock, type OverlayHandle } from './modal';

export const SURVIVAL_STRINGS = {
  heading: 'Survival phrases',
  languageLine: (language: string, country: string) => language + ' · ' + country,
  empty: 'No phrase pack for this place yet.',
  show: 'Show',
  back: 'Back',
  replyHeading: 'Point to your answer',
  categoryLabels: {
    greetings: 'Greetings',
    thanks: 'Thanks',
    directions: 'Directions',
    numbers: 'Numbers',
    food: 'Food',
    help: 'Help and emergency',
  } as Record<PhraseCategory, string>,
};

const S = SURVIVAL_STRINGS;

export interface SurvivalOptions {
  country: string;
}

export interface SurvivalHandle {
  update: (next: SurvivalOptions) => void;
  destroy: () => void;
}

export function mount(container: HTMLElement, options: SurvivalOptions): SurvivalHandle {
  let state = { country: options.country };
  // The phrase currently open in the show view, or null for the list.
  let shown: Phrase | null = null;
  const root = document.createElement('section');
  root.className = 'survival';
  root.setAttribute('aria-label', S.heading);
  const heading = document.createElement('h2');
  heading.textContent = S.heading;
  const body = document.createElement('div');
  root.append(heading, body);
  container.appendChild(root);
  let destroyed = false;
  // Modal contract for the show view (ui/modal.ts): while a phrase
  // is open the overlay holds focus and a wake lock; both release
  // on every render, which is the one path in and out.
  let showOverlay: OverlayHandle | null = null;
  let releaseWakeLock: (() => void) | null = null;
  // The element that opened the show view, and the phrase it was
  // showing, captured BEFORE the render that opens the show view
  // detaches the list (slice 14b claim 4): render replaces the
  // list wholesale, so by the time the overlay attaches, the
  // document's active element has already fallen back to the body
  // and the modal default would capture that instead of the real
  // opener. Reply navigation keeps the original pair: the return
  // target is the list button for the phrase first opened.
  let showOpener: HTMLElement | null = null;
  let returnToPhrase: Phrase | null = null;
  // The current list's Show buttons by phrase, rebuilt on every
  // list render: the captured opener is detached by the time the
  // show view closes, so the return leg focuses this list's own
  // button for the same phrase.
  const showButtons = new Map<Phrase, HTMLButtonElement>();
  function releaseShowOverlay(): void {
    showOverlay?.close();
    showOverlay = null;
    releaseWakeLock?.();
    releaseWakeLock = null;
  }

  function openShow(phrase: Phrase): void {
    if (!shown) {
      const active = document.activeElement as HTMLElement | null;
      showOpener =
        active && typeof active.focus === 'function' ? active : null;
      returnToPhrase = phrase;
    }
    shown = phrase;
    render();
  }

  function renderShow(pack: CountryPhrases, phrase: Phrase): void {
    const data = resolvePhraseShow(pack, phrase);
    // The shared show card pattern (ui/show-card.ts): very large
    // primary, secondary line, optional reply strip. This surface's
    // content rules are unchanged: every string comes from the pack
    // via resolvePhraseShow, and the reply strip data is its replies.
    // The shown phrase deliberately exceeds the UI-SPEC type scale
    // (--type-display tops out at 34px): its job is to be read across
    // a counter by someone else, so it takes the .phrase-show__local
    // display size in style.css instead of a scale token. Everything
    // else on this surface (translation, reply rows, back action)
    // follows the scale.
    const arabic = pack.language === 'Arabic';
    const view = renderShowCard({
      rootClass: 'phrase-show',
      rootRole: 'dialog',
      ariaLabel: data.translation,
      backLabel: S.back,
      backClass: 'phrase-show__back',
      onBack: () => {
        shown = null;
        render();
      },
      primary: data.local,
      primaryClass: 'phrase-show__local',
      ...(arabic ? { primaryDir: 'rtl' } : {}),
      secondary: data.translation,
      secondaryClass: 'phrase-show__translation',
      ...(data.romanized
        ? { tertiary: data.romanized, tertiaryClass: 'phrase-show__romanized' }
        : {}),
      replyHeading: S.replyHeading,
      replyHeadingClass: 'phrase-show__reply-heading',
      repliesClass: 'phrase-show__replies',
      replyClass: 'phrase-show__reply',
      replyPrimaryClass: 'phrase-show__reply-local',
      replySecondaryClass: 'phrase-show__reply-en',
      replies: data.replies.map((reply) => {
        const target = reply.phrase;
        return {
          kind: reply.kind,
          primary: reply.phrase.local,
          secondary: reply.phrase.en,
          ...(arabic ? { primaryDir: 'rtl' } : {}),
          onSelect: () => openShow(target),
        };
      }),
    });
    body.appendChild(view);
    // The show view is a dialog: focus lands on its Back control
    // (the card's first element), Tab stays inside, Escape goes
    // back to the list, and the screen stays awake for the
    // handover (accessibility findings 5.1 and 7.2).
    const backButton = focusableWithin(view)[0] ?? null;
    showOverlay = attachOverlayBehavior(view, {
      onClose: () => {
        shown = null;
        render();
      },
      initialFocus: backButton,
      // The opener captured in openShow, before render detached
      // it; without this the attach would default to whatever
      // holds focus now, which is the body fallback.
      ...(showOpener ? { opener: showOpener } : {}),
    });
    releaseWakeLock = holdWakeLock();
  }

  function render(): void {
    if (destroyed) return;
    releaseShowOverlay();
    body.replaceChildren();
    const pack = phrasesFor(state.country);
    if (!pack) {
      shown = null;
      returnToPhrase = null;
      showOpener = null;
      const p = document.createElement('p');
      p.className = 'survival__empty kit-empty';
      p.textContent = languageNoteFor(state.country) ?? S.empty;
      body.appendChild(p);
      return;
    }
    if (shown) {
      renderShow(pack, shown);
      return;
    }
    showButtons.clear();
    const lang = document.createElement('p');
    lang.className = 'survival__language';
    lang.textContent = S.languageLine(pack.language, pack.country);
    body.appendChild(lang);
    for (const category of PHRASE_CATEGORIES) {
      const phrases = pack.categories[category];
      if (!phrases || phrases.length === 0) continue;
      const group = document.createElement('div');
      group.className = 'survival__group';
      const h = document.createElement('h3');
      h.textContent = S.categoryLabels[category];
      const ul = document.createElement('ul');
      ul.className = 'survival__list';
      for (const phrase of phrases) {
        const li = document.createElement('li');
        li.className = 'survival__item';
        const en = document.createElement('span');
        en.className = 'survival__en';
        en.textContent = phrase.en;
        const local = document.createElement('span');
        local.className = 'survival__local';
        local.textContent = phrase.local;
        li.append(en, local);
        if (phrase.romanized) {
          const rom = document.createElement('span');
          rom.className = 'survival__romanized';
          rom.textContent = phrase.romanized;
          li.appendChild(rom);
        }
        const showButton = document.createElement('button');
        showButton.type = 'button';
        showButton.className = 'btn-secondary survival__show';
        showButton.textContent = S.show;
        showButton.addEventListener('click', () => openShow(phrase));
        showButtons.set(phrase, showButton);
        li.appendChild(showButton);
        ul.appendChild(li);
      }
      group.append(h, ul);
      body.appendChild(group);
    }
    // Returning from the show view: the overlay's close already
    // aimed focus at the captured opener, but that element was
    // detached by the render that opened the show view, so the
    // aim landed nowhere. Land it on this list's own Show button
    // for the phrase that was opened (slice 14b claim 4).
    if (returnToPhrase) {
      const target = showButtons.get(returnToPhrase);
      returnToPhrase = null;
      showOpener = null;
      target?.focus();
    }
  }

  render();
  return {
    update(next) {
      if (destroyed) return;
      state = { country: next.country };
      shown = null;
      returnToPhrase = null;
      showOpener = null;
      render();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      releaseShowOverlay();
      root.remove();
    },
  };
}
