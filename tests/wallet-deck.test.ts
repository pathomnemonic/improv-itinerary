import { beforeAll, describe, expect, it } from 'vitest';
import type { Day, Item } from '../src/core/types';
import { buildWallet, type WalletDocument } from '../src/core/wallet';
import {
  WakeLockScreenAwakeService,
  type ScreenAwakeService,
  type WakeLockPort,
  type WakeLockSentinelPort,
} from '../src/services/capabilities';
import { WALLET_DECK_STRINGS as S, mount, walletHref } from '../src/ui/wallet-deck';
import { FakeElement, installFakeDocument } from './fake-dom';

beforeAll(() => {
  installFakeDocument();
});

const DAY: Day = { id: 'd1', tripId: 't1', date: '2027-05-14', title: '', note: '' };
const NOW = { date: '2027-05-14', minutes: 480 };

function booking(id: string, title: string, startMin: number, reference = 'ZZ9ABC'): Item {
  return {
    id,
    tripId: 't1',
    dayId: 'd1',
    kind: 'booking',
    title,
    notes: '',
    startMin,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: { subtype: 'flight', provider: 'Sample Air', reference, address: '', cutoffs: [] },
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'u',
    visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00Z',
  };
}

function wdoc(id: string, itemId: string, mimeType = 'image/png'): WalletDocument {
  return { id, name: id + '.file', mimeType, itemId, linkedItemId: itemId, createdAtISO: '2027-01-01T00:00:00Z' };
}

class FakeAwake implements ScreenAwakeService {
  supported = true;
  held = false;
  keepCalls = 0;
  releaseCalls = 0;
  isSupported(): boolean {
    return this.supported;
  }
  async keepOn(): Promise<boolean> {
    this.keepCalls += 1;
    this.held = true;
    return true;
  }
  async release(): Promise<void> {
    this.releaseCalls += 1;
    this.held = false;
  }
}

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

function all(root: FakeElement, className: string): FakeElement[] {
  return root.querySelectorAll('.' + className);
}

function build(opts: {
  docs: WalletDocument[];
  items: Item[];
  openItemId?: string | null;
  awake?: FakeAwake;
  opened?: string[];
  revoked?: string[];
}) {
  const container = new FakeElement('div');
  const passes = buildWallet(opts.docs, opts.items, [DAY], NOW);
  const awake = opts.awake ?? new FakeAwake();
  const handle = mount(container as unknown as HTMLElement, {
    tripId: 't1',
    passes,
    vault: {
      open: async (id: string) => {
        opts.opened?.push(id);
        return new Blob(['x']);
      },
    },
    awake,
    openItemId: opts.openItemId,
    createObjectUrl: (_b: Blob) => 'blob:' + (opts.opened?.length ?? 0),
    revokeObjectUrl: (u: string) => {
      opts.revoked?.push(u);
    },
  });
  return { container, handle, awake };
}

describe('wallet stack', () => {
  it('draws one card per pass, soonest first, with type, title, time and reference', () => {
    const items = [booking('b', 'Second', 900, 'REF222'), booking('a', 'First', 700, 'REF111')];
    const { container } = build({ docs: [wdoc('d1', 'a'), wdoc('d2', 'b')], items });
    const cards = all(container, 'wallet-pass');
    expect(cards).toHaveLength(2);
    expect(cards[0].getAttribute('href')).toBe(walletHref('t1', 'a'));
    expect(cards[0].textContent).toContain('First');
    expect(cards[0].textContent).toContain('Flight');
    expect(cards[0].textContent).toContain('Today, 11:40 AM');
    expect(cards[0].textContent).toContain('REF111');
    expect(cards[1].textContent).toContain('REF222');
  });

  it('stacks later cards over earlier ones', () => {
    const items = [booking('a', 'A', 700), booking('b', 'B', 800)];
    const { container } = build({ docs: [wdoc('d1', 'a'), wdoc('d2', 'b')], items });
    const slots = all(container, 'wallet__slot');
    expect(Number(slots[1].style.zIndex)).toBeGreaterThan(Number(slots[0].style.zIndex));
  });

  it('omits the reference block when the booking has none', () => {
    const { container } = build({ docs: [wdoc('d1', 'a')], items: [booking('a', 'A', 700, '')] });
    expect(all(container, 'wallet-pass__ref')).toHaveLength(0);
  });

  it('shows an empty state with a link to Documents', () => {
    const { container } = build({ docs: [], items: [booking('a', 'A', 700)] });
    expect(all(container, 'wallet-pass')).toHaveLength(0);
    expect(container.textContent).toContain(S.emptyTitle);
    expect(all(container, 'wallet__empty-link')[0].getAttribute('href')).toBe('#/trip/t1/vault');
  });
});

