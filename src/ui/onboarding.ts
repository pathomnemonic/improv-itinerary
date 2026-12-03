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
  id: 'plan' | 'improvise' | 'bench';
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
];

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
    '<main class="onboarding" aria-label="Welcome to Improv Itinerary">' +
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
      ? '<button type="button" class="btn-primary" data-onboarding="done">Start planning</button>'
      : '<button type="button" class="btn-primary" data-onboarding="next">Next</button>') +
    ' <button type="button" class="btn-secondary" data-onboarding="skip">Skip the tour</button>' +
    '</p>' +
    '</section></main>'
  );
}

/** Wire a rendered walkthrough. onFinish runs once, when the
 *  traveler finishes or skips; the caller marks the tour seen and
 *  routes home. */
export function wireOnboarding(
  root: HTMLElement,
  state: { index: number },
  onFinish: () => void,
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
    for (const action of ['done', 'skip']) {
      host
        .querySelector('[data-onboarding="' + action + '"]')
        ?.addEventListener('click', onFinish);
    }
  };
  render();
}
