// Gate tests for the Add to this trip screen de-stacking (Defect 5
// occurrence 3 and Defect 10 named case). These are source pins: they
// read src/ui/app.ts as text and verify the resting state of the
// rendered markup and the design language compliance of the file inputs.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const appSrc = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');

// Extract the renderAddImport method body from source.
const renderAddImportStart = appSrc.indexOf('private async renderAddImport(');
const renderAddImportBody = appSrc.slice(
  renderAddImportStart,
  appSrc.indexOf('\n  private ', renderAddImportStart + 1),
);

// ---------------------------------------------------------------------------
// G1: The import screen's resting state is the chooser
// ---------------------------------------------------------------------------

describe('G1: Add to trip resting state is the chooser', () => {
  it('the chooser carries entries for all four routes', () => {
    expect(renderAddImportBody).toContain('data-add-route-go="ai"');
    expect(renderAddImportBody).toContain('data-add-route-go="paste"');
    expect(renderAddImportBody).toContain('data-add-route-go="calendar"');
    expect(renderAddImportBody).toContain('data-add-route-go="wallet"');
  });

  it('the chooser section is not hidden in the resting markup', () => {
    // The chooser element: data-add-route="chooser" with no hidden attribute
    const chooserTag = renderAddImportBody.match(
      /data-add-route="chooser"[^>]*/,
    );
    expect(chooserTag).not.toBeNull();
    expect(chooserTag![0]).not.toContain('hidden');
  });

  it('the route steps are hidden in the resting markup', () => {
    // Each route section: data-add-route="<name>" hidden
    for (const route of ['ai', 'paste', 'calendar', 'wallet']) {
      const pattern = new RegExp(
        'data-add-route="' + route + '"[^>]*hidden',
      );
      expect(renderAddImportBody, 'route ' + route + ' should be hidden at rest').toMatch(pattern);
    }
  });

  it('the paste box, calendar picker, wallet pass picker and import hub mount do not all stand in the open in the resting markup (negative control)', () => {
    // In the resting markup, all four route sections are hidden.
    // This test verifies the structural fact: each route's controls
    // sit inside a section with hidden, not in the chooser.
    const chooserSection = renderAddImportBody.match(
      /data-add-route="chooser"[\s\S]*?<\/div>\s*'\s*\+/,
    );
    expect(chooserSection).not.toBeNull();
    const chooser = chooserSection![0];
    // None of the route controls appear in the chooser itself.
    expect(chooser).not.toContain('id="paste-box"');
    expect(chooser).not.toContain('id="ics-file"');
    expect(chooser).not.toContain('id="pkpass-input"');
    expect(chooser).not.toContain('class="import-hub');
  });
});

// ---------------------------------------------------------------------------
// G2: Each route is reachable and carries its existing hooks
// ---------------------------------------------------------------------------

describe('G2: Each route is reachable with its existing hooks', () => {
  it('the paste route carries the paste box and parse action', () => {
    const pasteSection = renderAddImportBody.slice(
      renderAddImportBody.indexOf('data-add-route="paste"'),
    );
    expect(pasteSection).toContain('id="paste-box"');
    expect(pasteSection).toContain('data-action="parse"');
  });

  it('the calendar route carries #ics-file', () => {
    const calSection = renderAddImportBody.slice(
      renderAddImportBody.indexOf('data-add-route="calendar"'),
    );
    // The route's hook is the icsOffersHtml mount: the #ics-file input is
    // rendered inside that method (its styled label is pinned in G3), the
    // same shape as the AI route's importHubHtml( mount above.
    expect(calSection).toContain('icsOffersHtml(');
  });

  it('the wallet pass route carries #pkpass-input', () => {
    const walletSection = renderAddImportBody.slice(
      renderAddImportBody.indexOf('data-add-route="wallet"'),
    );
    expect(walletSection).toContain('id="pkpass-input"');
  });

  it('the AI route carries the import hub mount', () => {
    const aiSection = renderAddImportBody.slice(
      renderAddImportBody.indexOf('data-add-route="ai"'),
    );
    expect(aiSection).toContain('importHubHtml(');
  });
});

// ---------------------------------------------------------------------------
// G3: File input gate extended to this screen
// ---------------------------------------------------------------------------

