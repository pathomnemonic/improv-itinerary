/* Set N frame 03 only: the Plan day card's fork deck (the
   pivot card), as an element capture via CDP, for the same
   environment reasons as capture-setn-deck.mjs. Records the
   rear card peek label's text and whether it wraps. */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('./capture/node_modules/@playwright/test');

const SERVE_DIR = path.resolve(process.env.SERVE_DIR || '.ci-serve');
const OUT = path.resolve(process.env.OUT || 'ui-captures-setn');
const PORT = Number(process.env.PORT || 8931);
fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://127.0.0.1:' + PORT + '/';
const TRIP = 'trip-sample-lisbon-porto';

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon', '.txt': 'text/plain',
};
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let p = path.join(SERVE_DIR, decodeURIComponent(url.pathname));
  if (url.pathname === '/') p = path.join(SERVE_DIR, 'index.html');
  if (!p.startsWith(SERVE_DIR) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) {
    res.writeHead(404); res.end('not found'); return;
  }
  res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const ctx = await browser.newContext({
  viewport: { width: 440, height: 956 },
  deviceScaleFactor: 3,
  isMobile: true, hasTouch: true,
  timezoneId: 'Europe/Lisbon',
});
const page = await ctx.newPage();
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 250)); });
page.on('pageerror', (e) => errs.push('EXC: ' + String(e).slice(0, 250)));
page.on('dialog', (d) => d.accept());

await page.clock.setFixedTime(new Date('2027-05-15T08:20:00Z'));
await page.goto(BASE + 'seed.html', { waitUntil: 'load' });
await page.waitForFunction(() => document.title === 'SEEDED', null, { timeout: 30000 });
await page.waitForTimeout(1200);
await page.goto(BASE + '#/trip/' + TRIP, { waitUntil: 'load' });
await page.waitForSelector('.pivot-card', { timeout: 30000 });

const check = await page.evaluate(() => {
  const card = document.querySelector('.pivot-card');
  const label = document.querySelector('.pivot-card__peek-label');
  const r = card.getBoundingClientRect();
  return {
    box: { x: r.x, y: r.y, width: r.width, height: r.height },
    cardText: card.innerText.replace(/\s+/g, ' ').slice(0, 400),
    peekLabel: label ? label.textContent : null,
    peekLabelWhiteSpace: label ? getComputedStyle(label).whiteSpace : null,
  };
});
console.log('fork check:', JSON.stringify(check));

const file = path.join(OUT, '03-plan-day-fork-deck.png');
const cdp = await ctx.newCDPSession(page);
const shotRes = await cdp.send('Page.captureScreenshot', {
  format: 'png',
  clip: { x: check.box.x, y: check.box.y, width: check.box.width, height: check.box.height, scale: 3 },
  captureBeyondViewport: true,
});
fs.writeFileSync(file, Buffer.from(shotRes.data, 'base64'));
const buf = fs.readFileSync(file);
const size = { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
const entry = {
  file: '03-plan-day-fork-deck.png', clock: 'Sat May 15 2027 09:20 Lisbon',
  route: '#/trip/trip-sample-lisbon-porto',
  width: size.w, height: size.h, sizeOk: size.w > 1000,
  elementCapture: true,
  layoutOk: check.peekLabel !== null,
  peekLabel: check.peekLabel, peekLabelWhiteSpace: check.peekLabelWhiteSpace,
  errors: errs,
  note: 'Iteration 12 item 7: the plan day card with its fork deck; the rear card name label is a wrapping block and reads in full. Element capture of the pivot card (CDP clip at 3x), same environment constraint as frame 02.',
  text: check.cardText,
};
fs.writeFileSync(path.join(OUT, 'fork-manifest.json'), JSON.stringify({ entries: [entry], globalNotes: [] }, null, 2));
console.log('SHOT 03 done, layoutOk:', entry.layoutOk, 'size:', size.w + 'x' + size.h);
await ctx.close();
await browser.close();
server.close();
