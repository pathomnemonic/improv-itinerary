import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { ESSENTIALS_CONTENT } from '../src/data/essentials-content';

test('store listing country count matches the Essentials data', () => {
  const n = Object.keys(ESSENTIALS_CONTENT).length;
  const listing = readFileSync('docs/store-listing.md', 'utf8');
  expect(listing).toContain(n + ' countries');
});
