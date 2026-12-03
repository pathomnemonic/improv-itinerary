import { beforeAll, describe, expect, it } from 'vitest';
import { renderShowCard } from '../src/ui/show-card';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// The shared show card pattern (ideal form round 2, item 10g): one
// component behind both the phrase show and the Show to driver card.
// All data here is fictional. These tests pin the pattern itself:
// large primary, secondary and tertiary lines, high contrast root
// styling passed through untouched, the optional reply strip, and
// the back action in either position. What each real surface shows
// stays pinned by tests/phrase-show.test.ts and
// tests/now-screen.test.ts, which pass unmodified on the migration.

beforeAll(() => {
  installFakeDocument();
});

function byClass(root: FakeElement, className: string): FakeElement[] {
  const found: FakeElement[] = [];
  const walk = (el: FakeElement): void => {
    if (el.className.split(' ').includes(className)) found.push(el);
    for (const child of el.children) walk(child);
  };
  walk(root);
  return found;
}

function base(over: Partial<Parameters<typeof renderShowCard>[0]> = {}) {
  return {
    rootClass: 'show-card',
    backLabel: 'Back',
    backClass: 'show-card__back',
    onBack: () => {},
    primary: 'PRIMERO FICTICIO',
    primaryClass: 'show-card__primary',
    secondary: 'Fictional primary',
    secondaryClass: 'show-card__secondary',
    ...over,
  };
}

