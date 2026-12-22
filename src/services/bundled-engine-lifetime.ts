// How long the bundled on device engine stays loaded (ruling R62-2): it loads when a
// prompt needs it, is released after 60 seconds with no prompt, and is released at once
// on a memory warning. The runtime does the loading; this only decides when to let go.
import type { BundledRuntime } from './bundled-model';

export const BUNDLED_IDLE_RELEASE_MS = 60_000;

export interface LifetimeManagedRuntime extends BundledRuntime {
  /** Wire to the platform's memory warning. */
  onMemoryWarning(): Promise<void>;
  /** Cancel the idle timer, for teardown. */
  dispose(): void;
}

export function withIdleRelease(runtime: BundledRuntime, idleMs: number = BUNDLED_IDLE_RELEASE_MS): LifetimeManagedRuntime {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = 0;
  const release = async (): Promise<void> => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    if (running > 0 || !runtime.release) return;
    try {
      await runtime.release();
    } catch {
      // A failed release leaves the engine loaded; the next idle period tries again.
    }
  };
  const arm = (): void => {
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => void release(), idleMs);
  };
  return {
    isSupported: () => runtime.isSupported(),
    async generate(options) {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      running += 1;
      try {
        return await runtime.generate(options);
      } finally {
        running -= 1;
        arm();
      }
    },
    release: () => release(),
    onMemoryWarning: () => release(),
    dispose() {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    },
  };
}
