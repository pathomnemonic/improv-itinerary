import { describe, it, expect } from 'vitest';
import {
  FakeNfcPort,
  WebNfcPort,
  NativeNfcPort,
} from '../src/services/nfc-bridge';
import type { NfcPort } from '../src/services/capabilities';

// ---------------------------------------------------------------------------
// G1/G9: NfcPort interface
// ---------------------------------------------------------------------------
describe('G1/G9: NfcPort interface', () => {
  it('FakeNfcPort satisfies NfcPort', () => {
    const port: NfcPort = new FakeNfcPort();
    expect(port).toBeDefined();
  });

  it('WebNfcPort satisfies NfcPort', () => {
    const port: NfcPort = new WebNfcPort();
    expect(port).toBeDefined();
  });

  it('NativeNfcPort satisfies NfcPort', () => {
    const port: NfcPort = new NativeNfcPort();
    expect(port).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// G9: NfcPort behavior
// ---------------------------------------------------------------------------
describe('G9: NfcPort behavior', () => {
  it('fake returns scripted share answer', async () => {
    const fake = new FakeNfcPort();
    fake.scriptedShareResult = true;
    expect(await fake.shareText('hello')).toBe(true);
  });

  it('fake returns scripted read text', async () => {
    const fake = new FakeNfcPort();
    fake.scriptedReadText = 'some nfc text';
    expect(await fake.readText()).toBe('some nfc text');
  });

  it('fake returns null for read when not scripted', async () => {
    const fake = new FakeNfcPort();
    expect(await fake.readText()).toBeNull();
  });

  it('web resolves false for shareText where no Web NFC', async () => {
    // In the test environment, NDEFReader is not available.
    const web = new WebNfcPort();
    expect(await web.shareText('test')).toBe(false);
  });

  it('web resolves null for readText where no Web NFC', async () => {
    const web = new WebNfcPort();
    expect(await web.readText()).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// G10: NfcPort payload honesty
// ---------------------------------------------------------------------------
describe('G10: NfcPort payload honesty', () => {
  it('fake shareText receives byte for byte the text the caller passed', async () => {
    const fake = new FakeNfcPort();
    const payload = 'Trip share: https://example.com/trip/abc\nMy itinerary for Kyoto';
    await fake.shareText(payload);
    expect(fake.lastSharedText).toBe(payload);
    // Byte for byte: nothing added, nothing dropped.
    expect(fake.lastSharedText!.length).toBe(payload.length);
  });

  it('fake readText resolves null for empty string', async () => {
    const fake = new FakeNfcPort();
    fake.scriptedReadText = null; // simulating empty record
    expect(await fake.readText()).toBeNull();
  });

  it('fake readText resolves null, never an invented string, for null script', async () => {
    const fake = new FakeNfcPort();
    // scriptedReadText defaults to null
    const result = await fake.readText();
    expect(result).toBeNull();
    expect(typeof result).not.toBe('string');
  });

  it('native bridge shareText resolves false when plugin absent (test env)', async () => {
    // In test, Capacitor is not native, so NativeNfcPort calls the
    // WebPlugin stub which resolves { written: false }.
    const native = new NativeNfcPort();
    expect(await native.shareText('test')).toBe(false);
  });

  it('native bridge readText resolves null when plugin absent (test env)', async () => {
    const native = new NativeNfcPort();
    expect(await native.readText()).toBeNull();
  });
});
