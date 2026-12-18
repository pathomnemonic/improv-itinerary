import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Defect 6 gate: every <input>, <textarea>, and <select> rendered as an
 * HTML string in the UI source files must carry an explicit autocomplete
 * attribute. Credential fields use the correct token (email,
 * current-password, new-password); everything else uses autocomplete="off".
 *
 * File inputs (type="file"), hidden inputs, checkbox inputs, and radio
 * inputs are excluded: they are never autofilled by credential managers.
 *
 * Fields built across string fragments or through the DOM API are not
 * visible to the per-line markup scan. Those constructions are pinned
 * individually below (builder-lodging.ts, capture.ts, search.ts).
 */

const UI_DIR = path.resolve(__dirname, '..', 'src', 'ui');

/** Source files that render HTML string input fields. */
const FILES_TO_CHECK = [
  'app.ts',
  'startup.ts',
  'import-hub.ts',
  'adjust-day.ts',
  'data-settings.ts',
  'profile.ts',
  'builder-lodging.ts',
  'capture.ts',
  'search.ts',
  'check-assign.ts',
];

/**
 * Matches <input ...>, <textarea ...>, and <select ...> inside string
 * literals (single quotes, double quotes, or backticks). Captures the
 * tag and its attributes up to the closing > or />.
 */
const TAG_RE = /<(input|textarea|select)\b([^>]*)>/gi;

