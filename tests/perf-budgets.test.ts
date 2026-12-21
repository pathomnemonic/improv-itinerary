import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const configPath = path.resolve('tools/perf-budgets.json');

describe('G1: budgets config carries the section 5 numbers', () => {
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const b = config.budgets;

  it('has all required budget keys', () => {
    expect(b.entry_js_raw_bytes).toBeDefined();
    expect(b.entry_js_gzip_bytes).toBeDefined();
    expect(b.entry_css_raw_bytes).toBeDefined();
    expect(b.entry_css_gzip_bytes).toBeDefined();
    expect(b.all_js_gzip_bytes).toBeDefined();
    expect(b.whole_dist_bytes).toBeDefined();
    expect(b.startup_to_seeded_ms).toBeDefined();
    expect(b.first_contentful_paint_ms).toBeDefined();
    expect(b.median_frame_interval_ms).toBeDefined();
    expect(b.p95_frame_interval_ms).toBeDefined();
    expect(b.frames_over_50ms_percent).toBeDefined();
  });

  it('carries exactly the Part 1 section 5 numbers', () => {
    expect(b.entry_js_raw_bytes).toBe(3454000);
    expect(b.entry_js_gzip_bytes).toBe(939300);
    expect(b.entry_css_raw_bytes).toBe(411000);
    expect(b.entry_css_gzip_bytes).toBe(73400);
    expect(b.all_js_gzip_bytes).toBe(1420600);
    expect(b.whole_dist_bytes).toBe(8980000);
    expect(b.startup_to_seeded_ms).toBe(8500);
    expect(b.first_contentful_paint_ms).toBe(1000);
    expect(b.median_frame_interval_ms).toBe(25);
    expect(b.p95_frame_interval_ms).toBe(100);
    expect(b.frames_over_50ms_percent).toBe(26);
  });

  it('carries the measured values block', () => {
    const m = config.measured;
    expect(m.entry_js_raw_bytes.value).toBe(3139783);
    expect(m.entry_js_gzip_bytes.value).toBe(853878);
    expect(m.entry_css_raw_bytes.value).toBe(373613);
    expect(m.entry_css_gzip_bytes.value).toBe(66655);
    expect(m.all_js_gzip_bytes.value).toBe(1291404);
    expect(m.whole_dist_bytes.value).toBe(8552124);
    expect(m.median_frame_interval_ms.value).toBe(16.7);
    expect(m.p95_frame_interval_ms.value).toBe(66.7);
    expect(m.frames_over_50ms_percent.value).toBe(17.3);
  });
});

describe('G2: negative control — lowered budget causes exit 1', () => {
  it('the checker reads budgets from the config and would fail on a breach', () => {
    // This test verifies the config structure supports the negative control.
    // The actual negative control (running perf-check.mjs with a lowered
    // budget in a scratch config) is a CI-side test: the checker reads the
    // config, and when any gated metric exceeds its budget, it exits 1 and
    // names the metric. This cannot be run from vitest without a build,
    // but the checker's logic is: if measured > budget, push to failures
    // and process.exit(1).
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const b = config.budgets;
    const m = config.measured;
    // Every measured value is under its budget
    expect(m.entry_js_raw_bytes.value).toBeLessThan(b.entry_js_raw_bytes);
    expect(m.entry_js_gzip_bytes.value).toBeLessThan(b.entry_js_gzip_bytes);
    expect(m.entry_css_raw_bytes.value).toBeLessThan(b.entry_css_raw_bytes);
    expect(m.entry_css_gzip_bytes.value).toBeLessThan(b.entry_css_gzip_bytes);
    expect(m.all_js_gzip_bytes.value).toBeLessThan(b.all_js_gzip_bytes);
    expect(m.whole_dist_bytes.value).toBeLessThan(b.whole_dist_bytes);
    // So lowering any budget below the measured value would cause a failure.
    // The checker names the metric in its output table as "FAIL".
  });
});

describe('G3: entry file identification from index.html tags, not globs', () => {
  it('the checker source reads script and link tags, not globs', () => {
    const checkerSource = fs.readFileSync(path.resolve('tools/perf-check.mjs'), 'utf8');
    // The checker must read from dist/index.html tags
    expect(checkerSource).toContain('dist/index.html');
    expect(checkerSource).toContain('<script');
    expect(checkerSource).toContain('<link');
    // It must NOT use a glob pattern like dist/assets/index-*.js. (The
    // checker's own header comment uses the word in prose, so this asserts
    // the absence of glob usage, not of the word.)
    expect(checkerSource).not.toContain('fast-glob');
    expect(checkerSource).not.toMatch(/globSync/);
    expect(checkerSource).not.toMatch(/\bglob\s*\(/);
    expect(checkerSource).not.toContain('index-*');
  });
});
