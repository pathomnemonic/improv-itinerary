import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { ESSENTIALS_CONTENT } from '../src/data/essentials-content';

test('store listing country count matches the Essentials data', () => {
  const n = Object.keys(ESSENTIALS_CONTENT).length;
  const listing = readFileSync('docs/store-listing.md', 'utf8');
  expect(listing).toContain(n + ' countries');
});

test('store listing mentions Improv Pro', () => {
  const listing = readFileSync('docs/store-listing.md', 'utf8');
  expect(listing).toContain('Improv Pro');
});

test('store listing Purchases row is settled', () => {
  const listing = readFileSync('docs/store-listing.md', 'utf8');
  expect(listing).not.toContain('Whatever the Pro tier uses, once decided');
  expect(listing).toContain('Subscription status');
});

test('store listing review notes answer the two 2.1 questions', () => {
  const listing = readFileSync('docs/store-listing.md', 'utf8');
  expect(listing).toContain('not restricted');
  expect(listing).toContain('not pre-approved');
  expect(listing).toContain('general consumer travel planner');
  expect(listing).toContain('not built for a specific business or organization');
});

test('store listing review notes name the two subscription products', () => {
  const listing = readFileSync('docs/store-listing.md', 'utf8');
  expect(listing).toContain('com.improvitinerary.app.pro.monthly');
  expect(listing).toContain('com.improvitinerary.app.pro.annual');
});

test('store listing review notes mention restore purchases', () => {
  const listing = readFileSync('docs/store-listing.md', 'utf8');
  expect(listing).toContain('Restore purchases');
});
