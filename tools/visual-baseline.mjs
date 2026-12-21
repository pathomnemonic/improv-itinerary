/* Visual baselines: screenshots of key screens at phone and desktop width,
   compared to committed baselines in tests/visual-baselines/.

   The app uses system fonts, so glyph pixels differ from machine to
   machine and an exact pixel diff would cry wolf. This compares what a
   layout or color regression actually changes: each screenshot is scaled
   down to a coarse grid of block colors (about 24 CSS pixels a block) and
   the grids are compared. A card that moved or vanished, a section that
   gained a row, a palette or fill that changed, all move several blocks;
   anti aliasing and font metrics move none or few.

   Stabilised on purpose: fixed clock, animations and transitions off, the
   caret hidden, map canvases and the walking backpacker masked (tiles need a
   network and the walker animates).

   A screen FAILS when more than FAIL_RATIO (default 4 percent) of its blocks
   differ by more than BLOCK_DELTA (default 28 of 255, any channel).

   Usage (build first, exactly as for the design audit):
     STRICT=1 node tools/visual-baseline.mjs          compare to baselines
     UPDATE=1 node tools/visual-baseline.mjs          write new baselines
   Env: SERVE_DIR (default .ci-serve), OUT (default visual-out, actual
        screenshots and a report are written there), ROUTES (comma list),
        FAIL_RATIO, BLOCK_DELTA. Review an intended change by looking at the
        screenshots in OUT, then run with UPDATE=1 and commit the baselines. */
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
const OUT = path.resolve(process.env.OUT || 'visual-out');
const BASE_DIR = path.resolve('tests/visual-baselines');
const UPDATE = process.env.UPDATE === '1';
const FAIL_RATIO = Number(process.env.FAIL_RATIO || 0.04);
const BLOCK_DELTA = Number(process.env.BLOCK_DELTA || 28);
const TRIP = 'trip-sample-lisbon-porto';
const ALL_ROUTES = ['today', '', 'checks', 'essentials', 'money', 'packing', 'kit', 'trip', 'wrapped', 'highlights', 'album'];
const ROUTES = process.env.ROUTES ? process.env.ROUTES.split(',') : ALL_ROUTES;
const SIZES = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'desktop', width: 1440, height: 900 },
];
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(BASE_DIR, { recursive: true });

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

// Compare two PNGs as coarse block grids, inside a page (canvas decodes PNG).
async function compare(page, aB64, bB64) {
  return page.evaluate(
    async ({ a, b, delta }) => {
      const load = (b64) =>
        new Promise((res, rej) => {
          const img = new Image();
          img.onload = () => res(img);
          img.onerror = rej;
          img.src = 'data:image/png;base64,' + b64;
        });
      const [ia, ib] = await Promise.all([load(a), load(b)]);
      if (ia.width !== ib.width || ia.height !== ib.height) {
        return { sizeMismatch: true, aw: ia.width, ah: ia.height, bw: ib.width, bh: ib.height };
      }
      const BLOCK = 24;
      const w = Math.max(1, Math.round(ia.width / BLOCK));
      const h = Math.max(1, Math.round(ia.height / BLOCK));
      const grid = (img) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, w, h);
        return ctx.getImageData(0, 0, w, h).data;
      };
      const ga = grid(ia);
      const gb = grid(ib);
      let differing = 0;
      for (let i = 0; i < ga.length; i += 4) {
        const d = Math.max(Math.abs(ga[i] - gb[i]), Math.abs(ga[i + 1] - gb[i + 1]), Math.abs(ga[i + 2] - gb[i + 2]));
        if (d > delta) differing++;
      }
      return { blocks: w * h, differing };
    },
    { a: aB64, b: bB64, delta: BLOCK_DELTA },
  );
}

const STABILISE = `
  *, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; scroll-behavior: auto !important; }
  .maplibregl-canvas, .leaflet-container, .maplibregl-map, .journey__walker, .confetti, canvas { visibility: hidden !important; }
`;

