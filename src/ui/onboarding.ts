// First run walkthrough (product layer, item 4): three screens in
// the app's own voice and design language, shown once on a fresh
// install, skippable at every step, and replayable from Settings.
// The seen marker is a device local localStorage record in the
// pacing settings pattern: it never syncs and never rides a share
// payload. Versioned, so a future walkthrough revision can show
// itself once more by bumping ONBOARDING_VERSION.

export const ONBOARDING_KEY = 'improv-itinerary.onboarding';
export const ONBOARDING_VERSION = 1;

export interface OnboardingSlide {
  id: 'plan' | 'improvise' | 'bench' | 'tabs';
  title: string;
  body: string;
}

export const ONBOARDING_SLIDES: OnboardingSlide[] = [
  {
    id: 'plan',
    title: 'Plan the days',
    body: 'Paste a booking confirmation or build a day by hand. Flights, stays, and plans land on one timeline, in the place’s own time zone, with the gaps left honest.',
  },
  {
    id: 'improvise',
    title: 'When plans shift',
    body: 'A delay, a closure, a slow morning. The app reworks the rest of the day around what changed and shows you the new shape before anything moves. Nothing changes without your say.',
  },
  {
    id: 'bench',
    title: 'Keep a bench',
    body: 'Ideas you might do sit on the bench, ready to swap in when a gap opens or the weather turns. Nothing on the bench is a promise; everything on it is an option.',
  },
  {
    id: 'tabs',
    title: 'Where things live',
    body: 'Today is the day you are on. Itinerary is every day. Wallet holds tickets, documents, essentials and money. Explore is ideas, discovery and local know-how. Trip is companions, checklists, memories and settings.',
  },
];


/** A small drawn motif per slide: the idea in one picture, so the
 *  first screen is not a card of words. Decorative (aria-hidden); the
 *  title and body carry the meaning. Colors come from the role tokens
 *  in the stylesheet (currentColor and the --ob-* custom properties). */
const ONBOARDING_ART: Record<string, string> = {
  tabs:
    '<svg viewBox="0 0 220 160" fill="none" aria-hidden="true">' +
    '<rect x="12" y="104" width="196" height="40" rx="14" class="ob-card ob-card--b"/>' +
    '<circle cx="34" cy="124" r="7" class="ob-node ob-node--choice"/>' +
    '<circle cx="72" cy="124" r="7" class="ob-node ob-node--fixed"/>' +
    '<circle cx="110" cy="124" r="7" class="ob-node ob-node--fixed"/>' +
    '<circle cx="148" cy="124" r="7" class="ob-node ob-node--fixed"/>' +
    '<circle cx="186" cy="124" r="7" class="ob-node ob-node--fixed"/>' +
    '<rect x="40" y="30" width="140" height="14" rx="7" class="ob-chip"/>' +
    '<rect x="60" y="58" width="100" height="14" rx="7" class="ob-chip"/></svg>',
  plan:
    '<svg viewBox="0 0 220 160" fill="none" aria-hidden="true">' +
    '<path d="M60 20 C60 60 160 60 160 100 S60 120 60 140" class="ob-path"/>' +
    '<circle cx="60" cy="20" r="8" class="ob-node ob-node--fixed"/>' +
    '<circle cx="160" cy="100" r="8" class="ob-node ob-node--fixed"/>' +
    '<circle cx="60" cy="140" r="8" class="ob-node ob-node--fixed"/>' +
    '<rect x="78" y="34" width="62" height="14" rx="7" class="ob-chip"/>' +
    '<rect x="98" y="93" width="44" height="14" rx="7" class="ob-chip"/>' +
    '<rect x="80" y="141" width="54" height="14" rx="7" class="ob-chip"/></svg>',
  improvise:
    '<svg viewBox="0 0 220 160" fill="none" aria-hidden="true">' +
    '<path d="M110 14 V50 M110 50 C60 62 60 98 110 110 M110 50 C160 62 160 98 110 110 M110 110 V146" class="ob-path"/>' +
    '<circle cx="110" cy="14" r="8" class="ob-node ob-node--fixed"/>' +
    '<circle cx="110" cy="146" r="8" class="ob-node ob-node--fixed"/>' +
    '<circle cx="62" cy="80" r="9" class="ob-node ob-node--choice"/>' +
    '<circle cx="158" cy="80" r="9" class="ob-node ob-node--ghost"/></svg>',
  bench:
    '<svg viewBox="0 0 220 160" fill="none" aria-hidden="true">' +
    '<rect x="34" y="52" width="76" height="88" rx="14" class="ob-card ob-card--a" transform="rotate(-8 72 96)"/>' +
    '<rect x="72" y="40" width="76" height="88" rx="14" class="ob-card ob-card--b" transform="rotate(2 110 84)"/>' +
    '<rect x="110" y="30" width="76" height="88" rx="14" class="ob-card ob-card--c" transform="rotate(9 148 74)"/>' +
    '<rect x="126" y="46" width="44" height="10" rx="5" class="ob-chip"/></svg>',
};

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): StorageLike | null {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null;
  } catch {
    return null;
  }
}

/** True exactly when this install has not finished or skipped the
 *  current walkthrough version. A device that refuses storage is
 *  treated as having seen it: re showing on every launch would be
 *  worse than never showing. A stored value that no longer parses
 *  is a different case from a refusal (pass 3 slice 14 finding 5):
 *  the record is corrupt, not absent, so the walkthrough shows and
 *  finishing or skipping it rewrites the record with valid JSON.
 *  Treating corruption as "seen" hid the first run experience
 *  permanently, with no recovery path. */
