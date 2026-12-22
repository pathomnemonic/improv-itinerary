// Now screen: the single minimal screen Now mode opens to during a
// trip (ideal form round 1, proposals 1 and 2). Framework free. All
// text is written with textContent, never innerHTML, because titles,
// addresses, and references are user content on shared trips.
//
// One card: the next anchor's name, a countdown, and the booking
// reference in the largest type on the screen. A Show to driver
// action renders a full screen high contrast view of the pure
// driver card alone (name, local name, address, phone; core
// now-mode.ts buildDriverCard). A large This went wrong action
// hands the anchor to the
// host, which takes the traveler to that booking's Plan B (see
// app.ts: the host leaves Keep it simple and re renders Today, whose
// detail view opens on the next anchor's expansion, Plan B block
// included; with no host handler the screen falls back to routing
// to the trip's Today view). A mode switcher (Prepare, Go, Rest)
// lets the traveler correct the suggested mode; the correction and
// the Keep it simple flag are device local settings (the localStorage
// pattern of ui/variants.ts), never trip model fields.
//
// Keep it simple is the grown form of the round 1 low power toggle
// (ideal form round 2, item 6: the 20 percent contract). The stored
// settings record is unchanged in shape: the same key, the same
// lowPower field, so a device that set the old toggle wakes up with
// Keep it simple on. The mode is manual only: nothing in the app
// reads battery state (capabilities.ts exposes none), so nothing
// turns it on or off by itself. While it is on, this screen states
// plainly what the app has paused (KEEP_IT_SIMPLE_PAUSED below);
// each named pause is a real hook in the web layer, wired by the
// host: account sync attempts (services/supabase-store.ts
// setSyncPaused, through services/account-sync.ts), weather
// forecast fetching (services/weather.ts OpenMeteoForecastProvider's
// isPaused check), and Tonight registry work (services/tonight.ts
// TonightRegistry.setPaused). Nothing else is claimed: on demand
// seams the traveler invokes directly (a paste parse, a travel time
// lookup) are not background work and are not paused.
//
// Static layout: no animation, no map, no network calls in the
// render path. The view data is derived by core/now-mode.ts; this
// module only renders it.
//
// UI phase 2 (panel finding, both GenAI models): the simple mode
// surface answers exactly three questions, in this order, and
// nothing else competes with them on the main surface:
//   1. Where am I going? The next anchor's name, its address, and
//      its booking reference (still the largest type on the card).
//   2. When must I leave? The leave by countdown, with the clock
//      time of the leave by minute stated beside it when one is
//      known. No leave by known: the block says so in words.
//   3. What do I press? Exactly one primary action, chosen by the
//      data: Show to driver when the anchor carries a driver card,
//      else Show this document when it carries a document, else a
//      plain statement that there is nothing to press. A Rest
//      selection overrides the data: no primary at all, the Rest
//      statement instead, and the would be primary show action
//      behind More.
// The selected Prepare / Go / Rest state is stated three ways at
// once, never as a subtle highlight alone: a filled state banner
// naming the mode in words (its fill differs per mode), the root's
// data-mode, and the switcher's active button, which carries a
// filled style, a marker glyph, and the word "selected" in its
// label. Everything secondary (the arrival hint, a balance due, the
// Plan B line, the needs check fields, This went wrong, the paused
// list, the Keep it simple toggle, and any show action that is not
// the primary one) lives behind the More disclosure, the native
// details pattern the app already uses for source text.

import type { Item } from '../core/types';
import { durationWords, minutesToLabel } from '../core/time';
import {
  buildNowView,
  NOW_MODES,
  type NowDocument,
  type NowMode,
  type NowView,
  type NowViewInput,
} from '../core/now-mode';
import { renderShowCard, type ShowCardLine } from './show-card';
import { attachOverlayBehavior, focusableWithin, holdWakeLock, type OverlayHandle } from './modal';

