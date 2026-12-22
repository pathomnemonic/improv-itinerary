import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { askThen, type AskDeps } from '../src/core/permission-ask';
import { FakePermissionsPort } from '../src/services/permissions';

const deps = (port: FakePermissionsPort, yes: boolean): AskDeps => {
  const mem = new Map<string, string>();
  return { port, store: { get: (k) => mem.get(k) ?? null, set: (k, v) => void mem.set(k, v) }, now: () => 1_000_000, confirmValue: async () => yes };
};

describe('location is asked for in context', () => {
  it('a no to the value sheet never reads the position, and the caller gets no fix', async () => {
    let read = 0;
    const r = await askThen('location', deps(new FakePermissionsPort({ location: 'prompt' }), false), async () => { read++; return true; });
    expect(r.ok).toBe(false);
    expect(read).toBe(0);
  });
  it('already allowed reads the position without a sheet', async () => {
    let read = 0;
    const r = await askThen('location', deps(new FakePermissionsPort({ location: 'granted' }), false), async () => { read++; return true; });
    expect(r.ok).toBe(true);
    expect(read).toBe(1);
  });
  it('every explicit position read in the app goes through the value-first ask', () => {
    const src = readFileSync('src/ui/app.ts', 'utf8');
    expect(src).toContain("askThenRun('location'");
    expect(src).toContain('this.positionInContext(read)');
    expect(src).toContain('getFix: (): Promise<GeoPoint | null> =>\n            this.positionInContext(');
  });
});
