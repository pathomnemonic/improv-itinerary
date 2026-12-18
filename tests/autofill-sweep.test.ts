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
 * individually below (builder-lodging.ts, capture.ts, search.ts,
 * collab-panel.ts comments textarea, budget-forecast.ts, discover.ts,
 * evening-recap.ts, expansion.ts, highlights.ts day select and time input,
 * packing.ts, passport-card.ts, trail-exchange-view.ts stop note input
 * and load textarea, what-if-card.ts, app.ts delay minutes input, and
 * scrubber.ts range exemption).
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
  'collab-panel.ts',
  'family-builder.ts',
  'location-share.ts',
  'product-settings.ts',
  'tuning-settings.ts',
  'budget-forecast.ts',
  'discover.ts',
  'evening-recap.ts',
  'expansion.ts',
  'highlights.ts',
  'packing.ts',
  'passport-card.ts',
  'trail-exchange-view.ts',
  'what-if-card.ts',
  'scrubber.ts',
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

// ---------------------------------------------------------------------------
// Pins for the fragment-built and DOM-built constructions in this bundle.
// ---------------------------------------------------------------------------

describe('autocomplete pin: collab-panel.ts comments textarea (fragment-built)', () => {
  const filepath = path.join(UI_DIR, 'collab-panel.ts');
  if (!fs.existsSync(filepath)) {
    it.skip('file not found', () => {});
    return;
  }
  const source = fs.readFileSync(filepath, 'utf-8');

  it('the collab-comments__input textarea carries autocomplete="off" inside its fragment-built tag', () => {
    // The textarea tag is built across string fragments. The class
    // identifies the construction; autocomplete="off" must appear
    // inside the textarea construction before the closing </textarea>.
    const classIdx = source.indexOf('collab-comments__input');
    expect(classIdx, 'collab-panel.ts should contain the collab-comments__input textarea').toBeGreaterThan(-1);
    const autocompleteIdx = source.indexOf('autocomplete="off"', classIdx);
    const textareaCloseIdx = source.indexOf('</textarea>', classIdx);
    expect(
      autocompleteIdx > classIdx && autocompleteIdx < textareaCloseIdx,
      'The collab-comments__input textarea must carry autocomplete="off" before it closes',
    ).toBe(true);
  });
});

