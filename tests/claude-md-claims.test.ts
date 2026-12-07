import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { ONBOARDING_SLIDES } from '../src/ui/onboarding';
import { ESSENTIALS_CONTENT } from '../src/data/essentials-content';
import { GTFS_FEEDS } from '../src/data/gtfs-registry';

// CLAUDE.md and the launch readiness table state counts; keep them from drifting from the code.
const claude = readFileSync('CLAUDE.md', 'utf8');
const launch = readFileSync('docs/launch-readiness.md', 'utf8');
const words = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'];

test('onboarding slide count matches CLAUDE.md and the launch readiness table', () => {
  const n = ONBOARDING_SLIDES.length;
  expect(claude).toContain('Onboarding is ' + words[n].toLowerCase() + ' slides');
  expect(launch).toContain(words[n] + ' slide first run');
});
test('Essentials country count matches CLAUDE.md and the launch readiness table', () => {
  const n = Object.keys(ESSENTIALS_CONTENT).length;
  expect(claude).toContain('Essentials for ' + n + ' countries');
  expect(launch).toContain(n + ' countries');
});
test('CLAUDE.md names every city in the transit registry', () => {
  for (const f of GTFS_FEEDS) expect(claude).toContain(f.city === 'New York City' ? 'NYC' : f.city);
});
