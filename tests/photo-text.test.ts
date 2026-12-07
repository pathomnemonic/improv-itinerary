import { describe, expect, it } from 'vitest';
import { BrowserPhotoTextReader, orderDetectedText } from '../src/services/photo-text';

describe('photo text', () => {
  it('puts detected text in reading order and joins a line', () => {
    const text = orderDetectedText([
      { rawValue: 'Hotel Sol', boundingBox: { x: 200, y: 52, width: 80, height: 20 } },
      { rawValue: 'Day 1', boundingBox: { x: 10, y: 10, width: 60, height: 20 } },
      { rawValue: 'Check in', boundingBox: { x: 10, y: 50, width: 80, height: 20 } },
      { rawValue: '  ', boundingBox: { x: 0, y: 0, width: 1, height: 1 } },
    ]);
    expect(text).toBe('Day 1\nCheck in Hotel Sol');
  });
  it('says plainly when this device cannot read a photo', async () => {
    const r = new BrowserPhotoTextReader();
    expect(r.available()).toBe(false);
    await expect(r.read(new Blob(['x']))).rejects.toThrow(/cannot read text/);
  });
});
