import { normalizeSoundMode } from '../core/sound-language';
import { MAP_ARTS, MAP_ART_LABELS, normalizeMapArt } from '../core/map-art';
// "Make it yours": the settings that change how the app speaks and scores, all on this device, all
// reversible. The same idea as the Energy calibration: the app starts with a sensible estimate and the
// traveler decides what is right for them. Every control here is wired to real behaviour (core/prefs.ts).

import {
  DEFAULT_PREFS,
  getPrefs,
  resetPrefs,
  setPrefs,
  INTEREST_KEYS,
  type Celebrations,
  type Density,
  type TextSize,
  type Contrast,
  type MotionPref,
  type Surfaces,
  type Targets,
  type InterestKey,
  type DistanceUnit,
  type TempUnit,
  type TimeFormat,
  type WalkPace,
} from '../core/prefs';
import { applyDisplayPrefs } from './display-prefs';
import { minutesToLabel } from '../core/time';
import type { PrefSuggestion } from '../core/learned-prefs';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Two or three short choices read better as a segmented control than as a menu. */
function segmented(id: string, label: string, value: string, options: readonly (readonly [string, string])[], help?: string): string {
  return (
    '<div class="tune__row tune__row--seg"><span class="tune__label" id="' + id + '-label">' + esc(label) + '</span>' +
    '<div class="seg" role="radiogroup" id="' + id + '" aria-labelledby="' + id + '-label" data-value="' + esc(value) + '">' +
    options.map(([v, t]) => '<button type="button" role="radio" class="seg__opt" data-seg="' + esc(v) + '" aria-checked="' + (v === value ? 'true' : 'false') + '" tabindex="' + (v === value ? '0' : '-1') + '">' + esc(t) + '</button>').join('') +
    '</div></div>' + (help ? '<p class="muted tune__help">' + esc(help) + '</p>' : '')
  );
}

function select(id: string, label: string, value: string, options: readonly (readonly [string, string])[], help?: string): string {
  if (options.length <= 3 && options.every(([, t]) => t.length <= 16)) return segmented(id, label, value, options, help);
  return (
    '<label class="tune__row" for="' + id + '"><span class="tune__label">' + esc(label) + '</span>' +
    '<select id="' + id + '" autocomplete="off" class="tune__select">' +
    options.map(([v, t]) => '<option value="' + esc(v) + '"' + (v === value ? ' selected' : '') + '>' + esc(t) + '</option>').join('') +
    '</select></label>' + (help ? '<p class="muted tune__help">' + esc(help) + '</p>' : '')
  );
}

function toggle(id: string, label: string, on: boolean, help?: string): string {
  return (
    '<label class="tune__row tune__row--toggle settings-toggle"><input type="checkbox" class="switch" id="' + id + '"' + (on ? ' checked' : '') + ' /> <span class="tune__label">' + esc(label) + '</span></label>' +
    (help ? '<p class="muted tune__help">' + esc(help) + '</p>' : '')
  );
}

/** Render a time input for the tuning card. The value is stored as minutes since
 *  midnight; the input shows and returns an HH:MM string. */
function timeInput(id: string, label: string, valueMin: string, help?: string): string {
  const minutes = Number(valueMin);
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
  const mm = String(minutes % 60).padStart(2, '0');
  return (
    '<label class="tune__row" for="' + id + '"><span class="tune__label">' + esc(label) + '</span>' +
    '<input type="time" id="' + id + '" autocomplete="off" class="tune__time" value="' + hh + ':' + mm + '" />' +
    '</label>' + (help ? '<p class="muted tune__help">' + esc(help) + '</p>' : '')
  );
}

function suggestionsHtml(list: readonly PrefSuggestion[]): string {
  if (!list.length) return '';
  return (
    '<div class="tune__suggest"><h3>From your trips</h3><p class="muted">Based on how you plan. Nothing changes unless you tap.</p><ul class="plain">' +
    list.map((s, i) => '<li><span>' + esc(s.text) + '</span> <button type="button" class="btn-secondary" data-tune-suggest="' + i + '">Use this</button></li>').join('') +
    '</ul></div>'
  );
}

const INTEREST_LABEL: Record<InterestKey, string> = { food: 'Food and markets', culture: 'Museums and history', outdoors: 'Parks and views', nightlife: 'Bars and nightlife', shopping: 'Shopping', quiet: 'Quiet and restful' };

function interestsHtml(w: Record<InterestKey, number>): string {
  return (
    '<fieldset class="tune__interests"><legend>What I like to see first</legend><p class="muted tune__help">Changes which ideas come first when you have free time. Nothing is ever hidden.</p>' +
    INTEREST_KEYS.map((k) => select('tune-int-' + k, INTEREST_LABEL[k], String(w[k]), [['0', 'Less'], ['1', 'Normal'], ['2', 'More']])).join('') +
    '</fieldset>'
  );
}

