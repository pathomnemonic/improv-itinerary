import { describe, expect, it } from 'vitest';
import { encodeQr, qrSvg, QR_MAX_BYTES } from '../src/core/qr';
import { inviteUrl } from '../src/ui/invite-qr';

describe('qr encoder', () => {
  it('picks the smallest version that fits', () => {
    expect(encodeQr('hello')!.length).toBe(21);
    expect(encodeQr('x'.repeat(26))!.length).toBe(25);
    expect(encodeQr('x'.repeat(QR_MAX_BYTES))!.length).toBe(57);
  });
  it('refuses text that is too long', () => {
    expect(encodeQr('x'.repeat(QR_MAX_BYTES + 1))).toBeNull();
  });
  it('draws the three finder patterns and the dark module', () => {
    const g = encodeQr('https://example.test/#/join/abc')!;
    const n = g.length;
    for (const [r, c] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
      expect(g[r][c]).toBe(true);
      expect(g[r + 3][c + 3]).toBe(true);
      expect(g[r + 1][c + 1]).toBe(false);
    }
    expect(g[n - 8][8]).toBe(true);
  });
  it('is deterministic and renders svg with an accessible label', () => {
    const a = qrSvg(encodeQr('same')!, 'a code');
    expect(a).toBe(qrSvg(encodeQr('same')!, 'a code'));
    expect(a).toContain('aria-label="a code"');
  });
  it('builds the invite url from the hash route', () => {
    expect(inviteUrl('https://x.test/app/', '/join/t')).toBe('https://x.test/app/#/join/t');
  });
});
