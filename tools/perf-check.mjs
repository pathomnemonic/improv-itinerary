/* Performance budget checker for Improv Itinerary.

   Sizes: reads dist/index.html, identifies the entry JS and CSS from its
   <script> and <link> tags (never a glob guess), measures raw and gzip,
   all dist/assets/*.js gzip total, and whole dist bytes.

   Startup and frames (probe): builds the same serve assembly as the route
   smoke, serves it locally, and in Playwright Chromium at phone size with
   software GL measures startup (navigation to SEEDED, hash to Today,
   content visible) and frame intervals during a scroll probe.

   Run after a build:  node tools/perf-check.mjs
   Env: SERVE_DIR (default .ci-serve), RUNS (default 3), SKIP_PROBE=1 to
   check sizes only without the startup and frame probe. */

import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { execSync } from 'node:child_process';
import { createGzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { Writable } from 'node:stream';

const DIST = path.resolve('dist');
const SERVE_DIR = path.resolve(process.env.SERVE_DIR || '.ci-serve');
const RUNS = Number(process.env.RUNS) || 3;
const SKIP_PROBE = process.env.SKIP_PROBE === '1';
const TRIP = 'trip-sample-lisbon-porto';

const configPath = path.resolve('tools/perf-budgets.json');
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
const budgets = config.budgets;

// --- Helpers ---

async function gzipSize(filePath) {
  const input = fs.createReadStream(filePath);
  let size = 0;
  const counter = new Writable({
    write(chunk, _enc, cb) {
      size += chunk.length;
      cb();
    },
  });
  const gz = createGzip({ level: 9 });
  await pipeline(input, gz, counter);
  return size;
}

function walkDir(dir) {
  let total = 0;
  let count = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = walkDir(full);
      total += sub.total;
      count += sub.count;
    } else {
      total += fs.statSync(full).size;
      count++;
    }
  }
  return { total, count };
}

// --- Size checks ---