describe('G3: File inputs on the Add to trip screen are visually hidden and styled', () => {
  // Extract only the renderAddImport innerHTML assignment for markup scanning.
  const markupStart = renderAddImportBody.indexOf("this.root.innerHTML =");
  const markupEnd = renderAddImportBody.indexOf(";</", markupStart);
  const markup = renderAddImportBody.slice(markupStart, markupEnd > markupStart ? markupEnd : undefined);

  it('every type="file" input in renderAddImport carries the sr-only class', () => {
    const inputs = [...markup.matchAll(/type="file"[^>]*/g)].map((m) => m[0]);
    expect(inputs.length).toBeGreaterThan(0);
    for (const fragment of inputs) {
      expect(fragment, 'file input missing sr-only: ' + fragment).toMatch(
        /class="[^"]*sr-only[^"]*"/,
      );
    }
  });

  it('every type="file" input sits inside a styled label', () => {
    // Each file input in the markup should be wrapped in a label with
    // import-hub__file-label (the button-styled label pattern).
    const fileInputPositions = [...markup.matchAll(/type="file"/g)].map(
      (m) => m.index!,
    );
    for (const pos of fileInputPositions) {
      // Look backward for the nearest opening <label
      const before = markup.slice(Math.max(0, pos - 300), pos);
      expect(
        before,
        'file input not inside a styled label',
      ).toContain('import-hub__file-label');
    }
  });

  it('the calendar route #ics-file (rendered by icsOffersHtml) carries sr-only inside the styled label', () => {
    const icsStart = appSrc.indexOf('private icsOffersHtml(');
    const icsBody = appSrc.slice(icsStart, appSrc.indexOf('\n  private ', icsStart + 1));
    const input = icsBody.match(/type="file"[^>]*/);
    expect(input).not.toBeNull();
    expect(input![0]).toContain('id="ics-file"');
    expect(input![0]).toMatch(/class="[^"]*sr-only[^"]*"/);
    expect(icsBody).toContain('import-hub__file-label');
  });

  it('the wallet pass input label does not carry btn-tertiary', () => {
    const pkpassArea = markup.slice(markup.indexOf('id="pkpass-input"') - 200, markup.indexOf('id="pkpass-input"'));
    expect(pkpassArea).not.toContain('btn-tertiary');
  });
});

// ---------------------------------------------------------------------------
// G4: No tertiary text label as a file input control on this screen
// ---------------------------------------------------------------------------

describe('G4: No btn-tertiary wrapping or standing as a file input control', () => {
  it('renderAddImport markup contains no btn-tertiary label wrapping a file input', () => {
    const markupStart = renderAddImportBody.indexOf("this.root.innerHTML =");
    const markupEnd = renderAddImportBody.indexOf("this.bindCommon()", markupStart);
    const markup = renderAddImportBody.slice(markupStart, markupEnd > markupStart ? markupEnd : undefined);

    // Find every btn-tertiary occurrence and verify none wraps a file input.
    const btnTertiaryPositions = [...markup.matchAll(/btn-tertiary/g)].map(
      (m) => m.index!,
    );
    for (const pos of btnTertiaryPositions) {
      // Look forward 300 chars for a type="file" before the next closing tag
      const after = markup.slice(pos, pos + 300);
      const hasFileInput = /type="file"/.test(after.split('</')[0]);
      expect(
        hasFileInput,
        'btn-tertiary wraps a file input at: ' + after.slice(0, 80),
      ).toBe(false);
    }
  });

  it('the dead AI prompt block is removed from renderAddImport', () => {
    expect(renderAddImportBody).not.toContain('class="ai-prompt"');
    expect(renderAddImportBody).not.toContain('data-action="ai-prompt-copy"');
    expect(renderAddImportBody).not.toContain('data-action="ai-prompt-toggle"');
  });
});

// ---------------------------------------------------------------------------
// Wallet pass output visibility (Defect 11/12 class)
// ---------------------------------------------------------------------------

describe('Wallet pass output is visible on the wallet pass step', () => {
  it('the wallet pass step has its own output area #pkpass-out', () => {
    const walletStart = renderAddImportBody.indexOf('data-add-route="wallet"');
    const walletSection = renderAddImportBody.slice(walletStart, walletStart + 1000);
    expect(walletSection).toContain('id="pkpass-out"');
  });

  it('bindCommon targets #pkpass-out first for wallet pass output', () => {
    const bindCommon = appSrc.slice(appSrc.indexOf('private bindCommon()'));
    expect(bindCommon).toContain('#pkpass-out');
  });
});

// ---------------------------------------------------------------------------
// Inert Plan render wiring removal
// ---------------------------------------------------------------------------

describe('Plan render #ics-file wiring removed', () => {
  it('the Plan render no longer wires #ics-file', () => {
    // Exactly one #ics-file wiring remains in app.ts: the renderAddImport
    // copy (pinned by the next test). The Plan render's inert copy is gone.
    const wirings = appSrc.match(/querySelector\('#ics-file'\)/g) ?? [];
    expect(wirings).toHaveLength(1);
  });

  it('renderAddImport still wires #ics-file', () => {
    expect(renderAddImportBody).toContain("querySelector('#ics-file')");
  });
});

// ---------------------------------------------------------------------------
// Export buttons left untouched (fact (f))
// ---------------------------------------------------------------------------

describe('Export buttons not on this screen', () => {
  it('renderAddImport does not contain export-calendar or export-expenses', () => {
    expect(renderAddImportBody).not.toContain('data-action="export-calendar"');
    expect(renderAddImportBody).not.toContain('data-action="export-expenses"');
  });
});
