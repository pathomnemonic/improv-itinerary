import { expect, test } from 'vitest';
import { resolveServerShare } from '../src/services/server-share';

const TOKEN = 'a'.repeat(64);
const ok = (body: unknown) => async () => ({ ok: true, json: async () => body });

test('a well formed server payload resolves; malformed rows are dropped', async () => {
  const r = await resolveServerShare(TOKEN, ok({
    days: [{ id: 'd1', date: '2027-06-01' }, { nope: 1 }],
    items: [{ id: 'i1', dayId: 'd1', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, booking: null }, { id: 3 }],
  }));
  expect(r?.days).toHaveLength(1);
  expect(r?.items).toHaveLength(1);
});
test('bad tokens, failures and wrong shapes resolve to null', async () => {
  expect(await resolveServerShare('short', ok({}))).toBeNull();
  expect(await resolveServerShare(TOKEN, async () => ({ ok: false, json: async () => ({}) }))).toBeNull();
  expect(await resolveServerShare(TOKEN, ok({ days: 1 }))).toBeNull();
  expect(await resolveServerShare(TOKEN, async () => { throw new Error('offline'); })).toBeNull();
});
