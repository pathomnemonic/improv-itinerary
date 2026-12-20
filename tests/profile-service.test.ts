import { describe, expect, it } from 'vitest';
import { cleanProfile, memberLabel, profileToRow, rowToProfile, type AccountProfile, type MemberFace } from '../src/core/profile';
import { LocalProfileCache, ProfileService, type ProfileRemote, type StoredProfile } from '../src/services/profile-service';

/** One shared "database" that several devices talk to. */
class FakeDb {
  rows = new Map<string, AccountProfile>();
  /** Raw rows as upserted, before cleaning — to test null propagation. */
  rawRows = new Map<string, Record<string, unknown>>();
  down = false;
  faces: MemberFace[] = [];
  remote(): ProfileRemote {
    return {
      fetch: async (id) => {
        if (this.down) throw new Error('offline');
        return this.rows.get(id) ?? null;
      },
      upsert: async (id, p) => {
        if (this.down) throw new Error('offline');
        this.rows.set(id, { ...p });
        this.rawRows.set(id, profileToRow(id, p));
      },
      memberFaces: async () => {
        if (this.down) throw new Error('offline');
        return this.faces;
      },
    };
  }
}
class MemCache {
  s: StoredProfile | null = null;
  load() { return this.s; }
  save(s: StoredProfile) { this.s = JSON.parse(JSON.stringify(s)); }
}
const device = (db: FakeDb | null, uid: string | null = 'u1') => {
  const cache = new MemCache();
  const adopted: AccountProfile[] = [];
  const svc = new ProfileService(cache, db ? db.remote() : null, () => uid, (p) => adopted.push(p));
  return { cache, svc, adopted };
};

