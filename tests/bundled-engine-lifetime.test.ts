import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BUNDLED_IDLE_RELEASE_MS, withIdleRelease } from '../src/services/bundled-engine-lifetime';

function fake() {
  const release = vi.fn(async () => {});
  return { release, rt: { isSupported: async () => true, generate: vi.fn(async () => ({ text: 'ok' })), release } };
}
const opts = { modelPath: 'm', prompt: 'p', maxOutputTokens: 8 };

describe('bundled engine lifetime (R62-2)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  it('is released after 60 seconds idle, not before', async () => {
    const { rt, release } = fake();
    const m = withIdleRelease(rt);
    await m.generate(opts);
    await vi.advanceTimersByTimeAsync(BUNDLED_IDLE_RELEASE_MS - 1);
    expect(release).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2);
    expect(release).toHaveBeenCalledTimes(1);
  });
  it('a new prompt restarts the clock', async () => {
    const { rt, release } = fake();
    const m = withIdleRelease(rt);
    await m.generate(opts);
    await vi.advanceTimersByTimeAsync(50_000);
    await m.generate(opts);
    await vi.advanceTimersByTimeAsync(50_000);
    expect(release).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(11_000);
    expect(release).toHaveBeenCalledTimes(1);
  });
  it('a memory warning releases at once, and never during a prompt', async () => {
    const { rt, release } = fake();
    let finish!: () => void;
    rt.generate.mockImplementationOnce(() => new Promise((r) => { finish = () => r({ text: 'late' }); }));
    const m = withIdleRelease(rt);
    const pending = m.generate(opts);
    await m.onMemoryWarning();
    expect(release).not.toHaveBeenCalled();
    finish();
    await pending;
    await m.onMemoryWarning();
    expect(release).toHaveBeenCalledTimes(1);
  });
  it('a runtime without release is left alone', async () => {
    const m = withIdleRelease({ isSupported: async () => true, generate: async () => ({ text: 'x' }) });
    await m.generate(opts);
    await vi.advanceTimersByTimeAsync(120_000);
    await m.onMemoryWarning();
    m.dispose();
  });
});
