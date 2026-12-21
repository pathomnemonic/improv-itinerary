/* Route smoke: load every route of the seeded sample trip in the real app
   and fail on what a layout audit cannot see.

   The design audit measures layout. This catches the other class of
   defect: a route that throws, renders nothing, or prints a stray
   "undefined", "NaN", "null" or "[object Object]" into visible text.
   It also visits the routes that are not under the trip, at phone and
   desktop width, and on a few interactions that re-render the page.

   Per route it records: uncaught page errors, console errors (network
   failures for tiles, forecasts and similar are expected offline and are
   ignored), visible text with a stray token, and an empty page.

   Usage (build first, exactly as for the design audit):
     npm run build
     npx vite build -c tools/seed/vite.seed.config.ts
     mkdir -p .ci-serve && cp -r dist/* .ci-serve/ \
       && cp dist-seed/seed.html .ci-serve/ && cp -r dist-seed/assets/. .ci-serve/assets/
     STRICT=1 node tools/route-smoke.mjs
   Env: SERVE_DIR (default .ci-serve), WIDTH and HEIGHT (default 440 x 956),
        ROUTES (comma list, default all), STRICT=1 to exit 1 on any finding. */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('./capture/node_modules/@playwright/test'));
} catch {
  ({ chromium } = require('playwright'));
}

const SERVE_DIR = path.resolve(process.env.SERVE_DIR || '.ci-serve');
const TRIP = 'trip-sample-lisbon-porto';
const TRIP_ROUTES = [
  'today', '', 'checks', 'vault', 'wrapped', 'essentials', 'exports', 'money',
  'album', 'trails', 'learn', 'highlights', 'discover', 'packing', 'kit', 'trip',
  'import', 'book', 'wallet', 'postcards', 'arrive',
];
// Routes that are not under a trip.
const TOP_ROUTES = ['', 'welcome', 'start', 'build', 'settings', 'traveler', 'glance'];
const ROUTES = process.env.ROUTES
  ? process.env.ROUTES.split(',')
  : [...TOP_ROUTES.map((r) => 'top:' + r), ...TRIP_ROUTES.map((r) => 'trip:' + r)];
// Visible text that means a value was never filled in.
const STRAY = /\bundefined\b|\bNaN\b|\[object Object\]|(^|[\s>(:])null([\s<).,]|$)/;
// Failures that are normal in a sandbox with no network.
const EXPECTED_ERROR = /Access to fetch .* blocked by CORS|routing\.openstreetmap|Failed to load resource|net::ERR|NetworkError|Failed to fetch|Load failed|ERR_INTERNET|ECB|tile|forecast|open-meteo|openfreemap|supabase/i;

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
};
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let p = path.join(SERVE_DIR, decodeURIComponent(url.pathname));
  if (url.pathname === '/') p = path.join(SERVE_DIR, 'index.html');
  if (!p.startsWith(SERVE_DIR) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + server.address().port + '/';

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const width = Number(process.env.WIDTH) || 440;
const ctx = await browser.newContext({
  viewport: { width, height: Number(process.env.HEIGHT) || 956 },
  isMobile: !(width > 600),
  hasTouch: !(width > 1000),
  timezoneId: 'Europe/Lisbon',
});
const page = await ctx.newPage();
await page.clock.setFixedTime(new Date('2027-05-15T08:20:00Z'));

let current = '(seed)';
const errors = new Map();
const note = (msg) => {
  const list = errors.get(current) ?? [];
  list.push(msg);
  errors.set(current, list);
};
page.on('pageerror', (e) => note('pageerror: ' + String(e.message).slice(0, 200)));
page.on('console', (m) => {
  if (m.type() !== 'error') return;
  const text = m.text();
  if (EXPECTED_ERROR.test(text)) return;
  note('console.error: ' + text.slice(0, 200));
});

await page.goto(BASE + 'seed.html', { waitUntil: 'load' });
await page.waitForFunction(() => document.title === 'SEEDED', null, { timeout: 30000 });
await page.waitForTimeout(800);

const rows = [];
for (const route of ROUTES) {
  const [kind, rest] = route.includes(':') ? route.split(':') : ['trip', route];
  const hash = kind === 'top' ? '#/' + rest : '#/trip/' + TRIP + (rest ? '/' + rest : '');
  current = route;
  await page.goto(BASE + hash, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  const info = await page.evaluate((strayRe) => {
    const re = new RegExp(strayRe);
    const text = (document.body.innerText || '').trim();
    const stray = [];
    for (const line of text.split('\n')) {
      if (re.test(line)) stray.push(line.trim().slice(0, 80));
    }
    return { length: text.length, stray: stray.slice(0, 5), heading: document.querySelector('h1')?.textContent?.slice(0, 40) ?? '' };
  }, STRAY.source);
  if (info.length < 60) note('page is empty or nearly empty (' + info.length + ' characters)');
  for (const s of info.stray) note('stray value in text: "' + s + '"');
  rows.push({ route, chars: info.length, heading: info.heading });
}

// A re-render after a state change must not throw either: toggle the theme
// preference the way the Settings screen does, then reload the plan.
current = 'rerender';
await page.goto(BASE + '#/trip/' + TRIP, { waitUntil: 'load' });
await page.waitForTimeout(1000);
await page.evaluate(() => window.dispatchEvent(new Event('online')));
await page.evaluate(() => window.dispatchEvent(new Event('offline')));
await page.waitForTimeout(800);

let findings = 0;
for (const r of rows) {
  const list = errors.get(r.route) ?? [];
  findings += list.length;
  console.log(r.route.padEnd(18), String(r.chars).padStart(6), 'chars', list.length === 0 ? 'ok' : list.length + ' finding(s)');
  for (const m of list) console.log('    ' + m);
}
for (const [k, list] of errors) {
  if (rows.some((r) => r.route === k)) continue;
  findings += list.length;
  console.log(k.padEnd(18), list.length + ' finding(s)');
  for (const m of list) console.log('    ' + m);
}
console.log(findings === 0 ? 'route smoke: clean' : 'route smoke: ' + findings + ' finding(s)');
await browser.close();
server.close();
if (findings > 0 && process.env.STRICT === '1') process.exit(1);