describe('renderShowCard', () => {
  it('renders the primary as the dominant text with the secondary line beneath it', () => {
    const card = renderShowCard(base()) as unknown as FakeElement;
    expect(card.className).toBe('show-card');
    const primary = byClass(card, 'show-card__primary');
    expect(primary).toHaveLength(1);
    expect(primary[0].textContent).toBe('PRIMERO FICTICIO');
    const secondary = byClass(card, 'show-card__secondary');
    expect(secondary).toHaveLength(1);
    expect(secondary[0].textContent).toBe('Fictional primary');
    // The primary comes before the secondary in the card.
    expect(card.children.indexOf(primary[0])).toBeLessThan(
      card.children.indexOf(secondary[0]),
    );
  });

  it('passes the caller high contrast root and primary styles through untouched', () => {
    const card = renderShowCard(
      base({
        rootStyle: { background: '#000000', color: '#ffffff', minHeight: '100vh' },
        primaryStyle: { fontSize: '3rem', fontWeight: '700' },
      }),
    ) as unknown as FakeElement;
    expect(card.style.background).toBe('#000000');
    expect(card.style.color).toBe('#ffffff');
    expect(card.style.minHeight).toBe('100vh');
    const primary = byClass(card, 'show-card__primary')[0];
    expect(primary.style.fontSize).toBe('3rem');
    expect(primary.style.fontWeight).toBe('700');
  });

  it('omits the secondary and tertiary lines when they are not supplied', () => {
    const card = renderShowCard(
      base({ secondary: undefined, secondaryClass: undefined }),
    ) as unknown as FakeElement;
    expect(byClass(card, 'show-card__secondary')).toHaveLength(0);
    expect(card.textContent).toBe('BackPRIMERO FICTICIO');
  });

  it('renders the tertiary line only when one is supplied', () => {
    const withTertiary = renderShowCard(
      base({ tertiary: 'transliterated fictional', tertiaryClass: 'show-card__tertiary' }),
    ) as unknown as FakeElement;
    expect(byClass(withTertiary, 'show-card__tertiary')[0].textContent).toBe(
      'transliterated fictional',
    );
    const without = renderShowCard(base()) as unknown as FakeElement;
    expect(byClass(without, 'show-card__tertiary')).toHaveLength(0);
  });

  it('sets the root role and label, and the primary direction when given', () => {
    const card = renderShowCard(
      base({ rootRole: 'dialog', ariaLabel: 'Fictional primary', primaryDir: 'auto' }),
    ) as unknown as FakeElement;
    expect(card.getAttribute('role')).toBe('dialog');
    expect(card.getAttribute('aria-label')).toBe('Fictional primary');
    expect(byClass(card, 'show-card__primary')[0].getAttribute('dir')).toBe('auto');
  });

  it('the back action fires onBack, before the primary by default and after it on request', () => {
    let backs = 0;
    const before = renderShowCard(base({ onBack: () => backs++ })) as unknown as FakeElement;
    const backButton = byClass(before, 'show-card__back')[0];
    expect(before.children.indexOf(backButton)).toBeLessThan(
      before.children.indexOf(byClass(before, 'show-card__primary')[0]),
    );
    backButton.dispatch('click', {});
    expect(backs).toBe(1);

    const after = renderShowCard(
      base({ backPosition: 'after-primary', onBack: () => backs++ }),
    ) as unknown as FakeElement;
    const afterBack = byClass(after, 'show-card__back')[0];
    expect(after.children.indexOf(afterBack)).toBeGreaterThan(
      after.children.indexOf(byClass(after, 'show-card__primary')[0]),
    );
    afterBack.dispatch('click', {});
    expect(backs).toBe(2);
  });

  it('renders extra lines in order after the tertiary, each with its own class, direction, and style', () => {
    // The extension the Show to driver card rides: four styled lines
    // (local name, name, address, phone) on one card, the fourth on
    // extraLines, and the way back after the whole text block.
    const card = renderShowCard(
      base({
        secondaryDir: 'auto',
        secondaryStyle: { fontSize: '2.5rem', fontWeight: '700' },
        tertiary: 'Calle Ficticia 4',
        tertiaryClass: 'show-card__tertiary',
        tertiaryDir: 'auto',
        tertiaryStyle: { fontSize: '3rem' },
        extraLines: [
          {
            text: '+000 000 000',
            className: 'show-card__extra',
            style: { fontSize: '2.5rem' },
          },
        ],
        backPosition: 'after-primary',
      }),
    ) as unknown as FakeElement;
    const secondary = byClass(card, 'show-card__secondary')[0];
    expect(secondary.getAttribute('dir')).toBe('auto');
    expect(secondary.style.fontSize).toBe('2.5rem');
    const tertiary = byClass(card, 'show-card__tertiary')[0];
    expect(tertiary.getAttribute('dir')).toBe('auto');
    expect(tertiary.style.fontSize).toBe('3rem');
    const extra = byClass(card, 'show-card__extra');
    expect(extra).toHaveLength(1);
    expect(extra[0].textContent).toBe('+000 000 000');
    expect(extra[0].style.fontSize).toBe('2.5rem');
    // Order: primary, secondary, tertiary, extra, then the back action.
    const back = byClass(card, 'show-card__back')[0];
    expect(card.children.indexOf(tertiary)).toBeLessThan(card.children.indexOf(extra[0]));
    expect(card.children.indexOf(extra[0])).toBeLessThan(card.children.indexOf(back));
  });

  it('renders no reply strip when there are no replies', () => {
    const card = renderShowCard(
      base({
        replyHeading: 'Point to your answer',
        replyHeadingClass: 'show-card__reply-heading',
        repliesClass: 'show-card__replies',
        replyClass: 'show-card__reply',
        replies: [],
      }),
    ) as unknown as FakeElement;
    expect(byClass(card, 'show-card__replies')).toHaveLength(0);
    expect(byClass(card, 'show-card__reply')).toHaveLength(0);
    expect(card.textContent).not.toContain('Point to your answer');
  });

  it('the reply strip renders its heading and one row per reply, and tapping a row selects it', () => {
    const selected: string[] = [];
    const card = renderShowCard(
      base({
        replyHeading: 'Point to your answer',
        replyHeadingClass: 'show-card__reply-heading',
        repliesClass: 'show-card__replies',
        replyClass: 'show-card__reply',
        replyPrimaryClass: 'show-card__reply-primary',
        replySecondaryClass: 'show-card__reply-secondary',
        replies: [
          {
            kind: 'yes',
            primary: 'SI FICTICIO',
            secondary: 'Yes',
            onSelect: () => selected.push('yes'),
          },
          {
            kind: 'number',
            primary: 'DOS FICTICIO',
            secondary: '2',
            primaryDir: 'rtl',
            onSelect: () => selected.push('2'),
          },
        ],
      }),
    ) as unknown as FakeElement;
    expect(byClass(card, 'show-card__reply-heading')[0].textContent).toBe(
      'Point to your answer',
    );
    const rows = byClass(card, 'show-card__reply');
    expect(rows).toHaveLength(2);
    expect(rows[0].dataset.replyKind).toBe('yes');
    expect(rows[1].dataset.replyKind).toBe('number');
    expect(byClass(rows[0], 'show-card__reply-primary')[0].textContent).toBe('SI FICTICIO');
    expect(byClass(rows[0], 'show-card__reply-secondary')[0].textContent).toBe('Yes');
    expect(byClass(rows[1], 'show-card__reply-primary')[0].getAttribute('dir')).toBe('rtl');
    rows[1].dispatch('click', {});
    rows[0].dispatch('click', {});
    expect(selected).toEqual(['2', 'yes']);
    // Rows are real buttons, the tap targets of the pattern.
    expect(findAll(card, 'BUTTON')).toHaveLength(3);
  });
});
