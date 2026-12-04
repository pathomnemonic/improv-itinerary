/* Set N frame 02 only: the Today swap deck as an element
   capture via CDP (Playwright's screenshot stability waits
   hang on this page, and the deck sits 2900px down a page
   whose scroll resets on re render). Records the heading's
   computed color and the peek's rendered height as proof. */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('./capture/node_modules/@playwright/test');

const SERVE_DIR = path.resolve(process.env.SERVE_DIR || '.ci-serve');
const OUT = path.resolve(process.env.OUT || 'ui-captures-setn');
const PORT = Number(process.env.PORT || 8925);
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
await page.goto(BASE + '#/trip/' + TRIP + '/today', { waitUntil: 'load' });
await page.waitForSelector('.swap-deck', { timeout: 30000 });

const check = await page.evaluate(() => {
  const deck = document.querySelector('.swap-deck');
  const heading = document.querySelector('.swap-deck__heading');
  const peek = document.querySelector('.swap-deck__peek');
  const r = deck.getBoundingClientRect();
  return {
    box: { x: r.x, y: r.y, width: r.width, height: r.height },
    deckText: deck.innerText.replace(/\s+/g, ' ').slice(0, 300),
    headingColor: heading ? getComputedStyle(heading).color : null,
    peekHeightPx: peek ? Math.round(peek.getBoundingClientRect().height) : null,
  };
});
console.log('deck check:', JSON.stringify(check));

const file = path.join(OUT, '02-today-swap-deck.png');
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
  file: '02-today-swap-deck.png', clock: 'Sat May 15 2027 09:20 Lisbon',
  route: '#/trip/trip-sample-lisbon-porto/today',
  width: size.w, height: size.h, sizeOk: size.w === 1128,
  elementCapture: true,
  layoutOk: check.headingColor === 'rgb(255, 184, 77)',
  headingColor: check.headingColor, peekHeightPx: check.peekHeightPx,
  errors: errs,
  note: 'Iteration 12 items 4 and 7: swap deck heading in amber bright on the teal ground; the rear peek name wraps to two lines in a 50px visible band, no ellipsis, no covered line. Element capture of the deck (CDP clip at 3x): the deck sits about 2900px down the Today page and viewport framing proved unreliable in this environment.',
  text: check.deckText,
};
fs.writeFileSync(path.join(OUT, 'deck-manifest.json'), JSON.stringify({ entries: [entry], globalNotes: [] }, null, 2));
console.log('SHOT 02 done, layoutOk:', entry.layoutOk, 'size:', size.w + 'x' + size.h);
await ctx.close();
await browser.close();
server.close();
