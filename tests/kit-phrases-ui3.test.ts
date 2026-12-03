// Kit and phrases leg, UI phase 3: the surfaces this leg owns take
// the design system (type tokens, role colors, tokenized button
// roles, the spacing grid, calm empty states, no dashed borders).
// These tests pin the renderer class hooks the appended CSS layer
// governs and the shape of that layer itself.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mount as mountPacking } from '../src/ui/packing';
import { mount as mountSurvival } from '../src/ui/survival';
import { mount as mountLearn } from '../src/ui/learn';
import { entryCardFor, mount as mountEntryCards } from '../src/ui/entry-cards';
import { PACKING_STRINGS } from '../src/ui/packing';
import { mount as mountEssentialsSafety } from '../src/ui/essentials-safety';
import { FakeElement, installFakeDocument } from './fake-dom';

const css = readFileSync(join(process.cwd(), 'src/style.css'), 'utf8');
const legStart = css.indexOf('UI phase 3, Kit and phrases leg');
const legCss = legStart >= 0 ? css.slice(legStart) : '';

function byClass(root: FakeElement, className: string): FakeElement[] {
  const found: FakeElement[] = [];
  const walk = (el: FakeElement): void => {
    if (el.className.split(' ').includes(className)) found.push(el);
    for (const child of el.children) walk(child);
  };
  walk(root);
  return found;
}

describe('kit and phrases CSS layer', () => {
  it('exists as one appended section after the phase 3 layer', () => {
    expect(legStart).toBeGreaterThan(css.indexOf('UI phase 3, pass 3'));
    expect(legCss).toContain('.hub-card--tasks');
    expect(legCss).toContain('.checks-row');
    expect(legCss).toContain('.phrase-show__reply');
  });

  it('uses only scale sizes: no half steps and no raw font sizes', () => {
    // Named exception (iteration 23, decided Dec 2, 2026): exactly
    // one declaration in the leg is exempt, the pivot card's
    // details mark in the pivot block:
    //   .pivot-card__details-mark { font-size: 1.25em }
    // The mark is the disclosure glyph that sits beside the
    // summary text; 1.25em sizes it relative to that text, so it
    // is a relative glyph mark size, not text, and it does not
    // take a --type-* token. (The change review chevron's
    // identical 1.25em already stands the same way, outside this
    // leg's tail.) The exemption covers this declaration only:
    // the mark's rule is pinned here, lifted out of the scan,
    // and every other font size in the leg must still be a
    // token. Any new raw size fails this test.
    const markRule = legCss.match(/^\.pivot-card__details-mark \{[^}]*\}/m);
    expect(markRule, '.pivot-card__details-mark rule').not.toBeNull();
    expect(markRule![0]).toContain('font-size: 1.25em;');
    const scanned = legCss.replace(markRule![0], '');
    const sizes = [...scanned.matchAll(/font-size:\s*([^;]+);/g)].map((m) => m[1].trim());
    expect(sizes.length).toBeGreaterThan(20);
    for (const size of sizes) expect(size).toMatch(/^var\(--type-/);
  });

  it('has no dashed borders and takes spacing from the grid', () => {
    expect(legCss).not.toMatch(/border[^;{}]*dashed/);
    expect(legCss).toContain('var(--card-pad)');
    expect(legCss).toContain('var(--space-4)');
    expect(legCss).toContain('var(--role-review)');
    expect(legCss).toContain('var(--btn-primary-bg)');
  });

  it('quiets its settle animations under reduced motion', () => {
    expect(legCss).toContain('prefers-reduced-motion');
  });
});

