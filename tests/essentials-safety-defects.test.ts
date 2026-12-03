import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type {
  CountryEssentials,
  EssentialsSection,
} from '../src/data/essentials-content';
import { ESSENTIALS_CONTENT_SOURCE_NOTE } from '../src/data/essentials-content';
import { US_EMBASSIES, type EmbassyEntry } from '../src/data/embassies';
import {
  embassyPhonesCheckedLabel,
  mount as mountEssentialsSafety,
} from '../src/ui/essentials-safety';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Slice 14 part 1 fixes: a digitless stored number must not render
// as a tappable tel: link that dials nothing, an impossible day in
// a checked date falls back to the raw string instead of polishing
// into a credible date, and the embassy provenance line claims
// checks only for the entries that carry their own checked date.

beforeAll(() => {
  installFakeDocument();
});

function sectionWith(
  country: string,
  emergency: CountryEssentials['emergency'],
): EssentialsSection {
  return {
    content: {
      country,
      sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
      emergency,
      safetyNotes: ['A safety note.'],
      healthNotes: ['A health note.'],
      cityNotes: {},
    },
    cities: [],
  };
}

function mountSection(section: EssentialsSection): FakeElement {
  const container = new FakeElement('div');
  mountEssentialsSafety(container as unknown as HTMLElement, {
    sections: [section],
  });
  return container;
}

describe('digitless emergency numbers render as plain text', () => {
  it('a "+++" number gets no anchor, and its label and text still show', () => {
    const container = mountSection(
      sectionWith('Testland', [{ label: 'All emergencies', number: '+++' }]),
    );
    expect(findAll(container, 'a')).toHaveLength(0);
    expect(container.textContent).toContain('All emergencies');
    expect(container.textContent).toContain('+++');
  });

  it('a placeholder word gets no anchor', () => {
    const container = mountSection(
      sectionWith('Testland', [{ label: 'All emergencies', number: 'TBD' }]),
    );
    expect(findAll(container, 'a')).toHaveLength(0);
    expect(container.textContent).toContain('TBD');
  });

  it('a number with digits keeps its exact tel: link', () => {
    const container = mountSection(
      sectionWith('Testland', [
        { label: 'All emergencies', number: '112' },
        { label: 'Health advice', number: '808 24 24 24' },
      ]),
    );
    const links = findAll(container, 'a');
    expect(links).toHaveLength(2);
    expect(links[0].getAttribute('href')).toBe('tel:112');
    expect(links[1].getAttribute('href')).toBe('tel:808242424');
  });

  it('a digitless row keeps its note under the plain text', () => {
    const container = mountSection(
      sectionWith('Testland', [
        { label: 'Advice line', number: 'TBD', note: 'Not yet published.' },
      ]),
    );
    expect(findAll(container, 'a')).toHaveLength(0);
    expect(container.textContent).toContain('Not yet published.');
  });
});

// The view reads the bundled embassy table, so the embassy side
// cases are staged by adding fabricated entries for a fabricated
// country and removing them again after each test.
const staged: EmbassyEntry[] = [];

function stageEmbassy(entry: EmbassyEntry): void {
  (US_EMBASSIES as EmbassyEntry[]).push(entry);
  staged.push(entry);
}

afterEach(() => {
  const table = US_EMBASSIES as EmbassyEntry[];
  for (const entry of staged) {
    const index = table.indexOf(entry);
    if (index >= 0) table.splice(index, 1);
  }
  staged.length = 0;
});

