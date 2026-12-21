import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Gate G-C1 (tuning toggles) and G-C2 (tuning time inputs): source pins
// on the tuning settings render output.

const tuningSource = readFileSync(new URL('../src/ui/tuning-settings.ts', import.meta.url), 'utf8');
const locationSource = readFileSync(new URL('../src/ui/location-settings.ts', import.meta.url), 'utf8');
const appSource = readFileSync(new URL('../src/ui/app.ts', import.meta.url), 'utf8');

describe('C1: every toggle on the three named surfaces uses the switch pattern (G-C1)', () => {
  it('the location toggle renders with class="switch"', () => {
    expect(locationSource).toContain('class="switch" id="location-share"');
    expect(locationSource).not.toMatch(/type="checkbox"\s+id="location-share"/);
  });

  it('the glance toggle renders with class="switch"', () => {
    expect(appSource).toContain('class="switch" id="glance-hide-titles"');
    expect(appSource).not.toMatch(/type="checkbox"\s+id="glance-hide-titles"(?!\s|[^"]*class="switch")/);
  });

  it('the tuning toggle function renders with class="switch"', () => {
    // The toggle() function in tuning-settings.ts must produce switch-class inputs
    expect(tuningSource).toContain('class="switch" id=');
    // No bare checkbox without switch class in the toggle function
    const toggleFn = tuningSource.slice(
      tuningSource.indexOf('function toggle('),
      tuningSource.indexOf('function timeInput(') > 0
        ? tuningSource.indexOf('function timeInput(')
        : tuningSource.indexOf('function suggestionsHtml('),
    );
    expect(toggleFn).toContain('class="switch"');
    expect(toggleFn).not.toMatch(/type="checkbox"(?!.*class="switch")/);
  });

  it('no bare checkbox input remains on the tuning toggles surface', () => {
    // Every checkbox in tuning-settings.ts must have class="switch"
    const checkboxMatches = tuningSource.match(/type="checkbox"/g) || [];
    const switchMatches = tuningSource.match(/class="switch"/g) || [];
    expect(switchMatches.length).toBe(checkboxMatches.length);
  });
});

describe('C2: tuning times render as time inputs (G-C2)', () => {
  it('the four time fields render as input[type=time]', () => {
    // timeInput() builds the element dynamically ('<input type="time" id="' + id),
    // so the pin is the renderer plus the four call sites.
    expect(tuningSource).toContain('<input type="time" id="');
    expect(tuningSource).toContain("timeInput('tune-wake'");
    expect(tuningSource).toContain("timeInput('tune-lunch'");
    expect(tuningSource).toContain("timeInput('tune-dinner'");
    expect(tuningSource).toContain("timeInput('tune-wind'");
  });

  it('no select remains for the four time fields', () => {
    // The old code called select() for these; now it calls timeInput()
    expect(tuningSource).not.toContain("select('tune-wake'");
    expect(tuningSource).not.toContain("select('tune-lunch'");
    expect(tuningSource).not.toContain("select('tune-dinner'");
    expect(tuningSource).not.toContain("select('tune-wind'");
  });

  it('timeToMinutes round trips from the time input value back to minutes', () => {
    // The wiring converts HH:MM back to minutes; verify the pattern exists
    expect(tuningSource).toContain('timeToMinutes(e.value)');
  });
});
