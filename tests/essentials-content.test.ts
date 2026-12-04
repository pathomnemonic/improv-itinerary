import { beforeAll, describe, expect, it } from 'vitest';
import type { Trip } from '../src/core/types';
import { PLACE_CANDIDATES } from '../src/data/places';
import {
  ESSENTIALS_CONTENT,
  catalogCountries,
  cityNotesFor,
  contentForPlace,
  essentialsForCountry,
  essentialsForTrip,
} from '../src/data/essentials-content';
import { buildSampleLisbonPorto } from '../src/data/fixture-samples';
import { mount } from '../src/ui/essentials-safety';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Essentials content coverage: every country and city in the builder
// places catalog resolves real emergency and safety content, every
// number is a clean dial string, and the Essentials view renders the
// sample Lisbon trip's Portugal section with tap to call links.

beforeAll(() => {
  installFakeDocument();
});

// Stored numbers are dial strings: digits and an optional leading +,
// with spaces allowed as display grouping (Portugal's SNS 24 prints as
// "808 24 24 24"). The tel: href is built from the digits alone, so the
// invariant is that stripping spaces leaves a clean dial string.
const DIAL_RE = /^\+?\d+$/;
const GROUPED_DIAL_RE = /^\+?[\d ]+$/;

describe('essentials content coverage', () => {
  it('covers every country in the places catalog', () => {
    const countries = catalogCountries();
    expect(countries.length).toBeGreaterThanOrEqual(20);
    for (const country of countries) {
      expect(essentialsForCountry(country), country).not.toBeNull();
    }
  });

  it('resolves every catalog city to its country content', () => {
    const seen = new Set<string>();
    for (const candidate of PLACE_CANDIDATES) {
      const place = candidate.city;
      if (seen.has(place)) continue;
      seen.add(place);
      const content = contentForPlace(place);
      expect(content, place).not.toBeNull();
      // Hong Kong is the one catalog city whose services differ from
      // its catalog country; everywhere else city resolves to country.
      const expected = place === 'Hong Kong' ? 'Hong Kong' : candidate.country;
      expect(content?.country, place).toBe(expected);
    }
  });

  it('every emergency number is a clean dial string', () => {
    for (const content of Object.values(ESSENTIALS_CONTENT)) {
      expect(content.emergency.length, content.country).toBeGreaterThanOrEqual(1);
      for (const entry of content.emergency) {
        expect(entry.number, content.country + ' ' + entry.label).toMatch(GROUPED_DIAL_RE);
        expect(entry.number.replace(/ /g, ''), content.country + ' ' + entry.label).toMatch(DIAL_RE);
        expect(entry.label.length, content.country).toBeGreaterThan(0);
      }
    }
  });

  it('every country carries 3 to 5 safety notes and 2 to 3 health notes', () => {
    for (const content of Object.values(ESSENTIALS_CONTENT)) {
      expect(content.safetyNotes.length, content.country).toBeGreaterThanOrEqual(3);
      expect(content.safetyNotes.length, content.country).toBeLessThanOrEqual(5);
      expect(content.healthNotes.length, content.country).toBeGreaterThanOrEqual(2);
      expect(content.healthNotes.length, content.country).toBeLessThanOrEqual(3);
      for (const note of [...content.safetyNotes, ...content.healthNotes]) {
        expect(note.length, content.country).toBeGreaterThan(20);
      }
    }
  });

  it('Portugal is covered, with 112 as the emergency number', () => {
    const portugal = essentialsForCountry('Portugal');
    expect(portugal).not.toBeNull();
    expect(portugal?.emergency.map((e) => e.number)).toContain('112');
    expect(cityNotesFor('Lisbon').length).toBeGreaterThanOrEqual(1);
    expect(cityNotesFor('Porto').length).toBeGreaterThanOrEqual(1);
  });
});

describe('essentialsForTrip', () => {
  it('orders sections by first visit and dedupes countries', () => {
    const trip: Trip = {
      id: 'trip_x',
      title: 'Two countries',
      startDate: '2027-06-01',
      endDate: '2027-06-08',
      destinations: ['Kyoto', 'Lisbon', 'Porto', 'Kyoto'],
      createdBy: 'user_1',
      createdAtISO: '2027-05-01T00:00:00Z',
    };
    const sections = essentialsForTrip(trip);
    expect(sections.map((s) => s.content.country)).toEqual(['Japan', 'Portugal']);
    expect(sections[1].cities).toEqual(['Lisbon', 'Porto']);
  });

  it('the Lisbon sample trip yields one Portugal section', () => {
    const { trip } = buildSampleLisbonPorto();
    const sections = essentialsForTrip(trip);
    expect(sections).toHaveLength(1);
    expect(sections[0].content.country).toBe('Portugal');
    expect(sections[0].cities).toEqual(['Lisbon', 'Porto']);
  });
});

describe('essentials safety view', () => {
  it('renders the Portugal section for the Lisbon sample trip with a tel: link', () => {
    const { trip } = buildSampleLisbonPorto();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      sections: essentialsForTrip(trip),
    });
    expect(container.textContent).toContain('Emergency and safety');
    expect(container.textContent).toContain('Portugal');
    expect(container.textContent).toContain('All emergencies');
    expect(container.textContent).toContain('Tram 28');
    expect(container.textContent).toContain('In Lisbon');
    const links = findAll(container, 'a');
    const hrefs = links.map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('tel:112');
    for (const href of hrefs) {
      expect(href).toMatch(/^tel:\+?\d+$/);
    }
    handle.destroy();
  });

  it('shows the SNS 24 number grouped for reading, dials it ungrouped, and uses the fixed notes', () => {
    const { trip } = buildSampleLisbonPorto();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      sections: essentialsForTrip(trip),
    });
    // Display form: grouped the way Portugal prints it.
    expect(container.textContent).toContain('808 24 24 24');
    // Dial form: digits only, the grouping stripped from the href.
    const hrefs = findAll(container, 'a').map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('tel:808242424');
    expect(container.textContent).toContain('non-urgent health problems');
    expect(container.textContent).toContain('couvert');
    expect(container.textContent).toContain('you pay only for what you eat');
    handle.destroy();
  });

  it('renders the empty state when no destination is covered', () => {
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, { sections: [] });
    expect(container.textContent).toContain('No emergency or safety information');
    handle.destroy();
  });
});
