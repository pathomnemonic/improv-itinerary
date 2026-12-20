// Gate test for the double-Back controls fix on the "Use my own AI" step
// of the Add to this trip screen. At every hub state (first step, advanced
// step, review), at most one visible control is labeled exactly "Back";
// wherever two ways back coexist, their labels name their destinations.
// A visible way back to the chooser exists at every hub state.
//
// Negative control: this test fails against the tree at head 4848e12e,
// where advancing the hub to step 3 shows two controls both labeled
// "Back" (or "‹ Back") with different destinations.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { importHubHtml, planReviewHtml } from '../src/ui/import-hub';

const appSrc = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');

// Extract the renderAddImport method body from source.
const renderAddImportStart = appSrc.indexOf('private async renderAddImport(');
const renderAddImportBody = appSrc.slice(
  renderAddImportStart,
  appSrc.indexOf('\n  private ', renderAddImportStart + 1),
);

// The AI route section in the renderAddImport markup.
const aiRouteStart = renderAddImportBody.indexOf('data-add-route="ai"');
const aiRouteEnd = renderAddImportBody.indexOf('</section>', aiRouteStart);
const aiRouteMarkup = renderAddImportBody.slice(aiRouteStart, aiRouteEnd + '</section>'.length);

// The import hub HTML as rendered in add-to-trip mode.
const addHubHtml = importHubHtml({ addToTrip: true });

// The standalone hub HTML (new trip mode).
const standaloneHubHtml = importHubHtml();

// A minimal plan for review HTML testing.
const fakePlan = {
  title: 'Test Trip',
  startDate: '2027-01-10',
  endDate: '2027-01-15',
  destinations: ['Testville'],
  days: [{ date: '2027-01-10', title: 'Day 1', entries: [] }],
  ideas: [],
  checks: [],
  packing: [],
  guide: [],
  contacts: [],
  warnings: [],
  partial: '',
};

/** Collect all visible-at-rest text content of elements matching a pattern. */
const collectButtonLabels = (html: string, pattern: RegExp): string[] => {
  const labels: string[] = [];
  let m;
  while ((m = pattern.exec(html)) !== null) {
    // Extract inner text: everything between > and <
    const after = html.slice(m.index + m[0].length);
    const closeIdx = after.indexOf('<');
    if (closeIdx >= 0) {
      labels.push(after.slice(0, closeIdx).trim());
    }
  }
  return labels;
};

// ---------------------------------------------------------------------------
// G1: No two controls labeled "Back" at once on the AI step
// ---------------------------------------------------------------------------