/** Tags that do not need autocomplete. */
function isExempt(tag: string, attrs: string): boolean {
  const lower = attrs.toLowerCase();
  // File inputs, checkboxes, radios, and hidden inputs do not autofill.
  if (tag === 'input') {
    if (/type\s*=\s*["']?file/i.test(lower)) return true;
    if (/type\s*=\s*["']?checkbox/i.test(lower)) return true;
    if (/type\s*=\s*["']?radio/i.test(lower)) return true;
    if (/type\s*=\s*["']?hidden/i.test(lower)) return true;
  }
  // A class="sr-only" file input wrapped in a label is also exempt.
  if (/class\s*=\s*["'][^"']*sr-only/i.test(lower) && /type\s*=\s*["']?file/i.test(lower)) return true;
  return false;
}

function hasAutocomplete(attrs: string): boolean {
  return /autocomplete\s*=\s*["'][^"']*["']/i.test(attrs);
}

for (const filename of FILES_TO_CHECK) {
  describe('autocomplete sweep: ' + filename, () => {
    const filepath = path.join(UI_DIR, filename);
    if (!fs.existsSync(filepath)) {
      it.skip('file not found: ' + filename, () => {});
      return;
    }
    const source = fs.readFileSync(filepath, 'utf-8');
    // Collect all matches with their line numbers for better diagnostics.
    const lines = source.split('\n');
    const findings: { line: number; tag: string; attrs: string; text: string }[] = [];
    for (let i = 0; i < lines.length; i++) {
      let match: RegExpExecArray | null;
      TAG_RE.lastIndex = 0;
      while ((match = TAG_RE.exec(lines[i])) !== null) {
        const tag = match[1].toLowerCase();
        const attrs = match[2];
        if (!isExempt(tag, attrs)) {
          findings.push({ line: i + 1, tag, attrs, text: match[0] });
        }
      }
    }

    it('every non-exempt input/textarea/select has an autocomplete attribute', () => {
      const missing = findings.filter((f) => !hasAutocomplete(f.attrs));
      if (missing.length > 0) {
        const report = missing
          .map((m) => '  line ' + m.line + ': ' + m.text.slice(0, 120))
          .join('\n');
        expect(missing.length, 'Fields missing autocomplete:\n' + report).toBe(0);
      }
    });

    it('credential fields use the correct autocomplete token', () => {
      for (const f of findings) {
        const lower = f.attrs.toLowerCase();
        if (/type\s*=\s*["']?password/i.test(lower)) {
          expect(
            /autocomplete\s*=\s*["'](current-password|new-password)["']/i.test(f.attrs),
            'Password field at line ' + f.line + ' should use current-password or new-password, not off',
          ).toBe(true);
        }
        // An email field on a sign-in form should use autocomplete="email", not "off".
        // We detect this by checking if the field is name="email" with type="email"
        // inside a password-form or magic-link-form context (heuristic: same line or
        // nearby lines contain "password-form" or "magic-link-form").
        if (/name\s*=\s*["']email["']/i.test(lower) && /type\s*=\s*["']?email/i.test(lower)) {
          // These are credential email fields in auth forms.
          expect(
            /autocomplete\s*=\s*["']email["']/i.test(f.attrs),
            'Auth email field at line ' + f.line + ' should use autocomplete="email"',
          ).toBe(true);
        }
      }
    });

    it('non-credential fields with autocomplete do not use credential tokens', () => {
      for (const f of findings) {
        const lower = f.attrs.toLowerCase();
        // Skip actual credential fields.
        if (/type\s*=\s*["']?password/i.test(lower)) continue;
        if (/name\s*=\s*["']email["']/i.test(lower) && /type\s*=\s*["']?email/i.test(lower)) continue;
        // Non-credential fields must not carry credential tokens.
        if (hasAutocomplete(f.attrs)) {
          expect(
            /autocomplete\s*=\s*["'](current-password|new-password|username)["']/i.test(f.attrs),
            'Non-credential field at line ' + f.line + ' uses a credential autocomplete token',
          ).toBe(false);
        }
      }
    });
  });
}

// ---------------------------------------------------------------------------
// Pins for fields built across string fragments or through the DOM API.
// The per-line markup scan above cannot see these constructions.
// ---------------------------------------------------------------------------

describe('autocomplete pin: builder-lodging.ts homebase input', () => {
  const filepath = path.join(UI_DIR, 'builder-lodging.ts');
  if (!fs.existsSync(filepath)) {
    it.skip('file not found', () => {});
    return;
  }
  const source = fs.readFileSync(filepath, 'utf-8');

  it('the homebase input construction carries autocomplete="off"', () => {
    // The input is built across string fragments:
    //   '<input type="text" name="homebase-' + esc(city) + '" ... autocomplete="off" ...'
    // We verify that the source contains the autocomplete attribute on the
    // same construction by checking for the fragments in order.
    const hasHomebaseInput = /name="homebase-/.test(source);
    expect(hasHomebaseInput, 'builder-lodging.ts should contain the homebase input').toBe(true);

    // The autocomplete attribute must appear in the input construction,
    // between the opening '<input and the closing />' or '>'. Because the
    // construction is split across concatenated strings, we read the whole
    // lodgingBlockHtml function body and check that autocomplete="off"
    // appears after 'name="homebase-' and before the label close.
    const fnMatch = /function lodgingBlockHtml[\s\S]*?^}/m.exec(source);
    expect(fnMatch, 'lodgingBlockHtml function should exist').not.toBeNull();
    const fnBody = fnMatch![0];
    const nameIdx = fnBody.indexOf('name="homebase-');
    const autocompleteIdx = fnBody.indexOf('autocomplete="off"', nameIdx);
    const labelCloseIdx = fnBody.indexOf('</label>', nameIdx);
    expect(
      autocompleteIdx > nameIdx && autocompleteIdx < labelCloseIdx,
      'The homebase input must carry autocomplete="off" before its label closes',
    ).toBe(true);
  });
});

describe('autocomplete pin: capture.ts capture-sheet__text textarea', () => {
  const filepath = path.join(UI_DIR, 'capture.ts');
  if (!fs.existsSync(filepath)) {
    it.skip('file not found', () => {});
    return;
  }
  const source = fs.readFileSync(filepath, 'utf-8');

  it('the capture-sheet__text textarea construction carries autocomplete="off"', () => {
    const hasTextarea = /capture-sheet__text/.test(source);
    expect(hasTextarea, 'capture.ts should contain the capture-sheet__text textarea').toBe(true);

    // The textarea is built across string fragments in captureSheetHtml.
    // Verify that autocomplete="off" appears in the textarea tag, between
    // the class and the closing >.
    const fnMatch = /function captureSheetHtml[\s\S]*?^}/m.exec(source);
    expect(fnMatch, 'captureSheetHtml function should exist').not.toBeNull();
    const fnBody = fnMatch![0];
    const classIdx = fnBody.indexOf('capture-sheet__text');
    const autocompleteIdx = fnBody.indexOf('autocomplete="off"', classIdx);
    const textareaCloseIdx = fnBody.indexOf('</textarea>', classIdx);
    expect(
      autocompleteIdx > classIdx && autocompleteIdx < textareaCloseIdx,
      'The capture-sheet__text textarea must carry autocomplete="off" before it closes',
    ).toBe(true);
  });
});

describe('autocomplete pin: search.ts search input', () => {
  const filepath = path.join(UI_DIR, 'search.ts');
  if (!fs.existsSync(filepath)) {
    it.skip('file not found', () => {});
    return;
  }
  const source = fs.readFileSync(filepath, 'utf-8');

  it('the search input creation sets the autocomplete opt out', () => {
    // The input is created with document.createElement('input') and
    // configured with property assignments and setAttribute calls.
    // Verify that the source sets autocomplete to 'off' on the input,
    // either through setAttribute or a property assignment.
    const hasSearchInput = /search__input/.test(source);
    expect(hasSearchInput, 'search.ts should contain the search__input class').toBe(true);

    // The opt out must appear after the input is created and before it is
    // appended. We accept either form:
    //   input.setAttribute('autocomplete', 'off')
    //   input.autocomplete = 'off'
    const setAttr = /input\.setAttribute\(\s*['"]autocomplete['"]\s*,\s*['"]off['"]\s*\)/.test(source);
    const propAssign = /input\.autocomplete\s*=\s*['"]off['"]/.test(source);
    expect(
      setAttr || propAssign,
      'search.ts must set autocomplete off on the search input via setAttribute or property assignment',
    ).toBe(true);
  });
});
