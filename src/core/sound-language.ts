// A tiny, optional sound set that mirrors the haptic words, so a chime means what the buzz means.
// Every sound is a few soft sine notes made on the device: no audio files, nothing downloaded.
// Off by default (a pref), always quiet, and never the only signal for anything.
import type { HapticName } from './haptic-language';

export type SoundMode = 'off' | 'soft';
export interface Note {
  /** Frequency in Hz. */
  hz: number;
  /** Seconds after the sound starts. */
  at: number;
  /** Seconds the note rings. */
  len: number;
  /** 0 to 1, before the master gain. */
  gain: number;
}

const C5 = 523.25, E5 = 659.25, G5 = 783.99, C6 = 1046.5, A4 = 440, D5 = 587.33;

export const SOUND_LANGUAGE: Record<HapticName, Note[]> = {
  tick: [{ hz: C6, at: 0, len: 0.05, gain: 0.5 }],
  done: [{ hz: E5, at: 0, len: 0.12, gain: 0.8 }, { hz: G5, at: 0.09, len: 0.2, gain: 0.8 }],
  warning: [{ hz: A4, at: 0, len: 0.14, gain: 0.9 }, { hz: A4, at: 0.2, len: 0.14, gain: 0.9 }],
  arrival: [{ hz: C5, at: 0, len: 0.14, gain: 0.7 }, { hz: E5, at: 0.12, len: 0.14, gain: 0.7 }, { hz: G5, at: 0.24, len: 0.3, gain: 0.8 }],
  leaveNow: [{ hz: D5, at: 0, len: 0.16, gain: 0.9 }, { hz: D5, at: 0.22, len: 0.16, gain: 0.9 }, { hz: D5, at: 0.44, len: 0.16, gain: 0.9 }],
  // Walking turns are for a pocket, so they stay silent.
  turnLeft: [],
  turnRight: [],
  turnAround: [],
};

export const SOUND_MASTER_GAIN = 0.12;

export function normalizeSoundMode(v: unknown): SoundMode {
  return v === 'soft' ? 'soft' : 'off';
}

export function soundDuration(name: HapticName): number {
  return SOUND_LANGUAGE[name].reduce((m, n) => Math.max(m, n.at + n.len), 0);
}
