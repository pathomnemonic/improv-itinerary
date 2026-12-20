// Gate test: the first run walk asserts the AI route leads before a
// trip exists, and no account ask appears before a trip exists.
// Defect 2 regression gate.

import { describe, it, expect } from 'vitest';
import { STARTUP_STRINGS, type StartupViewOptions } from '../src/ui/startup';
import { STARTUP_STEP_LABELS, startupFlowActive, startupNeeded } from '../src/core/startup';

describe('Defect 2: first run AI route leads', () => {
  it('startup is needed when no trips exist', () => {
    expect(startupNeeded(0)).toBe(true);
  });

  it('startup flow is active on a fresh launch', () => {
    expect(startupFlowActive(0, 'start')).toBe(true);
  });

  it('startup flow stays active on add step even after a trip is created', () => {
    // Step 2 creates the trip, so tripCount is 1, but the flow must stay active.
    expect(startupFlowActive(1, 'add')).toBe(true);
  });

  it('startup strings include the AI route as the lead path', () => {
    expect(STARTUP_STRINGS.aiTitle).toBe('Plan or import with your AI');
    expect(STARTUP_STRINGS.aiBadge).toBe('Recommended');
    expect(STARTUP_STRINGS.aiAction).toBe('Use my AI');
    expect(STARTUP_STRINGS.aiBody).toContain('most accurate');
  });

  it('the add step label reflects the AI route', () => {
    expect(STARTUP_STEP_LABELS.add).toBe('Plan or add your bookings');
  });

  it('StartupViewOptions requires onAiImport callback', () => {
    // Type level: the interface demands the callback. This test
    // constructs a minimal conforming object; a missing onAiImport
    // would be a compile error caught by tsc.
    const noop = (): void => {};
    const opts: StartupViewOptions = {
      step: 'add',
      trip: null,
      days: [],
      items: [],
      city: null,
      candidates: [],
      pickedIds: new Set(),
      foundCount: 0,
      note: '',
      onStart: noop,
      onSignIn: noop,
      onAiImport: noop,
      onPaste: noop,
      onManual: noop,
      onSeeAnchors: noop,
      onSkipBookings: noop,
      onPickPlaces: noop,
      onAddLater: noop,
      onTogglePick: noop,
      onBuildFirstDay: noop,
      onSkipPicks: noop,
    };
    expect(typeof opts.onAiImport).toBe('function');
  });

  it('no sign in is offered before a trip exists (screen 1 leads with Start a trip only)', () => {
    // Defect 3, settled after this file first landed with Defect 2:
    // the start screen offers no sign in at all before the trip exists.
    // Sign in is offered after the trip is built, framed as sign up
    // versus sign in (see the Defect 3 gate in the follow up bundle).
    expect(STARTUP_STRINGS.startTrip).toBe('Start a trip');
    expect('signIn' in STARTUP_STRINGS).toBe(false);
  });

  it('the add screen heading and body lead with AI, not bookings only', () => {
    expect(STARTUP_STRINGS.addTitle).toBe('How do you want to start?');
    expect(STARTUP_STRINGS.addBody).toContain('AI');
  });

  it('other ways heading exists for the non AI alternatives', () => {
    expect(STARTUP_STRINGS.otherWaysTitle).toBe('Other ways to add bookings');
  });
});
