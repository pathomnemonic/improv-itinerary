// Haptic feedback for primary confirmations, over @capacitor/haptics.
// Native only: on the web build this is a no op, so the browser
// behavior is unchanged. A haptic is decoration on an action that
// has already been decided, so a failure here never surfaces and
// never blocks the confirmation itself.
//
// The no double fire rule (spec section 4): when a paired watch
// is reachable, a haptic word sent to the wrist is not also
// played on the phone. The phone plays its own haptic only when
// no watch is reachable.
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

import { HAPTIC_LANGUAGE, vibratePattern, type HapticName } from '../core/haptic-language';
import { playSound } from './sound';
import { isWatchReachable, sendWatchHaptic } from './watch-bridge';

export type ImpactFn = (style: ImpactStyle) => Promise<void>;

const defaultImpact: ImpactFn = async (style) => {
  await Haptics.impact({ style });
};

export class CapacitorHapticsService {
  private readonly isNative: () => boolean;
  private readonly impactFn: ImpactFn;

  constructor(
    isNative: () => boolean = () => Capacitor.isNativePlatform(),
    impactFn: ImpactFn = defaultImpact,
  ) {
    this.isNative = isNative;
    this.impactFn = impactFn;
  }

  /** One light impact: a gentle tick for a gesture crossing a threshold. */
  async tick(): Promise<void> {
    if (!this.isNative()) return;
    try {
      await this.impactFn(ImpactStyle.Light);
    } catch {
      // Best effort, as above.
    }
  }

  /** One medium impact: the primary confirmation buzz. */
  async confirm(): Promise<void> {
    if (!this.isNative()) return;
    try {
      await this.impactFn(ImpactStyle.Medium);
    } catch {
      // Haptics are best effort; a missing Taptic engine or a
      // platform quirk must never break the action it decorates.
    }
  }
}

const shared = new CapacitorHapticsService();

/** A light tick: a gesture crossing its commit point. */
export function tickHaptic(): Promise<void> {
  return shared.tick();
}

/** Fire the primary confirmation haptic (change review Apply). */
export function primaryConfirmHaptic(): Promise<void> {
  return shared.confirm();
}

const STYLE = { light: ImpactStyle.Light, medium: ImpactStyle.Medium, heavy: ImpactStyle.Heavy } as const;

/** Play one word of the haptic language: native impacts, or navigator.vibrate where a browser has it.
 *  When a paired watch is reachable, the word is sent to the wrist
 *  and suppressed on the phone (the no double fire rule). */
export async function playHaptic(name: HapticName): Promise<void> {
  playSound(name);
  try {
    const reachable = await isWatchReachable();
    if (reachable) {
      // Send the word to the watch; do not play it locally.
      await sendWatchHaptic(name);
      return;
    }
    if (Capacitor.isNativePlatform()) {
      for (const step of HAPTIC_LANGUAGE[name]) {
        if (step.waitMs) await new Promise((r) => setTimeout(r, step.waitMs));
        await Haptics.impact({ style: STYLE[step.strength] });
      }
    } else if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(vibratePattern(name));
    }
  } catch {
    // Decoration only.
  }
}

/** Fire Haptics.selectionChanged: a subtle tick for scrubbers and segmented controls. */
export async function selectionChangedHaptic(): Promise<void> {
  try {
    if (Capacitor.isNativePlatform()) {
      await Haptics.selectionChanged();
    }
  } catch {
    // Decoration only.
  }
}
