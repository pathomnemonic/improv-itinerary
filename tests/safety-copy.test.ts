import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryStore } from '../src/services/store';
import { findSafetyCopy, MIN_WRITE_GAP_MS, resetSafetyCopyClock, restoreSafetyCopy, writeSafetyCopy, type SafetyFs } from '../src/services/safety-copy';

function fakeFs(): SafetyFs & { files: Map<string, string> } {
  const files = new Map<string, string>();
  return { files, write: async (n, t) => void files.set(n, t), read: async (n) => files.get(n) ?? null };
}
async function store(trips: number): Promise<MemoryStore> {
  const s = new MemoryStore();
  await s.init();
  for (let i = 0; i < trips; i++) await s.put('trips', { id: 't' + i, name: 'Trip ' + i } as never);
  if (trips) await s.put('expenses', { id: 'e1', tripId: 't0', amount: 4 } as never);
  return s;
}
const day = (d: string): Date => new Date(d + 'T10:00:00Z');

describe('safety copy', () => {
  beforeEach(() => resetSafetyCopyClock());

  it('writes the trips and finds them again', async () => {
    const fs = fakeFs();
    expect(await writeSafetyCopy(await store(2), fs, day('2027-05-01'))).toBe('written');
    const found = await findSafetyCopy(fs);
    expect(found?.trips).toBe(2);
    expect(found?.slot).toBe('latest');
  });

  it('never replaces a copy with an empty database', async () => {
    const fs = fakeFs();
    await writeSafetyCopy(await store(2), fs, day('2027-05-01'));
    const before = fs.files.get('safety-copy-latest.json');
    expect(await writeSafetyCopy(await store(0), fs, day('2027-05-03'))).toBe('skipped-empty');
    expect(fs.files.get('safety-copy-latest.json')).toBe(before);
  });

  it('keeps yesterday as previous when a new day starts', async () => {
    const fs = fakeFs();
    await writeSafetyCopy(await store(1), fs, day('2027-05-01'));
    await writeSafetyCopy(await store(2), fs, day('2027-05-02'));
    const prev = JSON.parse(fs.files.get('safety-copy-previous.json')!) as { collections: { trips: unknown[] } };
    expect(prev.collections.trips).toHaveLength(1);
    const latest = await findSafetyCopy(fs);
    expect(latest?.trips).toBe(2);
  });

  it('does not touch previous again on the same day', async () => {
    const fs = fakeFs();
    await writeSafetyCopy(await store(1), fs, day('2027-05-01'));
    resetSafetyCopyClock();
    await writeSafetyCopy(await store(2), fs, day('2027-05-01'));
    expect(fs.files.has('safety-copy-previous.json')).toBe(false);
  });

  it('skips a write that follows too soon after the last', async () => {
    const fs = fakeFs();
    const t0 = new Date('2027-05-01T10:00:00Z');
    expect(await writeSafetyCopy(await store(1), fs, t0)).toBe('written');
    expect(await writeSafetyCopy(await store(2), fs, new Date(t0.getTime() + MIN_WRITE_GAP_MS - 1000))).toBe('skipped-recent');
    expect(await writeSafetyCopy(await store(2), fs, new Date(t0.getTime() + MIN_WRITE_GAP_MS + 1000))).toBe('written');
  });

  it('falls back to the previous copy when the latest is damaged', async () => {
    const fs = fakeFs();
    await writeSafetyCopy(await store(1), fs, day('2027-05-01'));
    await writeSafetyCopy(await store(2), fs, day('2027-05-02'));
    fs.files.set('safety-copy-latest.json', '{"truncated');
    const found = await findSafetyCopy(fs);
    expect(found?.slot).toBe('previous');
    expect(found?.trips).toBe(1);
  });

  it('finds nothing when there is no copy or it holds no trips', async () => {
    expect(await findSafetyCopy(fakeFs())).toBeNull();
    const fs = fakeFs();
    fs.files.set('safety-copy-latest.json', JSON.stringify({ format: 'improv-itinerary-backup', version: 1, createdISO: 'x', collections: { expenses: [{ id: 'e' }] } }));
    expect(await findSafetyCopy(fs)).toBeNull();
  });

  it('restores onto an empty phone, additively', async () => {
    const fs = fakeFs();
    await writeSafetyCopy(await store(2), fs, day('2027-05-01'));
    const info = (await findSafetyCopy(fs))!;
    const fresh = await store(0);
    const r = await restoreSafetyCopy(fresh, info);
    expect(r).toMatchObject({ ok: true, trips: 2 });
    expect((await fresh.all('trips')).length).toBe(2);
    const again = await restoreSafetyCopy(fresh, info);
    expect(again).toMatchObject({ ok: true, added: 0 });
  });
});
