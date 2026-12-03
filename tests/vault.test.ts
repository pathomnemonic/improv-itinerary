import { describe, it, expect, beforeEach } from 'vitest';
import {
  EngineVaultService,
  type StoragePort,
  type StoredBlob,
  type VaultDocument,
  type VaultEngine,
} from '../src/services/vault';

// Fake in memory engine behind the same VaultEngine interface.
class MemoryVaultEngine implements VaultEngine {
  entries = new Map<string, { doc: VaultDocument; data: StoredBlob }>();

  async put(doc: VaultDocument, data: StoredBlob): Promise<void> {
    this.entries.set(doc.id, {
      doc: { ...doc },
      data: { bytes: data.bytes.slice(0), type: data.type },
    });
  }

  async get(id: string): Promise<{ doc: VaultDocument; data: StoredBlob } | null> {
    const e = this.entries.get(id);
    if (!e) return null;
    return { doc: { ...e.doc }, data: { bytes: e.data.bytes.slice(0), type: e.data.type } };
  }

  async listByTrip(tripId: string): Promise<VaultDocument[]> {
    return [...this.entries.values()]
      .filter((e) => e.doc.tripId === tripId)
      .map((e) => ({ ...e.doc }));
  }

  async remove(id: string): Promise<void> {
    this.entries.delete(id);
  }
}

class FakeStorage implements StoragePort {
  persistCalls = 0;
  granted = false;
  async persist(): Promise<boolean> {
    this.persistCalls++;
    this.granted = true;
    return true;
  }
  async persisted(): Promise<boolean> {
    return this.granted;
  }
  async estimate(): Promise<{ usage?: number; quota?: number }> {
    return { usage: 0, quota: 1_000_000 };
  }
}

function blobOf(bytes: number[], type = 'application/pdf'): Blob {
  return new Blob([new Uint8Array(bytes)], { type });
}

async function bytesOf(blob: Blob): Promise<number[]> {
  return Array.from(new Uint8Array(await blob.arrayBuffer()));
}

