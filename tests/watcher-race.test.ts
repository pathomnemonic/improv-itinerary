import { describe, expect, it, vi } from 'vitest';

// L6 (debug pass Dec 20): start, stop, start while the first native watch id is
// still pending must leave exactly one live watch and clear the orphan.

const pending: Array<(id: string) => void> = [];
const cleared: string[] = [];

vi.mock('@capacitor/geolocation', () => ({
  Geolocation: {
    watchPosition: vi.fn(() => new Promise<string>((resolve) => pending.push(resolve))),
    clearWatch: vi.fn(async ({ id }: { id: string }) => { cleared.push(id); }),
  },
}));

describe('default Capacitor watcher', () => {
  it('start, stop, start leaves one live watch and clears the orphan', async () => {
    const mod = await import('../src/services/track-recording');
    const watcher = (mod as unknown as { defaultWatcherForTest?: () => { watch: (cb: () => void) => string; clear: () => void } }).defaultWatcherForTest?.();
    expect(watcher).toBeTruthy();
    watcher!.watch(() => undefined);
    watcher!.clear();
    watcher!.watch(() => undefined);
    pending[0]('id1');
    pending[1]('id2');
    await new Promise((r) => setTimeout(r, 0));
    expect(cleared).toEqual(['id1']);
    watcher!.clear();
    await new Promise((r) => setTimeout(r, 0));
    expect(cleared).toEqual(['id1', 'id2']);
  });
});
