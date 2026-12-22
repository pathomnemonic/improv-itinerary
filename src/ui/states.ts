// Loading, empty and offline states.
//
// Three small pieces every screen can reuse:
//  - skeletonHtml: a shimmering placeholder for the first paint of a
//    list (Today, Plan, Kit). The shimmer is CSS only and is switched
//    off under prefers-reduced-motion.
//  - emptyStateHtml / emptyArt: a drawn illustration, one plain
//    sentence, and one clear action for the four empty places (no
//    trips, a day with nothing planned, no documents, no tasks).
//  - mountOfflineChip: a calm status chip shown while the device is
//    offline. Offline is a normal state for a traveler, so it reads as
//    information, never as an error.
//
// Copy is plain words, no em dashes. All color lives in style.css as
// token reads; the art here only carries shape and class names.

export type EmptyKind =
  | 'no-trips'
  | 'empty-day'
  | 'no-documents'
  | 'no-tasks'
  | 'no-ideas'
  | 'no-lessons';

export interface EmptyCopy {
  title: string;
  body: string;
  /** Default action label. Callers may override label and href. */
  action: string;
}

export const EMPTY_COPY: Record<EmptyKind, EmptyCopy> = {
  'no-trips': {
    title: 'No trips yet',
    body: 'Start a trip and your days, bookings and ideas will live together here.',
    action: 'Build a trip step by step',
  },
  'empty-day': {
    title: 'Nothing planned today',
    body: 'A free day is fine. Pick something from your ideas whenever you feel like it.',
    action: 'Browse ideas',
  },
  'no-documents': {
    title: 'No documents yet',
    body: 'Tickets, bookings and passports you attach stay on this device, even without signal.',
    action: 'Attach a document',
  },
  'no-tasks': {
    title: 'No tasks yet',
    body: 'Things to sort before you go, like visas and bookings, will gather here.',
    action: 'Start a packing list',
  },
  'no-ideas': {
    title: 'No saved ideas yet',
    body: 'Places you want to try but have not planned gather here, by place.',
    action: 'Add an idea',
  },
  'no-lessons': {
    title: 'No lessons yet',
    body: 'A few useful phrases appear when your trip reaches a place we have a pack for.',
    action: 'Open Essentials',
  },
};

export const OFFLINE_COPY = {
  label: 'Offline',
  detail: 'You are offline. Your trip is saved on this device.',
} as const;

export const LOADING_LABEL = 'Loading';

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ---------- Skeleton ----------

export interface SkeletonOptions {
  rows?: number;
  /** 'card' draws a tall block per row, 'line' a slim one. */
  variant?: 'card' | 'line';
}

/**
 * A shimmer placeholder list. role=status with aria-busy so a screen
 * reader hears one "Loading" and not a row of empty boxes.
 */
export function skeletonHtml(opts: SkeletonOptions = {}): string {
  const rows = Math.min(8, Math.max(1, Math.floor(opts.rows ?? 3)));
  const variant = opts.variant === 'line' ? 'line' : 'card';
  let out =
    '<div class="skeleton skeleton--' +
    variant +
    '" role="status" aria-busy="true" aria-live="polite">' +
    '<span class="skeleton__sr">' +
    LOADING_LABEL +
    '</span>';
  for (let i = 0; i < rows; i++) {
    out +=
      '<div class="skeleton__row" aria-hidden="true">' +
      '<span class="skeleton__bar skeleton__bar--lead"></span>' +
      '<span class="skeleton__bar skeleton__bar--wide"></span>' +
      (variant === 'card' ? '<span class="skeleton__bar skeleton__bar--short"></span>' : '') +
      '</div>';
  }
  return out + '</div>';
}

// ---------- Empty states ----------

