import { describe, expect, it } from 'vitest';
import { EngineVaultService, type StoredBlob, type VaultDocument, type VaultEngine } from '../src/services/vault';
import { MemoryStore } from '../src/services/store';
import { createVaultBackup, restoreVaultBackup } from '../src/services/vault-backup';

class Mem implements VaultEngine {
  entries = new Map<string, { doc: VaultDocument; data: StoredBlob }>();
  async put(doc: VaultDocument, data: StoredBlob) { this.entries.set(doc.id, { doc: { ...doc }, data: { bytes: data.bytes.slice(0), type: data.type } }); }
  async get(id: string) { const e = this.entries.get(id); return e ? { doc: { ...e.doc }, data: { bytes: e.data.bytes.slice(0), type: e.data.type } } : null; }
  async listByTrip(t: string) { return [...this.entries.values()].filter((e) => e.doc.tripId === t).map((e) => ({ ...e.doc })); }
  async remove(id: string) { this.entries.delete(id); }
}

async function setup() {
  const store = new MemoryStore();
  await store.init();
  await store.put('trips', { id: 't1', name: 'Trip' } as never);
  const vault = new EngineVaultService({ engine: new Mem() });
  const bytes = new Uint8Array([1, 2, 3, 4, 250, 251]);
  await vault.attach(new Blob([bytes], { type: 'image/png' }), { tripId: 't1', name: 'passport.png', createdBy: 'me', linkedItemId: 'i1' });
  return { store, vault };
}

describe('vault backup', () => {
  it('round trips documents onto an empty vault, keeping the ticket link', async () => {
    const { store, vault } = await setup();
    const made = await createVaultBackup(vault, store, 'correct horse battery');
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    expect(made.documents).toBe(1);
    expect(made.json).not.toContain('passport');
    const fresh = new EngineVaultService({ engine: new Mem() });
    const r = await restoreVaultBackup(fresh, made.json, 'correct horse battery');
    expect(r).toEqual({ ok: true, added: 1, kept: 0, skipped: 0 });
    const docs = await fresh.list({ tripId: 't1' });
    expect(docs[0].name).toBe('passport.png');
    expect(docs[0].linkedItemId).toBe('i1');
    const back = new Uint8Array(await (await fresh.open(docs[0].id)).arrayBuffer());
    expect([...back]).toEqual([1, 2, 3, 4, 250, 251]);
  });
  it('refuses a wrong passphrase and writes nothing', async () => {
    const { store, vault } = await setup();
    const made = await createVaultBackup(vault, store, 'correct horse battery');
    if (!made.ok) throw new Error('x');
    const fresh = new EngineVaultService({ engine: new Mem() });
    const r = await restoreVaultBackup(fresh, made.json, 'wrong passphrase');
    expect(r.ok).toBe(false);
    expect(await fresh.list({ tripId: 't1' })).toEqual([]);
  });
  it('is additive: restoring twice adds nothing the second time', async () => {
    const { store, vault } = await setup();
    const made = await createVaultBackup(vault, store, 'correct horse battery');
    if (!made.ok) throw new Error('x');
    const r = await restoreVaultBackup(vault, made.json, 'correct horse battery');
    expect(r).toEqual({ ok: true, added: 0, kept: 1, skipped: 0 });
  });
  it('needs a real passphrase and something to back up', async () => {
    const { store, vault } = await setup();
    expect((await createVaultBackup(vault, store, 'short')).ok).toBe(false);
    const empty = new EngineVaultService({ engine: new Mem() });
    expect((await createVaultBackup(empty, store, 'long enough pass')).ok).toBe(false);
  });
  it('rejects foreign files', async () => {
    const { vault } = await setup();
    expect((await restoreVaultBackup(vault, '{"a":1}', 'x')).ok).toBe(false);
    expect((await restoreVaultBackup(vault, 'nope', 'x')).ok).toBe(false);
  });
});