export function shouldShowOnboarding(storage: StorageLike | null = defaultStorage()): boolean {
  if (!storage) return false;
  let raw: string | null;
  try {
    raw = storage.getItem(ONBOARDING_KEY);
  } catch {
    // Storage itself refused: treated as having seen it, per above.
    return false;
  }
  if (!raw) return true;
  let parsed: { version?: unknown } | null;
  try {
    parsed = JSON.parse(raw) as { version?: unknown } | null;
  } catch {
    return true;
  }
  if (!parsed || typeof parsed !== 'object') return true;
  return parsed.version !== ONBOARDING_VERSION;
}

export function markOnboardingSeen(storage: StorageLike | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(
      ONBOARDING_KEY,
      JSON.stringify({ version: ONBOARDING_VERSION, seenAtISO: new Date().toISOString() }),
    );
  } catch {
    // Nothing to record on a device that refuses storage.
  }
}

/** Whether the sample trip has been explicitly declined by the
 *  traveler, as opposed to merely skipped past during the tour.
 *  Skipping the tour does NOT decline the sample: the sample remains
 *  available on the home screen and in Settings until the traveler
 *  either loads it or expressly declines it. This is a separate
 *  flag from onboarding seen (Defect 15 fix). */
export const SAMPLE_DECLINED_KEY = 'improv-itinerary.sample-declined';

export function isSampleDeclined(storage: StorageLike | null = defaultStorage()): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(SAMPLE_DECLINED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markSampleDeclined(storage: StorageLike | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(SAMPLE_DECLINED_KEY, '1');
  } catch {
    // Nothing to record on a device that refuses storage.
  }
}

/** Whether the sample trip entry point should be shown. It shows when
 *  the traveler has not explicitly declined it. The onboarding seen
 *  flag is irrelevant: skipping the tour does not decline the sample,
 *  and the sample button on the home screen and in Settings remains
 *  until the traveler either loads it or declines it. Once a real
 *  (non fixture) trip exists, the sample is offered only from
 *  Settings, never as a home screen interstitial. */
export function shouldOfferSample(storage: StorageLike | null = defaultStorage()): boolean {
  return !isSampleDeclined(storage);
}

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** One slide of the walkthrough, with its position, a Next or Done
 *  action, and a Skip that is always present. Every control is a
 *  real button with a text label. */
export function onboardingSlideHtml(index: number): string {
  const slide = ONBOARDING_SLIDES[Math.min(Math.max(index, 0), ONBOARDING_SLIDES.length - 1)];
  const last = index >= ONBOARDING_SLIDES.length - 1;
  const dots = ONBOARDING_SLIDES.map(
    (s, i) =>
      '<span class="onboarding__dot' +
      (i === index ? ' onboarding__dot--on' : '') +
      '" aria-hidden="true"></span>',
  ).join('');
  return (
    '<main class="onboarding" data-slide="' +
    slide.id +
    '" aria-label="Welcome to Improv Itinerary">' +
    '<p class="onboarding__brand">Improv Itinerary</p>' +
    '<div class="onboarding__art">' +
    (ONBOARDING_ART[slide.id] ?? '') +
    '</div>' +
    '<section class="card onboarding__card">' +
    '<p class="onboarding__step">Step ' +
    (index + 1) +
    ' of ' +
    ONBOARDING_SLIDES.length +
    '</p>' +
    '<h1 class="onboarding__title">' +
    esc(slide.title) +
    '</h1>' +
    '<p class="onboarding__body">' +
    esc(slide.body) +
    '</p>' +
    '<div class="onboarding__dots" aria-hidden="true">' +
    dots +
    '</div>' +
    '<p class="onboarding__actions">' +
    (last
      ? '<button type="button" class="btn-primary" data-onboarding="sample">Look around a sample trip</button>' +
        ' <button type="button" class="btn-secondary" data-onboarding="done">Start planning</button>'
      : '<button type="button" class="btn-primary" data-onboarding="next">Next</button>') +
    (last ? '' : ' <button type="button" class="btn-tertiary" data-onboarding="skip">Skip the tour</button>') +
    '</p>' +
    '</section></main>'
  );
}

/** Wire a rendered walkthrough. onFinish runs once, when the
 *  traveler finishes or skips; the caller marks the tour seen and
 *  routes home. onSample fires when the traveler taps the sample
 *  trip button on the final slide.
 *
 *  Defect 15 fix: Skip the tour marks the slides as seen but does
 *  NOT mark the sample as declined. The sample remains available
 *  on the home screen (for empty homes) and in Settings. Only the
 *  explicit "Start planning" on the final slide, which the traveler
 *  reaches by reading all four slides, marks the sample as declined
 *  (the traveler saw the offer and chose to plan instead). */
export function wireOnboarding(
  root: HTMLElement,
  state: { index: number },
  onFinish: () => void,
  onSample?: () => void,
): void {
  const render = (): void => {
    root.innerHTML = onboardingSlideHtml(state.index);
    attach(root);
  };
  const attach = (host: HTMLElement): void => {
    host.querySelector('[data-onboarding="next"]')?.addEventListener('click', () => {
      state.index += 1;
      render();
    });
    if (onSample) {
      host.querySelector('[data-onboarding="sample"]')?.addEventListener('click', onSample);
    }
    // "Start planning" on the final slide: the traveler saw the
    // sample offer and chose to plan instead, so the sample is
    // declined. Skip on any slide does NOT decline it.
    host
      .querySelector('[data-onboarding="done"]')
      ?.addEventListener('click', () => {
        markSampleDeclined();
        onFinish();
      });
    // Skip the tour: marks slides as seen (onFinish calls
    // markOnboardingSeen in the caller) but the sample stays
    // available because markSampleDeclined is NOT called here.
    host
      .querySelector('[data-onboarding="skip"]')
      ?.addEventListener('click', onFinish);
  };
  render();
}