describe('vault', () => {
  let engine: MemoryVaultEngine;
  let storage: FakeStorage;
  let vault: EngineVaultService;

  beforeEach(() => {
    engine = new MemoryVaultEngine();
    storage = new FakeStorage();
    let tick = 0;
    vault = new EngineVaultService({
      engine,
      storage,
      now: () => new Date(Date.UTC(2025, 0, 1, 0, 0, tick++)).toISOString(),
    });
  });

  it('attach then list then open round trips the bytes', async () => {
    const original = [0, 1, 2, 250, 255, 37, 80, 68, 70];
    const doc = await vault.attach(blobOf(original), {
      tripId: 'trip_a',
      itemId: 'item_flight',
      name: 'boarding-pass.pdf',
      createdBy: 'user_1',
    });

    const listed = await vault.list({ tripId: 'trip_a' });
    expect(listed).toHaveLength(1);
    expect(listed[0]).toEqual(doc);
    expect(listed[0]).toMatchObject({
      tripId: 'trip_a',
      dayId: null,
      itemId: 'item_flight',
      name: 'boarding-pass.pdf',
      mimeType: 'application/pdf',
      sizeBytes: original.length,
    });

    const opened = await vault.open(doc.id);
    expect(opened.type).toBe('application/pdf');
    expect(await bytesOf(opened)).toEqual(original);
  });

  it('delete removes the document and leaves others', async () => {
    const keep = await vault.attach(blobOf([1]), { tripId: 'trip_a', name: 'keep', createdBy: 'u' });
    const gone = await vault.attach(blobOf([2]), { tripId: 'trip_a', name: 'gone', createdBy: 'u' });

    await vault.delete(gone.id);

    const ids = (await vault.list({ tripId: 'trip_a' })).map((d) => d.id);
    expect(ids).toEqual([keep.id]);
    await expect(vault.open(gone.id)).rejects.toThrow();
    expect(await bytesOf(await vault.open(keep.id))).toEqual([1]);
    await expect(vault.delete(gone.id)).resolves.toBeUndefined();
  });

  it('documentForItem does not fall back to a document linked to another item', async () => {
    const doc = await vault.attach(blobOf([1, 2, 3]), {
      tripId: 't1',
      itemId: 'item_a',
      name: 'pass.pdf',
      createdBy: 'u',
    });
    // Unlinked: the itemId fallback finds it for its own item.
    expect((await vault.documentForItem('t1', 'item_a'))?.id).toBe(doc.id);
    // Once linked to another item, the fallback must not serve it for
    // the original item; the explicit link owns it now.
    await vault.linkDocumentToItem(doc.id, 'item_b');
    expect(await vault.documentForItem('t1', 'item_a')).toBeNull();
    expect((await vault.documentForItem('t1', 'item_b'))?.id).toBe(doc.id);
  });

  it('listing filters by trip and by item', async () => {
    const a1 = await vault.attach(blobOf([1]), { tripId: 'trip_a', itemId: 'item_1', name: 'a1', createdBy: 'u' });
    const a2 = await vault.attach(blobOf([2]), { tripId: 'trip_a', itemId: 'item_2', name: 'a2', createdBy: 'u' });
    const a3 = await vault.attach(blobOf([3]), { tripId: 'trip_a', name: 'a3', createdBy: 'u' });
    const b1 = await vault.attach(blobOf([4]), { tripId: 'trip_b', itemId: 'item_1', name: 'b1', createdBy: 'u' });

    expect((await vault.list({ tripId: 'trip_a' })).map((d) => d.id)).toEqual([a1.id, a2.id, a3.id]);
    expect((await vault.list({ tripId: 'trip_b' })).map((d) => d.id)).toEqual([b1.id]);
    expect((await vault.list({ tripId: 'trip_a', itemId: 'item_1' })).map((d) => d.id)).toEqual([a1.id]);
    expect((await vault.list({ tripId: 'trip_b', itemId: 'item_1' })).map((d) => d.id)).toEqual([b1.id]);
    expect(await vault.list({ tripId: 'trip_c' })).toEqual([]);
  });

  it('requests persistence on first attach only and reports it', async () => {
    expect((await vault.storageStatus()).persisted).toBe(false);
    await vault.attach(blobOf([1]), { tripId: 'trip_a', name: 'x', createdBy: 'u' });
    await vault.attach(blobOf([2]), { tripId: 'trip_a', name: 'y', createdBy: 'u' });
    expect(storage.persistCalls).toBe(1);
    const status = await vault.storageStatus();
    expect(status).toMatchObject({ supported: true, persisted: true, persistRequested: true });
  });
});

