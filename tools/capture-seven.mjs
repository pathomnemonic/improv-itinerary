/* UI iteration capture: the judged screens, same file names as
   the local proof sets, so iterations compare directly. (Eight
   frames since iteration 6: the completed adaptation frame joined
   the original seven, and frame 17 was renamed when the Next card
   it was named for left Today. Since iteration 7, frame 19 scrolls
   deep into the Journey instead of repeating the Today top that
   frame 17 already shows.)
   Phone 440x956 @3, Europe/Lisbon, plain Chromium (GitHub runners and
   local runs with Playwright's bundled browser; no proxy wrapper).

   Inputs (env):
     SERVE_DIR  folder holding the built app + seed.html + seed assets
                + boarding-pass.png (default: .ci-serve)
     OUT        where the PNGs and manifest.json land (default: ui-captures)
     PORT       static server port (default: 8908)

   The seed page and fixtures are the app's own sample trips (Lisbon
   and Kyoto) plus an empty proof trip, built by tools/seed/. */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('./capture/node_modules/@playwright/test');

const SERVE_DIR = path.resolve(process.env.SERVE_DIR || '.ci-serve');
const OUT = path.resolve(process.env.OUT || 'ui-captures');
const PORT = Number(process.env.PORT || 8908);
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
let clockLabel = 'real clock';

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
  // Layout expectation (the comparison pair): the frame must actually
  // show the layout it claims. Recorded on the entry and logged
  // loudly on mismatch, so a frame that silently renders the wrong
  // layout can never pass as evidence again (set F: both comparison
  // frames rendered the journey view and three panelists caught it).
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
  if (opts.scrollByPx) {
    await page.evaluate((y) => window.scrollBy(0, y), opts.scrollByPx).catch(() => {});
    await page.waitForTimeout(400);
  }
  const file = path.join(OUT, fixedName);
  await page.screenshot({ path: file });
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
async function setClock(page, isoZ, label) {
  clockLabel = label;
  await page.clock.setFixedTime(new Date(isoZ));
  await page.reload({ waitUntil: 'load' }).catch(() => {});
  await page.waitForTimeout(1800);
}
async function tryClick(page, textRe, opts = {}) {
  const loc = page.getByText(textRe, { exact: opts.exact ?? false }).first();
  const ok = await loc.isVisible().catch(() => false);
  if (!ok) { console.log('CLICK MISS', String(textRe)); return false; }
  await loc.scrollIntoViewIfNeeded().catch(() => {});
  await loc.click().catch((e) => console.log('CLICK FAIL', String(textRe), String(e).slice(0, 120)));
  await page.waitForTimeout(opts.wait ?? 900);
  return true;
}
function wireErrors(page, errs) {
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 250)); });
  page.on('pageerror', (e) => errs.push('EXC: ' + String(e).slice(0, 250)));
  page.on('dialog', (d) => d.accept());
}

// =====================================================================
// 06: fresh profile — the startup flow through to the Today landing.
// =====================================================================
{
  const ctx = await newCtx();
  const page = await ctx.newPage();
  const errs = []; wireErrors(page, errs);
  clockLabel = 'real clock (fresh profile)';
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForTimeout(3000);
  await tryClick(page, /start a trip/i);
  const pasteText = [
    'Sample Air flight confirmation (fictional)',
    'Passenger: SAMPLE TRAVELER',
    'Flight ZZ214 from London Heathrow (LHR) to Lisbon (LIS)',
    'Date: 14 May 2027. Departs 08:40, arrives 11:20.',
    'Booking reference: SAMPLE-LIS-F001',
  ].join('\n');
  const ta = page.locator('textarea').first();
  if (await ta.isVisible().catch(() => false)) {
    await ta.fill(pasteText);
    await tryClick(page, /find bookings in this text/i);
  }
  await tryClick(page, /see my anchors/i);
  await tryClick(page, /pick your places/i) || await tryClick(page, /pick places/i);
  await tryClick(page, /^Pick$/);
  const built = await tryClick(page, /build my first day/i) || await tryClick(page, /add places later/i) || await tryClick(page, /skip/i);
  console.log('startup finish clicked:', built);
  await page.waitForTimeout(1500);
  await shot(page, errs, '06-startup-step5-today-landing.png');
  await ctx.close();
}

// =====================================================================
// Seeded context — Sat May 15 2027 09:20 Lisbon.
// =====================================================================
const ctx = await newCtx();
const page = await ctx.newPage();
const errs = []; wireErrors(page, errs);
page.on('console', (m) => { if (/VAULT:/.test(m.text())) globalNotes.push('seed: ' + m.text().slice(0, 250)); });
await page.clock.setFixedTime(new Date('2027-05-15T08:20:00Z'));
clockLabel = 'Sat May 15 2027 09:20 Lisbon';
await page.goto(BASE + 'seed.html', { waitUntil: 'load' });
await page.waitForFunction(() => document.title === 'SEEDED', null, { timeout: 30000 }).catch(() => globalNotes.push('SEED TIMEOUT'));
console.log('seed status:', await page.evaluate(() => document.getElementById('status')?.textContent));
await page.waitForTimeout(1200);

await page.goto(BASE + '#/', { waitUntil: 'load' });
await page.waitForTimeout(2200);
await shot(page, errs, '13-home-trip-list.png');

await gotoHash(page, '#/trip/' + TRIP);
// The plan page is the heaviest render in the app; on the CI sandbox
// the fixed wait once elapsed while Home was still on screen, and
// frame 15 silently photographed Home (set J first run). Wait for
// the day card heading itself, and say so loudly if it never comes.
await page.waitForFunction(() => /Belém and the riverside/.test(document.body.innerText), null, { timeout: 20000 })
  .catch(() => globalNotes.push('FRAME 15: plan day card heading never appeared; the frame may show the wrong screen.'));