export const NOW_SCREEN_STRINGS = {
  heading: 'Now',
  nothingLeft: 'Nothing left today',
  restLine: 'Rest. There is no next anchor today.',
  // Durations spelled in words (iteration 8), the one system.
  startsIn: (minutes: number) => 'Starts in ' + durationWords(minutes),
  startedAgo: (minutes: number) => 'Started ' + durationWords(minutes) + ' ago',
  happeningNow: 'Happening now',
  leaveIn: (minutes: number) => 'Leave in ' + durationWords(minutes),
  leaveNow: 'Leave now',
  leaveByPassed: (minutes: number) => 'Leave by was ' + durationWords(minutes) + ' ago',
  // "No set time" (iteration 8), the app's one phrase for an
  // untimed item; "Any time" read as the place's availability.
  anyTime: 'No set time',
  showToDriver: 'Show to driver',
  areaOnlyNote: 'Only the area is known: no street address recorded.',
  noAddressNote: 'No street address recorded for this destination.',
  meetingPoint: (point: string) => 'Meeting point: ' + point,
  showDocument: 'Show this document',
  back: 'Back',
  wentWrong: 'This went wrong',
  needsCheckLabel: 'Needs check',
  planBReady: 'Plan B is saved for this booking',
  modeLabel: 'Mode',
  modeNames: { prepare: 'Prepare', go: 'Go', rest: 'Rest' } as Record<NowMode, string>,
  // The three question contract (UI phase 2): the labels are the
  // questions themselves, in the order the traveler asks them.
  whereQuestion: 'Where am I going?',
  whenQuestion: 'When must I leave?',
  pressQuestion: 'What do I press?',
  leaveByAt: (label: string) => 'Leave by ' + label,
  noLeaveTime: 'No leave time is set for this stop.',
  nothingToPressPrepare: 'Nothing to press yet.',
  nothingToPressGo: 'Nothing to press. Just go.',
  // The rest state's answers to the same three questions.
  restWhere: 'Nowhere. The day is done.',
  restWhen: 'No leave time. Nothing is scheduled.',
  restPress: 'Nothing to press. Rest.',
  more: 'More',
  stateBanner: (name: string) => 'You are in ' + name + ' mode',
  selectedWord: 'selected',
  modeMarker: '●',
  lowPowerOn: 'Keep it simple: On',
  lowPowerOff: 'Keep it simple: Off',
  keepItSimplePausedHeading: 'Keep it simple is on. Paused until you turn it off:',
};

/**
 * What Keep it simple pauses, in the traveler's words, one line per
 * pause. Every line names a subsystem that genuinely exists in the
 * web layer and has a real pause hook (see the module header); the
 * list is rendered verbatim on this screen while the mode is on, so
 * the app states what it stopped doing instead of just going quiet.
 */
export const KEEP_IT_SIMPLE_PAUSED: readonly string[] = [
  'Account sync attempts: changes stay on this device and sync when the mode turns off.',
  'Weather forecast fetching: no forecast chip is fetched or shown.',
  'Tonight near you: its live sources are not checked.',
];

const S = NOW_SCREEN_STRINGS;

// --- Device local settings --------------------------------------------------
// One localStorage record for Now mode, following ui/variants.ts:
// try/catch throughout, and a device that refuses storage simply
// keeps the defaults (low power off, no mode overrides).

export const NOW_SETTINGS_KEY = 'improv-itinerary.now-mode';

export interface NowSettings {
  lowPower: boolean;
  /**
   * Mode corrections, keyed by trip id plus day id ("<tripId>:<dayId>").
   * Device local only. Overrides stored by earlier builds under the
   * bare day id are simply abandoned: they are never read under the
   * new keys, and no migration is needed for device local data.
   */
  modeOverrides: Record<string, NowMode>;
}

const DEFAULT_SETTINGS: NowSettings = { lowPower: false, modeOverrides: {} };

export function readNowSettings(): NowSettings {
  try {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    if (!store) return { ...DEFAULT_SETTINGS, modeOverrides: {} };
    const raw = store.getItem(NOW_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, modeOverrides: {} };
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const overrides: Record<string, NowMode> = {};
    const rawOverrides = parsed.modeOverrides;
    if (rawOverrides && typeof rawOverrides === 'object') {
      for (const [key, value] of Object.entries(rawOverrides as Record<string, unknown>)) {
        if (typeof value === 'string' && (NOW_MODES as readonly string[]).includes(value)) {
          overrides[key] = value as NowMode;
        }
      }
    }
    return { lowPower: parsed.lowPower === true, modeOverrides: overrides };
  } catch {
    return { ...DEFAULT_SETTINGS, modeOverrides: {} };
  }
}