// One drawing per kind, 120 by 96, built from two classes only:
// es-art__line (a stroke) and es-art__fill (a soft tinted shape). The
// stylesheet maps both to tokens, so the art follows the palette and
// the trip tint.
const ART: Record<EmptyKind, string> = {
  'no-trips':
    '<path class="es-art__fill" d="M14 74c10-8 20-8 30 0s20 8 30 0 20-8 32 0v8H14z"/>' +
    '<path class="es-art__line" d="M16 74c10-8 20-8 30 0s20 8 30 0 20-8 28 0"/>' +
    '<path class="es-art__line" d="M60 62V22"/>' +
    '<path class="es-art__fill" d="M60 22l26 9-26 9z"/>' +
    '<path class="es-art__line" d="M60 22l26 9-26 9"/>' +
    '<circle class="es-art__line" cx="60" cy="62" r="3"/>',
  'empty-day':
    '<circle class="es-art__fill" cx="60" cy="52" r="24"/>' +
    '<circle class="es-art__line" cx="60" cy="52" r="24"/>' +
    '<path class="es-art__line" d="M60 14v8M60 82v8M22 52h8M90 52h8M33 25l6 6M81 73l6 6M87 25l-6 6M39 73l-6 6"/>' +
    '<path class="es-art__line" d="M48 52h24"/>',
  'no-documents':
    '<rect class="es-art__fill" x="30" y="16" width="52" height="66" rx="8"/>' +
    '<path class="es-art__line" d="M64 16H38a8 8 0 0 0-8 8v50a8 8 0 0 0 8 8h36a8 8 0 0 0 8-8V34z"/>' +
    '<path class="es-art__line" d="M64 16v18h18"/>' +
    '<path class="es-art__line" d="M42 52h28M42 62h20"/>',
  'no-tasks':
    '<rect class="es-art__fill" x="28" y="18" width="56" height="64" rx="10"/>' +
    '<rect class="es-art__line" x="28" y="18" width="56" height="64" rx="10"/>' +
    '<path class="es-art__line es-check" d="M42 40l5 5 9-10M42 62l5 5 9-10"/>' +
    '<path class="es-art__line" d="M62 42h14M62 64h14"/>',
  'no-ideas':
    '<path class="es-art__fill" d="M60 16c-14 0-24 10-24 24 0 14 24 42 24 42s24-28 24-42c0-14-10-24-24-24z"/>' +
    '<path class="es-art__line" d="M60 16c-14 0-24 10-24 24 0 14 24 42 24 42s24-28 24-42c0-14-10-24-24-24z"/>' +
    '<circle class="es-art__line" cx="60" cy="40" r="8"/>',
  'no-lessons':
    '<rect class="es-art__fill" x="22" y="20" width="60" height="38" rx="12"/>' +
    '<path class="es-art__line" d="M34 20h36a12 12 0 0 1 12 12v14a12 12 0 0 1-12 12H48L34 72V58a12 12 0 0 1-12-12V32a12 12 0 0 1 12-12z"/>' +
    '<path class="es-art__line" d="M36 36h30M36 46h18"/>',
};

/** What the drawing says back when the traveler touches it: one sentence that names the real move. */
export const EMPTY_TRY: Record<EmptyKind, { ask: string; said: string }> = {
  'no-trips': { ask: 'Try it: raise the sail', said: 'Sail up. A trip you start sits here, ready to open.' },
  'empty-day': { ask: 'Try it: let the sun up', said: 'Sun is up. Drag an idea onto this day, or tap Add.' },
  'no-documents': { ask: 'Try it: stamp the page', said: 'Stamped. A ticket you attach stays here, even without signal.' },
  'no-tasks': { ask: 'Try it: tick the list', said: 'Ticked. Your real to-dos tick the same way, and keep their deadlines.' },
  'no-ideas': { ask: 'Try it: pin the place', said: 'Pinned. Saved ideas wait here until you drop one on a day.' },
  'no-lessons': { ask: 'Try it: say something', said: 'Said. Phrases show up once your trip reaches a place with a pack.' },
};

let tryWired = false;
function wireEmptyTry(): void {
  if (tryWired || typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
  tryWired = true;
  document.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement | null)?.closest?.('.es-art-btn') as HTMLElement | null;
    if (!btn) return;
    const kind = btn.dataset.esTry as EmptyKind | undefined;
    const say = btn.parentElement?.querySelector<HTMLElement>('.es-try');
    if (!kind || !say || !EMPTY_TRY[kind]) return;
    btn.removeAttribute('data-done');
    void btn.offsetWidth;
    btn.setAttribute('data-done', 'true');
    say.textContent = EMPTY_TRY[kind].said;
    say.hidden = false;
  });
}

/** The illustration alone, for places that lay out their own text. Touching it is a small
 *  practice of the move that fills the screen: it answers, in one line, what to do for real. */
export function emptyArt(kind: EmptyKind): string {
  wireEmptyTry();
  return (
    '<span class="es-try-wrap"><button type="button" class="es-art-btn" data-es-try="' + kind + '" aria-label="' + esc(EMPTY_TRY[kind].ask) + '">' +
    '<svg class="es-art" viewBox="0 0 120 96" width="120" height="96" aria-hidden="true" focusable="false"' +
    ' fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
    ART[kind] +
    '</svg></button><span class="es-try" role="status" hidden></span></span>'
  );
}

