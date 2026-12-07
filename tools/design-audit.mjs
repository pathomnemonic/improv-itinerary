/* Design audit: measure the rendered app against docs/design-language.md.

   The unit tests read src/style.css as text, and the defects this tool
   was written to catch were not in the text: a custom property that
   resolved at :root instead of on the card, text that inherited the
   wrong color, a fill that was legible only in the stylesheet's own
   arithmetic. Only the browser knows what actually renders, so this
   loads the seeded sample trip at phone size and measures it.

   Per route it reports:
     tapTargets   interactive elements under 44px (a label counts as the
                  hit area of the checkbox it wraps)
     lowContrast  text under 4.5 to 1 (3 to 1 for large text)
     offScale     rendered font sizes that are not a type token size
     overflowX    horizontal scroll, which must be zero
     primaries    visible controls filled with the one coral action fill
                  (docs/design-language.md: one primary per screen; a
                  repeated row action is quiet). Reported, not gated.

   Contrast is an estimate and is reported as a lead, not a verdict. It
   composites each element's color over the nearest ancestors'
   backgrounds. It skips anything over a background image or gradient,
   and it can misjudge text on a translucent layer whose real backdrop is
   a sibling (the Today header's Now line measures 1.83 and reads fine).
   Confirm a finding with a screenshot and the computed colors before
   changing a color. Tap targets and overflow are exact.

   Set WIDTH and HEIGHT (for example WIDTH=820 HEIGHT=1180, or WIDTH=1440 HEIGHT=900)
   to audit tablet and desktop layouts.

   Usage (build first, as .github/workflows/ui-iteration.yml does):
     npm run build
     npx vite build -c tools/seed/vite.seed.config.ts
     mkdir -p .ci-serve && cp -r dist/* .ci-serve/ \
       && cp dist-seed/seed.html .ci-serve/ && cp -r dist-seed/assets/. .ci-serve/assets/
     node tools/design-audit.mjs
   Env: SERVE_DIR (default .ci-serve), OUT (default design-audit-out),
        ROUTES (comma list, default all), TEXT_SCALE (default 1; 2 = 200 percent text), STRICT=1 to exit 1 on any tap
        target under 44px or any horizontal overflow.
        THEME (lagoon|sand|midnight|forest|dusk|auto; default auto), CLOCK (ISO instant, default 2027-05-15T08:20:00Z = 9:20 Lisbon; 19:30Z shows the evening Today). */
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
const OUT = path.resolve(process.env.OUT || 'design-audit-out');
const TRIP = 'trip-sample-lisbon-porto';
const ALL_ROUTES = [
  'today', '', 'checks', 'vault', 'wrapped', 'essentials', 'exports', 'money',
  'album', 'trails', 'learn', 'highlights', 'discover', 'packing', 'kit', 'trip',
];
// TEXT_SCALE=2 reproduces the 200 percent platform text size.
const TEXT_SCALE = Number(process.env.TEXT_SCALE || 1);
const ROUTES = process.env.ROUTES ? process.env.ROUTES.split(',') : ALL_ROUTES;
// The type token sizes at the default root: display, screen, callout, title,
// body, button, caption, label, micro. 16px is the browser default for
// unstyled text and is deliberately not on the list: text at 16px has no
// role. (Typed fields are 16px too, but they carry a value, not a text node.)
// At TEXT_SCALE=2 the list doubles, so an element that stays at its old
// size is one whose size ignores the platform text setting (a px literal).
const SCALE_PX = [85, 34, 24, 22, 18, 16, 15, 14, 13, 12, 11, 11.2]; // the type tokens, field (16) and tab (0.7rem) and the Wrapped story size (2.5 x display) included
fs.mkdirSync(OUT, { recursive: true });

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
const ctx = await browser.newContext({
  // WIDTH and HEIGHT audit tablet (about 820 x 1180) and desktop (1440 x 900)
  // layouts. Phone size is the default; above 600 wide the context is not a
  // touch phone, so hover and the wide layouts apply as they would for a
  // person with a mouse.
  viewport: { width: Number(process.env.WIDTH) || 440, height: Number(process.env.HEIGHT) || 956 },
  isMobile: !(Number(process.env.WIDTH) > 600),
  hasTouch: !(Number(process.env.WIDTH) > 1000),
  colorScheme: 'dark',  // the 'auto' palette follows the phone; audit the dark default unless THEME says otherwise
  timezoneId: 'Europe/Lisbon',
});
const page = await ctx.newPage();
// CLOCK picks the fixed time of day (default 09:20 Lisbon). Evening and night
// show different Today sections (the recap fold opens from 6 PM, the just in
// time alerts appear near a cutoff), so run the evening too.
if (process.env.THEME) await page.addInitScript((t) => { try { localStorage.setItem('improv-itinerary.theme', JSON.stringify({ theme: t })); } catch {} }, process.env.THEME);
await page.clock.setFixedTime(new Date(process.env.CLOCK || '2027-05-15T08:20:00Z'));
await page.goto(BASE + 'seed.html', { waitUntil: 'load' });
await page.waitForFunction(() => document.title === 'SEEDED', null, { timeout: 30000 });
await page.waitForTimeout(800);

