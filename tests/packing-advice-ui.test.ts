import { describe, expect, it } from 'vitest';
import { packingAdviceCard } from '../src/ui/packing-advice';
import { installFakeDocument, type FakeElement } from './fake-dom';

const s = [{ label: 'Warm jacket', why: 'Cool there.' }, { label: 'Hat', why: 'Sun.' }];

describe('packing advice card', () => {
  it('shows each suggestion with its reason', () => {
    installFakeDocument();
    const c = packingAdviceCard(s, [], () => {}) as unknown as FakeElement;
    expect(c.textContent).toContain('Warm jacket');
    expect(c.textContent).toContain('Cool there.');
  });
  it('leaves out what is already on the list, and is nothing when all are', () => {
    installFakeDocument();
    const c = packingAdviceCard(s, ['warm jacket'], () => {}) as unknown as FakeElement;
    expect(c.textContent).not.toContain('Warm jacket');
    expect(packingAdviceCard(s, ['Warm jacket', 'hat'], () => {})).toBeNull();
  });
});