export interface EmptyOptions {
  /** Override the action label. */
  actionLabel?: string;
  /** Link target for the action. Omit for a button with data-action. */
  href?: string;
  /** data-action value when the action is a button. */
  action?: string;
  /** Set false to leave the action out (the screen already has one). */
  showAction?: boolean;
}

/**
 * The full empty state: art, a title, one sentence, and one action.
 * With neither href nor action given, no action is drawn.
 */
export function emptyStateHtml(kind: EmptyKind, opts: EmptyOptions = {}): string {
  const copy = EMPTY_COPY[kind];
  const label = esc(opts.actionLabel ?? copy.action);
  let action = '';
  if (opts.showAction !== false) {
    if (opts.href) {
      action = '<a class="button btn-primary empty-state__action" href="' + esc(opts.href) + '">' + label + '</a>';
    } else if (opts.action) {
      action =
        '<button type="button" class="button btn-primary empty-state__action" data-action="' +
        esc(opts.action) +
        '">' +
        label +
        '</button>';
    }
  }
  return (
    '<div class="empty-state empty-state--' +
    kind +
    '">' +
    emptyArt(kind) +
    '<h3 class="empty-state__title">' +
    esc(copy.title) +
    '</h3><p class="empty-state__body">' +
    esc(copy.body) +
    '</p>' +
    action +
    '</div>'
  );
}

// ---------- Offline chip ----------

/** The chip's markup. A status, not an alert. */
export function offlineChipHtml(): string {
  return (
    '<div class="offline-chip" role="status" aria-live="polite" title="' +
    esc(OFFLINE_COPY.detail) +
    '"><span class="offline-chip__dot" aria-hidden="true"></span>' +
    '<span class="offline-chip__label">' +
    esc(OFFLINE_COPY.label) +
    '</span><span class="offline-chip__sr">. ' +
    esc(OFFLINE_COPY.detail) +
    '</span></div>'
  );
}

/** True when the chip should show. Unknown connectivity counts as online. */
export function isOffline(nav: { onLine?: boolean } | undefined): boolean {
  return !!nav && nav.onLine === false;
}

export interface OfflineHost {
  navigator?: { onLine?: boolean };
  document: {
    body: {
      insertAdjacentHTML(where: 'beforeend', html: string): void;
      querySelector(sel: string): { remove(): void } | null;
    };
  };
  addEventListener(type: 'online' | 'offline', fn: () => void): void;
  removeEventListener(type: 'online' | 'offline', fn: () => void): void;
}

/**
 * Show the chip while offline and hide it when the connection comes
 * back. Returns a handle with destroy(), matching the app's mounts.
 */
export function mountOfflineChip(host: OfflineHost = window as unknown as OfflineHost): {
  destroy(): void;
} {
  const sync = (): void => {
    const body = host.document.body;
    const existing = body.querySelector('.offline-chip');
    if (isOffline(host.navigator)) {
      if (!existing) body.insertAdjacentHTML('beforeend', offlineChipHtml());
    } else if (existing) {
      existing.remove();
    }
  };
  host.addEventListener('online', sync);
  host.addEventListener('offline', sync);
  sync();
  return {
    destroy(): void {
      host.removeEventListener('online', sync);
      host.removeEventListener('offline', sync);
      host.document.body.querySelector('.offline-chip')?.remove();
    },
  };
}

// ---------- First paint ----------

/**
 * Which screens paint a skeleton while their data loads: the Today,
 * Plan and Kit tabs of a trip. Returns the placeholder's row count, or
 * 0 for any other route.
 */
export function skeletonRowsForRoute(parts: string[]): number {
  if (parts[0] !== 'trip' || !parts[1]) return 0;
  if (parts.length === 2) return 4; // Plan
  if (parts[2] === 'today') return 3;
  if (parts[2] === 'kit') return 4;
  return 0;
}

/**
 * On a first paint (the app root is still empty), draw the skeleton
 * for the route so the screen is never blank while the store opens.
 * Later renders already have content on screen and are left alone, so
 * the skeleton never flashes over a live view.
 */
export function paintFirstSkeleton(
  root: { childElementCount: number; innerHTML: string },
  parts: string[],
): boolean {
  const rows = skeletonRowsForRoute(parts);
  if (rows === 0 || root.childElementCount > 0) return false;
  root.innerHTML = '<main>' + skeletonHtml({ rows }) + '</main>';
  return true;
}
