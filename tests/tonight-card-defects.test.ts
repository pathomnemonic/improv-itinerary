import { describe, expect, it } from 'vitest';
import type { Day } from '../src/core/types';
import {
  TonightRegistry,
  type TonightCandidate,
  type TonightProvider,
} from '../src/services/tonight';
import { mount as mountTonightCard } from '../src/ui/tonight-card';
import { FakeElement, installFakeDocument } from './fake-dom';

// Slice 14 part 1 fixes: a refresh clears the previous listings the
// moment it starts, so stale results never sit under "Tonight near
// you" while a new collection is in flight; and a card mounted with
// no providers is not dead forever, because update promotes it once
// a provider has been registered.

const DAY: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-01-10', title: 'Day 1', note: '' };

function listing(title: string): TonightCandidate {
  return {
    title,
    kind: 'Film',
    place: 'Hilltop Arena',
    startsAtISO: '2027-01-10T20:00:00',
    sourceUrl: 'https://listings.example.test/' + title.toLowerCase().replace(/\s+/g, '-'),
  };
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

async function flush(): Promise<void> {
  await new Promise((r) => setTimeout(r, 0));
  await new Promise((r) => setTimeout(r, 0));
}

function options(registry: TonightRegistry) {
  return {
    place: 'Bangkok',
    dateISO: '2027-01-10',
    days: [DAY],
    items: [],
    registry,
  };
}

describe('tonight card refresh clears stale listings', () => {
  it('previous listings leave the screen as soon as a refresh starts', async () => {
    installFakeDocument();
    const second = deferred<TonightCandidate[]>();
    let calls = 0;
    const provider: TonightProvider = {
      name: 'City Events',
      fetchTonight: () => {
        calls += 1;
        return calls === 1 ? Promise.resolve([listing('Rooftop Cinema')]) : second.promise;
      },
    };
    const registry = new TonightRegistry();
    registry.register(provider);
    const container = new FakeElement('div');
    const handle = mountTonightCard(container as unknown as HTMLElement, options(registry));
    await flush();
    expect(container.textContent).toContain('Rooftop Cinema');

    // The refresh starts; its collection has not settled. The old
    // listings must no longer present as current.
    handle.update(options(registry));
    expect(container.children).toEqual([]);
    expect(container.textContent).not.toContain('Rooftop Cinema');

    second.resolve([listing('Night Market Live')]);
    await flush();
    expect(container.textContent).toContain('Night Market Live');
    expect(container.textContent).not.toContain('Rooftop Cinema');
    handle.destroy();
  });

  it('listings stay cleared while a collection never settles', async () => {
    installFakeDocument();
    const never = deferred<TonightCandidate[]>();
    let calls = 0;
    const provider: TonightProvider = {
      name: 'City Events',
      fetchTonight: () => {
        calls += 1;
        return calls === 1 ? Promise.resolve([listing('Rooftop Cinema')]) : never.promise;
      },
    };
    const registry = new TonightRegistry();
    registry.register(provider);
    const container = new FakeElement('div');
    const handle = mountTonightCard(container as unknown as HTMLElement, options(registry));
    await flush();
    expect(container.textContent).toContain('Rooftop Cinema');

    handle.update(options(registry));
    await flush();
    expect(container.children).toEqual([]);
    handle.destroy();
  });
});

describe('tonight card promotion after a providerless mount', () => {
  it('renders nothing until a provider exists, then comes alive on update', async () => {
    installFakeDocument();
    const registry = new TonightRegistry();
    const container = new FakeElement('div');
    const handle = mountTonightCard(container as unknown as HTMLElement, options(registry));
    await flush();
    expect(container.children).toEqual([]);

    // Still no provider: an update changes nothing.
    handle.update(options(registry));
    await flush();
    expect(container.children).toEqual([]);

    registry.register({
      name: 'City Events',
      fetchTonight: async () => [listing('Rooftop Cinema')],
    });
    handle.update(options(registry));
    await flush();
    expect(container.children).toHaveLength(1);
    expect(container.textContent).toContain('Tonight near you');
    expect(container.textContent).toContain('Rooftop Cinema');
    expect(container.textContent).toContain('From City Events');

    // And it stays a normal live handle afterwards.
    handle.update(options(registry));
    await flush();
    expect(container.textContent).toContain('Rooftop Cinema');
    handle.destroy();
    expect(container.children).toEqual([]);
  });

  it('a provider passed on the update itself also promotes the handle', async () => {
    installFakeDocument();
    const empty = new TonightRegistry();
    const container = new FakeElement('div');
    const handle = mountTonightCard(container as unknown as HTMLElement, options(empty));
    await flush();
    expect(container.children).toEqual([]);

    const withProvider = new TonightRegistry();
    withProvider.register({
      name: 'City Events',
      fetchTonight: async () => [listing('Rooftop Cinema')],
    });
    handle.update(options(withProvider));
    await flush();
    expect(container.textContent).toContain('Rooftop Cinema');
    handle.destroy();
  });

  it('destroy before promotion is still a clean no op', async () => {
    installFakeDocument();
    const registry = new TonightRegistry();
    const container = new FakeElement('div');
    const handle = mountTonightCard(container as unknown as HTMLElement, options(registry));
    handle.destroy();
    registry.register({
      name: 'City Events',
      fetchTonight: async () => [listing('Rooftop Cinema')],
    });
    handle.update(options(registry));
    await flush();
    expect(container.children).toEqual([]);
  });
});
