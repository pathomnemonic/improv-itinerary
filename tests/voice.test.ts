// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { voiceLint, poseForVoice, VOICE_POSE } from '../src/core/voice';
import { MASCOT_POSES } from '../src/ui/mascot';

describe('the narrator', () => {
  it('maps every kind of thing said to one of the mascot poses', () => {
    for (const pose of Object.values(VOICE_POSE)) expect(MASCOT_POSES).toContain(pose);
    expect(poseForVoice('heads-up')).toBe('pivot');
    expect(poseForVoice('win')).toBe('cheer');
  });
  it('flags alarm, blame and shouting, and lets a win exclaim', () => {
    expect(voiceLint('Something went wrong. Error saving.')).toContain('alarm');
    expect(voiceLint('You forgot to add a start time.')).toContain('blame');
    expect(voiceLint('CHECK THIS NOW')).toContain('shout');
    expect(voiceLint('Heads up!', 'heads-up')).toContain('shout');
    expect(voiceLint('All packed!', 'win')).toEqual([]);
    expect(voiceLint('The museum is closed on Mondays, so Monday afternoon is free.', 'heads-up')).toEqual([]);
    expect(voiceLint('Landing at JFK at 6 PM.')).toEqual([]);
  });
});

// The words the app speaks as the traveler: toast messages and the plan checkers' findings.
function literals(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/(['"`])((?:\\.|(?!\1).){8,}?)\1/g)) for (const t0 of [m[2].replace(/\$\{[^}]*\}/g, '#')]) if (/^[^&|=<>{}]*[a-z]+ [^&|=<>{}]*[a-z]/.test(t0) && !/\.\w+\(/.test(t0)) out.push(t0);
  return out;
}

describe('the words the app speaks sound like the traveler', () => {
  const core = ['plan-lint', 'date-guard', 'jet-lag', 'meal-gaps', 'what-if'];
  for (const f of core) {
    it('core/' + f + '.ts has no alarm, blame or shouting', () => {
      const all = literals(readFileSync(join(__dirname, '..', 'src', 'core', f + '.ts'), 'utf8'));
      expect(all.length, 'the scan should find the file\'s sentences').toBeGreaterThan(0);
      const bad = all
        .map((t) => [t, voiceLint(t, 'heads-up')] as const)
        .filter(([, i]) => i.length);
      expect(bad).toEqual([]);
    });
  }
  it('every toast message', () => {
    const files = ['ui/app.ts', 'services/locate-capacitor.ts'];
    for (const f of files) {
      const src = readFileSync(join(__dirname, '..', 'src', f), 'utf8');
      for (const m of src.matchAll(/showToast\(\{ message: ([^}]+?)(?:, ms: \d+)? \}\)/g)) {
        for (const t of literals(m[1])) expect([t, voiceLint(t)]).toEqual([t, []]);
      }
    }
    expect(readdirSync(join(__dirname, '..', 'src', 'ui')).length).toBeGreaterThan(0);
  });
});

import { showToast, dismissToast } from '../src/ui/toast';
import { showUndoBar } from '../src/ui/undo-bar';
import { headsUpCard } from '../src/ui/heads-up';

describe('every surface carries the same traveler', () => {
  it('a toast, an undo bar and a heads up card each draw a mascot figure, aria-hidden, with the words beside it', () => {
    showToast({ message: 'Copied to clipboard.', kind: 'info' });
    const toast = document.querySelector('.toast')!;
    expect(toast.querySelector('.mascot svg')).toBeTruthy();
    expect(toast.querySelector('.mascot')?.getAttribute('aria-hidden')).toBe('true');
    expect(toast.textContent).toBe('Copied to clipboard.');
    dismissToast();

    showUndoBar({ message: 'Stop removed.', onUndo: () => undefined });
    expect(document.querySelector('.undo-bar .mascot--pivot svg')).toBeTruthy();
    document.querySelector('.undo-bar')?.remove();

    const warn = headsUpCard([{ severity: 'warn', text: 'Two stops overlap by 30 min.' }])!;
    expect(warn.querySelector('.mascot--pivot')).toBeTruthy();
    const note = headsUpCard([{ severity: 'note', text: 'Lunch has no room today.' }])!;
    expect(note.querySelector('.mascot--ready')).toBeTruthy();
  });
});
