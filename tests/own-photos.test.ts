import { afterEach, describe, expect, it, vi } from 'vitest';
import { readOwnPhotos, revokeOwnPhotos } from '../src/ui/own-photos';

describe('own photos (R78-1)', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('skips a photo that cannot be read and keeps credit only for a downloaded one', async () => {
    let n = 0;
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:' + ++n, revokeObjectURL: vi.fn() });
    const got = await readOwnPhotos(
      [{ id: 'a', name: 'a.jpg' }, { id: 'b', name: 'b.jpg' }, { id: 'c', name: 'c.jpg', credit: 'Someone', license: 'CC', sourceUrl: 'https://x.test' }],
      async (r) => { if (r.id === 'b') throw new Error('gone'); return new Blob(['x']); },
    );
    expect(got.map((p) => p.id)).toEqual(['a', 'c']);
    expect(got[0]).not.toHaveProperty('credit');
    expect(got[1].credit).toBe('Someone');
  });
  it('reads nothing where object URLs do not exist, and revokes what it is told to', async () => {
    vi.stubGlobal('URL', {});
    const open = vi.fn();
    expect(await readOwnPhotos([{ id: 'a', name: 'a' }], open)).toEqual([]);
    expect(open).not.toHaveBeenCalled();
    const revoke = vi.fn();
    vi.stubGlobal('URL', { revokeObjectURL: revoke });
    revokeOwnPhotos([{ id: 'a', url: 'blob:1', name: 'a' }]);
    expect(revoke).toHaveBeenCalledWith('blob:1');
  });
});
