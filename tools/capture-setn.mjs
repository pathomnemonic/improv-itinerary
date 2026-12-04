/* UI iteration 12 (set N) capture: the screens iteration 12
   changed. Same scaffolding as tools/capture-seven.mjs (phone
   440x956 @3, Europe/Lisbon, seeded sample trip, fixed clock
   Sat May 15 2027 09:20 Lisbon). Frames:
     01 Today top (Next paragraph, one span one meaning)
     02 Today swap deck (bright heading, wrapping rear name)
     03 Plan day card with the fork deck
     04 Day view toggle, Journey active (solid amber)
     05 Day view toggle, List active (solid amber)
     06 Change applied receipt, disclosure collapsed
     07 Change applied receipt, disclosure expanded
   Env: SERVE_DIR, OUT, PORT as in capture-seven.mjs. */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('./capture/node_modules/@playwright/test');

const SERVE_DIR = path.resolve(process.env.SERVE_DIR || '.ci-serve');
const OUT = path.resolve(process.env.OUT || 'ui-captures-setn');
const PORT = Number(process.env.PORT || 8912);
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

const entries = [];
const globalNotes = [];
const clockLabel = 'Sat May 15 2027 09:20 Lisbon';

function pngSize(p) {
  try { const b = fs.readFileSync(p); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; }
  catch { return { w: 0, h: 0 }; }
}

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

function newCtx() {
  return browser.newContext({
    viewport: { width: 440, height: 956 },
    deviceScaleFactor: 3,
    isMobile: true, hasTouch: true,
    timezoneId: 'Europe/Lisbon',
  });
}

async function probe(page) {
  return await page.evaluate(() => {
    const el = document.scrollingElement || document.documentElement;
    return {
      hash: location.hash || location.pathname,
      text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 1200),
      overflowX: el.scrollWidth - el.clientWidth,
      scrollH: el.scrollHeight,
    };
  }).catch((e) => ({ error: String(e).slice(0, 200) }));
}

async function shot(page, errs, fixedName, opts = {}) {
  await page.waitForTimeout(opts.wait ?? 650);
  let layoutOk = null;
  if (opts.expect) {
    const chk = await page.evaluate(({ present, absent }) => ({
      present: present ? !!document.querySelector(present) : true,
      absent: absent ? !document.querySelector(absent) : true,
    }), opts.expect).catch(() => ({ present: false, absent: false }));
    layoutOk = chk.present && chk.absent;
    if (!layoutOk) {
      console.log('LAYOUT MISMATCH', fixedName, JSON.stringify(chk));
      globalNotes.push('LAYOUT MISMATCH in ' + fixedName + ': ' + JSON.stringify(chk));
    }
  }
  if (opts.scrollSel) {
    await page.evaluate((s) => { const el = document.querySelector(s); if (el) el.scrollIntoView({ block: 'start' }); }, opts.scrollSel).catch(() => {});
    await page.waitForTimeout(500);
  } else if (opts.scrollText) {
    await page.evaluate((t) => {
      const re = new RegExp(t, 'i');
      const els = Array.from(document.querySelectorAll('h1,h2,h3,h4,section,div'));
      const el = els.find((x) => re.test(x.textContent || '') && x.getBoundingClientRect().height < 4000);
      if (el) el.scrollIntoView({ block: 'start' });
    }, opts.scrollText).catch(() => {});
    await page.waitForTimeout(500);
  }
  const file = path.join(OUT, fixedName);
  await page.screenshot({ path: file, timeout: 90000, animations: 'disabled' });
  const size = pngSize(file);
  const p = await probe(page);
  const entry = {
    file: fixedName, clock: clockLabel,
    route: p.hash, overflowX: p.overflowX, scrollH: p.scrollH,
    width: size.w, height: size.h,
    sizeOk: size.w === 1320 && size.h === 2868,
    layoutOk,
    errors: errs.splice(0), note: opts.note || '',
    text: (p.text || '').slice(0, 700),
  };
  entries.push(entry);
  console.log('SHOT', fixedName, 'ovX', entry.overflowX, 'errs', entry.errors.length, entry.sizeOk ? '' : 'SIZE!');
  return entry;
}

async function gotoHash(page, hash, wait = 1700) {
  await page.evaluate((h) => { location.hash = h; }, hash);
  await page.waitForTimeout(wait);
}
function wireErrors(page, errs) {
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 250)); });
  page.on('pageerror', (e) => errs.push('EXC: ' + String(e).slice(0, 250)));
  page.on('dialog', (d) => d.accept());
}

const ctx = await newCtx();
const page = await ctx.newPage();
const errs = []; wireErrors(page, errs);
page.on('console', (m) => { if (/VAULT:/.test(m.text())) globalNotes.push('seed: ' + m.text().slice(0, 250)); });
await page.clock.setFixedTime(new Date('2027-05-15T08:20:00Z'));
await page.goto(BASE + 'seed.html', { waitUntil: 'load' });
await page.waitForFunction(() => document.title === 'SEEDED', null, { timeout: 30000 }).catch(() => globalNotes.push('SEED TIMEOUT'));
console.log('seed status:', await page.evaluate(() => document.getElementById('status')?.textContent));
await page.waitForTimeout(1200);

// 01: Today top. The Next paragraph now states the open span
// once, with the cushion named inside it.
await page.goto(BASE + '#/trip/' + TRIP + '/today', { waitUntil: 'load' });
await page.waitForTimeout(2200);
await shot(page, errs, '01-today-top.png', {
  note: 'Iteration 12 item 5: the Next paragraph states the 30 minutes open once; the cushion is named as that span, not as a second quantity.',
});

