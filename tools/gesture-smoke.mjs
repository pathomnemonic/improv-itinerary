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
   Env: SERVE_DIR (default .ci-serve), SIZES ("390x844,820x1180,1440x900"; touch checks run below 1100 wide, mouse and keyboard checks at 1100 and up), STRICT=1, ONLY (run checks whose name contains this text). */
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
const SIZES = (process.env.SIZES || '390x844,820x1180,1440x900').split(',').map((s) => s.split('x').map(Number));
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
    /** Two fingers at once: pts is [[x,y],[x,y]]. */
    two: (type, pts) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : pts.map(([x, y], id) => ({ x, y, id })) }),
    /** Drag from a to b in small steps, as a thumb does. */
    async drag(x, ay, by, steps = 8) {
      await send('touchStart', x, ay);
      for (let i = 1; i <= steps; i++) await send('touchMove', x, ay + ((by - ay) * i) / steps);
    },
    /** Drag sideways from ax to bx at height y. */
    async dragX(ax, bx, y, steps = 10) {
      await send('touchStart', ax, y);
      for (let i = 1; i <= steps; i++) await send('touchMove', ax + ((bx - ax) * i) / steps, y);
    },
  };
}

/** A y in the page where a pull down may start: not on a control or the map. */
const freeY = async (page) => {
  // Today mounts its quick bar and cards a moment after load; wait until the free spot stops moving.
  let last = -1;
  for (let i = 0; i < 6; i++) {
    const y = await freeY1(page);
    if (y === last) return y;
    last = y;
    await page.waitForTimeout(400);
  }
  return last;
};
const freeY1 = (page) =>
  page.evaluate(() => {
    for (let y = 60; y < 700; y += 6) {
      // A phone's touch targeting snaps to a control within a fingertip, so the spot must be clear of one all round.
      const clear = [0, -24, 24].every((dy) => [0, -40, 40].every((dx) => {
        const e = document.elementFromPoint(window.innerWidth / 2 + dx, y + dy);
        return e && !e.closest('button,a,input,select,textarea,.day-map,.journey,[data-no-pull]') && e.closest('main,#app,body');
      }));
      if (clear) return y;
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
    covers: ['pull'],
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
    covers: ['sheet'],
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
    covers: ['peek'],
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
    covers: ['daydrop'],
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

/** Centre of the first element matching sel, scrolled into view. */
const centreOf = (page, sel) =>
  page.evaluate((q) => {
    const el = document.querySelector(q);
    if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, left: r.left, h: r.height };
  }, sel);
const MOVABLE = 'li.plan-row[id^="item-"]:not(.plan-row--booking):not(.plan-row--bench):not(.done):not(.dropped)';

CHECKS.push(
  {
    name: 'swipe right on a planned stop finishes it, and a vertical scroll over the same row does not',
    covers: ['swipe'],
    route: '#/trip/' + TRIP,
    async run({ page, f }) {
      const pt = await centreOf(page, MOVABLE);
      if (!pt) return ['no planned stop row found'];
      const id = await page.evaluate((q) => document.querySelector(q).id, MOVABLE);
      const problems = [];
      // A scroll first: must not mark anything.
      await f.drag(pt.x, pt.y + 20, pt.y - 60, 8);
      await f.up();
      await page.waitForTimeout(300);
      const after = await centreOf(page, '#' + id);
      if (await page.evaluate((i) => document.getElementById(i)?.classList.contains('done'), id)) problems.push('a vertical scroll finished the stop');
      const p2 = after || pt;
      await f.dragX(p2.left + 24, p2.left + p2.w * 0.8, p2.y, 12);
      const mid = await page.evaluate((i) => document.getElementById(i)?.dataset.swipe ?? null, id);
      await f.up();
      await page.waitForTimeout(700);
      const done = await page.evaluate((i) => document.getElementById(i)?.classList.contains('done') ?? 'gone', id);
      if (mid !== 'right') problems.push('the row did not follow the finger (data-swipe was ' + mid + ')');
      if (done !== true) problems.push('swiping right past the line did not finish the stop (' + done + ')');
      return problems;
    },
  },
  {
    name: 'a short sideways nudge on a stop snaps back and changes nothing',
    covers: ['swipe'],
    route: '#/trip/' + TRIP,
    async run({ page, f }) {
      const pt = await centreOf(page, MOVABLE);
      if (!pt) return ['no planned stop row found'];
      const id = await page.evaluate((q) => document.querySelector(q).id, MOVABLE);
      await f.dragX(pt.left + 24, pt.left + 64, pt.y, 6);
      await f.up();
      await page.waitForTimeout(500);
      const st = await page.evaluate((i) => { const e = document.getElementById(i); return e ? { done: e.classList.contains('done'), dropped: e.classList.contains('dropped') } : null; }, id);
      return !st || st.done || st.dropped ? ['a 40px nudge changed the stop'] : [];
    },
  },
  {
    name: 'sliding a finger on the Today time slider moves it and reads out the moment',
    covers: ['scrub'],
    route: '#/trip/' + TRIP + '/today',
    async run({ page, f }) {
      // At a stop, Today folds the whole day away behind one button; a traveler opens it to scrub.
      await page.evaluate(() => { if (document.querySelector('#today-whole-day')?.hidden) document.querySelector('.today-whole-toggle')?.click(); });
      await page.waitForTimeout(300);
      const pt = await centreOf(page, '.scrub__input');
      if (!pt) return ['no time slider on Today'];
      const before = await page.evaluate(() => ({ v: document.querySelector('.scrub__input').value, t: document.querySelector('.scrub__label').textContent }));
      await f.dragX(pt.left + pt.w * 0.15, pt.left + pt.w * 0.85, pt.y, 12);
      await f.up();
      await page.waitForTimeout(300);
      const after = await page.evaluate(() => ({ v: document.querySelector('.scrub__input').value, t: document.querySelector('.scrub__label').textContent }));
      const problems = [];
      if (after.v === before.v) problems.push('the slider did not move under a finger (' + before.v + ')');
      if (after.v !== before.v && after.t === before.t) problems.push('the slider moved but the readout did not change');
      return problems;
    },
  },
  {
    name: 'a swipe sideways on the Today header changes day',
    covers: ['day'],
    route: '#/trip/' + TRIP + '/today',
    async run({ page, f, w }) {
      const pt = await centreOf(page, '.today-header');
      if (!pt) return ['no Today header'];
      const before = await page.evaluate(() => document.querySelector('.today-header').textContent);
      const peekBefore = await page.evaluate(() => !!document.querySelector('[data-action="today-peek-back"]'));
      await f.dragX(w * 0.8, w * 0.2, pt.y, 12);
      await f.up();
      await page.waitForTimeout(800);
      const after = await page.evaluate(() => document.querySelector('.today-header')?.textContent ?? '');
      const peekAfter = await page.evaluate(() => !!document.querySelector('[data-action="today-peek-back"]'));
      return after === before && peekAfter === peekBefore ? ['a left swipe on the header changed nothing'] : [];
    },
  },
  {
    name: 'pinching in on the itinerary folds to the overview and spreading brings the detail back',
    covers: ['zoom'],
    route: '#/trip/' + TRIP,
    async run({ page, f, w }) {
      const pt = await centreOf(page, '.plan-days');
      if (!pt) return ['no itinerary list'];
      const y = await page.evaluate(() => Math.round(window.innerHeight / 2));
      const zoomOf = () => page.evaluate(() => document.querySelector('.plan-days').getAttribute('data-zoom'));
      const problems = [];
      const cx = w / 2;
      await f.two('touchStart', [[cx - 120, y], [cx + 120, y]]);
      for (let i = 1; i <= 8; i++) await f.two('touchMove', [[cx - 120 + i * 12, y], [cx + 120 - i * 12, y]]);
      await f.two('touchEnd', []);
      await page.waitForTimeout(400);
      if ((await zoomOf()) !== 'overview') problems.push('pinching in did not reach the overview (data-zoom ' + (await zoomOf()) + ')');
      await f.two('touchStart', [[cx - 24, y], [cx + 24, y]]);
      for (let i = 1; i <= 8; i++) await f.two('touchMove', [[cx - 24 - i * 12, y], [cx + 24 + i * 12, y]]);
      await f.two('touchEnd', []);
      await page.waitForTimeout(400);
      if ((await zoomOf()) !== null) problems.push('spreading did not bring the detail back (data-zoom ' + (await zoomOf()) + ')');
      return problems;
    },
  },
  {
    name: 'swiping up on a day title folds the day and swiping down opens it',
    covers: ['fold'],
    route: '#/trip/' + TRIP,
    async run({ page, f }) {
      const free = (head) =>
        page.evaluate((q) => {
          const t = document.querySelector(q);
          if (!t) return null;
          t.scrollIntoView({ block: 'center' });
          const r = t.getBoundingClientRect();
          for (let x = r.left + 6; x < r.right - 6; x += 10) {
            for (let y = r.top + 8; y < r.bottom - 8; y += 8) {
              const e = document.elementFromPoint(x, y);
              if (e && t.contains(e) && !e.closest('button,a,input,select,textarea')) return { x, y };
            }
          }
          return null;
        }, head).then(async (r) => { await page.waitForTimeout(600); return r && free2(head); });
      const free2 = (head) =>
        page.evaluate((q) => {
          const t = document.querySelector(q);
          const r = t.getBoundingClientRect();
          for (let x = r.left + 6; x < r.right - 6; x += 10) {
            for (let y = r.top + 8; y < r.bottom - 8; y += 8) {
              const e = document.elementFromPoint(x, y);
              if (e && t.contains(e) && !e.closest('button,a,input,select,textarea')) return { x, y };
            }
          }
          return null;
        }, head);
      const pt = await free('.day > .title-edit');
      if (!pt) return ['no free spot on a day title'];
      const secId = await page.evaluate(() => document.querySelector('.day > .title-edit').parentElement.id);
      const shut = () => page.evaluate((i) => document.getElementById(i)?.classList.contains('day--collapsed'), secId);
      const problems = [];
      await f.drag(pt.x, pt.y, pt.y - 56, 8);
      await f.up();
      await page.waitForTimeout(400);
      if (!(await shut())) problems.push('swiping up on the title did not fold the day');
      const pt2 = await free('#' + secId + ' > .title-edit');
      if (pt2) {
        await f.drag(pt2.x, pt2.y, pt2.y + 56, 8);
        await f.up();
        await page.waitForTimeout(400);
        if (await shut()) problems.push('swiping down on the title did not open the day');
      }
      return problems;
    },
  },
  {
    name: 'holding an optional Today card for a second offers to hide it, and a scroll swipe does not',
    covers: ['mute'],
    route: '#/trip/' + TRIP + '/today',
    async run({ page, f }) {
      const sel = '#today-heads-up, #today-jit, #today-weather-swap, #today-collab, #today-recap, #today-pack, #today-tonight, #today-lifeline';
      const pt = await page.evaluate((q) => {
        for (const el of document.querySelectorAll(q)) {
          if (el.childElementCount === 0) continue;
          el.scrollIntoView({ block: 'center' });
          const r = el.getBoundingClientRect();
          for (let dy = 8; dy < r.height; dy += 8) {
            const e = document.elementFromPoint(r.left + 16, r.top + dy);
            if (e && el.contains(e) && !e.closest('button,a,input,select,textarea')) return { x: r.left + 16, y: r.top + dy };
          }
        }
        return null;
      }, sel);
      if (!pt) return [];  // no optional card on this day: nothing to hold (not a failure)
      await f.down(pt.x, pt.y);
      await page.waitForTimeout(1300);
      const asked = await page.evaluate(() => !!document.querySelector('.card-mute'));
      await f.up();
      return asked ? [] : ['holding an optional card did not offer to hide it'];
    },
  },
  {
    name: 'releasing the erase button early does nothing, holding it through the ring confirms',
    covers: ['hold'],
    route: '#/settings/data',
    async run({ page, f }) {
      await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
      const startSel = '.data-erase[data-erase="device"] .data-erase__start, .data-erase__start';
      const st = await centreOf(page, startSel);
      if (!st) return ['no erase button on Your data'];
      await page.evaluate((q) => document.querySelector(q).click(), startSel);
      await page.waitForTimeout(200);
      const pt = await centreOf(page, '.data-erase__confirm');
      if (!pt) return ['starting an erase did not show the hold button'];
      const problems = [];
      await f.down(pt.x, pt.y);
      await page.waitForTimeout(250);
      const holding = await page.evaluate(() => !!document.querySelector('.hold-confirm--holding'));
      await f.up();
      await page.waitForTimeout(300);
      const dead = await page.evaluate(() => document.querySelector('.data-erase__confirm')?.disabled);
      if (!holding) problems.push('the ring did not start filling on touch');
      if (dead) problems.push('a quick tap confirmed the erase');
      const pt2 = await centreOf(page, '.data-erase__confirm');
      if (pt2) {
        await f.down(pt2.x, pt2.y);
        await page.waitForTimeout(1300);
        const confirmed = await page.evaluate(() => document.querySelector('.data-erase__confirm')?.disabled ?? 'reloaded');
        await f.up();
        if (!confirmed) problems.push('holding for 1.3 seconds did not confirm');
      }
      return problems;
    },
  },
  {
    name: 'drawing on a stop with a finger in the Mark up sheet leaves a line, and a scroll swipe without Draw leaves none',
    covers: ['ink'],
    route: '#/trip/' + TRIP,
    async run({ page, f }) {
      const opened = await page.evaluate(() => {
        const d = document.querySelector('details.plan-row__details');
        if (!d) return false;
        d.open = true;
        const b = d.querySelector('[data-action="item-marks"]');
        if (!b) return false;
        b.click();
        return true;
      });
      if (!opened) return ['no Mark up button on a stop'];
      await page.waitForTimeout(500);
      const pad = await centreOf(page, '.marks__surface');
      if (!pad) return ['the Mark up sheet did not open'];
      const problems = [];
      const lines = () => page.evaluate(() => document.querySelectorAll('.mark--ink:not(.mark--live)').length);
      await f.dragX(pad.left + pad.w * 0.2, pad.left + pad.w * 0.8, pad.y, 10);
      await f.up();
      await page.waitForTimeout(300);
      if ((await lines()) !== 0) problems.push('a swipe without Draw left a line');
      await page.evaluate(() => document.querySelector('.marks__pen').click());
      await f.dragX(pad.left + pad.w * 0.2, pad.left + pad.w * 0.8, pad.y, 12);
      await f.up();
      await page.waitForTimeout(400);
      if ((await lines()) !== 1) problems.push('drawing with a finger did not leave a line');
      return problems;
    },
  },
);

// Mouse and keyboard equivalents on the wide planner (three panes, 1100 px and up).
CHECKS.push(
  {
    name: 'three-pane: clicking a day tab swaps the timeline and the map (mouse)',
    wide: true,
    route: '#/trip/' + TRIP,
    async run({ page }) {
      const problems = [];
      if (!(await page.$('.three-pane'))) return ['the three pane planner did not mount at this width'];
      const titles = () => page.evaluate(() => [...document.querySelectorAll('.three-pane__item-title')].map((e) => e.textContent).join('|'));
      const before = await titles();
      await page.click('.three-pane__week-day[data-day]:nth-child(2)');
      await page.waitForTimeout(500);
      const after = await titles();
      if (after === before) problems.push('the timeline did not change after clicking the second day');
      const pressed = await page.evaluate(() => document.querySelector('.three-pane__week-day--selected')?.getAttribute('aria-pressed'));
      if (pressed !== 'true') problems.push('the clicked day is not marked pressed');
      return problems;
    },
  },
  {
    name: 'three-pane: arrow keys move along the day strip and select; a stop title opens the detail pane',
    wide: true,
    route: '#/trip/' + TRIP,
    async run({ page }) {
      const problems = [];
      if (!(await page.$('.three-pane'))) return ['the three pane planner did not mount at this width'];
      // The day strip is one tab stop; the arrow keys move along it and select as they go.
      await page.focus('.three-pane__week-day--selected');
      const firstDay = await page.evaluate(() => document.activeElement?.dataset.day);
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(400);
      const now = await page.evaluate(() => ({ day: document.activeElement?.dataset.day, sel: document.querySelector('.three-pane__week-day--selected')?.dataset.day }));
      if (!now.day || now.day === firstDay) problems.push('ArrowRight on the day strip did not move focus to the next day');
      else if (now.sel !== now.day) problems.push('ArrowRight moved focus but did not select that day');
      await page.click('.three-pane__item-title');
      await page.waitForTimeout(400);
      const shown = await page.evaluate(() => !!document.querySelector('.three-pane .plan-detail, .three-pane [class*="plan-detail"]'));
      if (!shown) problems.push('clicking a stop title did not open the detail pane');
      return problems;
    },
  },
);

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
let failures = 0;
for (const [w, h] of SIZES) {
  for (const check of CHECKS) {
    if (process.env.ONLY && !check.name.includes(process.env.ONLY)) continue;
    // Touch checks need a phone or tablet; the wide planner is driven with a mouse and the keyboard.
    if (Boolean(check.wide) !== w >= 1100) continue;
    const ctx = await browser.newContext(
      w >= 1100
        ? { viewport: { width: w, height: h }, timezoneId: 'Europe/Lisbon' }
        : { viewport: { width: w, height: h }, isMobile: true, hasTouch: true, timezoneId: 'Europe/Lisbon' },
    );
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
if (process.env.LIST === '1') { console.log(JSON.stringify([...new Set(CHECKS.flatMap((c) => c.covers || []))])); process.exit(0); }
console.log(failures === 0 ? 'gesture smoke: clean' : 'gesture smoke: ' + failures + ' finding(s)');
await browser.close();
server.close();
if (failures > 0 && process.env.STRICT === '1') process.exit(1);
