// Defect 3 gate: the first run walk for "no account ask before first value".
// Commissioned as a follow up to the Defect 3 panel fix landed at
// d3ee2d90be28b778cda723113bca5c3729baa9f2. All data fictional.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { candidatesForCity } from '../src/data/places';
import { mount as mountStartup, STARTUP_STRINGS, type StartupViewOptions } from '../src/ui/startup';

// The fake DOM helpers used by the existing startup.test.ts.
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function viewOptions(overrides: Partial<StartupViewOptions> = {}): StartupViewOptions {
  return {
    step: 'start',
    trip: null,
    days: [],
    items: [],
    city: null,
    candidates: [],
    pickedIds: new Set<string>(),
    foundCount: 0,
    note: '',
    onStart: () => {},
    onSignIn: () => {},
    onAiImport: () => {},
    onPaste: () => {},
    onManual: () => {},
    onSeeAnchors: () => {},
    onSkipBookings: () => {},
    onPickPlaces: () => {},
    onAddLater: () => {},
    onTogglePick: () => {},
    onBuildFirstDay: () => {},
    onSkipPicks: () => {},
    ...overrides,
  };
}

function renderView(overrides: Partial<StartupViewOptions> = {}): FakeElement {
  installFakeDocument();
  const container = new FakeElement('div');
  mountStartup(container as unknown as HTMLElement, viewOptions(overrides));
  return container;
}

/** Collect every element's textContent, flattened. */
function allText(root: FakeElement): string {
  return root.textContent;
}

/** Read a source file relative to the repo root. */
function readSource(relativePath: string): string {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  return readFileSync(join(root, relativePath), 'utf8');
}

// ---------------------------------------------------------------------------
// Gate 1: startup view at step 'start' has no sign-in control or label
// ---------------------------------------------------------------------------

describe('Defect 3 gate: no sign-in on the start screen', () => {
  it('the startup view mounted at step "start" renders no sign-in control and no "Sign in" label anywhere in its output', () => {
    const root = renderView({ step: 'start' });
    const text = allText(root);

    // No "Sign in" text anywhere on screen 1.
    expect(text).not.toContain('Sign in');

    // No button whose text includes "Sign in".
    const buttons = findAll(root, 'button');
    for (const btn of buttons) {
      expect(btn.textContent).not.toContain('Sign in');
    }

    // The STARTUP_STRINGS object itself carries no signIn key (the
    // Defect 3 fix removed it).
    expect('signIn' in STARTUP_STRINGS).toBe(false);

    // "Start a trip" is the only primary action on this screen.
    const primaries = buttons.filter((b) =>
      b.className.includes('startup__btn-primary'),
    );
    expect(primaries).toHaveLength(1);
    expect(primaries[0].textContent).toBe('Start a trip');
  });
});

// ---------------------------------------------------------------------------
// Gate 2: startup view at step 'add' has no sign-in control or label
// ---------------------------------------------------------------------------

describe('Defect 3 gate: no sign-in on the add screen', () => {
  it('the startup view mounted at step "add" renders no sign-in control and no "Sign in" label anywhere in its output', () => {
    const root = renderView({ step: 'add' });
    const text = allText(root);

    // No "Sign in" text anywhere on screen 2.
    expect(text).not.toContain('Sign in');

    // No button whose text includes "Sign in".
    const buttons = findAll(root, 'button');
    for (const btn of buttons) {
      expect(btn.textContent).not.toContain('Sign in');
    }
  });
});

// ---------------------------------------------------------------------------
// Gate 3: the app routes a completed startup finish to the post-trip
//         auth offer rather than straight to Today
// ---------------------------------------------------------------------------

