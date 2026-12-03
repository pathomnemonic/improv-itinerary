// The on device scoring harness (src/dev/ondevice-score.ts) is a dev
// tool, not a feature: a production build must neither bundle it nor
// leave the ?ondevice-score=1 gate reachable in the shipped app. The
// gate in src/main.ts rests on import.meta.env.VITE_ONDEVICE_SCORE,
// an opt in only the dev:ondevice and build:ondevice package scripts
// set. An import.meta.env.DEV gate would not do: vite folds DEV from
// the caller's NODE_ENV, so a stray NODE_ENV=test leaked the harness
// into a "production" bundle before this pin existed. These tests
// therefore build twice, once with NODE_ENV=production and once with
// a hostile NODE_ENV=test, and require both outputs clean. The build
// half runs real vite production builds into temp dirs; it is slow
// on purpose and carries its own timeout.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function expectBuildClean(nodeEnv: string): void {
  const outDir = mkdtempSync(join(tmpdir(), 'improv-prod-build-'));
  try {
    execFileSync('npx', ['vite', 'build', '--outDir', outDir], {
      cwd: root,
      stdio: 'pipe',
      env: { ...process.env, NODE_ENV: nodeEnv },
    });
    const assets = readdirSync(join(outDir, 'assets'));
    expect(assets.some((f) => /^ondevice-score-.*\.js$/.test(f))).toBe(false);
    for (const f of assets) {
      if (!f.endsWith('.js')) continue;
      const body = readFileSync(join(outDir, 'assets', f), 'utf8');
      expect(body.includes('ondevice-score'), f).toBe(false);
    }
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}

describe('dev harness production guard', () => {
  it('main.ts gates the harness import behind the VITE_ONDEVICE_SCORE opt in', () => {
    const main = readFileSync(join(root, 'src/main.ts'), 'utf8');
    const gate = main.indexOf('import.meta.env.VITE_ONDEVICE_SCORE');
    const imp = main.indexOf("import('./dev/ondevice-score')");
    expect(gate).toBeGreaterThanOrEqual(0);
    // The dynamic import sits inside the gated branch, never outside it.
    expect(imp).toBeGreaterThan(gate);
  });

  it(
    'production builds emit no harness chunk and no gate, whatever NODE_ENV says',
    { timeout: 300_000 },
    () => {
      expectBuildClean('production');
      expectBuildClean('test');
    },
  );
});