// 02: the Today swap deck: bright amber heading on teal, the
// rear candidate name wrapping in full.
await shot(page, errs, '02-today-swap-deck.png', {
  scrollSel: '#today-decks',
  note: 'Iteration 12 items 4 and 7: swap deck heading in amber bright on the teal ground; the rear peek name wraps to two lines, no ellipsis.',
});

// 04 and 05: the day view toggle in both states. The toggle is
// part of the day view mount on Today (app.ts mounts
// mountDayView into the Today journey element). Journey is the
// settled default; click List for the second state.
await shot(page, errs, '04-toggle-journey-active.png', {
  scrollSel: '.day-view__toggle',
  expect: { present: '.day-view__toggle-btn--active[data-mode="journey"]' },
  note: 'Iteration 12 item 2: Journey active in solid amber (#241a08 on #ffb84d, 9.96 to 1), 44px floor.',
});
{
  const listBtn = page.locator('.day-view__toggle-btn[data-mode="list"]').first();
  if (await listBtn.isVisible().catch(() => false)) {
    await listBtn.click().catch((e) => console.log('TOGGLE CLICK FAIL', String(e).slice(0, 120)));
    await page.waitForTimeout(1200);
  } else {
    globalNotes.push('TOGGLE FRAME: the List toggle button was not visible on Today.');
  }
}
await shot(page, errs, '05-toggle-list-active.png', {
  scrollSel: '.day-view__toggle',
  expect: { present: '.day-view__toggle-btn--active[data-mode="list"]' },
  note: 'Iteration 12 item 2: List active in solid amber; the day list below carries the FIXED badge dark ground treatment (leaf on teal).',
});
// Restore the Journey mode for the frames that follow.
{
  const journeyBtn = page.locator('.day-view__toggle-btn[data-mode="journey"]').first();
  if (await journeyBtn.isVisible().catch(() => false)) {
    await journeyBtn.click().catch(() => {});
    await page.waitForTimeout(1200);
  }
}

// 03: the Plan day card with the fork deck.
await gotoHash(page, '#/trip/' + TRIP);
await page.waitForFunction(() => /Belém and the riverside/.test(document.body.innerText), null, { timeout: 20000 })
  .catch(() => globalNotes.push('FRAME 03: plan day card heading never appeared; the frame may show the wrong screen.'));
await shot(page, errs, '03-plan-day-fork-deck.png', {
  scrollText: 'Belém and the riverside',
  note: 'Iteration 12 item 7: the plan fork deck; the rear card name label is a wrapping block and reads in full.',
});

// 06 and 07: the applied change review as a receipt. Drive the
// real stay longer flow on Today, as frame 20 does.
await gotoHash(page, '#/trip/' + TRIP + '/today');
{
  const openStop = async () => {
    const sel = page.locator('.journey__stop-select', { hasText: 'Jerónimos Monastery' }).first();
    if (!(await sel.isVisible().catch(() => false))) return false;
    await sel.scrollIntoViewIfNeeded().catch(() => {});
    await sel.click().catch((e) => console.log('ADAPT OPEN FAIL', String(e).slice(0, 120)));
    await page.waitForTimeout(1200);
    return true;
  };
  if (!(await openStop())) {
    globalNotes.push('RECEIPT FRAMES: Jerónimos Monastery stop select not found; the receipt frames may not show the applied review.');
  }
  const chip = page.locator('.stay-longer__chip', { hasText: '+30 min' }).first();
  if (await chip.isVisible().catch(() => false)) {
    await chip.click().catch((e) => console.log('ADAPT CHIP FAIL', String(e).slice(0, 120)));
    await page.waitForTimeout(900);
  } else {
    globalNotes.push('RECEIPT FRAMES: stay longer chip not found after opening the stop.');
  }
  const applyBtn = page.locator('.change-review__apply').first();
  if (await applyBtn.isVisible().catch(() => false)) {
    await applyBtn.click().catch((e) => console.log('ADAPT APPLY FAIL', String(e).slice(0, 120)));
    await page.waitForTimeout(1400);
  } else {
    globalNotes.push('RECEIPT FRAMES: change review apply button not found.');
  }
  const appliedVisible = await page.locator('.stay-longer__applied').isVisible().catch(() => false);
  if (!appliedVisible) {
    await openStop();
  }
}
await shot(page, errs, '06-change-applied-receipt-collapsed.png', {
  scrollSel: '.stay-longer__applied',
  expect: { present: '.stay-longer__applied .change-review[data-state="applied"] .change-review__receipt' },
  note: 'Iteration 12 item 1: the applied review as a receipt: state line, one bold summary line, the before and after bullets, the closed "How the plan changed" disclosure, the pinned Undo.',
});
{
  const summary = page.locator('.change-review__details > summary').first();
  if (await summary.isVisible().catch(() => false)) {
    await summary.click().catch((e) => console.log('DETAILS OPEN FAIL', String(e).slice(0, 120)));
    await page.waitForTimeout(700);
  } else {
    globalNotes.push('RECEIPT EXPANDED FRAME: the disclosure summary was not visible.');
  }
}
await shot(page, errs, '07-change-applied-receipt-expanded.png', {
  scrollSel: '.stay-longer__applied',
  expect: { present: '.stay-longer__applied .change-review__details[open] .change-review__summary' },
  note: 'Iteration 12 item 1: the disclosure open; the full explanation stands inside, word for word: trigger, full summary, protected line, groups.',
});

await ctx.close();
await browser.close();
server.close();
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify({ set: 'N', iteration: 12, entries, globalNotes }, null, 2));
console.log('DONE', entries.length, 'shots;', entries.filter((e) => !e.sizeOk).length, 'size anomalies;', entries.reduce((n, e) => n + e.errors.length, 0), 'console errors');
