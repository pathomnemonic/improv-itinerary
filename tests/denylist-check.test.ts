import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const run = (stdin: string, args: string[] = []) =>
  spawnSync('node', ['scripts/denylist-check.mjs', ...args], { input: stdin, encoding: 'utf8' });

describe('hashed denylist', () => {
  it('ships a non empty list of hashes only', () => {
    const lines = readFileSync('scripts/denylist.sha256', 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(l).toMatch(/^[0-9a-f]{64}$/);
  });
  it('hashes a token the way the list does', () => {
    const out = run('', ['--hash', 'Abc']).stdout.trim();
    expect(out).toBe(createHash('sha256').update('abc').digest('hex'));
  });
  it('passes ordinary text', () => {
    expect(run('A trip to Lisbon for the owner, contact support@example.com').status).toBe(0);
  });
  it('catches a denied token in any case, possessive, or inside an address', () => {
    const sha = (t: string) => createHash('sha256').update(t).digest('hex');
    const dir = mkdtempSync(join(tmpdir(), 'deny-'));
    const list = join(dir, 'list.sha256');
    writeFileSync(list, sha('zorblax') + '\n' + sha('zorblax@example.test') + '\n');
    const env = { ...process.env, DENYLIST_FILE: list };
    const go = (t: string) => spawnSync('node', ['scripts/denylist-check.mjs'], { input: t, encoding: 'utf8', env });
    expect(go('Zorblax').status).toBe(1);
    expect(go("ZORBLAX's trip").status).toBe(1);
    expect(go('mail zorblax@example.test now').status).toBe(1);
    expect(go('nothing here').status).toBe(0);
  });
  it('refuses to run with a missing or empty list', () => {
    const dir = mkdtempSync(join(tmpdir(), 'deny-'));
    const env = { ...process.env, DENYLIST_FILE: join(dir, 'none') };
    expect(spawnSync('node', ['scripts/denylist-check.mjs'], { input: 'x', encoding: 'utf8', env }).status).toBe(2);
  });
});