/** Reading and comfort: the accessibility choices, each with a live sample above them. */
export function accessSettingsHtml(): string {
  const p = getPrefs();
  return (
    '<section class="card settings-card settings-card--access"><h2>Reading and comfort</h2>' +
    '<p class="muted">Changes apply at once and stay on this device. They sit on top of your phone\'s own settings.</p>' +
    '<div class="access-sample" aria-hidden="true"><span class="access-sample__time">9:40</span><span class="access-sample__body"><b>Tram 28 to Alfama</b><br /><span class="muted">Leave by 9:25 · 12 min walk</span></span><span class="access-sample__btn">Open</span></div>' +
    select('tune-textsize', 'Text size', p.textSize, [['standard', 'Standard'], ['large', 'Large'], ['larger', 'Larger'], ['largest', 'Largest']]) +
    select('tune-contrast', 'Contrast', p.contrast, [['standard', 'Standard'], ['high', 'Stronger']], 'Darker text and clear borders everywhere.') +
    select('tune-motion', 'Motion', p.motion, [['system', 'Follow my phone'], ['calm', 'Always calm']], 'Calm turns off every animation, even if your phone allows them.') +
    select('tune-surfaces', 'Surfaces', p.surfaces, [['paper', 'Paper'], ['plain', 'Plain']], 'Plain removes grain, creases, tear lines, cut corners and shine.') +
    select('tune-targets', 'Touch targets', p.targets, [['standard', 'Standard'], ['large', 'Large']], 'Bigger buttons and rows that are easier to hit.') +
    '<h3>With a screen reader</h3><p class="muted">Every screen is labelled. Each stop reads its kind, time and title in that order, and every swipe or drag has a button that does the same thing. Decorative drawings are skipped.</p>' +
    '</section>'
  );
}

export function tuningSettingsHtml(suggestions: readonly PrefSuggestion[] = []): string {
  const p = getPrefs();
  return (
    '<section class="card settings-card settings-card--tune"><h2>Make it yours</h2>' +
    '<p class="muted">The app starts with its own estimates. Change any of these and it follows you. Stored on this device only.</p>' +
    suggestionsHtml(suggestions) +
    select('tune-time', 'Clock', p.timeFormat, [['12', '12 hour'], ['24', '24 hour']]) +
    select('tune-distance', 'Distance', p.distanceUnit, [['km', 'Kilometres'], ['mi', 'Miles']]) +
    select('tune-temp', 'Temperature', p.tempUnit, [['c', 'Celsius'], ['f', 'Fahrenheit']]) +
    select('tune-pace', 'I walk', p.walkPace, [['slow', 'Slow'], ['average', 'Average'], ['fast', 'Fast']], 'Changes the walking times the app works out for you.') +
    select('tune-mapart', 'Map style', p.mapArt, MAP_ARTS.map((a) => [a, MAP_ART_LABELS[a]] as [string, string]), 'Draws the same map as a sketch, a watercolor or a blueprint. Works offline. Applies the next time a map opens.') +
    timeInput('tune-wake', 'My day usually starts at', String(p.wakeMin), 'Starts earlier than this cost extra Energy.') +
    timeInput('tune-lunch', 'Lunch is usually around', String(p.lunchMin), 'Used to warn when a day leaves no room to eat.') +
    timeInput('tune-dinner', 'Dinner is usually around', String(p.dinnerMin), 'Used to warn when a day leaves no room to eat.') +
    timeInput('tune-wind', 'I usually wind down by', String(p.windDownMin), 'Finishing later than this costs extra Energy.') +
    select('tune-sounds', 'Sounds', p.sounds, [['off', 'Off'], ['soft', 'Soft chimes']], 'A quiet chime beside the buzz for done, warning, arrival and leave now. Never the only signal. Off unless you choose it.') +
    select('tune-celebrate', 'Celebrations', p.celebrations, [['full', 'Full'], ['quiet', 'Cards only'], ['off', 'Off']], 'Full adds confetti. Cards only keeps the end of day card.') +
    select('tune-density', 'Spacing', p.density, [['comfortable', 'Comfortable'], ['standard', 'Standard'], ['compact', 'Compact']], 'How much room the screens give each row.') +
    select('tune-bench', 'Ideas under each day', p.benchFold, [['auto', 'Long trips'], ['open', 'Open'], ['folded', 'Folded']], 'Long trips scroll a lot. Folded Ideas stay one tap away.') +
    toggle('tune-quiet', 'Quiet mode', p.quiet, 'Hides the greeting, seasonal and phrase lines, tips and celebrations.') +
    interestsHtml(p.interestWeights) +
    toggle('tune-greeting', 'Show the greeting on Today', p.showGreeting) +
    toggle('tune-cloud-replan', 'Let the cloud helper replan my day', p.cloudReplan, 'Sends only times, lengths and place names, never names, bookings or references. Off keeps replanning on this device or in your own AI.') +
    toggle('tune-energy', 'Show Energy on Today', p.showEnergy, 'You can still open it from Adjust my day.') +
    '<p><button type="button" class="btn-tertiary" id="tune-reset">Put everything back</button></p>' +
    '</section>'
  );
}

