// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { HAPTIC_LANGUAGE } from '../src/core/haptic-language';
import { SOUND_LANGUAGE, normalizeSoundMode, soundDuration } from '../src/core/sound-language';
import { DEFAULT_PREFS, getPrefs, setPrefs } from '../src/core/prefs';
import { playSound } from '../src/services/sound';

describe('sound language', () => {
  it('has a word for every haptic word, short and quiet, and silent for pocket turns', () => {
    expect(Object.keys(SOUND_LANGUAGE).sort()).toEqual(Object.keys(HAPTIC_LANGUAGE).sort());
    for (const k of Object.keys(SOUND_LANGUAGE) as (keyof typeof SOUND_LANGUAGE)[]) expect(soundDuration(k)).toBeLessThan(1);
    expect(SOUND_LANGUAGE.turnLeft).toEqual([]);
  });
  it('is off by default and normalizes junk to off', () => {
    expect(DEFAULT_PREFS.sounds).toBe('off');
    expect(normalizeSoundMode('loud')).toBe('off');
    expect(normalizeSoundMode('soft')).toBe('soft');
  });
  it('makes no audio unless chosen, then plays the notes', () => {
    const osc = vi.fn(() => ({ type: '', frequency: { value: 0 }, connect: (x: unknown) => x, start: vi.fn(), stop: vi.fn() }));
    const gain = { gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: (x: unknown) => x };
    const made = vi.fn();
    class ctor {
      state = 'running';
      currentTime = 0;
      destination = {};
      createOscillator = osc;
      createGain = () => gain;
      resume = vi.fn();
      constructor() {
        made();
      }
    }
    (globalThis as { AudioContext?: unknown }).AudioContext = ctor;
    playSound('done');
    expect(made).not.toHaveBeenCalled();
    setPrefs({ sounds: 'soft' });
    expect(getPrefs().sounds).toBe('soft');
    playSound('done');
    expect(osc).toHaveBeenCalledTimes(2);
    playSound('turnLeft');
    expect(osc).toHaveBeenCalledTimes(2);
    setPrefs({ sounds: 'off' });
  });
});
