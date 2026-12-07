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
  expect(seen[0]).toMatch(/functions\/v1\/ecb-rates\?feed=hist$/);
  expect(seen[1]).toMatch(/functions\/v1\/ecb-rates\?feed=daily$/);
  expect(seen.join()).not.toMatch(/transit-proxy/);
});
