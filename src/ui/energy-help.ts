// The Energy explainer and calibration. A small question mark next to Energy opens a sheet that says
// in plain words what the number is, why this day scored what it did, and lets the traveler tell the
// app how much energy the day really took. That becomes a single multiplier (core/energy.ts), kept on
// this device only, applied to every score. Honest about the cost: a calibrated score can pass the
// budget, so a number above 100 is possible and the sheet says so before anything changes.

import { getEnergyScale, scaleFor, setEnergyScale, type DayLoad } from '../core/energy';
import { getPrefs, setPrefs, type EnergyFactorKey } from '../core/prefs';

const FACTOR_LABELS: readonly (readonly [EnergyFactorKey, string])[] = [
  ['walking', 'Walking between stops'],
  ['early', 'Early starts'],
  ['backToBack', 'Stops with no rest between'],
  ['long', 'Long days'],
  ['highEnergy', 'Stops marked high energy'],
  ['many', 'Lots of stops in one day'],
];

function weightWords(w: number): string {
  if (w === 0) return 'Ignore it';
  if (w < 1) return 'Hits me less';
  if (w === 1) return 'As estimated';
  if (w < 2) return 'Hits me more';
  return 'Hits me hard';
}

const KEY = 'improv-itinerary.energy-scale';

function store(): Storage | undefined {
  return (globalThis as { localStorage?: Storage }).localStorage;
}

export function loadEnergyScale(): void {
  try {
    const raw = store()?.getItem(KEY);
    if (raw) setEnergyScale(Number(raw));
  } catch {
    // Without storage the app's own estimate stands.
  }
}

export function saveEnergyScale(n: number): void {
  setEnergyScale(n);
  try {
    if (getEnergyScale() === 1) store()?.removeItem(KEY);
    else store()?.setItem(KEY, String(getEnergyScale()));
  } catch {
    // Kept for this session only.
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export const ENERGY_WARNING =
  'Calibrating changes every Energy number in the app, on this phone only. Days can then score above ' +
  'the budget (over 100 at a balanced pace), and that is allowed. The change is limited to between a fifth and five times the estimate. Reset puts the original back.';

export function openEnergyHelp(load: DayLoad, onChange: () => void): void {
  document.querySelector('.energy-help')?.remove();
  const overlay = el('div', 'energy-help');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'About Energy');
  const sheet = el('div', 'energy-help__sheet');
  const close = (): void => {
    overlay.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });

  sheet.append(el('h2', undefined, 'What Energy means'));
  sheet.append(
    el(
      'p',
      undefined,
      'Energy is a guess at how tiring a day looks from the plan: walking between stops, an early start, stops with little rest between them, a long day, and stops marked high energy. ' +
        load.budget + ' is a full day at your pace. Light days leave room. Over the budget, something usually has to give.',
    ),
  );
  if (load.factors.length) {
    sheet.append(el('h3', undefined, 'Why this day is ' + load.score));
    const ul = el('ul', 'plain energy-help__factors');
    for (const f of load.factors) ul.append(el('li', undefined, f.text));
    sheet.append(ul);
  }

  const tune = el('details', 'energy-help__tune');
  tune.append(el('summary', undefined, 'Tune what tires you'));
  tune.append(el('p', 'muted', 'Slide each one to how much it wears you out. Zero ignores it entirely.'));
  for (const [key, text] of FACTOR_LABELS) {
    const row = el('label', 'energy-help__slider');
    const name = el('span', undefined, text);
    const word = el('span', 'muted energy-help__sliderword', weightWords(getPrefs().energyWeights[key]));
    const range = el('input');
    range.type = 'range';
    range.min = '0';
    range.max = '3';
    range.step = '0.5';
    range.value = String(getPrefs().energyWeights[key]);
    range.setAttribute('aria-label', text);
    range.addEventListener('input', () => {
      word.textContent = weightWords(Number(range.value));
    });
    range.addEventListener('change', () => {
      setPrefs({ energyWeights: { ...getPrefs().energyWeights, [key]: Number(range.value) } });
      onChange();
    });
    row.append(name, word, range);
    tune.append(row);
  }
  sheet.append(tune);

  sheet.append(el('h3', undefined, 'Make it match you'));
  sheet.append(el('p', undefined, 'If this day felt different, tell the app how much energy it really took. Later days will be scored to match.'));
  const label = el('label', 'energy-help__field');
  label.append(el('span', undefined, 'This day took (out of ' + load.budget + ')'));
  const input = el('input');
  input.type = 'number';
  input.min = '0';
  input.max = '300';
  input.inputMode = 'numeric';
  input.value = String(load.score);
  label.append(input);
  sheet.append(label);
  sheet.append(el('p', 'muted energy-help__warn', ENERGY_WARNING));
  const msg = el('p', 'energy-help__msg');
  msg.setAttribute('role', 'status');
  const apply = el('button', 'btn-primary', 'Calibrate');
  apply.type = 'button';
  apply.addEventListener('click', () => {
    const next = scaleFor(load.rawScore, Number(input.value));
    if (next === null) {
      msg.textContent = load.rawScore > 0 ? 'Enter a number from 0 up.' : 'This day has too little in it to calibrate from. Try a fuller day.';
      return;
    }
    saveEnergyScale(next);
    close();
    onChange();
  });
  const reset = el('button', 'btn-secondary', 'Reset to the original');
  reset.type = 'button';
  reset.disabled = getEnergyScale() === 1;
  reset.addEventListener('click', () => {
    saveEnergyScale(1);
    close();
    onChange();
  });
  const done = el('button', 'btn-tertiary', 'Close');
  done.type = 'button';
  done.addEventListener('click', close);
  const row = el('div', 'energy-help__actions');
  row.append(apply, reset, done);
  sheet.append(msg, row);
  overlay.append(sheet);
  document.body.append(overlay);
  input.focus();
}