const results = [];
for (const size of SIZES) {
  const ctx = await browser.newContext({
    viewport: { width: size.width, height: size.height },
    isMobile: size.width < 600,
    hasTouch: size.width < 1000,
    colorScheme: 'light',
    timezoneId: 'Europe/Lisbon',
  });
  // No outside network, ever: a live routing or forecast answer changes what
  // Today draws (a distance line on the stop card), so a baseline taken with
  // network and one taken without would never agree.
  await ctx.route((url) => !/^(localhost|127\.0\.0\.1)$/.test(url.hostname) && url.protocol.startsWith('http'), (r) => r.abort());
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date('2027-05-15T08:20:00Z'));
  await page.goto(BASE + 'seed.html', { waitUntil: 'load' });
  await page.waitForFunction(() => document.title === 'SEEDED', null, { timeout: 30000 });
  await page.waitForTimeout(800);
  // A separate page only decodes images for the comparison.
  // Its own context, so it never steals the foreground from the app page
  // (a backgrounded page throttles rendering and captures a stale route).
  const cmpCtx = await browser.newContext();
  const cmp = await cmpCtx.newPage();
  await cmp.goto('about:blank');
  for (const route of ROUTES) {
    const name = size.name + '-' + (route || 'plan');
    await page.bringToFront();
    // A full load per route: a hash-only change can be captured before the
    // app has re-rendered, which shows the previous screen under this name.
    await page.goto('about:blank');
    await page.goto(BASE + '#/trip/' + TRIP + (route ? '/' + route : ''), { waitUntil: 'load' });
    await page.addStyleTag({ content: STABILISE });
    await page.waitForTimeout(1500);
    // A loading skeleton means the screen has not drawn yet; capture only the
    // finished screen (a screen stuck on its skeleton is reported by name).
    try {
      await page.waitForFunction(() => !document.querySelector('.skeleton'), null, { timeout: 20000 });
    } catch {
      results.push({ name, status: 'STUCK on loading skeleton' });
      continue;
    }
    await page.waitForTimeout(500);
    // Some routes scroll themselves to the current day after render; pin the
    // top so every run captures the same region.
    for (let i = 0; i < 2; i++) {
      await page.evaluate(() => {
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
        window.scrollTo(0, 0);
        for (const el of document.querySelectorAll('main, [data-scroll], .app-main')) el.scrollTop = 0;
      });
      await page.waitForTimeout(400);
    }
    const shot = await page.screenshot({ fullPage: false });
    fs.writeFileSync(path.join(OUT, name + '.png'), shot);
    const basePath = path.join(BASE_DIR, name + '.png');
    if (UPDATE) {
      fs.writeFileSync(basePath, shot);
      results.push({ name, status: 'updated' });
      continue;
    }
    if (!fs.existsSync(basePath)) {
      results.push({ name, status: 'missing baseline' });
      continue;
    }
    const r = await compare(cmp, fs.readFileSync(basePath).toString('base64'), shot.toString('base64'));
    if (r.sizeMismatch) {
      results.push({ name, status: 'size changed', detail: r.aw + 'x' + r.ah + ' to ' + r.bw + 'x' + r.bh });
    } else {
      const ratio = r.differing / r.blocks;
      results.push({ name, status: ratio > FAIL_RATIO ? 'FAIL' : 'ok', detail: (ratio * 100).toFixed(1) + '% of blocks differ' });
    }
  }
  await cmpCtx.close();
  await ctx.close();
}

let bad = 0;
for (const r of results) {
  if (r.status !== 'ok' && r.status !== 'updated') bad++;
  console.log(r.name.padEnd(18), r.status.padEnd(16), r.detail ?? '');
}
fs.writeFileSync(path.join(OUT, 'visual-report.json'), JSON.stringify(results, null, 1));
console.log(UPDATE ? 'baselines written to ' + BASE_DIR : bad === 0 ? 'visual baselines: clean' : 'visual baselines: ' + bad + ' screen(s) changed');
await browser.close();
server.close();
if (bad > 0 && process.env.STRICT === '1') process.exit(1);