/** Parse an HH:MM time string back to minutes since midnight. */
function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + (m || 0);
}

export function wireTuningSettings(root: ParentNode, onChange: () => void, suggestions: readonly PrefSuggestion[] = []): void {
  root.querySelectorAll<HTMLElement>('[data-tune-suggest]').forEach((b) =>
    b.addEventListener('click', () => {
      const s = suggestions[Number(b.dataset.tuneSuggest)];
      if (s) setPrefs(s.patch);
      onChange();
    }),
  );
  const on = (id: string, fn: (el: HTMLInputElement | HTMLSelectElement) => void): void => {
    const el = root.querySelector('#' + id) as HTMLInputElement | HTMLSelectElement | null;
    if (el && el.getAttribute('role') === 'radiogroup') {
      const pick = (btn: HTMLElement | null): void => {
        if (!btn || !btn.dataset.seg) return;
        el.querySelectorAll<HTMLElement>('.seg__opt').forEach((b) => {
          const on1 = b === btn;
          b.setAttribute('aria-checked', on1 ? 'true' : 'false');
          b.tabIndex = on1 ? 0 : -1;
        });
        (el as unknown as HTMLElement).dataset.value = btn.dataset.seg;
        fn({ value: btn.dataset.seg } as HTMLSelectElement);
        onChange();
      };
      el.addEventListener('click', (e) => pick((e.target as HTMLElement).closest('.seg__opt')));
      el.addEventListener('keydown', (e) => {
        const k = (e as KeyboardEvent).key;
        if (k !== 'ArrowRight' && k !== 'ArrowLeft' && k !== 'ArrowDown' && k !== 'ArrowUp') return;
        const opts = [...el.querySelectorAll<HTMLElement>('.seg__opt')];
        const i = opts.findIndex((b) => b.getAttribute('aria-checked') === 'true');
        const next = opts[(i + (k === 'ArrowRight' || k === 'ArrowDown' ? 1 : opts.length - 1)) % opts.length];
        e.preventDefault();
        next.focus();
        pick(next);
      });
      return;
    }
    el?.addEventListener('change', () => {
      fn(el);
      onChange();
    });
  };
  on('tune-time', (e) => setPrefs({ timeFormat: e.value as TimeFormat }));
  on('tune-distance', (e) => setPrefs({ distanceUnit: e.value as DistanceUnit }));
  on('tune-temp', (e) => setPrefs({ tempUnit: e.value as TempUnit }));
  on('tune-pace', (e) => setPrefs({ walkPace: e.value as WalkPace }));
  on('tune-mapart', (e) => setPrefs({ mapArt: normalizeMapArt(e.value) }));
  on('tune-wake', (e) => setPrefs({ wakeMin: timeToMinutes(e.value) }));
  on('tune-wind', (e) => setPrefs({ windDownMin: timeToMinutes(e.value) }));
  for (const k of INTEREST_KEYS) on('tune-int-' + k, (e) => setPrefs({ interestWeights: { [k]: Number(e.value) } as never }));
  on('tune-lunch', (e) => setPrefs({ lunchMin: timeToMinutes(e.value) }));
  on('tune-dinner', (e) => setPrefs({ dinnerMin: timeToMinutes(e.value) }));
  on('tune-sounds', (e) => setPrefs({ sounds: normalizeSoundMode(e.value) }));
  on('tune-celebrate', (e) => setPrefs({ celebrations: e.value as Celebrations }));
  on('tune-textsize', (e) => {
    setPrefs({ textSize: e.value as TextSize });
    applyDisplayPrefs();
  });
  on('tune-contrast', (e) => { setPrefs({ contrast: e.value as Contrast }); applyDisplayPrefs(); });
  on('tune-motion', (e) => { setPrefs({ motion: e.value as MotionPref }); applyDisplayPrefs(); });
  on('tune-surfaces', (e) => { setPrefs({ surfaces: e.value as Surfaces }); applyDisplayPrefs(); });
  on('tune-targets', (e) => { setPrefs({ targets: e.value as Targets }); applyDisplayPrefs(); });
  on('tune-density', (e) => {
    setPrefs({ density: e.value as Density });
    applyDisplayPrefs();
  });
  on('tune-bench', (e) => setPrefs({ benchFold: (e as HTMLSelectElement).value as 'auto' | 'open' | 'folded' }));
  on('tune-quiet', (e) => {
    setPrefs({ quiet: (e as HTMLInputElement).checked });
    applyDisplayPrefs();
  });
  on('tune-greeting', (e) => setPrefs({ showGreeting: (e as HTMLInputElement).checked }));
  on('tune-cloud-replan', (e) => setPrefs({ cloudReplan: (e as HTMLInputElement).checked }));
  on('tune-energy', (e) => setPrefs({ showEnergy: (e as HTMLInputElement).checked }));
  root.querySelector('#tune-reset')?.addEventListener('click', () => {
    resetPrefs();
    setPrefs({ ...DEFAULT_PREFS });
    applyDisplayPrefs();
    onChange();
  });
}
