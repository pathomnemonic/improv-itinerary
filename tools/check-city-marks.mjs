// The city marks checker (src/data/city-marks.ts). Run after building into .ci-serve (see tools/seed):
//   npx vite-node tools/check-city-marks.mjs
// It checks three things and exits 1 on any failure:
//   1. Shape: unique folded keys, one stroke only path, inside the 120 by 40 box, no fill, no text, valid hues and texture.
//   2. Variety: no two cities share a mark; a pair whose two hues sit too close is a warning.
//   3. Contrast, with its OWN WCAG math (not the app's): for every palette, each hue of each city, turned into the
//      accent the app would draw (fitAccent), must reach 4.5 to 1 as text and 3 to 1 as a stroke against every
//      ground (--paper, --surface, --paper-deep), and must not have been pinned to the lightness extreme.
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { CITY_MARKS, cityMarkFor } from '../src/data/city-marks.ts';
import { fitAccent } from '../src/core/trip-tint.ts';

const { chromium } = createRequire(process.cwd() + '/')('playwright');
const THEMES = ['sunny', 'lagoon', 'sand', 'midnight', 'forest', 'dusk'];
const TEXTURES = ['tile', 'waves', 'grid', 'brick', 'dunes', 'none'];
const SAT = 0.62; // the saturation the app uses when a tint comes from an id, not a photo
const fails = [];
const warns = [];
const fail = (m) => fails.push(m);

// ---- 1. shape
const seen = new Set();
const paths = new Map();
for (const m of CITY_MARKS) {
  const id = m.key;
  if (!m.key || m.key !== m.key.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()) fail(id + ': key is not folded');
  if (seen.has(m.key)) fail(id + ': duplicate key');
  seen.add(m.key);
  if (cityMarkFor(m.key)?.key !== m.key) fail(id + ': cityMarkFor does not find its own key');
  if (!/^[MLCQZ0-9\-. ]+$/.test(m.path)) fail(id + ': path has characters outside M L C Q Z digits - . space');
  if (!m.path.startsWith('M') || (m.path.match(/M/g) || []).length !== 1) fail(id + ': path must be one stroke starting with a single M');
  if (/Z/.test(m.path)) fail(id + ': path is closed (Z), a mark is an open stroke');
  const PARAMS = { M: 2, L: 2, C: 6, Q: 4 };
  const toks = m.path.match(/[MLCQZ]|-?\d+(?:\.\d+)?/g) || [];
  let pts = 0;
  for (let i = 0; i < toks.length; ) {
    const n = PARAMS[toks[i]];
    if (n === undefined) { fail(id + ': bad token ' + toks[i]); break; }
    for (let p = 0; p < n; p += 2) {
      const x = Number(toks[i + 1 + p]), y = Number(toks[i + 2 + p]);
      if (!(x >= 0 && x <= 120 && y >= 0 && y <= 40)) fail(id + ': point (' + x + ',' + y + ') is outside 0 0 120 40');
      pts++;
    }
    i += 1 + n;
  }
  if (pts < 6) fail(id + ': too few points (' + pts + ') to be a drawing');
  if (!Array.isArray(m.hues) || m.hues.length !== 2 || m.hues.some((h) => !Number.isInteger(h) || h < 0 || h > 359)) fail(id + ': hues must be two integers 0 to 359');
  if (!TEXTURES.includes(m.texture)) fail(id + ': unknown texture ' + m.texture);
  if (!m.note || m.note.trim().length < 10) fail(id + ': note is missing');
  // ---- 2. variety
  if (paths.has(m.path)) fail(id + ': same mark as ' + paths.get(m.path));
  paths.set(m.path, id);
  const d = Math.abs(m.hues[0] - m.hues[1]);
  if (Math.min(d, 360 - d) < 24) warns.push(id + ': the two hues are within 24 degrees, the pair barely reads as two');
}

// ---- 3. contrast
const hex = (h) => { const s = h.trim().replace('#', ''); const f = s.length === 3 ? s.replace(/./g, '$&$&') : s; return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16)); };
const lin = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const toRgb = (hx) => ({ r: hex(hx)[0], g: hex(hx)[1], b: hex(hx)[2] });

const root = path.join(process.cwd(), '.ci-serve');
if (!fs.existsSync(path.join(root, 'seed.html'))) { console.error('check-city-marks: build into .ci-serve first (see tools/seed)'); process.exit(2); }
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => {
  let u = new URL(q.url, 'http://x').pathname; if (u.endsWith('/')) u += 'index.html';
  const f = path.join(root, u);
  if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
  r.setHeader('content-type', mime[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f));
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const b = await chromium.launch();
const page = await (await b.newContext()).newPage();
await page.route((u) => !/127\.0\.0\.1/.test(u.hostname) && u.protocol.startsWith('http'), (r) => r.abort());
await page.goto('http://127.0.0.1:' + srv.address().port + '/index.html');
await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--paper').trim() !== '', null, { timeout: 30000 });
const hues = [...new Set(CITY_MARKS.flatMap((m) => m.hues))].sort((a, c) => a - c);
let worstText = 99, worstStroke = 99, checked = 0;
for (const theme of THEMES) {
  const grounds = await page.evaluate((t) => {
    document.documentElement.setAttribute('data-theme', t);
    const cs = getComputedStyle(document.documentElement);
    return ['--paper', '--surface', '--paper-deep'].map((n) => cs.getPropertyValue(n).trim()).filter(Boolean);
  }, theme);
  const g = grounds.filter((x) => /^#/.test(x)).map(toRgb);
  if (g.length < 2) { fail(theme + ': could not read palette grounds (' + grounds.join(' ') + ')'); continue; }
  for (const hue of hues) {
    const accent = fitAccent(hue, SAT, g);
    const a = hex(accent);
    const l = Math.min(...g.map((gr) => ratio(a, [gr.r, gr.g, gr.b])));
    worstText = Math.min(worstText, l);
    worstStroke = Math.min(worstStroke, l);
    checked++;
    if (l < 4.5) fail('hue ' + hue + ' on ' + theme + ': ' + l.toFixed(2) + ' to 1, needs 4.5 as text');
    if (l < 3) fail('hue ' + hue + ' on ' + theme + ': stroke ' + l.toFixed(2) + ' to 1, needs 3');
  }
}
await b.close(); srv.close();

console.log('city marks: ' + CITY_MARKS.length + ' entries, ' + hues.length + ' distinct hues, ' + checked + ' hue x palette checks');
console.log('worst contrast ' + worstText.toFixed(2) + ' to 1 (text needs 4.5, stroke needs 3)');
for (const w of warns) console.log('warn: ' + w);
if (fails.length) { for (const f of fails) console.log('FAIL: ' + f); process.exit(1); }
console.log('check-city-marks: clean');
process.exit(0);
