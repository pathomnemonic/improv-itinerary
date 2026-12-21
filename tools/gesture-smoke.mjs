/* Gesture smoke: drive the app's gestures with real touch input.

   Unit tests dispatch synthetic events, which is how a pull down that never
   opened on a real finger once passed every test. This sends browser level
   touch points (Input.dispatchTouchEvent) through Chromium, so the page sees
   what a phone would send: touch events first, pointer events derived by the
   browser, scroll and cancel behaviour included.

   Each check runs at phone and tablet width. Add a gesture by adding a check
   to CHECKS below; every gesture should also have a mouse or keyboard path
   tested elsewhere.

   Usage (build first, exactly as for the route smoke):
     npm run build
     npx vite build -c tools/seed/vite.seed.config.ts
     mkdir -p .ci-serve && cp -r dist/* .ci-serve/ \
       && cp dist-seed/seed.html .ci-serve/ && cp -r dist-seed/assets/. .ci-serve/assets/
     STRICT=1 node tools/gesture-smoke.mjs
   Env: SERVE_DIR (default .ci-serve), SIZES ("390x844,820x1180"), STRICT=1. */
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
const SIZES = (process.env.SIZES || '390x844,820x1180').split(',').map((s) => s.split('x').map(Number));
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.wasm': 'application/wasm',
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

/** A touch driver: one finger, real browser input. */
function finger(cdp) {
  const send = (type, x, y) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  return {
    down: (x, y) => send('touchStart', x, y),
    move: (x, y) => send('touchMove', x, y),
    up: () => send('touchEnd', 0, 0),
    /** Drag from a to b in small steps, as a thumb does. */
    async drag(x, ay, by, steps = 8) {
      await send('touchStart', x, ay);
      for (let i = 1; i <= steps; i++) await send('touchMove', x, ay + ((by - ay) * i) / steps);
    },
  };
}

/** A y in the page where a pull down may start: not on a control or the map. */
const freeY = (page) =>
  page.evaluate(() => {
    for (let y = 60; y < 700; y += 6) {
      const e = document.elementFromPoint(window.innerWidth / 2, y);
      if (e && !e.closest('button,a,input,select,textarea,.day-map,.journey,[data-no-pull]') && e.closest('main,#app,body')) return y;
    }
    return 100;
  });


const snapOf = (page) => page.evaluate(() => document.querySelector('main[data-day-map-sheet]')?.dataset.snap ?? null);
/** A y on the sheet's own paper (below the map), not on a control. */
const sheetY = (page) =>
  page.evaluate(() => {
    for (let y = Math.round(window.innerHeight * 0.5); y < window.innerHeight - 120; y += 6) {
      const e = document.elementFromPoint(window.innerWidth / 2, y);
      if (e && !e.closest('button,a,input,select,textarea,.day-map,[data-no-pull]') && e.closest('main')) return y;
    }
    return Math.round(window.innerHeight * 0.6);
  });

const adjustOpen = (page) =>
  page.evaluate(() => !!document.querySelector('.adjust-panel, .adjust, [data-action^="adjust-"]:not([data-action="adjust-open"])'));
const pullState = (page) =>
  page.evaluate(() => {
    const e = document.querySelector('.pull-down-indicator');
    return e ? { armed: e.getAttribute('data-armed') === 'true', height: e.getBoundingClientRect().height } : null;
  });