describe('locked vault', () => {
  it('offers Unlock instead of a stack, and redraws after unlocking', async () => {
    const container = new FakeElement('div');
    let unlocked = 0;
    let redraws = 0;
    mount(container as unknown as HTMLElement, {
      tripId: 't1',
      passes: [],
      vault: { open: async () => new Blob([]) },
      awake: new FakeAwake(),
      locked: {
        unlock: async () => {
          unlocked += 1;
        },
        onUnlocked: () => {
          redraws += 1;
        },
      },
    });
    expect(container.textContent).toContain(S.lockedTitle);
    expect(all(container, 'wallet__empty-link')).toHaveLength(0);
    all(container, 'wallet__unlock')[0].dispatch('click', {});
    await tick();
    expect([unlocked, redraws]).toEqual([1, 1]);
  });

  it('says so and re-enables the button when unlock fails', async () => {
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, {
      tripId: 't1',
      passes: [],
      vault: { open: async () => new Blob([]) },
      awake: new FakeAwake(),
      locked: {
        unlock: async () => {
          throw new Error('cancelled');
        },
        onUnlocked: () => undefined,
      },
    });
    const button = all(container, 'wallet__unlock')[0];
    button.dispatch('click', {});
    await tick();
    expect(button.disabled).toBe(false);
    expect(container.textContent).toContain(S.unlockFailed);
  });
});

describe('pass view', () => {
  it('opens the stored image large, with title, time and a way back', async () => {
    const opened: string[] = [];
    const { container } = build({
      docs: [wdoc('d1', 'a')],
      items: [booking('a', 'Flight to Porto', 700)],
      openItemId: 'a',
      opened,
    });
    await tick();
    expect(opened).toEqual(['d1']);
    expect(all(container, 'wallet-sheet__title')[0].textContent).toBe('Flight to Porto');
    expect(all(container, 'wallet-sheet__when')[0].textContent).toBe('Today, 11:40 AM');
    const img = all(container, 'wallet-sheet__image')[0];
    expect(img.src).toBe('blob:1');
    expect(img.alt).toContain('Flight to Porto');
    expect(all(container, 'wallet-sheet__close')[0].getAttribute('href')).toBe('#/trip/t1/wallet');
    // An image needs no Open original fallback.
    expect(all(container, 'wallet-sheet__original')).toHaveLength(0);
  });

  it('offers Open original for a pdf and for a file it cannot show', async () => {
    for (const mime of ['application/pdf', 'application/vnd.apple.pkpass']) {
      const { container } = build({
        docs: [wdoc('d1', 'a', mime)],
        items: [booking('a', 'A', 700)],
        openItemId: 'a',
      });
      await tick();
      const original = all(container, 'wallet-sheet__original');
      expect(original).toHaveLength(1);
      expect(original[0].textContent).toBe(S.openOriginal);
      expect(original[0].getAttribute('href')).toMatch(/^blob:/);
      expect(original[0].getAttribute('rel')).toBe('noopener');
    }
  });

  it('says so when the pass is not in the wallet', async () => {
    const { container } = build({ docs: [], items: [], openItemId: 'ghost' });
    expect(container.textContent).toContain(S.notFound);
  });

  it('says so when the ticket cannot be opened', async () => {
    const container = new FakeElement('div');
    const passes = buildWallet([wdoc('d1', 'a')], [booking('a', 'A', 700)], [DAY], NOW);
    mount(container as unknown as HTMLElement, {
      tripId: 't1',
      passes,
      vault: {
        open: async () => {
          throw new Error('locked');
        },
      },
      awake: new FakeAwake(),
      openItemId: 'a',
      createObjectUrl: () => 'blob:x',
      revokeObjectUrl: () => undefined,
    });
    await tick();
    expect(container.textContent).toContain(S.openFailed);
  });

  it('steps between several ticket documents and frees the old blob URL', async () => {
    const opened: string[] = [];
    const revoked: string[] = [];
    const { container } = build({
      docs: [wdoc('d1', 'a'), { ...wdoc('d2', 'a'), createdAtISO: '2027-01-03T00:00:00Z' }],
      items: [booking('a', 'A', 700)],
      openItemId: 'a',
      opened,
      revoked,
    });
    await tick();
    expect(all(container, 'wallet-sheet__position')[0].textContent).toBe('Ticket 1 of 2');
    const [prev, next] = all(container, 'wallet-sheet__step');
    expect(prev.disabled).toBe(true);
    next.dispatch('click', {});
    await tick();
    expect(opened).toEqual(['d1', 'd2']);
    expect(revoked).toEqual(['blob:1']);
    expect(all(container, 'wallet-sheet__position')[0].textContent).toBe('Ticket 2 of 2');
  });

  it('frees the blob URL and the screen lock on destroy', async () => {
    const revoked: string[] = [];
    const { handle, awake } = build({
      docs: [wdoc('d1', 'a')],
      items: [booking('a', 'A', 700)],
      openItemId: 'a',
      opened: [],
      revoked,
    });
    await tick();
    expect(awake.held).toBe(true);
    handle.destroy();
    expect(awake.held).toBe(false);
    expect(revoked).toHaveLength(1);
  });
});

