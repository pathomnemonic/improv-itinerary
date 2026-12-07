import { describe, expect, it } from 'vitest';
import { moneyCustomsCard } from '../src/ui/money-customs';
import { installFakeDocument, type FakeElement } from './fake-dom';

describe('money customs card', () => {
  it('is nothing when no destination is recognised', () => {
    installFakeDocument();
    expect(moneyCustomsCard([])).toBeNull();
    expect(moneyCustomsCard(['Nowhereville'])).toBeNull();
  });
  it('shows tips and paying for each country, once', () => {
    installFakeDocument();
    const c = moneyCustomsCard(['Lisbon', 'Porto', 'Kyoto']) as unknown as FakeElement;
    expect(c.textContent).toContain('Portugal');
    expect(c.textContent).toContain('Japan');
    expect(c.textContent).toContain('Tips: ');
    expect(c.textContent).toContain('Paying: ');
    expect(c.textContent.split('Portugal').length).toBe(2);
  });
  it('says plainly when a country has no entry', () => {
    installFakeDocument();
    const c = moneyCustomsCard(['Reykjavik', 'Tbilisi']) as unknown as FakeElement;
    expect(c.textContent).toContain('Iceland');
    expect(c.textContent).toContain('No offline guide on tipping and payments yet');
  });
});