describe('Defect 3 gate: finish routes to post-trip auth, not Today', () => {
  it('the render chain carries the postStartupTripId branch ahead of the "start" route, and the finish callback in renderStartup sets postStartupTripId and re-renders instead of assigning the Today hash', () => {
    const appSource = readSource('src/ui/app.ts');

    // 3a. The App class declares the postStartupTripId field.
    expect(appSource).toContain('private postStartupTripId');

    // 3b. The render() method's route chain checks postStartupTripId
    //     BEFORE the 'start' route, so when it is set the post-startup
    //     auth screen wins over the startup flow or the home screen.
    //     In the source the postStartupTripId guard appears before the
    //     start route guard.
    const renderBody = appSource.slice(
      appSource.indexOf('async render(): Promise<void>'),
    );
    const postStartupGuardPos = renderBody.indexOf('this.postStartupTripId');
    const startRoutePos = renderBody.indexOf("parts[0] === 'start'");
    expect(postStartupGuardPos).toBeGreaterThan(0);
    expect(startRoutePos).toBeGreaterThan(0);
    expect(postStartupGuardPos).toBeLessThan(startRoutePos);

    // 3c. The postStartupTripId guard calls renderPostStartupAuth.
    const guardSlice = renderBody.slice(
      postStartupGuardPos,
      postStartupGuardPos + 300,
    );
    expect(guardSlice).toContain('renderPostStartupAuth');

    // 3d. The finish callback inside renderStartup sets
    //     postStartupTripId and re-renders, instead of assigning
    //     the Today hash directly.
    const renderStartupBody = appSource.slice(
      appSource.indexOf('private async renderStartup'),
      appSource.indexOf('private async renderPostStartupAuth'),
    );
    // The finish function sets postStartupTripId.
    expect(renderStartupBody).toContain('this.postStartupTripId = done.trip.id');
    // The finish function calls this.render() (re-render).
    expect(renderStartupBody).toContain('await this.render()');
    // The finish function does NOT assign location.hash to Today.
    // Extract the finish callback to verify it does not navigate
    // straight to Today. The finish is the async function that
    // calls completeStartup and then sets postStartupTripId.
    const finishStart = renderStartupBody.indexOf('const finish = async');
    const finishEnd = renderStartupBody.indexOf('};', finishStart);
    const finishBody = renderStartupBody.slice(finishStart, finishEnd);
    expect(finishBody).not.toContain("location.hash = '#/trip/'");
    expect(finishBody).not.toContain('/today');
  });
});

// ---------------------------------------------------------------------------
// Gate 4: the post-trip auth screen frames sign up versus sign in
// ---------------------------------------------------------------------------

describe('Defect 3 gate: renderPostStartupAuth framing', () => {
  it('the post-trip auth screen\'s password form primary submit is "Sign up" carrying data-signup="1", its secondary submit is "Sign in", and it offers a "Not now" skip', () => {
    const appSource = readSource('src/ui/app.ts');

    // Extract the renderPostStartupAuth method body.
    const methodStart = appSource.indexOf('private async renderPostStartupAuth');
    expect(methodStart).toBeGreaterThan(0);
    const methodEnd = appSource.indexOf('private async renderHome', methodStart);
    const postAuthBody = appSource.slice(methodStart, methodEnd);

    // 4a. The password form's primary submit is "Sign up" with
    //     data-signup="1".
    expect(postAuthBody).toContain('data-signup="1">Sign up</button>');

    // 4b. The secondary submit is "Sign in" (no data-signup).
    expect(postAuthBody).toContain('class="btn-secondary">Sign in</button>');

    // 4c. A "Not now" skip button exists.
    expect(postAuthBody).toContain('post-auth-skip');
    expect(postAuthBody).toContain('Not now');
  });
});

// ---------------------------------------------------------------------------
// Gate 5: the Settings auth form carries the same framing
// ---------------------------------------------------------------------------

describe('Defect 3 gate: Settings password form framing', () => {
  it('the Settings auth form carries primary submit "Sign up" with data-signup="1", secondary submit "Sign in", and no "Create account" label remains anywhere in src/ui/app.ts', () => {
    const appSource = readSource('src/ui/app.ts');

    // Extract the renderSettings method body for the password form.
    const settingsStart = appSource.indexOf('private async renderSettings');
    expect(settingsStart).toBeGreaterThan(0);
    const settingsEnd = appSource.indexOf('// ---------- Builder flow', settingsStart);
    const settingsBody = appSource.slice(settingsStart, settingsEnd);

    // 5a. The Settings password form's primary submit is "Sign up"
    //     with data-signup="1".
    expect(settingsBody).toContain('data-signup="1">Sign up</button>');

    // 5b. The secondary submit is "Sign in".
    expect(settingsBody).toContain('class="btn-secondary">Sign in</button>');

    // 5c. No "Create account" label remains anywhere in app.ts.
    //     The Defect 3 fix reframed "Create account" to "Sign up".
    expect(appSource).not.toContain('Create account');
  });
});