function writeNowSettings(next: NowSettings): void {
  try {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    if (!store) return;
    store.setItem(NOW_SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // A device that refuses storage simply keeps the defaults.
  }
}

/**
 * Keep it simple, the named mode. It is the stored lowPower flag
 * under its grown name: one field, so the round 1 toggle and this
 * mode can never disagree, and settings written by earlier builds
 * keep their meaning.
 */
export function isKeepItSimpleEnabled(): boolean {
  return readNowSettings().lowPower;
}

export function setKeepItSimpleEnabled(enabled: boolean): void {
  writeNowSettings({ ...readNowSettings(), lowPower: enabled });
}

/** The round 1 names, kept as aliases of the same flag. */
export function isLowPowerEnabled(): boolean {
  return isKeepItSimpleEnabled();
}

export function setLowPowerEnabled(enabled: boolean): void {
  setKeepItSimpleEnabled(enabled);
}

function modeOverrideKey(tripId: string | null, dayId: string | null): string | null {
  if (!tripId || !dayId) return null;
  return tripId + ':' + dayId;
}

export function modeOverrideFor(tripId: string | null, dayId: string | null): NowMode | null {
  const key = modeOverrideKey(tripId, dayId);
  if (!key) return null;
  return readNowSettings().modeOverrides[key] ?? null;
}

export function setModeOverride(
  tripId: string | null,
  dayId: string | null,
  mode: NowMode | null,
): void {
  const key = modeOverrideKey(tripId, dayId);
  if (!key) return;
  const current = readNowSettings();
  const modeOverrides = { ...current.modeOverrides };
  if (mode === null) delete modeOverrides[key];
  else modeOverrides[key] = mode;
  writeNowSettings({ ...current, modeOverrides });
}

/** Drop every mode override stored for a trip. Called by the trip
 *  deletion commit in app.ts: the overrides live in this record,
 *  outside the store the deletion clears, so without this they
 *  would outlive the trip they describe. */
export function clearModeOverridesForTrip(tripId: string): void {
  const current = readNowSettings();
  const prefix = tripId + ':';
  const modeOverrides: Record<string, NowMode> = {};
  for (const [key, value] of Object.entries(current.modeOverrides)) {
    if (!key.startsWith(prefix)) modeOverrides[key] = value;
  }
  writeNowSettings({ ...current, modeOverrides });
}

// --- Driver card identity ---------------------------------------------------
// The identity of a driver card for overlay revalidation: the anchor
// item id plus the driver card's name. When update() delivers a new
// view whose driver card identity differs from the one the overlay
// was opened on (or is absent entirely), the overlay closes instead
// of re-rendering over facts the traveler never chose to show.

function driverCardIdentity(v: NowView): string | null {
  if (!v.nextAnchor || !v.driverCard) return null;
  return v.nextAnchor.item.id + ':' + v.driverCard.name;
}

// --- View -------------------------------------------------------------------

// NowScreenOptions is a union: either view or input must be given.
// The old interface admitted mount(container, {}) which compiled but
// crashed at runtime because buildNowView received undefined. The
// union makes the compiler reject that shape, and mount validates at
// runtime so the unchecked cast is gone.

/** Shared optional fields carried by both branches of the union. */
interface NowScreenOptionsBase {
  /** The low power state to show on the toggle. Defaults to the
   * persisted device local setting. */
  lowPowerEnabled?: boolean;
  /** Host handler for the low power toggle. The screen persists the
   * setting itself before calling it; the host re renders (Today
   * renders this screen instead of the full stack while it is on). */
  onToggleLowPower?: (enabled: boolean) => void;
  /** Host handler for This went wrong: takes the traveler to the
   * anchor booking's Plan B. Without one, the screen routes to
   * todayHref when one is supplied. */
  onWentWrong?: (item: Item) => void;
  /** Host handler for Show this document: opens the active
   * booking's resolved vault document (the ticket view for a linked
   * document, the vault for a trip level travel document). */
  onShowDocument?: (item: Item, document: NowDocument) => void;
  /** Fallback route for Show this document when no handler is
   * supplied. */
  documentHref?: string;
  /** Fallback route for This went wrong: the trip's Today view. */
  todayHref?: string;
  /** Called after the traveler corrects the mode (already persisted
   * as the device local override for the day). */
  onModeChange?: (mode: NowMode) => void;
}

/** Branch 1: a prebuilt view (tests, previews). */
interface NowScreenOptionsWithView extends NowScreenOptionsBase {
  /** Prebuilt view data (tests, previews). */
  view: NowView;
  input?: undefined;
}

/** Branch 2: raw derivation input; buildNowView runs inside mount. */
interface NowScreenOptionsWithInput extends NowScreenOptionsBase {
  view?: undefined;
  /** Raw derivation input; buildNowView runs here so the app shell
   * needs only this one import and mount for the whole feature. */
  input: NowViewInput;
}

/** Either view or input must be given. */
export type NowScreenOptions = NowScreenOptionsWithView | NowScreenOptionsWithInput;

export interface NowScreenHandle {
  update: (next: NowScreenOptions) => void;
  destroy: () => void;
}

function countdownText(view: NowView): string {
  const anchor = view.nextAnchor;
  if (!anchor) return '';
  // The leave by countdown is the one that moves the traveler, when
  // an engine supplied one and the anchor has not started yet.
  if (anchor.minutesUntilLeaveBy !== null && (anchor.minutesUntilStart ?? 1) > 0) {
    if (anchor.minutesUntilLeaveBy > 0) return S.leaveIn(anchor.minutesUntilLeaveBy);
    if (anchor.minutesUntilLeaveBy === 0) return S.leaveNow;
    return S.leaveByPassed(-anchor.minutesUntilLeaveBy);
  }
  if (anchor.minutesUntilStart === null) return S.anyTime;
  if (anchor.minutesUntilStart > 0) return S.startsIn(anchor.minutesUntilStart);
  if (anchor.minutesUntilStart === 0) return S.happeningNow;
  return S.startedAgo(-anchor.minutesUntilStart);
}

export function mount(container: HTMLElement, options: NowScreenOptions): NowScreenHandle {
  // Runtime boundary validation: the union guarantees at compile time
  // that one of view or input is present, but mount is a public entry
  // point, so defend at runtime too.
  if (!options.view && !options.input) {
    throw new Error('NowScreenOptions requires either view or input.');
  }

  let state: NowScreenOptions = { ...options };
  let destroyed = false;
  let driverView = false;
  // The identity of the driver card the overlay was opened on.
  // Captured when the traveler taps Show to driver, so update()
  // can close the overlay when the underlying facts change.
  let driverViewOpenedOn: string | null = null;
  // Modal contract for the driver card (ui/modal.ts): while it is
  // open it holds focus and a wake lock; both release on every
  // render, the one path in and out of the card.
  let driverOverlay: OverlayHandle | null = null;
  let releaseDriverWakeLock: (() => void) | null = null;
  function releaseDriverOverlay(): void {
    driverOverlay?.close();
    driverOverlay = null;
    releaseDriverWakeLock?.();
    releaseDriverWakeLock = null;
  }
  const view = (): NowView =>
    state.view ?? buildNowView(state.input!);
  let mode: NowMode = modeOverrideFor(view().tripId, view().dayId) ?? view().suggestedMode;
  let lowPower = state.lowPowerEnabled ?? isLowPowerEnabled();
  // Track the More disclosure's open state across renders so that
  // toggling Keep it simple (which lives inside More) does not
  // collapse the disclosure and lose the traveler's place.
  let moreOpen = false;

  const root = document.createElement('section');
  root.className = 'now-screen';
  root.setAttribute('aria-label', S.heading);
  container.appendChild(root);

  function el(tag: string, className: string, text?: string): HTMLElement {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function render(): void {
    if (destroyed) return;
    releaseDriverOverlay();
    const data = view();
    root.replaceChildren();
    root.dataset.mode = mode;

    if (driverView) {
      // Full screen, high contrast, the pure driver card and nothing
      // else: the destination name (in local script where the data
      // carries it), the destination statement (the street address,
      // or the area named as area only, or the plain statement that
      // no street address is recorded), the stated meeting point,
      // and the stay phone, each only when the data carries it. No reference, no price, no provider, no
      // hint, no countdown, no other booking, and no other UI but a
      // way back for the traveler. The card renders through the
      // shared show card pattern (ui/show-card.ts): its four lines
      // ride the pattern's primary, secondary, tertiary, and extra
      // lines, in the branch's order, classes, and sizes, with no
      // reply strip.
      // The name and address may be written in a right to left
      // script: let the browser take each line's paragraph direction
      // from the text itself, so embedded numbers and punctuation
      // stay in their stored order instead of being reordered
      // against an LTR paragraph.
      const card = data.driverCard;
      const bigLine = { fontSize: '3rem', fontWeight: '700', lineHeight: '1.2' };
      const midLine = { fontSize: '2.5rem', fontWeight: '700', lineHeight: '1.2' };
      const lines: ShowCardLine[] = [];
      if (card) {
        if (card.localName) {
          lines.push({
            text: card.localName,
            className: 'now-screen__driver-local-name',
            dir: 'auto',
            style: bigLine,
          });
        }
        lines.push({
          text: card.name,
          className: 'now-screen__driver-name',
          dir: 'auto',
          style: midLine,
        });
        // The destination statement (UI phase 2): the street
        // address a driver can act on when the data holds one.
        // When only an area is known, the card names the area and
        // says plainly that no street address is recorded, instead
        // of letting a bare place name imply precision. When
        // nothing is known, it says that too.
        if (card.address && card.streetLevelAddress) {
          lines.push({
            text: card.address,
            className: 'now-screen__driver-address',
            dir: 'auto',
            style: bigLine,
          });
        } else if (card.area) {
          lines.push({
            text: card.area,
            className: 'now-screen__driver-address',
            dir: 'auto',
            style: bigLine,
          });
          lines.push({
            text: S.areaOnlyNote,
            className: 'now-screen__driver-address-note',
            dir: 'auto',
            style: midLine,
          });
        } else {
          lines.push({
            text: S.noAddressNote,
            className: 'now-screen__driver-address-note',
            dir: 'auto',
            style: midLine,
          });
        }
        if (card.meetingPoint) {
          lines.push({
            text: S.meetingPoint(card.meetingPoint),
            className: 'now-screen__driver-meeting',
            dir: 'auto',
            style: midLine,
          });
        }
        if (card.phone) {
          lines.push({
            text: card.phone,
            className: 'now-screen__driver-phone',
            style: midLine,
          });
        }
      }
      const [firstLine, secondLine, thirdLine, ...restLines] = lines;
      const wrap = renderShowCard({
        rootClass: 'now-screen__driver',
        // The same dialog semantics the phrase show carries
        // (finding 7.1): a role and a label, so assistive tech
        // meets a dialog here too, not an anonymous region.
        rootRole: 'dialog',
        ariaLabel: S.showToDriver,
        rootStyle: {
          background: '#000000',
          color: '#ffffff',
          // Fixed, full screen, its own scroll: the card is an
          // overlay, and its Back control is pinned by the
          // .now-screen__driver-back rule, never below the fold.
          position: 'fixed',
          top: '0',
          left: '0',
          right: '0',
          bottom: '0',
          overflowY: 'auto',
          padding: '2rem 1rem',
        },
        primary: firstLine ? firstLine.text : '',
        primaryClass: firstLine ? firstLine.className : 'now-screen__driver-address',
        ...(firstLine?.dir ? { primaryDir: firstLine.dir } : {}),
        ...(firstLine ? { primaryStyle: firstLine.style } : {}),
        ...(secondLine
          ? {
              secondary: secondLine.text,
              secondaryClass: secondLine.className,
              ...(secondLine.dir ? { secondaryDir: secondLine.dir } : {}),
              secondaryStyle: secondLine.style,
            }
          : {}),
        ...(thirdLine
          ? {
              tertiary: thirdLine.text,
              tertiaryClass: thirdLine.className,
              ...(thirdLine.dir ? { tertiaryDir: thirdLine.dir } : {}),
              tertiaryStyle: thirdLine.style,
            }
          : {}),
        ...(restLines.length > 0 ? { extraLines: restLines } : {}),
        backLabel: S.back,
        backClass: 'now-screen__driver-back',
        backPosition: 'after-primary',
        onBack: () => {
          driverView = false;
          driverViewOpenedOn = null;
          render();
        },
      });
      root.appendChild(wrap);
      // Focus lands on the pinned Back control, Tab stays inside
      // the card, Escape goes back, and the screen stays awake
      // while a driver is reading it (findings 5.1 and 7.1).
      const backButton = focusableWithin(wrap)[0] ?? null;
      driverOverlay = attachOverlayBehavior(wrap, {
        onClose: () => {
          driverView = false;
          driverViewOpenedOn = null;
          render();
        },
        initialFocus: backButton,
      });
      releaseDriverWakeLock = holdWakeLock();
      return;
    }

    // The imperative: one instruction at the top of the view, in the
    // largest type on the screen. In a gated (failure) state it is
    // the check this line from core, and it asks no questions.
    const imperative = el('p', 'now-screen__imperative', data.imperative);
    imperative.style.fontSize = '3.25rem';
    imperative.style.fontWeight = '800';
    imperative.style.lineHeight = '1.15';
    if (data.imperativeGated) imperative.dataset.gated = 'true';
    root.appendChild(imperative);

    // The More disclosure is built now and filled as the render
    // goes; everything secondary lands inside it, and it is appended
    // last, after the three question contract.
    const more = el('details', 'now-screen__more');
    more.appendChild(el('summary', 'now-screen__more-summary', S.more));

    // Preserve the disclosure's open state across renders (GPT 8):
    // if the traveler had More open before this render, re-open it
    // now so toggling Keep it simple from inside More does not
    // collapse the disclosure and lose the traveler's place.
    if (moreOpen) {
      (more as HTMLDetailsElement).setAttribute('open', '');
    }

    // Track the native toggle so that user-driven open/close is
    // remembered across renders.
    more.addEventListener('toggle', () => {
      moreOpen = (more as HTMLDetailsElement).hasAttribute('open');
    });

    if (data.imperativeGated && data.needsCheck.length > 0) {
      const fields = data.needsCheck
        .filter((c) => c.highConsequence)
        .map((c) => c.field)
        .join(', ');
      if (fields) {
        more.appendChild(el('p', 'now-screen__needs-check', S.needsCheckLabel + ': ' + fields));
      }
    }

    // The state banner: the selected mode named in words on a filled
    // band whose fill differs per mode, so the state reads at a
    // glance and never rests on a subtle highlight alone.
    const banner = el('p', 'now-screen__state', S.stateBanner(S.modeNames[mode]));
    banner.dataset.mode = mode;
    banner.style.fontSize = '1.75rem';
    banner.style.fontWeight = '800';
    banner.style.lineHeight = '1.2';
    banner.style.padding = '0.75rem 1rem';
    if (mode === 'go') {
      banner.style.background = '#ffb84d';
      banner.style.color = '#241a08';
    } else if (mode === 'prepare') {
      banner.style.background = '#ffd9a0';
      banner.style.color = '#241a08';
    } else {
      banner.style.background = '#0e323d';
      banner.style.color = '#f7efdb';
    }
    root.appendChild(banner);

    root.appendChild(el('h2', 'now-screen__heading', S.heading));

    // Mode switcher: the suggested mode, correctable by tap. The
    // correction persists as the device local override for the day.
    // The active button is unmistakable: a filled style, a marker
    // glyph, and the word "selected" inside its own label.
    const switcher = el('div', 'now-screen__modes');
    switcher.setAttribute('role', 'group');
    switcher.setAttribute('aria-label', S.modeLabel);
    for (const candidate of NOW_MODES) {
      const active = candidate === mode;
      const button = el(
        'button',
        'now-screen__mode' + (active ? ' now-screen__mode--active' : ''),
        S.modeNames[candidate],
      ) as HTMLButtonElement;
      button.type = 'button';
      button.dataset.mode = candidate;
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
      if (active) {
        button.dataset.selected = 'true';
        button.style.background = '#ffb84d';
        button.style.color = '#241a08';
        button.style.border = '3px solid #241a08';
        button.style.fontWeight = '800';
        const marker = el('span', 'now-screen__mode-marker', ' ' + S.modeMarker + ' ');
        marker.setAttribute('aria-hidden', 'true');
        button.appendChild(marker);
        button.appendChild(el('span', 'now-screen__mode-selected-word', S.selectedWord));
      }
      button.addEventListener('click', () => {
        mode = candidate;
        setModeOverride(data.tripId, data.dayId, candidate);
        state.onModeChange?.(candidate);
        render();
      });
      switcher.appendChild(button);
    }
    root.appendChild(switcher);

    // The three question contract, in order. Each block carries its
    // question as its label (data-question names the question for
    // tests and styling), and the blocks appear in the document in
    // the order the traveler asks them: where, when, press.
    const contract = el('div', 'now-screen__contract');
    const questionBlock = (
      question: 'where' | 'when' | 'press',
      label: string,
    ): HTMLElement => {
      const block = el('section', 'now-screen__q now-screen__q--' + question);
      block.dataset.question = question;
      block.appendChild(el('h3', 'now-screen__q-label', label));
      contract.appendChild(block);
      return block;
    };

    const anchor = data.nextAnchor;
    // The one primary action for this state, or null when there is
    // nothing to press: the driver card wins (it is what the Go
    // state exists to show), then the booking's document. A Rest
    // selection, however reached (suggested, tapped, or a persisted
    // override read at mount), suppresses the primary entirely: the
    // Press block states the Rest answer and the would be primary
    // show action moves behind More with the other non primary
    // actions. effectivePrimary is what is actually displayed as
    // primary; the More fill below keys off it, so in Rest the
    // driver and document actions both land behind More.
    const primaryKind: 'driver' | 'document' | null = !anchor
      ? null
      : data.driverCard
        ? 'driver'
        : data.document
          ? 'document'
          : null;
    const effectivePrimary: 'driver' | 'document' | null =
      mode === 'rest' ? null : primaryKind;

    const driverButton = (): HTMLButtonElement => {
      const driver = el('button', 'now-screen__driver-btn', S.showToDriver) as HTMLButtonElement;
      driver.type = 'button';
      driver.dataset.action = 'show-to-driver';
      driver.addEventListener('click', () => {
        driverView = true;
        // Capture the identity of the driver card the overlay is
        // being opened on, so update() can detect when the
        // underlying view changes and close the stale overlay.
        driverViewOpenedOn = driverCardIdentity(data);
        render();
      });
      return driver;
    };
    const documentButton = (): HTMLButtonElement => {
      const doc = data.document as NowDocument;
      const docButton = el('button', 'now-screen__document-btn', S.showDocument) as HTMLButtonElement;
      docButton.type = 'button';
      docButton.dataset.action = 'show-document';
      docButton.dataset.documentId = doc.documentId;
      docButton.addEventListener('click', () => {
        if (!anchor) return;
        if (state.onShowDocument) {
          state.onShowDocument(anchor.item, doc);
        } else if (state.documentHref) {
          if (typeof location !== 'undefined') location.hash = state.documentHref;
        }
      });
      return docButton;
    };
    const markPrimary = (button: HTMLButtonElement): void => {
      button.dataset.primary = 'true';
      button.style.fontSize = '1.75rem';
      button.style.fontWeight = '800';
      button.style.padding = '1rem 1.25rem';
    };

    if (!anchor) {
      // Rest: the same three questions, answered for a finished day.
      const where = questionBlock('where', S.whereQuestion);
      where.appendChild(el('p', 'now-screen__empty', S.nothingLeft));
      where.appendChild(el('p', 'now-screen__rest-answer', S.restWhere));
      const when = questionBlock('when', S.whenQuestion);
      when.appendChild(el('p', 'now-screen__rest-answer', S.restWhen));
      const press = questionBlock('press', S.pressQuestion);
      press.appendChild(el('p', 'now-screen__rest', S.restLine));
      press.appendChild(el('p', 'now-screen__no-press', S.restPress));
      root.appendChild(contract);
    } else {
      // Question 1: where am I going. The destination name, its
      // address, and the booking reference, which stays the largest
      // type on the card: the one string a gate agent or a driver
      // may need to read at arm's length.
      const where = questionBlock('where', S.whereQuestion);
      const card = el('div', 'now-screen__card');
      card.appendChild(el('h3', 'now-screen__name', anchor.item.title));
      if (anchor.bookingReference) {
        const reference = el('p', 'now-screen__reference', anchor.bookingReference);
        reference.style.fontSize = '2.75rem';
        reference.style.fontWeight = '700';
        reference.style.lineHeight = '1.1';
        card.appendChild(reference);
      }
      // The destination line (UI phase 2): the street address when
      // the data holds one; the area, named as area only, when that
      // is all the data holds; and for a booking with neither, the
      // plain statement that no street address is recorded. A
      // stated meeting point rides along as its own line.
      if (anchor.address && anchor.streetLevelAddress) {
        const addressLine = el('p', 'now-screen__address', anchor.address);
        addressLine.setAttribute('dir', 'auto');
        card.appendChild(addressLine);
      } else if (anchor.area) {
        const areaLine = el('p', 'now-screen__address', anchor.area);
        areaLine.setAttribute('dir', 'auto');
        card.appendChild(areaLine);
        card.appendChild(el('p', 'now-screen__address-note', S.areaOnlyNote));
      } else if (anchor.item.kind === 'booking') {
        card.appendChild(el('p', 'now-screen__address-note', S.noAddressNote));
      }
      if (anchor.meetingPoint) {
        const meetingLine = el('p', 'now-screen__meeting-point', S.meetingPoint(anchor.meetingPoint));
        meetingLine.setAttribute('dir', 'auto');
        card.appendChild(meetingLine);
      }
      where.appendChild(card);

      // Question 2: when must I leave. The countdown, plus the clock
      // time of the leave by minute when one is known; when none is
      // known the block says so instead of implying a time.
      const when = questionBlock('when', S.whenQuestion);
      when.appendChild(el('p', 'now-screen__countdown', countdownText(data)));
      if (anchor.leaveByMin !== null) {
        // A real leave time stays stated in every mode, Rest
        // included: the countdown above and this clock time are
        // honest about the remaining anchor.
        when.appendChild(
          el('p', 'now-screen__leave-by', S.leaveByAt(minutesToLabel(anchor.leaveByMin))),
        );
      } else {
        // No leave time exists: say so in every mode. Manual Rest
        // must not leave the block with only a countdown; like the
        // data driven Rest state, it states the no leave time
        // position in words.
        when.appendChild(el('p', 'now-screen__no-leave-time', S.noLeaveTime));
      }

      // Question 3: what do I press. Exactly one primary action, or
      // a plain statement that there is nothing to press. In Rest
      // there is never a primary: the block carries the Rest
      // statement, whatever the data would otherwise promote.
      const press = questionBlock('press', S.pressQuestion);
      if (mode === 'rest') {
        press.appendChild(el('p', 'now-screen__no-press', S.restPress));
      } else if (effectivePrimary === 'driver') {
        const primary = driverButton();
        primary.className += ' now-screen__primary-action btn-primary';
        markPrimary(primary);
        press.appendChild(primary);
      } else if (effectivePrimary === 'document') {
        const primary = documentButton();
        primary.className += ' now-screen__primary-action btn-primary';
        markPrimary(primary);
        press.appendChild(primary);
      } else {
        press.appendChild(
          el(
            'p',
            'now-screen__no-press',
            mode === 'go' ? S.nothingToPressGo : S.nothingToPressPrepare,
          ),
        );
      }
      root.appendChild(contract);

      // Secondary explanation and the non primary actions live
      // behind More: the hint, a balance due, the Plan B line, any
      // show action that is not the primary one, and This went
      // wrong.
      if (anchor.hint) {
        more.appendChild(el('p', 'now-screen__hint', anchor.hint));
      }
      if (anchor.balanceDueLine) {
        more.appendChild(el('p', 'now-screen__balance', anchor.balanceDueLine));
      }
      if (anchor.hasPlanB) {
        more.appendChild(el('p', 'now-screen__plan-b', S.planBReady));
      }
      if (data.driverCard && effectivePrimary !== 'driver') {
        const moreDriver = driverButton();
        moreDriver.className += ' btn-secondary';
        more.appendChild(moreDriver);
      }
      if (data.document && effectivePrimary !== 'document') {
        const moreDocument = documentButton();
        moreDocument.className += ' btn-secondary';
        more.appendChild(moreDocument);
      }

      const wrong = el('button', 'now-screen__went-wrong btn-secondary', S.wentWrong) as HTMLButtonElement;
      wrong.type = 'button';
      wrong.dataset.action = 'went-wrong';
      wrong.style.fontSize = '1.5rem';
      wrong.style.padding = '1rem';
      wrong.addEventListener('click', () => {
        if (state.onWentWrong) {
          state.onWentWrong(anchor.item);
        } else if (state.todayHref) {
          if (typeof location !== 'undefined') location.hash = state.todayHref;
        }
      });
      more.appendChild(wrong);
    }

    if (lowPower) {
      // The mode states plainly what it paused: one line per real
      // pause hook, from KEEP_IT_SIMPLE_PAUSED, never a longer list
      // than the app actually honors.
      const paused = el('div', 'now-screen__paused');
      paused.appendChild(el('p', 'now-screen__paused-heading', S.keepItSimplePausedHeading));
      const pausedList = el('ul', 'now-screen__paused-list');
      for (const line of KEEP_IT_SIMPLE_PAUSED) {
        pausedList.appendChild(el('li', 'now-screen__paused-item', line));
      }
      paused.appendChild(pausedList);
      more.appendChild(paused);
    }

    const toggle = el(
      'button',
      'now-screen__low-power btn-secondary',
      lowPower ? S.lowPowerOn : S.lowPowerOff,
    ) as HTMLButtonElement;
    toggle.type = 'button';
    toggle.dataset.action = 'low-power-toggle';
    toggle.setAttribute('aria-pressed', lowPower ? 'true' : 'false');
    toggle.addEventListener('click', () => {
      lowPower = !lowPower;
      setLowPowerEnabled(lowPower);
      state.onToggleLowPower?.(lowPower);
      render();
    });
    more.appendChild(toggle);

    root.appendChild(more);
  }

  render();
  return {
    update(next) {
      if (destroyed) return;
      if (!next.view && !next.input) {
        throw new Error('NowScreenOptions requires either view or input.');
      }
      state = { ...next };
      mode = modeOverrideFor(view().tripId, view().dayId) ?? view().suggestedMode;
      lowPower = state.lowPowerEnabled ?? isLowPowerEnabled();
      // fix/now-driver-overlay-update: close the driver overlay when
      // the new view's driver card has changed identity or is absent,
      // so the overlay the driver sees is always the one the traveler
      // opened, for the facts it was opened on.
      if (driverView) {
        const newIdentity = driverCardIdentity(view());
        if (newIdentity === null || newIdentity !== driverViewOpenedOn) {
          driverView = false;
          driverViewOpenedOn = null;
        }
      }
      render();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      releaseDriverOverlay();
      root.remove();
    },
  };
}