describe('autocomplete pin: budget-forecast.ts trip budget input (DOM-built)', () => {
  const filepath = path.join(UI_DIR, 'budget-forecast.ts');
  if (!fs.existsSync(filepath)) {
    it.skip('file not found', () => {});
    return;
  }
  const source = fs.readFileSync(filepath, 'utf-8');

  it('the budget amount input sets the autocomplete opt out', () => {
    const hasInput = /budget-forecast__field/.test(source);
    expect(hasInput, 'budget-forecast.ts should contain the budget field').toBe(true);
    const setAttr = /input\.setAttribute\(\s*['"]autocomplete['"]\s*,\s*['"]off['"]\s*\)/.test(source);
    const propAssign = /input\.autocomplete\s*=\s*['"]off['"]/.test(source);
    expect(
      setAttr || propAssign,
      'budget-forecast.ts must set autocomplete off on the budget input',
    ).toBe(true);
  });
});

describe('autocomplete pin: discover.ts target day select (DOM-built)', () => {
  const filepath = path.join(UI_DIR, 'discover.ts');
  if (!fs.existsSync(filepath)) {
    it.skip('file not found', () => {});
    return;
  }
  const source = fs.readFileSync(filepath, 'utf-8');

  it('the discover day select sets the autocomplete opt out', () => {
    const hasSelect = /discover__day-select/.test(source);
    expect(hasSelect, 'discover.ts should contain the discover__day-select class').toBe(true);
    // Extract the segment around the select construction
    const classIdx = source.indexOf("discover__day-select");
    const segment = source.slice(Math.max(0, classIdx - 200), classIdx + 500);
    const setAttr = /select\.setAttribute\(\s*['"]autocomplete['"]\s*,\s*['"]off['"]\s*\)/.test(segment);
    const propAssign = /select\.autocomplete\s*=\s*['"]off['"]/.test(segment);
    expect(
      setAttr || propAssign,
      'discover.ts must set autocomplete off on the day select',
    ).toBe(true);
  });
});

describe('autocomplete pin: evening-recap.ts journal textarea (DOM-built)', () => {
  const filepath = path.join(UI_DIR, 'evening-recap.ts');
  if (!fs.existsSync(filepath)) {
    it.skip('file not found', () => {});
    return;
  }
  const source = fs.readFileSync(filepath, 'utf-8');

  it('the journal textarea sets the autocomplete opt out', () => {
    const hasInput = /evening-recap__journal-input/.test(source);
    expect(hasInput, 'evening-recap.ts should contain the journal textarea class').toBe(true);
    const classIdx = source.indexOf("evening-recap__journal-input");
    const segment = source.slice(Math.max(0, classIdx - 200), classIdx + 500);
    const setAttr = /input\.setAttribute\(\s*['"]autocomplete['"]\s*,\s*['"]off['"]\s*\)/.test(segment);
    const propAssign = /input\.autocomplete\s*=\s*['"]off['"]/.test(segment);
    expect(
      setAttr || propAssign,
      'evening-recap.ts must set autocomplete off on the journal textarea',
    ).toBe(true);
  });
});

describe('autocomplete pin: expansion.ts comments textarea (DOM-built)', () => {
  const filepath = path.join(UI_DIR, 'expansion.ts');
  if (!fs.existsSync(filepath)) {
    it.skip('file not found', () => {});
    return;
  }
  const source = fs.readFileSync(filepath, 'utf-8');

  it('the expansion comments textarea sets the autocomplete opt out', () => {
    const hasInput = /expansion__comments-input/.test(source);
    expect(hasInput, 'expansion.ts should contain the expansion__comments-input class').toBe(true);
    const classIdx = source.indexOf("expansion__comments-input");
    const segment = source.slice(Math.max(0, classIdx - 200), classIdx + 500);
    const setAttr = /input\.setAttribute\(\s*['"]autocomplete['"]\s*,\s*['"]off['"]\s*\)/.test(segment);
    const propAssign = /input\.autocomplete\s*=\s*['"]off['"]/.test(segment);
    expect(
      setAttr || propAssign,
      'expansion.ts must set autocomplete off on the comments textarea',
    ).toBe(true);
  });
});

describe('autocomplete pin: highlights.ts schedule day select (DOM-built)', () => {
  const filepath = path.join(UI_DIR, 'highlights.ts');
  if (!fs.existsSync(filepath)) {
    it.skip('file not found', () => {});
    return;
  }
  const source = fs.readFileSync(filepath, 'utf-8');

  it('the highlights schedule day select sets the autocomplete opt out', () => {
    // daySel is the variable for the schedule day select
    const setAttr = /daySel\.setAttribute\(\s*['"]autocomplete['"]\s*,\s*['"]off['"]\s*\)/.test(source);
    const propAssign = /daySel\.autocomplete\s*=\s*['"]off['"]/.test(source);
    expect(
      setAttr || propAssign,
      'highlights.ts must set autocomplete off on the schedule day select',
    ).toBe(true);
  });
});

describe('autocomplete pin: highlights.ts schedule time input (DOM-built)', () => {
  const filepath = path.join(UI_DIR, 'highlights.ts');
  if (!fs.existsSync(filepath)) {
    it.skip('file not found', () => {});
    return;
  }
  const source = fs.readFileSync(filepath, 'utf-8');

  it('the highlights schedule time input sets the autocomplete opt out', () => {
    const setAttr = /time\.setAttribute\(\s*['"]autocomplete['"]\s*,\s*['"]off['"]\s*\)/.test(source);
    const propAssign = /time\.autocomplete\s*=\s*['"]off['"]/.test(source);
    expect(
      setAttr || propAssign,
      'highlights.ts must set autocomplete off on the schedule time input',
    ).toBe(true);
  });
});

describe('autocomplete pin: packing.ts add item input (DOM-built)', () => {
  const filepath = path.join(UI_DIR, 'packing.ts');
  if (!fs.existsSync(filepath)) {
    it.skip('file not found', () => {});
    return;
  }
  const source = fs.readFileSync(filepath, 'utf-8');

  it('the packing add input sets the autocomplete opt out', () => {
    const hasInput = /packing__input/.test(source);
    expect(hasInput, 'packing.ts should contain the packing__input class').toBe(true);
    const setAttr = /input\.setAttribute\(\s*['"]autocomplete['"]\s*,\s*['"]off['"]\s*\)/.test(source);
    const propAssign = /input\.autocomplete\s*=\s*['"]off['"]/.test(source);
    expect(
      setAttr || propAssign,
      'packing.ts must set autocomplete off on the add item input',
    ).toBe(true);
  });
});

describe('autocomplete pin: passport-card.ts expiry date input (DOM-built)', () => {
  const filepath = path.join(UI_DIR, 'passport-card.ts');
  if (!fs.existsSync(filepath)) {
    it.skip('file not found', () => {});
    return;
  }
  const source = fs.readFileSync(filepath, 'utf-8');

  it('the passport expiry input sets the autocomplete opt out', () => {
    const hasInput = /passport-card__field/.test(source);
    expect(hasInput, 'passport-card.ts should contain the passport-card__field class').toBe(true);
    const setAttr = /input\.setAttribute\(\s*['"]autocomplete['"]\s*,\s*['"]off['"]\s*\)/.test(source);
    const propAssign = /input\.autocomplete\s*=\s*['"]off['"]/.test(source);
    expect(
      setAttr || propAssign,
      'passport-card.ts must set autocomplete off on the expiry date input',
    ).toBe(true);
  });
});

describe('autocomplete pin: trail-exchange-view.ts stop note input (DOM-built)', () => {
  const filepath = path.join(UI_DIR, 'trail-exchange-view.ts');
  if (!fs.existsSync(filepath)) {
    it.skip('file not found', () => {});
    return;
  }
  const source = fs.readFileSync(filepath, 'utf-8');

  it('the trail exchange stop note input sets the autocomplete opt out', () => {
    // The stop note input is identified by MAX_NOTE and notePlaceholder
    const shareIdx = source.indexOf('shareSection');
    const segment = source.slice(shareIdx, shareIdx + 2000);
    const setAttr = /input\.setAttribute\(\s*['"]autocomplete['"]\s*,\s*['"]off['"]\s*\)/.test(segment);
    const propAssign = /input\.autocomplete\s*=\s*['"]off['"]/.test(segment);
    expect(
      setAttr || propAssign,
      'trail-exchange-view.ts must set autocomplete off on the stop note input',
    ).toBe(true);
  });
});

describe('autocomplete pin: trail-exchange-view.ts load trail textarea (DOM-built)', () => {
  const filepath = path.join(UI_DIR, 'trail-exchange-view.ts');
  if (!fs.existsSync(filepath)) {
    it.skip('file not found', () => {});
    return;
  }
  const source = fs.readFileSync(filepath, 'utf-8');

  it('the trail exchange load textarea sets the autocomplete opt out', () => {
    const loadIdx = source.indexOf('loadSection');
    const segment = source.slice(loadIdx, loadIdx + 2000);
    const setAttr = /area\.setAttribute\(\s*['"]autocomplete['"]\s*,\s*['"]off['"]\s*\)/.test(segment);
    const propAssign = /area\.autocomplete\s*=\s*['"]off['"]/.test(segment);
    expect(
      setAttr || propAssign,
      'trail-exchange-view.ts must set autocomplete off on the load trail textarea',
    ).toBe(true);
  });
});

describe('autocomplete pin: what-if-card.ts which-stop select (DOM-built)', () => {
  const filepath = path.join(UI_DIR, 'what-if-card.ts');
  if (!fs.existsSync(filepath)) {
    it.skip('file not found', () => {});
    return;
  }
  const source = fs.readFileSync(filepath, 'utf-8');

  it('the what-if pick select sets the autocomplete opt out', () => {
    const hasSelect = /what-if__pick/.test(source);
    expect(hasSelect, 'what-if-card.ts should contain the what-if__pick class').toBe(true);
    const setAttr = /pick\.setAttribute\(\s*['"]autocomplete['"]\s*,\s*['"]off['"]\s*\)/.test(source);
    const propAssign = /pick\.autocomplete\s*=\s*['"]off['"]/.test(source);
    expect(
      setAttr || propAssign,
      'what-if-card.ts must set autocomplete off on the what-if pick select',
    ).toBe(true);
  });
});

describe('autocomplete pin: app.ts delay minutes input (DOM-built)', () => {
  const filepath = path.join(UI_DIR, 'app.ts');
  if (!fs.existsSync(filepath)) {
    it.skip('file not found', () => {});
    return;
  }
  const source = fs.readFileSync(filepath, 'utf-8');

  it('the disruption delay minutes input sets the autocomplete opt out', () => {
    const hasInput = /disruption__delay-min/.test(source);
    expect(hasInput, 'app.ts should contain the disruption__delay-min class').toBe(true);
    const classIdx = source.indexOf('disruption__delay-min');
    const segment = source.slice(Math.max(0, classIdx - 400), classIdx + 400);
    const setAttr = /delayMin\.setAttribute\(\s*['"]autocomplete['"]\s*,\s*['"]off['"]\s*\)/.test(segment);
    const propAssign = /delayMin\.autocomplete\s*=\s*['"]off['"]/.test(segment);
    expect(
      setAttr || propAssign,
      'app.ts must set autocomplete off on the delay minutes input',
    ).toBe(true);
  });
});

describe('autocomplete exemption pin: scrubber.ts range input', () => {
  const filepath = path.join(UI_DIR, 'scrubber.ts');
  if (!fs.existsSync(filepath)) {
    it.skip('file not found', () => {});
    return;
  }
  const source = fs.readFileSync(filepath, 'utf-8');

  it('the scrubber field is a range input with class scrub__input (exempt from autocomplete)', () => {
    // The exemption: a range slider is not an autofill target.
    // This pin asserts the construction is the range input it claims to be.
    // If the type is changed away from 'range', this pin must fail.
    const hasCreateElement = /document\.createElement\(\s*['"]input['"]\s*\)/.test(source);
    expect(hasCreateElement, 'scrubber.ts should create an input element').toBe(true);
    const hasTypeRange = /input\.type\s*=\s*['"]range['"]/.test(source);
    expect(hasTypeRange, 'scrubber.ts input must be type range (exempt: range sliders are not autofill targets)').toBe(true);
    const hasClass = /input\.className\s*=\s*['"]scrub__input['"]/.test(source);
    expect(hasClass, 'scrubber.ts input must have class scrub__input').toBe(true);
  });
});
