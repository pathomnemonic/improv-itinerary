// Calm mode: for the tired traveler. Late at night or on a low battery the
// app quiets itself: no animation, softer brights, less decoration. It is a
// device-local setting: Auto (default), On, or Off. The look is a data
// attribute on the root element; the stylesheet does the rest.

export const CALM_KEY = 'improv-itinerary.calm';
export const CALM_CHOICES = ['auto', 'on', 'off'] as const;
export type CalmChoice = (typeof CALM_CHOICES)[number];
export const DEFAULT_CALM: CalmChoice = 'auto';

export const CALM_LABELS: Record<CalmChoice, string> = {
  auto: 'Automatic',
  on: 'Always',
  off: 'Never',
};
export const CALM_BLURBS: Record<CalmChoice, string> = {
  auto: 'Quiet after 9 PM and before 6 AM, or when the battery is low',
  on: 'Quiet screens all the time',
  off: 'Full colour and motion all the time',
};

/** Night hours, local: 21:00 up to 06:00. */
export function isNightHour(hour: number): boolean {
  return hour >= 21 || hour < 6;
}

export interface CalmFacts {
  hour: number;
  /** 0 to 1, or null when the device does not say. */
  battery: number | null;
  charging: boolean;
}

/** Pure: should the app be calm right now. */
export function isCalmNow(choice: CalmChoice, facts: CalmFacts): boolean {
  if (choice === 'on') return true;
  if (choice === 'off') return false;
  const lowBattery = facts.battery !== null && facts.battery <= 0.2 && !facts.charging;
  return isNightHour(facts.hour) || lowBattery;
}

export function isCalmChoice(value: unknown): value is CalmChoice {
  return typeof value === 'string' && (CALM_CHOICES as readonly string[]).includes(value);
}

export function readCalm(): CalmChoice {
  try {
    const raw = (globalThis as { localStorage?: Storage }).localStorage?.getItem(CALM_KEY);
    if (!raw) return DEFAULT_CALM;
    const parsed = JSON.parse(raw) as { calm?: unknown };
    return isCalmChoice(parsed.calm) ? parsed.calm : DEFAULT_CALM;
  } catch {
    return DEFAULT_CALM;
  }
}

export function setCalm(choice: CalmChoice): void {
  try {
    (globalThis as { localStorage?: Storage }).localStorage?.setItem(CALM_KEY, JSON.stringify({ calm: choice }));
  } catch {
    // A device that refuses storage keeps the default.
  }
}

interface BatteryLike {
  level: number;
  charging: boolean;
  addEventListener?: (type: string, fn: () => void) => void;
}

let battery: BatteryLike | null = null;

export function applyCalm(choice: CalmChoice = readCalm(), now: Date = new Date()): boolean {
  const calm = isCalmNow(choice, {
    hour: now.getHours(),
    battery: battery ? battery.level : null,
    charging: battery ? battery.charging : false,
  });
  const doc = (globalThis as { document?: Document }).document;
  if (doc) {
    if (calm) doc.documentElement.setAttribute('data-calm', 'on');
    else doc.documentElement.removeAttribute('data-calm');
  }
  return calm;
}

/** Start following the clock and battery. Call once at startup. */
export function watchCalm(): void {
  applyCalm();
  try {
    const nav = (globalThis as { navigator?: { getBattery?: () => Promise<BatteryLike> } }).navigator;
    void nav?.getBattery?.().then((b) => {
      battery = b;
      b.addEventListener?.('levelchange', () => applyCalm());
      b.addEventListener?.('chargingchange', () => applyCalm());
      applyCalm();
    });
  } catch {
    // No battery API: time of day still works.
  }
  try {
    globalThis.setInterval?.(() => applyCalm(), 60_000);
  } catch {
    // Timers unavailable: the setting applies on next open.
  }
}

export function calmPickerHtml(current: CalmChoice): string {
  return CALM_CHOICES.map(
    (c) =>
      '<label class="calm-option"><input type="radio" name="calm" value="' +
      c +
      '"' +
      (c === current ? ' checked' : '') +
      ' /><span class="calm-option__text"><b>' +
      CALM_LABELS[c] +
      '</b><small>' +
      CALM_BLURBS[c] +
      '</small></span></label>',
  ).join('');
}
