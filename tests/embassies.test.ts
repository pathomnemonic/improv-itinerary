import { beforeAll, describe, expect, it } from 'vitest';
import { PLACE_CANDIDATES } from '../src/data/places';
import { US_EMBASSIES, embassiesForCountry } from '../src/data/embassies';
import {
  contentForPlace,
  essentialsForTrip,
} from '../src/data/essentials-content';
import { buildSampleLisbonPorto } from '../src/data/fixture-samples';
import { mount } from '../src/ui/essentials-safety';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Embassy coverage: every catalog city resolves to a US mission entry
// through its essentials country, except cities in the United States
// itself (the traveler's home country has no US embassy in it). Every
// entry names a mission and the city it serves; a phone, when present,
// is a clean international dial string. No street addresses anywhere.

beforeAll(() => {
  installFakeDocument();
});

const PHONE_RE = /^\+\d{7,15}$/;

describe('embassy data', () => {
  it('covers every catalog city outside the home country', () => {
    const seen = new Set<string>();
    for (const candidate of PLACE_CANDIDATES) {
      if (seen.has(candidate.city)) continue;
      seen.add(candidate.city);
      const content = contentForPlace(candidate.city);
      expect(content, candidate.city).not.toBeNull();
      const entries = embassiesForCountry(content!.country);
      if (candidate.country === 'United States') {
        // Home country: no US embassy exists in it, by design.
        expect(entries, candidate.city).toEqual([]);
        continue;
      }
      const serving = entries.filter((e) => e.city === candidate.city);
      expect(serving.length, candidate.city + ' (' + candidate.country + ')').toBeGreaterThanOrEqual(1);
    }
  });

  it('covers every catalog country except the United States', () => {
    const countries = [...new Set(PLACE_CANDIDATES.map((c) => c.country))];
    for (const country of countries) {
      if (country === 'United States') continue;
      // China is covered through its catalog city, Hong Kong, whose
      // essentials entry is its own.
      const key = country === 'China' ? 'Hong Kong' : country;
      expect(embassiesForCountry(key).length, country).toBeGreaterThanOrEqual(1);
    }
    expect(embassiesForCountry('United States')).toEqual([]);
  });

  it('every entry names a US mission and the city it serves', () => {
    for (const entry of US_EMBASSIES) {
      expect(entry.name, entry.country).toMatch(/^U\.S\. (Embassy|Consulate General) /);
      expect(entry.city.length, entry.name).toBeGreaterThan(0);
      expect(entry.country.length, entry.name).toBeGreaterThan(0);
    }
  });

  it('phones, where present, are clean international dial strings and no entry carries an address', () => {
    let withPhone = 0;
    for (const entry of US_EMBASSIES) {
      if (entry.phone) {
        withPhone++;
        expect(entry.phone, entry.name).toMatch(PHONE_RE);
      }
      // No street addresses: no digits-plus-street pattern in any field.
      const all = [entry.name, entry.city, entry.note ?? ''].join(' ');
      expect(all, entry.name).not.toMatch(/\b\d+\s+(Street|St\.|Avenue|Ave\.|Road|Rd\.|Boulevard|Blvd\.)\b/);
    }
    // Most missions carry a confidently known main number.
    expect(withPhone).toBeGreaterThanOrEqual(US_EMBASSIES.length / 2);
  });

  it('consulates are named as consulates where a consulate serves the city', () => {
    const barcelona = embassiesForCountry('Spain').find((e) => e.city === 'Barcelona');
    expect(barcelona?.name).toContain('Consulate General');
    const kyoto = embassiesForCountry('Japan').find((e) => e.city === 'Kyoto');
    expect(kyoto?.name).toContain('Consulate General Osaka-Kobe');
    expect(kyoto?.note).toContain('Osaka');
  });
});

describe('essentials safety view embassy section', () => {
  it('renders the Lisbon embassy with a tap to call link for the sample trip', () => {
    const { trip } = buildSampleLisbonPorto();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      sections: essentialsForTrip(trip),
    });
    expect(container.textContent).toContain('U.S. embassy and consulates');
    expect(container.textContent).toContain('U.S. Embassy Lisbon');
    const hrefs = findAll(container, 'a').map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('tel:+351217273300');
    handle.destroy();
  });
});