describe('digitless embassy phones render as plain text', () => {
  it('an embassy phone of "---" gets no anchor, and the number still shows', () => {
    stageEmbassy({
      country: 'Testland',
      city: 'Test City',
      name: 'U.S. Embassy Test City',
      phone: '---',
    });
    const container = mountSection(sectionWith('Testland', [{ label: 'All emergencies', number: '112' }]));
    const links = findAll(container, 'a');
    // Only the emergency number is a link; the embassy row is not.
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe('tel:112');
    expect(container.textContent).toContain('U.S. Embassy Test City');
    expect(container.textContent).toContain('---');
  });

  it('an embassy phone with digits keeps its exact tel: link', () => {
    stageEmbassy({
      country: 'Testland',
      city: 'Test City',
      name: 'U.S. Embassy Test City',
      phone: '+351 217 273 300',
    });
    const container = mountSection(sectionWith('Testland', [{ label: 'All emergencies', number: '112' }]));
    const hrefs = findAll(container, 'a').map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('tel:+351217273300');
  });
});

describe('embassy provenance wording', () => {
  it('claims the single date when every listed phone was checked on it', () => {
    expect(
      embassyPhonesCheckedLabel([
        { phone: '+100', phoneCheckedOn: '2026-11-29' },
        { phone: '+200', phoneCheckedOn: '2026-11-29' },
      ]),
    ).toBe(
      "Phones checked Nov 29, 2026 against the missions' main switchboards.",
    );
  });

  it('names every date when checks are spread over several', () => {
    expect(
      embassyPhonesCheckedLabel([
        { phone: '+100', phoneCheckedOn: '2026-11-29' },
        { phone: '+200', phoneCheckedOn: '2026-12-05' },
      ]),
    ).toBe(
      "Phones checked Nov 29, 2026 and Dec 5, 2026 against the missions' main switchboards.",
    );
  });

  it('says plainly when some listed phones were never checked', () => {
    const label = embassyPhonesCheckedLabel([
      { phone: '+100', phoneCheckedOn: '2026-11-29' },
      { phone: '+200' },
    ]);
    expect(label).toBe(
      'Some of these phones were checked Nov 29, 2026 against the missions\' ' +
        'main switchboards; the others have not been checked.',
    );
  });

  it('makes no claim for an entry with a checked date but no phone', () => {
    expect(embassyPhonesCheckedLabel([{ phoneCheckedOn: '2026-11-29' }])).toBeNull();
  });

  it('makes no claim when no listed phone was checked', () => {
    expect(embassyPhonesCheckedLabel([{ phone: '+100' }, {}])).toBeNull();
    expect(embassyPhonesCheckedLabel([])).toBeNull();
  });

  it('a mission with no phone does not dilute the claim about the phones', () => {
    expect(
      embassyPhonesCheckedLabel([
        { phone: '+100', phoneCheckedOn: '2026-11-29' },
        {},
      ]),
    ).toBe(
      "Phones checked Nov 29, 2026 against the missions' main switchboards.",
    );
  });

  it('an impossible day falls back to the raw ISO string', () => {
    const label = embassyPhonesCheckedLabel([
      { phone: '+100', phoneCheckedOn: '2026-06-00' },
    ]);
    expect(label).toContain('2026-06-00');
    expect(label).not.toContain('Jun 0');
    const day99 = embassyPhonesCheckedLabel([
      { phone: '+100', phoneCheckedOn: '2026-06-99' },
    ]);
    expect(day99).toContain('2026-06-99');
    expect(day99).not.toContain('Jun 99');
  });

  it('the mounted view scopes the line the same way', () => {
    stageEmbassy({
      country: 'Testland',
      city: 'Test City',
      name: 'U.S. Embassy Test City',
      phone: '+100000000',
      phoneCheckedOn: '2026-11-29',
    });
    stageEmbassy({
      country: 'Testland',
      city: 'Other City',
      name: 'U.S. Consulate Other City',
      phone: '+200000000',
    });
    const container = mountSection(sectionWith('Testland', [{ label: 'All emergencies', number: '112' }]));
    expect(container.textContent).toContain('Some of these phones were checked Nov 29, 2026');
    expect(container.textContent).toContain('the others have not been checked');
    expect(container.textContent).not.toContain('Phones checked Nov 29, 2026 against');
  });
});
