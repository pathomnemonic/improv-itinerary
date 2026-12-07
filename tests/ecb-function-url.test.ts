import { afterEach, expect, test, vi } from 'vitest';
import { ECB_HIST_URL, ECB_DAILY_URL, fetchEcbText } from '../src/services/ecb-rates';

afterEach(() => vi.unstubAllGlobals());

test('web ECB fetch goes to the ecb-rates function, never the transit proxy', async () => {
  const seen: string[] = [];
  vi.stubGlobal('fetch', async (u: string) => {
    seen.push(u);
    return { ok: true, text: async () => '<x/>' };
  });
  await fetchEcbText(ECB_HIST_URL);
  await fetchEcbText(ECB_DAILY_URL);
  // The function takes no parameters: both calls go to the bare address, with no query string.
  expect(seen[0]).toMatch(/functions\/v1\/ecb-rates$/);
  expect(seen[1]).toMatch(/functions\/v1\/ecb-rates$/);
  expect(seen.join()).not.toMatch(/transit-proxy/);
});