describe('G1: Double-Back controls resolved on the AI step of Add to trip', () => {
  it('the AI route outer Back names its destination (not just "Back")', () => {
    // The step-level Back in the AI route section of renderAddImport
    // must not be the bare word "Back".
    const outerBackMatch = aiRouteMarkup.match(
      /data-add-route-go="chooser">([^<]+)</,
    );
    expect(outerBackMatch).not.toBeNull();
    const outerLabel = outerBackMatch![1].trim();
    expect(outerLabel).not.toBe('Back');
    expect(outerLabel.toLowerCase()).toContain('back');
    // It should name where it goes (the chooser / choices).
    expect(outerLabel.toLowerCase()).toMatch(/choice|chooser|options|menu/);
  });

  it('the hub step Back in add mode names its destination (not just "‹ Back")', () => {
    // The hub's step-go="back" button in add-to-trip mode.
    const hubBackMatch = addHubHtml.match(
      /data-step-go="back"[^>]*>([^<]+)</,
    );
    expect(hubBackMatch).not.toBeNull();
    const hubLabel = hubBackMatch![1].trim();
    // Must not be the bare "‹ Back" that collides with the outer Back.
    expect(hubLabel).not.toBe('\u2039 Back');
    expect(hubLabel.toLowerCase()).toContain('back');
  });

  it('the review Back in add mode names its destination (not just "Back")', () => {
    const reviewHtml = planReviewHtml(fakePlan as any, true);
    const reviewBackMatch = reviewHtml.match(
      /data-action="plan-import-back">([^<]+)</,
    );
    expect(reviewBackMatch).not.toBeNull();
    const reviewLabel = reviewBackMatch![1].trim();
    expect(reviewLabel).not.toBe('Back');
    expect(reviewLabel.toLowerCase()).toContain('back');
  });

  it('no two Back-labeled controls share the exact same label text in the AI route at any hub state', () => {
    // Collect all Back-ish labels from the combined AI route markup.
    // The outer Back and all hub Back controls must have distinct labels.
    const allBackLabels: string[] = [];

    // Outer back
    const outerMatch = aiRouteMarkup.match(/data-add-route-go="chooser">([^<]+)</);
    if (outerMatch) allBackLabels.push(outerMatch[1].trim());

    // Hub step back
    const hubMatch = addHubHtml.match(/data-step-go="back"[^>]*>([^<]+)</);
    if (hubMatch) allBackLabels.push(hubMatch[1].trim());

    // Review back (both partial and non-partial)
    const reviewNormal = planReviewHtml(fakePlan as any, true);
    const reviewMatch = reviewNormal.match(/data-action="plan-import-back">([^<]+)</);
    if (reviewMatch) allBackLabels.push(reviewMatch[1].trim());

    // Every label must be unique.
    const unique = new Set(allBackLabels);
    expect(unique.size, 'duplicate Back labels found: ' + allBackLabels.join(', ')).toBe(allBackLabels.length);
  });

  it('the outer Back to chooser is always visible (not hidden or conditional) in the AI route markup', () => {
    // The add-import-step__back paragraph must exist and must not carry hidden.
    const backP = aiRouteMarkup.match(/class="add-import-step__back"[^>]*/);
    expect(backP).not.toBeNull();
    expect(backP![0]).not.toContain('hidden');
  });

  it('a way back to the chooser exists at every hub state (the outer Back carries data-add-route-go="chooser")', () => {
    expect(aiRouteMarkup).toContain('data-add-route-go="chooser"');
  });
});

// ---------------------------------------------------------------------------
// Standalone hub is unchanged
// ---------------------------------------------------------------------------

describe('G1: Standalone hub Back labels are unchanged', () => {
  it('the standalone hub step Back is the original "‹ Back"', () => {
    const match = standaloneHubHtml.match(/data-step-go="back"[^>]*>([^<]+)</);
    expect(match).not.toBeNull();
    expect(match![1].trim()).toBe('\u2039 Back');
  });

  it('the standalone review Back is the original "Back"', () => {
    const reviewHtml = planReviewHtml(fakePlan as any, false);
    const match = reviewHtml.match(/data-action="plan-import-back">([^<]+)</);
    expect(match).not.toBeNull();
    expect(match![1].trim()).toBe('Back');
  });
});

// ---------------------------------------------------------------------------
// Negative control: the old labels would fail
// ---------------------------------------------------------------------------

describe('G1 negative control: bare "Back" labels are absent in add mode', () => {
  it('the add-mode hub Back button does not say just "‹ Back"', () => {
    const match = addHubHtml.match(/data-step-go="back"[^>]*>([^<]+)</);
    expect(match).not.toBeNull();
    expect(match![1].trim()).not.toBe('\u2039 Back');
  });

  it('the add-mode review Back button does not say just "Back"', () => {
    const reviewHtml = planReviewHtml(fakePlan as any, true);
    const match = reviewHtml.match(/data-action="plan-import-back">([^<]+)</);
    expect(match).not.toBeNull();
    expect(match![1].trim()).not.toBe('Back');
  });
});

// ---------------------------------------------------------------------------
// Class sweep gate: other routes' single Back is not affected
// ---------------------------------------------------------------------------

describe('Class sweep: other Add to trip routes keep their single unambiguous Back', () => {
  for (const route of ['paste', 'calendar', 'wallet']) {
    it(`the ${route} route has exactly one Back and it says "Back"`, () => {
      const routeStart = renderAddImportBody.indexOf('data-add-route="' + route + '"');
      const routeEnd = renderAddImportBody.indexOf('</section>', routeStart);
      const routeMarkup = renderAddImportBody.slice(routeStart, routeEnd);
      const backs = [...routeMarkup.matchAll(/data-add-route-go="chooser">([^<]+)</g)];
      expect(backs.length).toBe(1);
      expect(backs[0][1].trim()).toBe('Back');
    });
  }
});