describe('vault attach hardening (panel 22)', () => {
  let engine: MemoryVaultEngine;
  let vault: EngineVaultService;

  beforeEach(() => {
    engine = new MemoryVaultEngine();
    vault = new EngineVaultService({ engine, storage: undefined });
  });

  const text = (s: string) => new TextEncoder().encode(s);

  it('refuses a script capable declared type', async () => {
    const html = new Blob([text('<html><script>alert(1)</script></html>')], { type: 'text/html' });
    await expect(vault.attach(html, { tripId: 't', name: 'pass.html', createdBy: 'u' })).rejects.toThrow();
    const svg = new Blob([text('<svg onload="alert(1)"/>')], { type: 'image/svg+xml' });
    await expect(vault.attach(svg, { tripId: 't', name: 'pass.svg', createdBy: 'u' })).rejects.toThrow();
    expect(engine.entries.size).toBe(0);
  });

  it('refuses markup bytes hiding under an innocent type', async () => {
    const disguised = new Blob([text('  <html><body>x</body></html>')], { type: 'application/pdf' });
    await expect(
      vault.attach(disguised, { tripId: 't', name: 'pass.pdf', createdBy: 'u' }),
    ).rejects.toThrow();
    expect(engine.entries.size).toBe(0);
  });

  it('stores the sniffed type when the declared type lies', async () => {
    const pdfBytes = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34];
    const doc = await vault.attach(blobOf(pdfBytes, 'image/png'), {
      tripId: 't',
      name: 'ticket.png',
      createdBy: 'u',
    });
    expect(doc.mimeType).toBe('application/pdf');
    const opened = await vault.open(doc.id);
    expect(opened.type).toBe('application/pdf');
  });

  it('refuses a document over the size cap', async () => {
    const big = new Blob([new Uint8Array(15 * 1024 * 1024 + 1)], { type: 'application/pdf' });
    await expect(vault.attach(big, { tripId: 't', name: 'big.pdf', createdBy: 'u' })).rejects.toThrow(
      /too large/,
    );
  });

  it('caps names at 120 code points without splitting a surrogate pair', async () => {
    // 119 BMP characters then an astral character: a UTF-16 unit slice
    // at 120 would keep only the emoji's high surrogate.
    const name = 'a'.repeat(119) + '\u{1F600}' + 'trailing';
    const doc = await vault.attach(blobOf([1, 2, 3]), {
      tripId: 't',
      name,
      createdBy: 'u',
    });
    expect([...doc.name]).toHaveLength(120);
    expect(doc.name.endsWith('\u{1F600}')).toBe(true);
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(doc.name)).toBe(false);
  });

  it('strips bidi and control characters from names and caps the length', async () => {
    const doc = await vault.attach(blobOf([1, 2, 3]), {
      tripId: 't',
      name: 'pass‮gpj.exe' + 'x'.repeat(200),
      createdBy: 'u',
    });
    expect(doc.name).not.toContain('‮');
    expect(doc.name.length).toBeLessThanOrEqual(120);
  });

  const utf16 = (s: string, littleEndian: boolean): Uint8Array<ArrayBuffer> => {
    const bytes: number[] = littleEndian ? [0xff, 0xfe] : [0xfe, 0xff];
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (littleEndian) bytes.push(c & 0xff, c >> 8);
      else bytes.push(c >> 8, c & 0xff);
    }
    return new Uint8Array(bytes);
  };

  it('refuses UTF-16 markup declared as an innocent type at attach', async () => {
    const le = new Blob([utf16('<svg onload="alert(1)"/>', true)], { type: 'text/xml' });
    await expect(vault.attach(le, { tripId: 't', name: 'pass.xml', createdBy: 'u' })).rejects.toThrow(
      /web page/,
    );
    const be = new Blob([utf16('  <html><body>x</body></html>', false)], { type: 'text/xml' });
    await expect(vault.attach(be, { tripId: 't', name: 'pass.xml', createdBy: 'u' })).rejects.toThrow(
      /web page/,
    );
    expect(engine.entries.size).toBe(0);
  });

  it('serves pre-seeded UTF-16 markup back as a plain download', async () => {
    const bytes = utf16('<html><body>x</body></html>', true);
    const legacy: VaultDocument = {
      id: 'doc_utf16',
      tripId: 't',
      dayId: null,
      itemId: null,
      name: 'old.xml',
      mimeType: 'text/xml',
      sizeBytes: bytes.byteLength,
      createdBy: 'u',
      createdAtISO: '2026-01-01T00:00:00Z',
    };
    await engine.put(legacy, { bytes: bytes.buffer as ArrayBuffer, type: 'text/xml' });
    const opened = await vault.open('doc_utf16');
    expect(opened.type).toBe('application/octet-stream');
  });

  it('still attaches and opens UTF-16 text that is not markup', async () => {
    const plain = new Blob([utf16('Boarding notes for the trip', true)], { type: 'text/plain' });
    const doc = await vault.attach(plain, { tripId: 't', name: 'notes.txt', createdBy: 'u' });
    expect(doc.mimeType).toBe('text/plain');
    const opened = await vault.open(doc.id);
    expect(opened.type).toBe('text/plain');
  });

  it('serves a legacy script typed document back as a plain download', async () => {
    const legacy: VaultDocument = {
      id: 'doc_legacy',
      tripId: 't',
      dayId: null,
      itemId: null,
      name: 'old.html',
      mimeType: 'text/html',
      sizeBytes: 4,
      createdBy: 'u',
      createdAtISO: '2026-01-01T00:00:00Z',
    };
    await engine.put(legacy, { bytes: new Uint8Array([1, 2, 3, 4]).buffer, type: 'text/html' });
    const opened = await vault.open('doc_legacy');
    expect(opened.type).toBe('application/octet-stream');
  });
});
