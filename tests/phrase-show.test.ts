import { beforeAll, describe, expect, it } from 'vitest';
import {
  COUNTRY_PHRASES,
  PHRASE_CATEGORIES,
  phrasesFor,
  type CountryPhrases,
} from '../src/data/phrases';
import { resolvePhraseShow, resolvePhraseShowReplies } from '../src/core/phrase-show';
import { mount } from '../src/ui/survival';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Show this mode (ideal form round 1, proposal 33). The core tests use
// fictional packs so the Yes and No resolution is exercised both ways;
// the bundled packs are real data and, as the bundled pack tests pin,
// every one of them carries exactly one bare Yes and one bare No
// entry, so on real data the reply strip is Yes, No, and the number
// phrases.

beforeAll(() => {
  installFakeDocument();
});

const PACK_WITH_YES_NO: CountryPhrases = {
  country: 'Testland',
  language: 'Testish',
  categories: {
    greetings: [{ en: 'Hello', local: 'AHLO', romanized: 'ah-lo' }],
    thanks: [{ en: 'Thank you', local: 'TAK' }],
    directions: [],
    numbers: [
      { en: '1', local: 'UNO' },
      { en: '2', local: 'DOS' },
      { en: '10', local: 'TENX' },
    ],
    food: [],
    help: [
      { en: 'Yes', local: 'YA' },
      { en: 'No', local: 'NA' },
    ],
  },
};

const PACK_WITHOUT_YES_NO: CountryPhrases = {
  country: 'Nowheria',
  language: 'Nowherian',
  categories: {
    greetings: [{ en: 'Hello', local: 'HELO' }],
    thanks: [
      // A polite "No, thank you" is not a bare No answer and must not
      // be resolved as one.
      { en: 'No, thank you', local: 'NA TAK' },
      { en: 'No problem', local: 'NA PROB' },
    ],
    directions: [],
    numbers: [{ en: '1', local: 'EN' }],
    food: [],
    help: [{ en: 'Help!', local: 'HULP' }],
  },
};