await shot(page, errs, '15-plan-day2-card.png', { scrollText: 'Belém and the riverside' });

await gotoHash(page, '#/trip/' + TRIP + '/today');
await shot(page, errs, '17-today-top.png', { note: 'Renamed in iteration 6: the Next card this frame was named for no longer sits atop Today; the departure horizon does.' });
await shot(page, errs, '19-today-journey.png', { scrollSel: '#today-journey', scrollByPx: 1900, note: 'Iteration 7: scrolled deep into the Journey (about two viewports past its top) so this frame no longer repeats the Today top that frame 17 shows.' });

// =====================================================================
// The day view comparison pair, same clock both sides.
// =====================================================================
// The mode lives in localStorage and Today reads it at render time.
// The app re renders on hashchange only, and assigning the hash the
// page is already on fires no hashchange, so the old flow (set the
// flag, gotoHash to the same #/today) never re rendered at all: both
// frames photographed the journey view left over from frame 19, and
// frame A's scroll target (#today-simple-list) did not even exist.
// A reload is the honest switch: the app boots, reads the stored
// mode, and renders the route in the hash. Each frame also carries a
// layout expectation (see shot()), and the pair is byte compared at
// the end: identical frames are a capture defect, said out loud.
async function setKIS(on) {
  await page.evaluate((v) => {
    localStorage.setItem('improv-itinerary.now-mode', JSON.stringify({ lowPower: v, modeOverrides: {} }));
  }, on);
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(2200);
}
await setKIS(true);
await shot(page, errs, 'comparison-day-view-a-plain-list.png', { scrollSel: '#today-simple-list', expect: { present: '#today-simple-list', absent: '#today-journey' }, note: 'Day view comparison pair (a): plain list, keep it simple on, day 2.' });
await setKIS(false);
await shot(page, errs, 'comparison-day-view-b-journey-default.png', { scrollSel: '#today-journey', expect: { present: '#today-journey', absent: '#today-simple-list' }, note: 'Day view comparison pair (b): journey default, keep it simple off, day 2.' });
{
  const aBuf = fs.readFileSync(path.join(OUT, 'comparison-day-view-a-plain-list.png'));
  const bBuf = fs.readFileSync(path.join(OUT, 'comparison-day-view-b-journey-default.png'));
  if (aBuf.equals(bBuf)) {
    console.log('COMPARISON PAIR IDENTICAL: capture defect');
    globalNotes.push('COMPARISON PAIR IDENTICAL BYTES: the two day view frames are the same image.');
  }
}

// =====================================================================
// 20: a completed adaptation. The stay longer change review in its
// applied state, reached by driving the real flow on the seeded
// Today: open the Jerónimos Monastery stop (a timed visit; bench
// items like the flea market offer no stay longer), take the
// +30 min preview, apply it. The frame must show the applied review (what
// moves, what stays put) with its Undo; the shot carries a layout
// expectation on the applied box, and any missed step is logged
// loudly in the manifest rather than passing as evidence.
// =====================================================================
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
    console.log('ADAPT OPEN MISS: Jerónimos Monastery stop select not visible');
    globalNotes.push('ADAPTATION FRAME: Jerónimos Monastery stop select not found; frame 20 may not show the applied review.');
  }
  const chip = page.locator('.stay-longer__chip', { hasText: '+30 min' }).first();
  if (await chip.isVisible().catch(() => false)) {
    await chip.click().catch((e) => console.log('ADAPT CHIP FAIL', String(e).slice(0, 120)));
    await page.waitForTimeout(900);
  } else {
    console.log('ADAPT CHIP MISS');
    globalNotes.push('ADAPTATION FRAME: stay longer chip not found after opening the stop.');
  }
  const applyBtn = page.locator('.change-review__apply').first();
  if (await applyBtn.isVisible().catch(() => false)) {
    await applyBtn.click().catch((e) => console.log('ADAPT APPLY FAIL', String(e).slice(0, 120)));
    await page.waitForTimeout(1400);
  } else {
    console.log('ADAPT APPLY MISS');
    globalNotes.push('ADAPTATION FRAME: change review apply button not found.');
  }
  // Applying re renders the day; if the detail closed with the
  // render, reopen the stop so the applied review is on screen.
  const appliedVisible = await page.locator('.stay-longer__applied').isVisible().catch(() => false);
  if (!appliedVisible) {
    await openStop();
  }
}
await shot(page, errs, '20-today-change-applied.png', {
  scrollSel: '.stay-longer__applied',
  expect: { present: '.stay-longer__applied .change-review[data-state="applied"]', absent: '.stay-longer__preview .change-review' },
  note: 'Completed adaptation: stay longer (+30 min) applied to the Jerónimos Monastery stop; the applied change review with Undo stay longer. Since the iteration 7 fit gate, the bench ideas all still fit, so the review should show zero removals (Nothing leaves the plan). Since the iteration 8 chronology fix, the delay begins at the stayed item: the tram to Belém holds at 10:30 AM and only the monastery itself moves (now ends 1:00 PM).',
});

await ctx.close();
await browser.close();
server.close();
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify({ entries, globalNotes }, null, 2));
console.log('DONE', entries.length, 'shots;', entries.filter((e) => !e.sizeOk).length, 'size anomalies;', entries.reduce((n, e) => n + e.errors.length, 0), 'console errors');