describe('canonical copy (ChatGPT audit, Nov 30, 2026)', () => {
  it('entry cards speak of entry requirements and tasks, never entry forms or to-dos', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    mountEntryCards(container as unknown as HTMLElement, { entries: [] });
    const empty = byClass(container, 'entry-cards__empty')[0];
    expect(empty.textContent).toBe('No entry requirements for this trip.');

    const data = entryCardFor({
      rule: {
        id: 'rule_1',
        country: 'Thailand',
        formName: 'Arrival card',
        windowDays: 3,
        appliesWhen: 'any',
        notes: '',
      } as never,
      arrivalDate: '2027-01-10',
      today: '2027-01-01',
      check: { done: false, deadline: '2027-01-07', title: 'File the arrival card' } as never,
    });
    expect(data.checkLine).toBe('Task due Thu, Jan 7');
    const done = entryCardFor({
      rule: {
        id: 'rule_1',
        country: 'Thailand',
        formName: 'Arrival card',
        windowDays: 3,
        appliesWhen: 'any',
        notes: '',
      } as never,
      arrivalDate: '2027-01-10',
      today: '2027-01-01',
      check: { done: true, deadline: '2027-01-07', title: 'File the arrival card' } as never,
    });
    expect(done.checkLine).toBe('Task done');
  });

  it('packing keeps itself separate from Tasks in the canonical word', () => {
    expect(PACKING_STRINGS.note).toContain('separate from Tasks');
    expect(PACKING_STRINGS.note).not.toContain('To-do');
  });
});

describe('kit and phrases button roles', () => {
  it('packing actions carry the primary, secondary, and tertiary roles', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    mountPacking(container as unknown as HTMLElement, {
      items: [
        {
          id: 'pk1',
          tripId: 'trip_1',
          label: 'Rain cover',
          done: false,
          sortOrder: 0,
          createdBy: 'user_1',
          createdAtISO: '2026-11-01T00:00:00.000Z',
          updatedAtISO: '2026-11-01T00:00:00.000Z',
        } as never,
      ],
      onAdd: () => {},
      onToggle: () => {},
      onRemove: () => {},
    });
    expect(byClass(container, 'packing__toggle')[0].className).toContain('btn-secondary');
    expect(byClass(container, 'packing__remove')[0].className).toContain('btn-tertiary');
    expect(byClass(container, 'packing__add-button')[0].className).toContain('btn-primary');
  });

  it('packing empty state takes the shared calm empty class', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    mountPacking(container as unknown as HTMLElement, { items: [] });
    expect(byClass(container, 'packing__empty')[0].className).toContain('kit-empty');
  });

  it('survival Show buttons carry the secondary role and its empty state is calm', () => {
    installFakeDocument();
    const withPack = new FakeElement('div');
    mountSurvival(withPack as unknown as HTMLElement, { country: 'Thailand' });
    const show = byClass(withPack, 'survival__show');
    expect(show.length).toBeGreaterThan(0);
    expect(show[0].className).toContain('btn-secondary');

    const noPack = new FakeElement('div');
    mountSurvival(noPack as unknown as HTMLElement, { country: 'Atlantis' });
    expect(byClass(noPack, 'survival__empty')[0].className).toContain('kit-empty');
  });

  it('entry cards and safety empties take the shared calm empty class', () => {
    installFakeDocument();
    const entries = new FakeElement('div');
    mountEntryCards(entries as unknown as HTMLElement, { entries: [] });
    expect(byClass(entries, 'entry-cards__empty')[0].className).toContain('kit-empty');

    const safety = new FakeElement('div');
    mountEssentialsSafety(safety as unknown as HTMLElement, { sections: [] });
    expect(byClass(safety, 'essentials-safety__empty')[0].className).toContain('kit-empty');
  });

  it('learn day headings carry their own class and the empty state is calm', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    mountLearn(container as unknown as HTMLElement, {
      trip: {
        id: 'trip_1',
        title: 'Test trip',
        startDate: '2027-01-01',
        endDate: '2027-01-03',
        destinations: ['Thailand'],
        createdBy: 'user_1',
        createdAtISO: '2026-11-01T00:00:00.000Z',
      } as never,
      days: [
        { id: 'day_1', tripId: 'trip_1', date: '2027-01-01', title: 'Bangkok', note: '' } as never,
      ],
      items: [],
    });
    const headings = byClass(container, 'learn__day-heading');
    // A day with no lessons may or may not render; the empty or the
    // heading must be present and governed either way.
    expect(headings.length + byClass(container, 'kit-empty').length).toBeGreaterThan(0);
  });
});