async function measureSizes() {
  const indexHtml = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');

  // Extract entry JS from <script type="module" ... src="...">
  let scriptMatch = indexHtml.match(/<script\b[^>]*\btype\s*=\s*["']module["'][^>]*\bsrc\s*=\s*["']([^"']+)["']/);
  if (!scriptMatch) {
    // Try the other attribute order
    const altMatch = indexHtml.match(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*\btype\s*=\s*["']module["']/);
    if (!altMatch) throw new Error('Cannot find the entry script tag in dist/index.html');
    scriptMatch = altMatch;
  }
  const entryJsRelative = scriptMatch[1].replace(/^\.?\//, '');
  const entryJsPath = path.join(DIST, entryJsRelative);

  // Extract entry CSS from <link rel="stylesheet" href="...">
  let cssMatch = indexHtml.match(/<link\b[^>]*\brel\s*=\s*["']stylesheet["'][^>]*\bhref\s*=\s*["']([^"']+)["']/);
  if (!cssMatch) {
    const altCss = indexHtml.match(/<link\b[^>]*\bhref\s*=\s*["']([^"']+\.css)["'][^>]*\brel\s*=\s*["']stylesheet["']/);
    if (!altCss) throw new Error('Cannot find the entry stylesheet tag in dist/index.html');
    cssMatch = altCss;
  }
  const entryCssRelative = cssMatch[1].replace(/^\.?\//, '');
  const entryCssPath = path.join(DIST, entryCssRelative);

  const entryJsRaw = fs.statSync(entryJsPath).size;
  const entryJsGzip = await gzipSize(entryJsPath);
  const entryCssRaw = fs.statSync(entryCssPath).size;
  const entryCssGzip = await gzipSize(entryCssPath);

  // All JS gzip: dist/assets/*.js (not .mjs, not .wasm)
  const assetsDir = path.join(DIST, 'assets');
  let allJsGzip = 0;
  const jsFiles = [];
  const nonJsNotes = [];
  if (fs.existsSync(assetsDir)) {
    for (const f of fs.readdirSync(assetsDir)) {
      const full = path.join(assetsDir, f);
      if (fs.statSync(full).isDirectory()) continue;
      if (f.endsWith('.js')) {
        const gz = await gzipSize(full);
        allJsGzip += gz;
        jsFiles.push(f);
      } else if (f.endsWith('.mjs')) {
        nonJsNotes.push(f + ' (.mjs, outside JS total)');
      } else if (f.endsWith('.wasm')) {
        nonJsNotes.push(f + ' (.wasm, outside JS total)');
      }
    }
  }

  // Whole dist
  const dist = walkDir(DIST);

  return {
    entryJsFile: entryJsRelative,
    entryCssFile: entryCssRelative,
    entryJsRaw,
    entryJsGzip,
    entryCssRaw,
    entryCssGzip,
    allJsGzip,
    jsFileCount: jsFiles.length,
    nonJsNotes,
    wholeDistBytes: dist.total,
    wholeDistFiles: dist.count,
  };
}

// --- Probe (startup and frames) ---

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
};

async function runProbe() {
  const require = createRequire(import.meta.url);
  let chromium;
  try {
    ({ chromium } = require('./capture/node_modules/@playwright/test'));
  } catch {
    ({ chromium } = require('playwright'));
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    let p = path.join(SERVE_DIR, decodeURIComponent(url.pathname));
    if (url.pathname === '/') p = path.join(SERVE_DIR, 'index.html');
    if (!p.startsWith(SERVE_DIR) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) {
      res.writeHead(404); res.end(); return;
    }
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' });
    fs.createReadStream(p).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const BASE = 'http://127.0.0.1:' + server.address().port + '/';

  const startupResults = [];
  const todayNavResults = [];
  const todayTotalResults = [];
  const fcpResults = [];
  const frameResults = [];

  for (let run = 0; run < RUNS; run++) {
    const browser = await chromium.launch({
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      timezoneId: 'Europe/Lisbon',
    });
    const page = await ctx.newPage();

    // Startup: navigation to SEEDED
    const navStart = Date.now();
    await page.goto(BASE + 'seed.html', { waitUntil: 'load' });
    await page.waitForFunction(() => document.title === 'SEEDED', null, { timeout: 60000 });
    const seededTime = Date.now() - navStart;

    // FCP via performance API
    const fcp = await page.evaluate(() => {
      const entry = performance.getEntriesByName('first-contentful-paint')[0];
      return entry ? entry.startTime : null;
    });

    // Navigate to the sample trip's Today
    const todayStart = Date.now();
    await page.goto(BASE + '#/trip/' + TRIP + '/today', { waitUntil: 'load' });
    await page.waitForTimeout(2000);

    // Check for real content (not just a skeleton). A Today that never
    // shows real content means the startup measurement is not measuring
    // the app, so the probe fails loudly instead of reporting numbers.
    const hasContent = await page.evaluate(() => {
      const text = (document.body.innerText || '').trim();
      return text.length > 100;
    });
    if (!hasContent) {
      await browser.close();
      throw new Error('Today showed no real content on run ' + (run + 1));
    }
    const todayNavTime = Date.now() - todayStart;
    const todayContentTime = Date.now() - navStart;

    startupResults.push(seededTime);
    todayNavResults.push(todayNavTime);
    todayTotalResults.push(todayContentTime);
    if (fcp !== null) fcpResults.push(fcp);

    // Frame probe: 3 seconds of scripted steady scroll on Today
    const frames = await page.evaluate(() => {
      return new Promise((resolve) => {
        const deltas = [];
        let last = null;
        let startTime = null;
        const duration = 3000;

        function frame(ts) {
          if (startTime === null) startTime = ts;
          if (last !== null) deltas.push(ts - last);
          last = ts;
          // Scroll a bit each frame
          window.scrollBy(0, 3);
          if (ts - startTime < duration) {
            requestAnimationFrame(frame);
          } else {
            resolve(deltas);
          }
        }
        requestAnimationFrame(frame);
      });
    });

    frameResults.push(frames);
    await browser.close();
  }

  server.close();

  // Compute medians
  const median = (arr) => {
    const s = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
  };
  const percentile = (arr, p) => {
    const s = [...arr].sort((a, b) => a - b);
    const idx = Math.ceil(p / 100 * s.length) - 1;
    return s[Math.max(0, idx)];
  };

  const startupMedian = median(startupResults);
  const todayNavMedian = median(todayNavResults);
  const todayTotalMedian = median(todayTotalResults);
  const fcpMedian = fcpResults.length > 0 ? median(fcpResults) : null;

  // Flatten all frame deltas across runs and use the median run's frames
  // Use median of per-run medians for the frame stats
  const perRunStats = frameResults.map((deltas) => {
    const med = median(deltas);
    const p95 = percentile(deltas, 95);
    const over50 = deltas.filter((d) => d > 50).length;
    const pctOver50 = deltas.length > 0 ? (over50 / deltas.length) * 100 : 0;
    return { median: med, p95, pctOver50, count: deltas.length };
  });

  // Pick the median run by median frame interval
  const sortedRuns = [...perRunStats].sort((a, b) => a.median - b.median);
  const medianRun = sortedRuns[Math.floor(sortedRuns.length / 2)];

  return {
    startupMedian,
    todayNavMedian,
    todayTotalMedian,
    fcpMedian,
    frameMedian: medianRun.median,
    frameP95: medianRun.p95,
    frameOver50Pct: medianRun.pctOver50,
    frameCount: medianRun.count,
    runs: RUNS,
  };
}

// --- Main ---

const sizes = await measureSizes();

console.log('Performance budget check');
console.log('========================');
console.log('');
console.log('Entry JS:  ' + sizes.entryJsFile);
console.log('Entry CSS: ' + sizes.entryCssFile);
if (sizes.nonJsNotes.length > 0) {
  for (const n of sizes.nonJsNotes) console.log('  Note: ' + n);
}
console.log('');

const results = [];

function check(metric, measured, budget, unit) {
  const pass = measured <= budget;
  results.push({ metric, measured, budget, unit, pass });
}

function report(metric, measured, unit) {
  results.push({ metric, measured, budget: 'reported', unit, pass: true, reported: true });
}

check('Entry JS raw', sizes.entryJsRaw, budgets.entry_js_raw_bytes, 'bytes');
check('Entry JS gzip', sizes.entryJsGzip, budgets.entry_js_gzip_bytes, 'bytes');
check('Entry CSS raw', sizes.entryCssRaw, budgets.entry_css_raw_bytes, 'bytes');
check('Entry CSS gzip', sizes.entryCssGzip, budgets.entry_css_gzip_bytes, 'bytes');
check('All JS gzip', sizes.allJsGzip, budgets.all_js_gzip_bytes, 'bytes');
check('Whole dist', sizes.wholeDistBytes, budgets.whole_dist_bytes, 'bytes (' + sizes.wholeDistFiles + ' files)');

let probe = null;
if (!SKIP_PROBE) {
  try {
    probe = await runProbe();
    check('Startup to SEEDED', probe.startupMedian, budgets.startup_to_seeded_ms, 'ms (median of ' + probe.runs + ')');
    if (probe.fcpMedian !== null) {
      check('First contentful paint', probe.fcpMedian, budgets.first_contentful_paint_ms, 'ms (median of ' + probe.runs + ')');
    }
    report('Hash navigation to Today', probe.todayNavMedian, 'ms (median of ' + probe.runs + ')');
    report('Total to Today content', probe.todayTotalMedian, 'ms (median of ' + probe.runs + ')');
    check('Median frame interval', probe.frameMedian, budgets.median_frame_interval_ms, 'ms');
    check('P95 frame interval', probe.frameP95, budgets.p95_frame_interval_ms, 'ms');
    check('Frames over 50ms', probe.frameOver50Pct, budgets.frames_over_50ms_percent, '%');
  } catch (err) {
    // A probe that could not run has measured nothing, so the startup and
    // frame budgets are unproven: that is a failure, never a silent pass.
    console.log('Probe failed: ' + err.message);
    results.push({ metric: 'Startup and frame probe', measured: 'failed to run', budget: 'see above', unit: err.message, pass: false });
  }
} else {
  console.log('SKIP_PROBE=1: startup and frame metrics not run.');
  results.push({ metric: 'Startup to SEEDED', measured: 'not run', budget: budgets.startup_to_seeded_ms, unit: 'ms', pass: true, reported: true });
  results.push({ metric: 'First contentful paint', measured: 'not run', budget: budgets.first_contentful_paint_ms, unit: 'ms', pass: true, reported: true });
  results.push({ metric: 'Median frame interval', measured: 'not run', budget: budgets.median_frame_interval_ms, unit: 'ms', pass: true, reported: true });
  results.push({ metric: 'P95 frame interval', measured: 'not run', budget: budgets.p95_frame_interval_ms, unit: 'ms', pass: true, reported: true });
  results.push({ metric: 'Frames over 50ms', measured: 'not run', budget: budgets.frames_over_50ms_percent, unit: '%', pass: true, reported: true });
}

// Print table
const colMetric = Math.max(24, ...results.map((r) => r.metric.length));
const colMeasured = 14;
const colBudget = 14;

console.log(
  'Metric'.padEnd(colMetric) + '  ' +
  'Measured'.padStart(colMeasured) + '  ' +
  'Budget'.padStart(colBudget) + '  ' +
  'Result'
);
console.log('-'.repeat(colMetric + colMeasured + colBudget + 14));

for (const r of results) {
  const measuredStr = typeof r.measured === 'number'
    ? (Number.isInteger(r.measured) ? r.measured.toLocaleString('en-US') : r.measured.toFixed(1))
    : r.measured;
  const budgetStr = typeof r.budget === 'number'
    ? (Number.isInteger(r.budget) ? r.budget.toLocaleString('en-US') : r.budget.toFixed(1))
    : r.budget;
  console.log(
    r.metric.padEnd(colMetric) + '  ' +
    measuredStr.toString().padStart(colMeasured) + '  ' +
    budgetStr.toString().padStart(colBudget) + '  ' +
    (r.reported ? 'reported' : r.pass ? 'pass' : 'FAIL') +
    (r.unit ? ' (' + r.unit + ')' : '')
  );
}

const failures = results.filter((r) => !r.pass);
if (failures.length > 0) {
  console.log('');
  console.log(failures.length + ' failure(s):');
  for (const f of failures) {
    if (typeof f.measured === 'number') {
      console.log('  ' + f.metric + ': ' + f.measured + ' exceeds budget ' + f.budget);
    } else {
      console.log('  ' + f.metric + ': ' + f.measured + (f.unit ? ' (' + f.unit + ')' : ''));
    }
  }
  process.exit(1);
} else {
  console.log('');
  console.log('All budgets pass.');
}
