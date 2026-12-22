import { describe, it, expect } from 'vitest';
import {
  FakeQuickActionPort,
  WebQuickActionPort,
} from '../src/services/quick-action-bridge';
import type { QuickActionPort } from '../src/services/capabilities';

// ---------------------------------------------------------------------------
// G1/G6: QuickActionPort
// ---------------------------------------------------------------------------
describe('G1/G6: QuickActionPort', () => {
  it('FakeQuickActionPort satisfies QuickActionPort', () => {
    const port: QuickActionPort = new FakeQuickActionPort();
    expect(port).toBeDefined();
  });

  it('WebQuickActionPort satisfies QuickActionPort', () => {
    const port: QuickActionPort = new WebQuickActionPort();
    expect(port).toBeDefined();
  });

  it('fake delivers a scripted action id to the callback', () => {
    const fake = new FakeQuickActionPort();
    fake.register([{ id: 'next', title: "What's next?" }]);
    const received: string[] = [];
    const unsub = fake.onAction((id) => received.push(id));

    fake.emitAction('next');
    expect(received).toEqual(['next']);

    unsub();
    fake.emitAction('next');
    expect(received).toEqual(['next']); // stopped after unsub
  });

  it('a second register replaces the first set', () => {
    const fake = new FakeQuickActionPort();
    fake.register([{ id: 'a', title: 'A' }]);
    expect(fake.registeredActions).toEqual([{ id: 'a', title: 'A' }]);

    fake.register([{ id: 'b', title: 'B' }]);
    expect(fake.registeredActions).toEqual([{ id: 'b', title: 'B' }]);
    // The first set is no longer offered.
    expect(fake.registeredActions.find((a) => a.id === 'a')).toBeUndefined();
  });

  it('register([]) leaves nothing offered', () => {
    const fake = new FakeQuickActionPort();
    fake.register([{ id: 'x', title: 'X' }]);
    fake.register([]);
    expect(fake.registeredActions).toEqual([]);
  });

  it('web onAction never fires', () => {
    const web = new WebQuickActionPort();
    const received: string[] = [];
    const unsub = web.onAction((id) => received.push(id));
    // No way to emit on web; just verify it does not throw.
    expect(received).toEqual([]);
    unsub();
  });
});