describe('keep screen on', () => {
  it('starts on where supported and toggles off and on', async () => {
    const awake = new FakeAwake();
    const { container } = build({
      docs: [wdoc('d1', 'a')],
      items: [booking('a', 'A', 700)],
      openItemId: 'a',
      awake,
    });
    await tick();
    const keep = all(container, 'wallet-sheet__keep')[0];
    expect(keep.getAttribute('role')).toBe('switch');
    expect(keep.getAttribute('aria-checked')).toBe('true');
    keep.dispatch('click', {});
    await tick();
    expect(keep.getAttribute('aria-checked')).toBe('false');
    expect(awake.held).toBe(false);
    keep.dispatch('click', {});
    await tick();
    expect(keep.getAttribute('aria-checked')).toBe('true');
    expect(awake.held).toBe(true);
  });

  it('is disabled with a plain reason where the platform has no wake lock', async () => {
    const awake = new FakeAwake();
    awake.supported = false;
    const { container } = build({
      docs: [wdoc('d1', 'a')],
      items: [booking('a', 'A', 700)],
      openItemId: 'a',
      awake,
    });
    await tick();
    const keep = all(container, 'wallet-sheet__keep')[0];
    expect(keep.disabled).toBe(true);
    expect(keep.textContent).toContain(S.keepOnUnavailable);
    expect(awake.keepCalls).toBe(0);
  });
});

describe('WakeLockScreenAwakeService', () => {
  function port(): {
    port: WakeLockPort;
    sentinels: Array<WakeLockSentinelPort & { released: number }>;
    show: () => void;
  } {
    const sentinels: Array<WakeLockSentinelPort & { released: number }> = [];
    let listener: (() => void) | null = null;
    return {
      sentinels,
      show: () => listener?.(),
      port: {
        request: async () => {
          const s = {
            released: 0,
            release: async () => {
              s.released += 1;
            },
          };
          sentinels.push(s);
          return s;
        },
        isVisible: () => true,
        onVisible: (l) => {
          listener = l;
          return () => {
            listener = null;
          };
        },
      },
    };
  }

  it('reports unsupported and resolves false without a request function', async () => {
    const svc = new WakeLockScreenAwakeService({});
    expect(svc.isSupported()).toBe(false);
    expect(await svc.keepOn()).toBe(false);
  });

  it('holds one lock across repeated keepOn calls and releases it', async () => {
    const p = port();
    const svc = new WakeLockScreenAwakeService(p.port);
    expect(await svc.keepOn()).toBe(true);
    expect(await svc.keepOn()).toBe(true);
    expect(p.sentinels).toHaveLength(1);
    await svc.release();
    expect(p.sentinels[0].released).toBe(1);
  });

  it('resolves false when the request is denied', async () => {
    const svc = new WakeLockScreenAwakeService({
      request: async () => {
        throw new Error('denied');
      },
    });
    expect(await svc.keepOn()).toBe(false);
  });

  it('takes the lock back when the page returns while still wanted', async () => {
    const p = port();
    const svc = new WakeLockScreenAwakeService(p.port);
    await svc.keepOn();
    // The platform drops the lock when the page hides.
    p.sentinels[0].addEventListener?.('release', () => undefined);
    (svc as unknown as { sentinel: unknown }).sentinel = null;
    p.show();
    await tick();
    expect(p.sentinels).toHaveLength(2);
  });
});
