import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BUILDER_STEPS,
  builderContinueHtml,
  builderStepHeadingHtml,
} from '../src/ui/builder-steps';
import { lodgingBlockHtml } from '../src/ui/builder-lodging';
import { SEARCH_STRINGS } from '../src/ui/search';
import { benchOverflowLine } from '../src/core/builder';
import { strings } from '../src/i18n/en';

// Import and add leg (UI phase 3): the Builder steps, the lodging
// blocks, and the Search overlay speak plain words and carry the
// system classes the phase 3 import layer in style.css governs.

describe('search plain words', () => {
  it('names kinds the way user surfaces name them', () => {
    expect(SEARCH_STRINGS.kinds.anchor).toBe('Fixed');
    expect(SEARCH_STRINGS.kinds.bench).toBe('Ideas');
    expect(SEARCH_STRINGS.kinds.booking).toBe('Booking');
    expect(SEARCH_STRINGS.kinds.check).toBe('Tasks');
  });
});

describe('copy audit vocabulary', () => {
  it('search speaks of tasks, not checks', () => {
    expect(SEARCH_STRINGS.placeholder).toContain('tasks');
    expect(SEARCH_STRINGS.placeholder).not.toContain('checks');
    expect(SEARCH_STRINGS.placeholder).toBe('Search plans and tasks');
  });

  it('the builder overflow line waits in Ideas, not on the bench', () => {
    expect(benchOverflowLine({ count: 2, names: ['Alpha', 'Beta'] })).toBe(
      '2 ideas did not fit the days and are waiting in Ideas: Alpha, Beta.',
    );
    expect(benchOverflowLine({ count: 1, names: ['Alpha'] })).toBe(
      '1 idea did not fit the days and is waiting in Ideas: Alpha.',
    );
  });

  it('paste review copy never says parsed', () => {
    for (const value of [
      strings.parseButton,
      strings.addParsedButton,
      strings.nothingParsed,
      strings.shareTargetNote,
      strings.shareTargetEmpty,
      strings.cloudParseNote,
    ]) {
      expect(value.toLowerCase()).not.toContain('pars');
    }
    expect(strings.addParsedButton).toBe('Add these bookings to this trip');
    expect(strings.shareTargetNote).toContain('your booking confirmation');
  });
});

describe('builder system classes', () => {
  it('headings carry the step title class and no muted shortcut', () => {
    const html = builderStepHeadingHtml(BUILDER_STEPS[0]);
    expect(html).toContain('class="builder-step-label"');
    expect(html).toContain('<h2>Where and when</h2>');
    expect(html).not.toContain('muted');
  });

  it('continuations take the secondary button role', () => {
    expect(builderContinueHtml(BUILDER_STEPS[0])).toContain(
      'class="builder-continue btn-secondary"',
    );
  });

  it('lodging blocks mark the area line and the browse link', () => {
    const html = lodgingBlockHtml('Lisbon', 'Portugal');
    expect(html).toContain('class="builder-lodging__area"');
    expect(html).toContain('class="builder-lodging__browse"');
    expect(html).toContain('Best area to stay: Baixa and Chiado');
  });
});

describe('import layer stylesheet', () => {
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  // Bounded at the next leg's banner: later fleet legs stack their own
  // layers after this one in the merged stylesheet (merge step, Nov 30).
  const layer = css.slice(
    css.indexOf('UI phase 3, import and add leg'),
    css.indexOf('UI phase 3, share and export leg'),
  );

  it('exists as its own layer', () => {
    expect(layer.length).toBeGreaterThan(0);
    expect(css.trimEnd().endsWith('}')).toBe(true);
  });

  it('uses scale tokens and the review role, with no half steps or dashed borders', () => {
    expect(layer).toContain('--type-label');
    expect(layer).toContain('--role-review');
    expect(layer).toContain('--btn-primary-bg');
    expect(layer).not.toMatch(/\d+\.5px/);
    expect(layer).not.toMatch(/border[^;{]*dashed/);
  });

  it('hides the builder error state while it is empty', () => {
    expect(layer).toContain('#builder-error:empty');
  });
});
