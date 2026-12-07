import { describe, expect, it, vi } from 'vitest';
import { mount, TRAIL_EXCHANGE_STRINGS as S } from '../src/ui/trail-exchange-view';
import { parseTrail, serializeTrail } from '../src/core/trail-exchange';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';
import type { GhostTrail } from '../src/core/trails';

const mine: GhostTrail = {
  tripId: 't', dayCount: 8, live: false,
  stops: [{ city: 'Lisbon', firstDay: 1, lastDay: 4 }, { city: 'Porto', firstDay: 5, lastDay: 8 }],
};
const theirsText = serializeTrail(
  { tripId: 'x', dayCount: 6, live: false, stops: [{ city: 'Porto', firstDay: 1, lastDay: 3 }, { city: 'Braga', firstDay: 4, lastDay: 6 }] },
  { porto: 'Eat at the market' },
  'Friend route',
);

function texts(root: FakeElement): string[] {
  const out: string[] = [];
  const walk = (e: FakeElement): void => { out.push(e.textContent); e.children.forEach(walk); };
  walk(root);
  return out;
}

function setup(over: Partial<Parameters<typeof mount>[1]> = {}) {
  installFakeDocument();
  const el = new FakeElement('div');
  const opts = { trail: mine, notes: {}, received: [], onSaveNote: vi.fn(), onLoad: vi.fn(), onRemove: vi.fn(), ...over };
  const view = mount(el as unknown as HTMLElement, opts);
  return { el, opts, view };
}

describe('trail exchange view', () => {
  it('offers a note field per stop and saves it on change', () => {
    const { el, opts } = setup();
    const inputs = findAll(el, 'input');
    expect(inputs).toHaveLength(2);
    inputs[0].value = 'Pastel de nata';
    inputs[0].dispatch('change', {});
    expect(opts.onSaveNote).toHaveBeenCalledWith('Lisbon', 'Pastel de nata');
  });

  it('shows the reason when pasted text is not a route, and loads a good one', () => {
    const { el, opts } = setup();
    const area = findAll(el, 'textarea')[0];
    const go = findAll(el, 'button').find((b) => b.textContent === S.load)!;
    area.value = 'not a route';
    go.dispatch('click', {});
    expect(opts.onLoad).not.toHaveBeenCalled();
    expect(findAll(el, 'p').some((p) => p.getAttribute('role') === 'status' && p.textContent.length > 0)).toBe(true);
    area.value = theirsText;
    go.dispatch('click', {});
    expect(opts.onLoad).toHaveBeenCalledTimes(1);
  });

  it('lists a received route over the traveler route with notes and a remove button', () => {
    const parsed = parseTrail(theirsText);
    if (!parsed.ok) throw new Error('fixture');
    const { el, opts } = setup({ received: [{ id: 'r1', trail: parsed.trail }] });
    const all = texts(el);
    expect(all).toContain('Eat at the market');
    expect(all).toContain('1 of these places is on your route.');
    expect(all).toContain(S.onYours(5, 8));
    findAll(el, 'button').find((b) => b.textContent === S.remove)!.dispatch('click', {});
    expect(opts.onRemove).toHaveBeenCalledWith('r1');
  });

  it('says so when there are no friend routes', () => {
    const { el } = setup();
    expect(texts(el)).toContain(S.noneSaved);
  });
});