describe('resolvePhraseShow', () => {
  it('passes the selected phrase through untouched as local text and translation', () => {
    const pack = phrasesFor('Thailand')!;
    const hello = pack.categories.greetings[0];
    const data = resolvePhraseShow(pack, hello);
    expect(data.local).toBe(hello.local);
    expect(data.translation).toBe(hello.en);
    expect(data.romanized).toBe(hello.romanized);
    expect(data.country).toBe('Thailand');
    expect(data.language).toBe('Thai');
    expect(data.phrase).toBe(hello);
  });

  it('resolves Yes and No from the same pack when the pack has them', () => {
    const data = resolvePhraseShow(PACK_WITH_YES_NO, PACK_WITH_YES_NO.categories.greetings[0]);
    const yes = data.replies.find((r) => r.kind === 'yes');
    const no = data.replies.find((r) => r.kind === 'no');
    expect(yes?.phrase.local).toBe('YA');
    expect(yes?.category).toBe('help');
    expect(no?.phrase.local).toBe('NA');
    expect(no?.category).toBe('help');
  });

  it('omits Yes and No when the pack has no bare entries for them', () => {
    const data = resolvePhraseShow(
      PACK_WITHOUT_YES_NO,
      PACK_WITHOUT_YES_NO.categories.greetings[0],
    );
    expect(data.replies.some((r) => r.kind === 'yes')).toBe(false);
    expect(data.replies.some((r) => r.kind === 'no')).toBe(false);
  });

  it('resolves the number strip from the pack numbers category, in pack order', () => {
    const data = resolvePhraseShow(PACK_WITH_YES_NO, PACK_WITH_YES_NO.categories.greetings[0]);
    const numbers = data.replies.filter((r) => r.kind === 'number');
    expect(numbers.map((r) => r.phrase.en)).toEqual(['1', '2', '10']);
    expect(numbers.map((r) => r.phrase.local)).toEqual(['UNO', 'DOS', 'TENX']);
    expect(numbers.every((r) => r.category === 'numbers')).toBe(true);
  });

  it('a bare Yes living in the numbers category appears in the strip only once', () => {
    // Regression (cross review): the Yes and No scan covers the numbers
    // category too, and the numbers loop then added the same phrase a
    // second time as a number reply.
    const yesInNumbers = { en: 'Yes', local: 'YA NUM' };
    const pack: CountryPhrases = {
      country: 'Numland',
      language: 'Numish',
      categories: {
        greetings: [{ en: 'Hello', local: 'HELO' }],
        thanks: [],
        directions: [],
        numbers: [yesInNumbers, { en: '1', local: 'EN' }],
        food: [],
        help: [],
      },
    };
    const replies = resolvePhraseShowReplies(pack, pack.categories.greetings[0]);
    expect(replies.filter((r) => r.phrase === yesInNumbers)).toHaveLength(1);
    expect(replies.filter((r) => r.phrase === yesInNumbers)[0].kind).toBe('yes');
  });

  it('offers the second Yes when the shown phrase is the first of two distinct Yes entries', () => {
    // The shown phrase exclusion applies to the shown phrase only,
    // not to the whole kind: a pack carrying two distinct Yes entries
    // (different local strings) still offers the other one as a reply.
    const firstYes = { en: 'Yes', local: 'YA ONE' };
    const secondYes = { en: 'Yes', local: 'YA TWO' };
    const pack: CountryPhrases = {
      country: 'Twoland',
      language: 'Twoish',
      categories: {
        greetings: [{ en: 'Hello', local: 'HELO' }],
        thanks: [],
        directions: [],
        numbers: [],
        food: [],
        help: [firstYes, secondYes],
      },
    };
    const replies = resolvePhraseShowReplies(pack, firstYes);
    const yesReplies = replies.filter((r) => r.kind === 'yes');
    expect(yesReplies).toHaveLength(1);
    expect(yesReplies[0].phrase).toBe(secondYes);
    expect(yesReplies[0].phrase.local).toBe('YA TWO');
    expect(replies.some((r) => r.phrase === firstYes)).toBe(false);
  });

  it('never points the strip at the phrase already being shown', () => {
    const pack = phrasesFor('Thailand')!;
    const one = pack.categories.numbers[0];
    const replies = resolvePhraseShowReplies(pack, one);
    expect(replies.some((r) => r.phrase === one)).toBe(false);
    // The shown number is excluded; the pack's Yes and No are included.
    expect(replies).toHaveLength(pack.categories.numbers.length - 1 + 2);
  });

  it('every bundled pack carries exactly one bare Yes and exactly one bare No', () => {
    const bare = (en: string) => en.trim().toLowerCase().replace(/[.!?]+$/, '');
    for (const pack of COUNTRY_PHRASES) {
      const all = PHRASE_CATEGORIES.flatMap((category) => pack.categories[category] ?? []);
      expect(all.filter((p) => bare(p.en) === 'yes'), pack.country).toHaveLength(1);
      expect(all.filter((p) => bare(p.en) === 'no'), pack.country).toHaveLength(1);
    }
  });

  it('on the bundled packs the strip is Yes, No, then all number entries', () => {
    const bare = (en: string) => en.trim().toLowerCase().replace(/[.!?]+$/, '');
    for (const pack of COUNTRY_PHRASES) {
      const all = PHRASE_CATEGORIES.flatMap((category) => pack.categories[category] ?? []);
      const yesEntry = all.find((p) => bare(p.en) === 'yes');
      const noEntry = all.find((p) => bare(p.en) === 'no');
      expect(yesEntry, pack.country).toBeDefined();
      expect(noEntry, pack.country).toBeDefined();
      const replies = resolvePhraseShowReplies(pack);
      expect(replies, pack.country).toHaveLength(2 + pack.categories.numbers.length);
      expect(replies[0].kind, pack.country).toBe('yes');
      expect(replies[0].phrase.local, pack.country).toBe(yesEntry!.local);
      expect(replies[0].phrase, pack.country).toBe(yesEntry);
      expect(replies[1].kind, pack.country).toBe('no');
      expect(replies[1].phrase.local, pack.country).toBe(noEntry!.local);
      expect(replies[1].phrase, pack.country).toBe(noEntry);
      const numbers = replies.slice(2);
      expect(numbers.every((r) => r.kind === 'number'), pack.country).toBe(true);
      expect(numbers.map((r) => r.phrase), pack.country).toEqual(pack.categories.numbers);
    }
  });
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

describe('survival show view', () => {
  it('tapping a phrase opens the show view with the local phrase as the dominant text', () => {
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, { country: 'Thailand' });
    const showButtons = byClass(container, 'survival__show');
    expect(showButtons.length).toBeGreaterThan(0);
    showButtons[0].dispatch('click', {});
    const locals = byClass(container, 'phrase-show__local');
    expect(locals).toHaveLength(1);
    expect(locals[0].textContent).toBe('สวัสดีครับ/ค่ะ');
    const translations = byClass(container, 'phrase-show__translation');
    expect(translations).toHaveLength(1);
    expect(translations[0].textContent).toBe('Hello');
    // The pack list is replaced while the show view is open.
    expect(byClass(container, 'survival__list')).toHaveLength(0);
    handle.destroy();
  });

  it('the reply strip offers Yes, No and the pack numbers and tapping one swaps the shown phrase', () => {
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, { country: 'Thailand' });
    byClass(container, 'survival__show')[0].dispatch('click', {});
    const rows = byClass(container, 'phrase-show__reply');
    const pack = phrasesFor('Thailand')!;
    expect(rows).toHaveLength(pack.categories.numbers.length + 2);
    const yesRow = rows.find((r) => r.dataset.replyKind === 'yes');
    const noRow = rows.find((r) => r.dataset.replyKind === 'no');
    expect(yesRow).toBeDefined();
    expect(noRow).toBeDefined();
    expect(rows.filter((r) => r.dataset.replyKind === 'number')).toHaveLength(
      pack.categories.numbers.length,
    );
    const two = rows.find((r) => r.textContent.includes('สอง'));
    expect(two).toBeDefined();
    two!.dispatch('click', {});
    expect(byClass(container, 'phrase-show__local')[0].textContent).toBe('สอง');
    expect(byClass(container, 'phrase-show__translation')[0].textContent).toBe('2');
    // Tapping the Yes row swaps the shown phrase to the pack's Yes entry.
    const yesRowAfter = byClass(container, 'phrase-show__reply').find(
      (r) => r.dataset.replyKind === 'yes',
    );
    expect(yesRowAfter).toBeDefined();
    yesRowAfter!.dispatch('click', {});
    expect(byClass(container, 'phrase-show__local')[0].textContent).toBe('ใช่');
    expect(byClass(container, 'phrase-show__translation')[0].textContent).toBe('Yes');
    handle.destroy();
  });

  it('the back action returns to the pack list', () => {
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, { country: 'Thailand' });
    byClass(container, 'survival__show')[0].dispatch('click', {});
    expect(byClass(container, 'phrase-show')).toHaveLength(1);
    byClass(container, 'phrase-show__back')[0].dispatch('click', {});
    expect(byClass(container, 'phrase-show')).toHaveLength(0);
    expect(byClass(container, 'survival__list').length).toBeGreaterThan(0);
    expect(findAll(container, 'h3').length).toBeGreaterThan(0);
    handle.destroy();
  });
});