const CHECKS = [
  {
    name: 'pull down past the line arms, and releasing opens Adjust my day',
    route: '#/trip/' + TRIP + '/today',
    async run({ page, f, w }) {
      const y = await freeY(page);
      await f.drag(w / 2, y, y + 130);
      const mid = await pullState(page);
      await f.up();
      await page.waitForTimeout(500);
      const open = await adjustOpen(page);
      const problems = [];
      if (!mid || !mid.armed) problems.push('indicator did not arm at 130px');
      if (!open) problems.push('Adjust my day did not open on release');
      return problems;
    },
  },
  {
    name: 'a short pull cancels and opens nothing',
    route: '#/trip/' + TRIP + '/today',
    async run({ page, f, w }) {
      const y = await freeY(page);
      await f.drag(w / 2, y, y + 40);
      await f.up();
      await page.waitForTimeout(500);
      const problems = [];
      if (await adjustOpen(page)) problems.push('a 40px pull opened Adjust my day');
      const s = await pullState(page);
      if (s && s.height > 2) problems.push('indicator space did not close (' + s.height + 'px)');
      return problems;
    },
  },
  {
    name: 'pulling past the line then back up before release cancels',
    route: '#/trip/' + TRIP + '/today',
    async run({ page, f, w }) {
      const y = await freeY(page);
      await f.drag(w / 2, y, y + 130);
      await f.move(w / 2, y + 20);
      await f.up();
      await page.waitForTimeout(500);
      return (await adjustOpen(page)) ? ['released after pulling back and it still opened'] : [];
    },
  },
  {
    name: 'a swipe up on the day sheet raises it to detail, and a swipe down at the top brings it back to list',
    route: '#/trip/' + TRIP + '/today',
    async run({ page, f, w }) {
      const problems = [];
      const start = await snapOf(page);
      if (start !== 'quarter') problems.push('Today did not open at list (saw ' + start + ')');
      const y = await sheetY(page);
      await f.drag(w / 2, y, Math.max(60, y - 260), 10);
      await f.up();
      await page.waitForTimeout(700);
      const up = await snapOf(page);
      if (up !== 'full') problems.push('swipe up did not reach detail (saw ' + up + ')');
      const y2 = await sheetY(page);
      await f.drag(w / 2, y2, y2 + 200, 10);
      await f.up();
      await page.waitForTimeout(700);
      const down = await snapOf(page);
      if (down !== 'quarter') problems.push('swipe down at the top did not return to list (saw ' + down + ')');
      return problems;
    },
  },
  {
    name: 'long press on a stop shows the peek card and lifting keeps it',
    route: '#/trip/' + TRIP,
    async run({ page, f }) {
      const pt = await page.evaluate(() => {
        const li = document.querySelector('li[id^="item-"]');
        if (!li) return null;
        li.scrollIntoView({ block: 'center' });
        const r = li.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + Math.min(24, r.height / 2) };
      });
      if (!pt) return ['no stop row found on the plan'];
      await f.down(pt.x, pt.y);
      await page.waitForTimeout(700);
      const shown = await page.evaluate(() => !!document.querySelector('.stop-peek'));
      await f.up();
      await page.waitForTimeout(250);
      const kept = await page.evaluate(() => !!document.querySelector('.stop-peek'));
      const problems = [];
      if (!shown) problems.push('peek card did not appear after a 700ms hold');
      if (shown && !kept) problems.push('peek card vanished on lift');
      return problems;
    },
  },
  {
    name: 'holding a stop then sliding onto a day chip lights the chip and moves the stop on release',
    route: '#/trip/' + TRIP,
    async run({ page, f }) {
      const pt = await page.evaluate(() => {
        const li = document.querySelector('li.plan-row[id^="item-"]:not(.plan-row--booking)');
        if (!li) return null;
        li.scrollIntoView({ block: 'center' });
        const r = li.getBoundingClientRect();
        return { id: li.id, x: r.left + r.width / 2, y: r.top + Math.min(24, r.height / 2) };
      });
      if (!pt) return ['no movable stop row found'];
      await f.down(pt.x, pt.y);
      await page.waitForTimeout(700);
      const chip = await page.evaluate(() => {
        const c = document.querySelector('.carry-days__day[data-day]');
        if (!c) return null;
        const r = c.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
      if (!chip) { await f.up(); return ['holding a stop laid no day strip']; }
      await f.move(chip.x, chip.y);
      await page.waitForTimeout(150);
      const lit = await page.evaluate(() => !!document.querySelector('.carry-days__day--over'));
      await f.up();
      await page.waitForTimeout(400);
      const gone = await page.evaluate(() => !document.querySelector('.carry-days'));
      const problems = [];
      if (!lit) problems.push('the day chip did not light while the held stop was over it');
      if (!gone) problems.push('the day strip stayed after release');
      return problems;
    },
  },
  {
    name: 'a swipe in from the left edge on a pushed screen follows the finger and goes back',
    route: '#/trip/' + TRIP,
    async run({ page, f, w }) {
      const start = await page.evaluate(() => location.hash);
      await page.evaluate((r) => { location.hash = r; }, '#/trip/' + TRIP + '/book');
      await page.waitForTimeout(600);
      await f.down(4, 400);
      await f.move(40, 402);
      await f.move(w * 0.6, 404);
      const mid = await page.evaluate(() => {
        const m = document.querySelector('#app main');
        return m ? m.style.transform : 'none';
      });
      await f.up();
      await page.waitForTimeout(700);
      const after = await page.evaluate(() => location.hash);
      const problems = [];
      if (!/translateX/.test(mid)) problems.push('the screen did not follow the finger (' + mid + ')');
      if (after !== start) problems.push('releasing past the line did not go back (at ' + after + ', started ' + start + ')');
      return problems;
    },
  },
  {
    name: 'a plain vertical scroll swipe does not open the peek card',
    route: '#/trip/' + TRIP,
    async run({ page, f, w }) {
      const y0 = await page.evaluate(() => Math.round(window.innerHeight * 0.7));
      await f.drag(w / 2, y0, y0 - 220, 10);
      await f.up();
      await page.waitForTimeout(700);
      return (await page.evaluate(() => !!document.querySelector('.stop-peek'))) ? ['a scroll opened the peek card'] : [];
    },
  },
];

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
let failures = 0;
for (const [w, h] of SIZES) {
  for (const check of CHECKS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, timezoneId: 'Europe/Lisbon' });
    // Nothing leaves the machine: a live routing answer would change what Today draws.
    await ctx.route((u) => !/127\.0\.0\.1/.test(u.hostname) && u.protocol.startsWith('http'), (r) => r.abort());
    const page = await ctx.newPage();
    let problems;
    try {
      await page.goto(BASE + 'seed.html', { waitUntil: 'load' });
      await page.waitForFunction(() => document.title === 'SEEDED', null, { timeout: 30000 });
      await page.waitForTimeout(500);
      await page.clock.setFixedTime(new Date('2027-05-15T08:20:00Z'));
      await page.goto(BASE + check.route, { waitUntil: 'load' });
      await page.waitForTimeout(2500);
      const cdp = await ctx.newCDPSession(page);
      problems = await check.run({ page, f: finger(cdp), w, h });
    } catch (e) {
      problems = ['threw: ' + String(e.message).split('\n')[0]];
    }
    failures += problems.length;
    console.log(String(w).padEnd(5), problems.length ? 'FAIL' : 'ok  ', check.name);
    for (const p of problems) console.log('       ' + p);
    await ctx.close();
  }
}
console.log(failures === 0 ? 'gesture smoke: clean' : 'gesture smoke: ' + failures + ' finding(s)');
await browser.close();
server.close();
if (failures > 0 && process.env.STRICT === '1') process.exit(1);
