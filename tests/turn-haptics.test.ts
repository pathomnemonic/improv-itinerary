import { describe, expect, it } from 'vitest';
import { initialTurnHapticState, turnHaptic, turnWordFor } from '../src/core/turn-haptics';
import { HAPTIC_LANGUAGE } from '../src/core/haptic-language';
import type { Follow } from '../src/core/navigation';

const step = (modifier: string | null) => ({ modifier, at: { lat: 0, lng: 0 } }) as never;
const f = (stepIndex: number, toStepM: number, extra: Partial<Follow> = {}): Follow => ({ stepIndex, toStepM, remainingM: 500, offRouteM: 3, arrived: false, ...extra });

describe('haptic maps', () => {
  it('maps manoeuvres to distinct words and keeps straight silent', () => {
    expect(turnWordFor(step('slight left'))).toBe('turnLeft');
    expect(turnWordFor(step('sharp right'))).toBe('turnRight');
    expect(turnWordFor(step('uturn'))).toBe('turnAround');
    expect(turnWordFor(step('straight'))).toBeNull();
    expect(turnWordFor(step(null))).toBeNull();
    const pats = ['turnLeft', 'turnRight', 'turnAround'].map((k) => JSON.stringify(HAPTIC_LANGUAGE[k as 'turnLeft']));
    expect(new Set(pats).size).toBe(3);
  });
  it('ticks on approach, then the turn word, each once', () => {
    const steps = [step('left'), step('right')];
    let st = initialTurnHapticState();
    const seq: (string | null)[] = [];
    for (const d of [120, 38, 30, 14, 10]) {
      const r = turnHaptic(f(0, d), steps, false, st);
      st = r.state;
      seq.push(r.name);
    }
    expect(seq).toEqual([null, 'tick', null, 'turnLeft', null]);
  });
  it('warns once per off route episode and arrives once', () => {
    const steps = [step('left')];
    let st = initialTurnHapticState();
    const a = turnHaptic(f(0, 100), steps, true, st); st = a.state;
    const b = turnHaptic(f(0, 100), steps, true, st); st = b.state;
    expect([a.name, b.name]).toEqual(['warning', null]);
    const c = turnHaptic(f(0, 100), steps, false, st); st = c.state;
    const d = turnHaptic(f(0, 100), steps, true, st); st = d.state;
    expect(d.name).toBe('warning');
    const e = turnHaptic(f(0, 0, { arrived: true }), steps, false, st); st = e.state;
    const g = turnHaptic(f(0, 0, { arrived: true }), steps, false, st);
    expect([e.name, g.name]).toEqual(['arrival', null]);
  });
});
