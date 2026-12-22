// Plays the optional sound words (core/sound-language.ts) with Web Audio. A no op when the pref is off,
// when the browser has no audio, or when the page has not been touched yet (browsers refuse sound before a tap).
import { getPrefs } from '../core/prefs';
import type { HapticName } from '../core/haptic-language';
import { SOUND_LANGUAGE, SOUND_MASTER_GAIN } from '../core/sound-language';

let ctx: AudioContext | null = null;

export function playSound(name: HapticName): void {
  try {
    if (getPrefs().sounds !== 'soft') return;
    const notes = SOUND_LANGUAGE[name];
    if (notes.length === 0) return;
    const AC = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
    if (!AC) return;
    ctx = ctx ?? new AC();
    if (ctx.state === 'suspended') void ctx.resume();
    const t0 = ctx.currentTime + 0.01;
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = n.hz;
      const peak = n.gain * SOUND_MASTER_GAIN;
      g.gain.setValueAtTime(0.0001, t0 + n.at);
      g.gain.exponentialRampToValueAtTime(peak, t0 + n.at + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + n.at + n.len);
      osc.connect(g).connect(ctx.destination);
      osc.start(t0 + n.at);
      osc.stop(t0 + n.at + n.len + 0.02);
    }
  } catch {
    // Decoration only.
  }
}
