import { describe, expect, it } from 'vitest';
import { isTextLikeShareFile, takeNativeShares } from '../src/services/share-inbox';

describe('the native share inbox seam', () => {
  it('is empty without a plugin and never throws', async () => {
    expect(await takeNativeShares()).toEqual([]);
    const bad = { takeShared: async () => { throw new Error('x'); } };
    expect(await takeNativeShares(bad)).toEqual([]);
  });

  it('maps text, url and file items, decoding file bytes once', async () => {
    const shares = await takeNativeShares({
      takeShared: async () => ({
        items: [
          { kind: 'text', text: 'Booking ref inside' },
          { kind: 'url', url: 'https://maps.example/place' },
          { kind: 'file', name: 'booking.eml', mimeType: 'message/rfc822', base64: btoa('From: airline') },
          { kind: 'file', name: 'broken' },
          { kind: 'mystery', text: 'ignored' },
        ],
      }),
    });
    expect(shares).toHaveLength(3);
    expect(shares[0]).toEqual({ kind: 'text', text: 'Booking ref inside' });
    expect(shares[1]).toEqual({ kind: 'url', url: 'https://maps.example/place' });
    expect(shares[2].kind).toBe('file');
    expect(shares[2].file?.name).toBe('booking.eml');
    expect(shares[2].file?.type).toBe('message/rfc822');
    expect(await shares[2].file?.text()).toBe('From: airline');
  });

  it('treats booking shaped files as text and leaves images alone', () => {
    expect(isTextLikeShareFile(new File([''], 'booking.eml'))).toBe(true);
    expect(isTextLikeShareFile(new File([''], 'trip.ics'))).toBe(true);
    expect(isTextLikeShareFile(new File([''], 'notes.txt', { type: 'text/plain' }))).toBe(true);
    expect(isTextLikeShareFile(new File([''], 'photo.jpg', { type: 'image/jpeg' }))).toBe(false);
    expect(isTextLikeShareFile(new File([''], 'ticket.pdf', { type: 'application/pdf' }))).toBe(false);
  });
});
