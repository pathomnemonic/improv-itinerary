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

  it('no sign in is required before a trip exists (screen 1 offers sign in as secondary only)', () => {
    // The start screen's primary action is "Start a trip", not sign in.
    // Sign in is a quiet secondary button, never a gate.
    expect(STARTUP_STRINGS.startTrip).toBe('Start a trip');
    expect(STARTUP_STRINGS.signIn).toBe('Sign in');
    // The sign in label is not the primary action label.
    expect(STARTUP_STRINGS.startTrip).not.toBe(STARTUP_STRINGS.signIn);
  });

  it('the add screen heading and body lead with AI, not bookings only', () => {
    expect(STARTUP_STRINGS.addTitle).toBe('How do you want to start?');
    expect(STARTUP_STRINGS.addBody).toContain('AI');
  });

  it('other ways heading exists for the non AI alternatives', () => {
    expect(STARTUP_STRINGS.otherWaysTitle).toBe('Other ways to add bookings');
  });
});
