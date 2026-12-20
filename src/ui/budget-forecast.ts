// The spending budget card on the Money view: one number the traveler sets for the trip (device local,
// in their home currency), and the plain words from the forecast beneath it.

import { forecastBudget, forecastWords } from '../core/budget-forecast';
import { parseAmountToCents } from '../core/expenses';
import { formatCents } from '../core/money';
import type { BudgetView } from '../core/budget';

const key = (tripId: string): string => 'improv-itinerary.trip-budget.' + tripId;

export function readTripBudget(tripId: string, s: Pick<Storage, 'getItem'> | null = safeStore()): number | null {
  try {
    const n = Number(s?.getItem(key(tripId)));
    return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
  } catch {
    return null;
  }
}

export function saveTripBudget(tripId: string, cents: number | null, s: Pick<Storage, 'setItem' | 'removeItem'> | null = safeStore()): void {
  try {
    if (cents && cents > 0) s?.setItem(key(tripId), String(Math.round(cents)));
    else s?.removeItem(key(tripId));
  } catch {
    // A device that refuses storage keeps no budget.
  }
}

function safeStore(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function budgetForecastCard(tripId: string, view: BudgetView, todayISO: string, onChange: () => void): HTMLElement {
  const card = document.createElement('section');
  card.className = 'card budget-forecast';
  const h = document.createElement('h2');
  h.textContent = 'Spending budget';
  card.appendChild(h);
  if (view.homeCurrency === null) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = 'Choose your home currency in the exchange section above to set a trip budget and see what you can spend each day.';
    card.appendChild(p);
    return card;
  }
  const home = view.homeCurrency;
  const cents = readTripBudget(tripId);
  const f = cents ? forecastBudget({ totalCents: cents, view, todayISO }) : null;
  const lines = document.createElement('div');
  lines.className = 'budget-forecast__lines';
  if (f) {
    forecastWords(f, home).forEach((t, i) => {
      const p = document.createElement('p');
      p.className = i === 0 ? 'budget-forecast__lead budget-forecast__lead--' + f.state : 'muted';
      p.textContent = t;
      lines.appendChild(p);
    });
  } else {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = 'Set a number for the whole trip and see what you can spend each day. It stays on this device.';
    lines.appendChild(p);
  }
  card.appendChild(lines);
  const label = document.createElement('label');
  label.className = 'budget-forecast__field';
  label.textContent = 'Trip budget (' + home + ')';
  const input = document.createElement('input');
  input.type = 'text';
  input.inputMode = 'decimal';
  input.value = cents ? formatCents(cents) : '';
  input.placeholder = 'For example 2500';
  input.setAttribute('autocomplete', 'off');
  label.appendChild(input);
  card.appendChild(label);
  input.addEventListener('change', () => {
    const v = input.value.trim();
    saveTripBudget(tripId, v === '' ? null : parseAmountToCents(v));
    onChange();
  });
  return card;
}
