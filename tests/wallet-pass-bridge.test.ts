import { describe, it, expect } from 'vitest';
import {
  WebWalletPassPort,
  FakeWalletPassPort,
} from '../src/services/wallet-pass-bridge';
import type { WalletPassPort } from '../src/services/capabilities';

// ---------------------------------------------------------------------------
// G1 / G5: Interface compile time check and WalletPassPort behavior
// ---------------------------------------------------------------------------
describe('G1/G5: WalletPassPort', () => {
  it('WebWalletPassPort satisfies WalletPassPort', () => {
    const port: WalletPassPort = new WebWalletPassPort();
    expect(port).toBeDefined();
  });

  it('FakeWalletPassPort satisfies WalletPassPort', () => {
    const port: WalletPassPort = new FakeWalletPassPort();
    expect(port).toBeDefined();
  });

  it('web resolves false for a Blob', async () => {
    const port = new WebWalletPassPort();
    const blob = new Blob(['test'], { type: 'application/vnd.apple.pkpass' });
    expect(await port.add(blob)).toBe(false);
  });

  it('web resolves false for a string (JWT)', async () => {
    const port = new WebWalletPassPort();
    expect(await port.add('eyJhbGciOiJSUzI1NiJ9.test')).toBe(false);
  });

  it('fake returns scripted accepted true', async () => {
    const fake = new FakeWalletPassPort();
    fake.scriptedAccepted = true;
    expect(await fake.add('jwt-token')).toBe(true);
  });

  it('fake returns scripted accepted false', async () => {
    const fake = new FakeWalletPassPort();
    fake.scriptedAccepted = false;
    expect(await fake.add(new Blob(['test']))).toBe(false);
  });

  it('fake records the payload', async () => {
    const fake = new FakeWalletPassPort();
    const blob = new Blob(['pass-data']);
    await fake.add(blob);
    expect(fake.lastPayload).toBe(blob);
  });
});
