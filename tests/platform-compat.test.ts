import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { timeoutAfter } from '../src/services/supabase-client';

// The oldest WebView the app promises to run in: iOS 16.4 (Safari 16.4). Android's System WebView
// is updated through Play, and minSdk 26 phones normally carry a Chromium well past 111.
const pbx = readFileSync('ios/App/App.xcodeproj/project.pbxproj', 'utf8');

function files(dir: string, ext: string[], out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) files(p, ext, out);
    else if (ext.some((e) => p.endsWith(e))) out.push(p);
  }
  return out;
}
const code = files('src', ['.ts', '.css']).map((f) => ({ f, s: readFileSync(f, 'utf8') }));

describe('platform floor', () => {
  it('declares an iOS minimum the CSS and JS can really run on (16.4 or later)', () => {
    const targets = [...pbx.matchAll(/IPHONEOS_DEPLOYMENT_TARGET = ([\d.]+);/g)].map((m) => parseFloat(m[1]));
    expect(targets.length).toBeGreaterThan(0);
    for (const t of targets) expect(t).toBeGreaterThanOrEqual(16.4);
  });
  it('uses no web API newer than that floor without a feature check', () => {
    // Each of these arrived after Safari 16.4. Add a typeof guard and a fallback, or do not use it.
    const tooNew = ['Promise.withResolvers', 'Object.groupBy', 'Map.groupBy', 'Array.fromAsync', '.isDisjointFrom(', '@starting-style', 'Intl.DurationFormat', 'URL.canParse', 'toSorted(', 'toSpliced(', 'toReversed('];
    const hits: string[] = [];
    for (const { f, s } of code) for (const t of tooNew) if (s.includes(t)) hits.push(f + ': ' + t);
    expect(hits).toEqual([]);
  });
  it('guards the two newer APIs that stay in use', () => {
    const net = readFileSync('src/services/supabase-client.ts', 'utf8');
    expect(net).toContain("typeof AbortSignal.any === 'function'");
    expect(net).toContain("typeof AbortSignal.timeout === 'function'");
    expect(code.find((c) => c.f.endsWith('family-builder.ts'))!.s).not.toContain('structuredClone(');
  });
});

describe('timeoutAfter', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it('still times out where AbortSignal.timeout does not exist', () => {
    vi.useFakeTimers();
    const orig = AbortSignal.timeout;
    (AbortSignal as { timeout?: unknown }).timeout = undefined;
    try {
      const sig = timeoutAfter(1000);
      expect(sig.aborted).toBe(false);
      vi.advanceTimersByTime(1001);
      expect(sig.aborted).toBe(true);
    } finally {
      (AbortSignal as { timeout?: unknown }).timeout = orig;
    }
  });
  it('uses the platform version when present', () => {
    expect(timeoutAfter(5000).aborted).toBe(false);
  });
});