describe('account profile', () => {
  it('cleans input and maps database rows both ways', () => {
    const p = cleanProfile({ name: '  Sam  ', homeCurrency: 'eur', pacing: 'nonsense', updatedAt: 'x' });
    expect(p).toMatchObject({ name: 'Sam', homeCurrency: 'EUR', pacing: 'balanced', updatedAt: '' });
    const row = profileToRow('u1', { ...p, avatar: 'explorer', skin: 'warm', updatedAt: '2026-12-07T10:00:00Z' });
    expect(row.user_id).toBe('u1');
    expect(rowToProfile(row)).toMatchObject({ name: 'Sam', homeCurrency: 'EUR', avatar: 'explorer' });
  });

  it('signed out: edits stay on the device and the status says so', async () => {
    const d = device(null, null);
    expect(await d.svc.update({ name: 'Sam', passport: 'Portugal' })).toBe('signed-out');
    expect(d.svc.get().name).toBe('Sam');
    expect(d.cache.s?.profile.passport).toBe('Portugal');
    expect(await d.svc.sync()).toBe('signed-out');
  });

  it('signed in: an edit reaches the database and is confirmed', async () => {
    const db = new FakeDb();
    const d = device(db);
    expect(await d.svc.update({ name: 'Sam', pacing: 'tight' })).toBe('synced');
    expect(db.rows.get('u1')?.pacing).toBe('tight');
    expect(d.cache.s?.dirty).toBe(false);
  });

  it('an edit on one device shows on a second device after sync', async () => {
    const db = new FakeDb();
    const a = device(db);
    const b = device(db);
    await a.svc.update({ name: 'Sam', homeCurrency: 'EUR', avatar: 'nightowl', skin: 'deep' });
    await b.svc.sync();
    expect(b.svc.get()).toMatchObject({ name: 'Sam', homeCurrency: 'EUR', avatar: 'nightowl' });
    expect(b.adopted).toHaveLength(1);
    // And the other way, later.
    await new Promise((r) => setTimeout(r, 5));
    await b.svc.update({ passport: 'Canada' });
    await a.svc.sync();
    expect(a.svc.get().passport).toBe('Canada');
    expect(a.svc.get().name).toBe('Sam');
  });

  it('an unreachable account keeps the edit and retries it', async () => {
    const db = new FakeDb();
    const d = device(db);
    db.down = true;
    expect(await d.svc.update({ name: 'Sam' })).toBe('offline');
    expect(d.cache.s?.dirty).toBe(true);
    db.down = false;
    expect(await d.svc.sync()).toBe('synced');
    expect(db.rows.get('u1')?.name).toBe('Sam');
  });

  it('a first sign in uploads an existing device profile instead of losing it', async () => {
    const db = new FakeDb();
    const d = device(null, null);
    await d.svc.update({ name: 'Sam' });
    const signedIn = new ProfileService(d.cache, db.remote(), () => 'u1');
    expect(await signedIn.sync()).toBe('synced');
    expect(db.rows.get('u1')?.name).toBe('Sam');
  });

  it('the account copy wins over a stale device copy', async () => {
    const db = new FakeDb();
    const a = device(db);
    const b = device(db);
    await b.svc.update({ name: 'Old' });
    await new Promise((r) => setTimeout(r, 5));
    await a.svc.update({ name: 'New' });
    await b.svc.sync();
    expect(b.svc.get().name).toBe('New');
  });

  it('member faces carry name and look; failures fall back to plain labels', async () => {
    const db = new FakeDb();
    db.faces = [{ userId: 'u2', name: 'Ana', avatar: 'explorer', skin: 'warm' }];
    const d = device(db);
    const faces = await d.svc.faces('trip');
    expect(memberLabel(faces.get('u2'), 'u2', 'u1')).toBe('Ana');
    expect(memberLabel(faces.get('u1'), 'u1', 'u1')).toBe('You');
    expect(memberLabel(undefined, 'u3', 'u1')).toBe('A trip member');
    db.down = true;
    expect((await d.svc.faces('trip')).size).toBe(0);
  });

  it('reads the older bare name and passport record', () => {
    const mem = { v: JSON.stringify({ name: 'Sam', passport: 'UK' }) };
    const c = new LocalProfileCache('k', { getItem: () => mem.v, setItem: (_k, v) => { mem.v = v; } });
    expect(c.load()?.profile).toMatchObject({ name: 'Sam', passport: 'UK' });
  });

  // --- New tests for the cleared-field fix (gap 1) ---

  it('clearing home currency sends null to the server row, not omitting the field', async () => {
    const db = new FakeDb();
    const d = device(db);
    await d.svc.update({ homeCurrency: 'EUR' });
    expect(db.rows.get('u1')?.homeCurrency).toBe('EUR');
    await d.svc.update({ homeCurrency: '' });
    // The profile reports empty
    expect(d.svc.get().homeCurrency).toBe('');
    // The raw row sent null, not omitted
    expect(db.rawRows.get('u1')?.home_currency).toBeNull();
  });

  it('clearing traveler look sends null to the server row', async () => {
    const db = new FakeDb();
    const d = device(db);
    await d.svc.update({ avatar: 'explorer', skin: 'warm' });
    expect(db.rows.get('u1')?.avatar).toBe('explorer');
    await d.svc.update({ avatar: '', skin: '' });
    expect(d.svc.get().avatar).toBe('');
    expect(db.rawRows.get('u1')?.traveler_look).toBeNull();
  });

  it('a cleared currency on device A propagates to device B after sync', async () => {
    const db = new FakeDb();
    const a = device(db);
    const b = device(db);
    await a.svc.update({ homeCurrency: 'USD' });
    await b.svc.sync();
    expect(b.svc.get().homeCurrency).toBe('USD');
    await new Promise((r) => setTimeout(r, 5));
    await a.svc.update({ homeCurrency: '' });
    await b.svc.sync();
    expect(b.svc.get().homeCurrency).toBe('');
  });

  // --- New test for profileToRow null mapping ---

  it('profileToRow sends null for empty homeCurrency and empty avatar', () => {
    const row = profileToRow('u1', {
      name: 'Sam',
      passport: '',
      homeCurrency: '',
      avatar: '',
      skin: '',
      pacing: 'balanced',
      updatedAt: '2026-12-18T00:00:00Z',
    });
    expect(row.home_currency).toBeNull();
    expect(row.traveler_look).toBeNull();
    // Non-empty values are sent as values
    const row2 = profileToRow('u1', {
      name: 'Sam',
      passport: '',
      homeCurrency: 'GBP',
      avatar: 'fox',
      skin: 'warm',
      pacing: 'tight',
      updatedAt: '2026-12-18T00:00:00Z',
    });
    expect(row2.home_currency).toBe('GBP');
    expect(row2.traveler_look).toBe('{"avatar":"fox","skin":"warm"}');
  });
});
