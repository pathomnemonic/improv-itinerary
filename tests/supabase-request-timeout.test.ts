import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSupabaseClient } from '../src/services/supabase-client';

// fix/supabase-request-timeout (round 2 slice 6, GPT 21 narrowed):
// createSupabaseClient hands the SDK a wrapped fetch with a generous
// per request timeout, so a request that hangs rather than fails
// eventually errors into the sync engine's existing retry path
// instead of stalling a sync run forever. No live network: the
// global fetch is a stub, and AbortSignal.timeout is spied so the
// test controls the timeout signal directly (and pins its value).

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
  vi.restoreAllMocks();
});

describe('createSupabaseClient request timeout', () => {
  it('aborts a hung request when the 60 second timeout signal fires', async () => {
    const controller = new AbortController();
    const timeoutSpy = vi
      .spyOn(AbortSignal, 'timeout')
      .mockImplementation(() => controller.signal);

    let seenSignal: AbortSignal | null | undefined;
    let firstFetch: Promise<Response> | null = null;
    // A fetch that never resolves on its own: it settles only when
    // the signal it was handed aborts, exactly like a real fetch
    // over a hung socket.
    globalThis.fetch = ((_input: unknown, init?: RequestInit) => {
      const signal = init?.signal;
      const pending = new Promise<Response>((_resolve, reject) => {
        if (!signal) return; // never settles
        if (signal.aborted) {
          reject(signal.reason);
          return;
        }
        signal.addEventListener('abort', () => reject(signal.reason), {
          once: true,
        });
      });
      if (firstFetch === null) {
        seenSignal = signal;
        firstFetch = pending;
      }
      return pending;
    }) as typeof fetch;

    const client = createSupabaseClient({
      url: 'https://fictional.supabase.co',
      anonKey: 'fictional-anon-key',
    });
    expect(client).not.toBeNull();

    // The query builder is lazy: converting it to a native promise
    // is what starts the request. The SDK retries a failed request
    // with backoff before surfacing the error, so this test asserts
    // on the fetch itself rather than awaiting the query: the scoped
    // behavior is that the hung fetch fails at the timeout, which is
    // what hands it to that retry path.
    const query = Promise.resolve(client!.from('trips').select('id'));
    void query.catch(() => undefined);
    // Wait until the request is actually under way (the SDK resolves
    // its session before the fetch) before the timeout fires.
    await vi.waitFor(() => expect(seenSignal).toBeInstanceOf(AbortSignal));
    expect(timeoutSpy).toHaveBeenCalledWith(60_000);
    expect(seenSignal!.aborted).toBe(false);

    controller.abort(new Error('simulated timeout'));

    await expect(firstFetch).rejects.toThrow('simulated timeout');
    expect(seenSignal!.aborted).toBe(true);
  });

  it('leaves a healthy request untouched', async () => {
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(
      () => new AbortController().signal,
    );
    globalThis.fetch = (async () =>
      new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch;

    const client = createSupabaseClient({
      url: 'https://fictional.supabase.co',
      anonKey: 'fictional-anon-key',
    });
    const result = await client!.from('trips').select('id');
    expect(result.error).toBeNull();
    expect(result.data).toEqual([]);
  });
});