function measure(scale) {
  const lum = (c) => {
    const a = c.map((v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
  };
  const parse = (s) => {
    const m = s.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const over = (t, b) => ({
    r: t.r * t.a + b.r * (1 - t.a), g: t.g * t.a + b.g * (1 - t.a), b: t.b * t.a + b.b * (1 - t.a), a: 1,
  });
  const backdrop = (el) => {
    const chain = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.backgroundImage !== 'none') return null;
      const c = parse(cs.backgroundColor);
      if (c && c.a > 0) chain.push(c);
      if (c && c.a >= 1) break;
    }
    let base = { r: 7, g: 28, b: 36, a: 1 };
    for (let i = chain.length - 1; i >= 0; i--) base = over(chain[i], base);
    return base;
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && parseFloat(cs.opacity) > 0.05;
  };
  const name = (el) => {
    let s = el.tagName.toLowerCase();
    if (el.className && typeof el.className === 'string') s += '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.');
    return s;
  };
  const sizes = {}, samples = {}, lowContrast = [], tapTargets = [];
  const interactive = 'button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=switch]';
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el)) continue;
    const cs = getComputedStyle(el);
    if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1)) {
      const fs = Math.round(parseFloat(cs.fontSize) * 10) / 10;
      // SVG text is sized in the drawing's own units and scaled with it; not a type token role.
      if (el instanceof SVGElement) continue;
      sizes[fs] = (sizes[fs] || 0) + 1;
      (samples[fs] = samples[fs] || new Set()).add(name(el));
      const fg = parse(cs.color), bg = backdrop(el);
      // Icon only controls draw their glyph with a pseudo element and keep the label for
      // screen readers with fully transparent text; that is not a contrast failure.
      if (fg && bg && fg.a > 0) {
        const f = over(fg, bg);
        const l1 = lum([f.r, f.g, f.b]), l2 = lum([bg.r, bg.g, bg.b]);
        const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        const large = fs >= 24 || (fs >= 18.66 && parseInt(cs.fontWeight) >= 700);
        if (ratio < (large ? 3 : 4.5)) {
          lowContrast.push({ el: name(el), size: fs, ratio: Math.round(ratio * 100) / 100, text: el.textContent.trim().slice(0, 28) });
        }
      }
    }
    if (el.matches(interactive)) {
      const own = el.getBoundingClientRect();
      const hit = (el.closest('label') || el).getBoundingClientRect();
      // An invisible ::after that stretches the hit area (the lock marker's
      // popup target) counts toward the target size.
      const after = getComputedStyle(el, '::after');
      const padW = after.content !== 'none' && after.position === 'absolute' ? parseFloat(after.width) || 0 : 0;
      const padH = after.content !== 'none' && after.position === 'absolute' ? parseFloat(after.height) || 0 : 0;
      if ((own.width < 43.5 || own.height < 43.5) && (hit.width < 43.5 || hit.height < 43.5) && (padW < 43.5 || padH < 43.5)) {
        tapTargets.push({ el: name(el), w: Math.round(own.width), h: Math.round(own.height), text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24) });
      }
    }
  }
  const offScale = Object.entries(sizes)
    .filter(([k]) => !scale.includes(Number(k)))
    .map(([k, v]) => ({ px: Number(k), count: v, elements: [...samples[k]].slice(0, 6) }));
  const primaries = [...document.querySelectorAll('button,a')]
    .filter((e) => visible(e) && getComputedStyle(e).backgroundColor === 'rgb(183, 58, 40)')
    .map((e) => (e.textContent || '').trim().slice(0, 28));
  const se = document.scrollingElement;
  return { primaries, tapTargets, lowContrast, offScale, overflowX: se.scrollWidth - se.clientWidth, heading: document.querySelector('h1')?.textContent.slice(0, 40) };
}

const report = {};
for (const route of ROUTES) {
  const hash = '#/trip/' + TRIP + (route ? '/' + route : '');
  await page.goto(BASE + hash, { waitUntil: 'load' });
  await page.waitForTimeout(1800);
  if (TEXT_SCALE !== 1) {
    // The platform text setting changes the root font size; the type tokens are rem.
    await page.evaluate((px) => { document.documentElement.style.fontSize = px + 'px'; }, 16 * TEXT_SCALE);
    await page.waitForTimeout(500);
  }
  report[route || '(plan)'] = await page.evaluate(measure, SCALE_PX.map((v) => v * TEXT_SCALE));
  await page.screenshot({ path: path.join(OUT, (route || 'plan') + '.png'), fullPage: true }).catch(() => {});
}
fs.writeFileSync(path.join(OUT, 'design-audit.json'), JSON.stringify(report, null, 1));

let taps = 0, overflow = 0;
for (const [route, r] of Object.entries(report)) {
  taps += r.tapTargets.length;
  if (r.overflowX > 0) overflow++;
  const off = r.offScale.reduce((n, o) => n + o.count, 0);
  console.log(
    route.padEnd(11),
    'tap<44', String(r.tapTargets.length).padStart(3),
    '| contrast leads', String(r.lowContrast.length).padStart(3),
    '| off scale', String(off).padStart(3),
    '| overflowX', r.overflowX,
    '| primaries', r.primaries.length,
  );
}
console.log('report:', path.join(OUT, 'design-audit.json'));
await browser.close();
server.close();
if (process.env.STRICT && (taps > 0 || overflow > 0)) process.exit(1);
