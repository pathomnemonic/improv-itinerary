// A small QR code encoder: byte mode, error correction level M, versions 1 to
// 10 (up to 213 bytes). Written in the repo so the invite link can be drawn as
// a code without a new dependency. It carries only the text it is given.
// Returns a square grid of booleans (true is a dark module).

// [total codewords, EC codewords per block, [blocks, data codewords] groups]
const VERSIONS: ReadonlyArray<readonly [number, number, ReadonlyArray<readonly [number, number]>]> = [
  [26, 10, [[1, 16]]],
  [44, 16, [[1, 28]]],
  [70, 26, [[1, 44]]],
  [100, 18, [[2, 32]]],
  [134, 24, [[2, 43]]],
  [172, 16, [[4, 27]]],
  [196, 18, [[4, 31]]],
  [242, 22, [[2, 38], [2, 39]]],
  [292, 22, [[3, 36], [2, 37]]],
  [346, 26, [[4, 43], [1, 44]]],
];

const ALIGN: ReadonlyArray<readonly number[]> = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

export const QR_MAX_BYTES = 213;

const EXP = new Array<number>(512);
const LOG = new Array<number>(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function rsRemainder(data: number[], ecLen: number): number[] {
  let gen = [1];
  for (let i = 0; i < ecLen; i++) {
    const next = new Array<number>(gen.length + 1).fill(0);
    for (let j = 0; j < gen.length; j++) {
      next[j] ^= gen[j];
      next[j + 1] ^= gen[j] === 0 ? 0 : EXP[LOG[gen[j]] + i];
    }
    gen = next;
  }
  const rem = new Array<number>(ecLen).fill(0);
  for (const b of data) {
    const factor = b ^ rem.shift()!;
    rem.push(0);
    if (factor !== 0) for (let i = 0; i < ecLen; i++) rem[i] ^= gen[i + 1] === 0 ? 0 : EXP[LOG[gen[i + 1]] + LOG[factor]];
  }
  return rem;
}

function utf8(text: string): number[] {
  return Array.from(new TextEncoder().encode(text));
}

function bch(value: number, bits: number, poly: number, polyBits: number): number {
  let v = value << bits;
  for (let i = polyBits + bits - 1; i >= bits; i--) if ((v >> i) & 1) v ^= poly << (i - bits);
  return (value << bits) | v;
}

function bitsFor(version: number, bytes: number[]): number[] {
  const out: number[] = [];
  const push = (v: number, n: number): void => {
    for (let i = n - 1; i >= 0; i--) out.push((v >> i) & 1);
  };
  const capacity = VERSIONS[version - 1][2].reduce((s, [n, d]) => s + n * d, 0) * 8;
  push(4, 4);
  push(bytes.length, version >= 10 ? 16 : 8);
  for (const b of bytes) push(b, 8);
  push(0, Math.min(4, capacity - out.length));
  while (out.length % 8) out.push(0);
  for (let pad = 0xec; out.length < capacity; pad = pad === 0xec ? 0x11 : 0xec) push(pad, 8);
  return out;
}

function codewords(version: number, bytes: number[]): number[] {
  const bits = bitsFor(version, bytes);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  const [, ecLen, groups] = VERSIONS[version - 1];
  const blocks: number[][] = [];
  let at = 0;
  for (const [n, d] of groups) for (let i = 0; i < n; i++) { blocks.push(data.slice(at, at + d)); at += d; }
  const ecs = blocks.map((b) => rsRemainder(b, ecLen));
  const out: number[] = [];
  const maxData = Math.max(...blocks.map((b) => b.length));
  for (let i = 0; i < maxData; i++) for (const b of blocks) if (i < b.length) out.push(b[i]);
  for (let i = 0; i < ecLen; i++) for (const e of ecs) out.push(e[i]);
  return out;
}

type Grid = boolean[][];

function emptyGrids(size: number): { mods: Grid; fn: Grid } {
  const make = (): Grid => Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  return { mods: make(), fn: make() };
}

function drawFunctionPatterns(version: number, mods: Grid, fn: Grid): void {
  const size = mods.length;
  const set = (r: number, c: number, dark: boolean): void => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    mods[r][c] = dark;
    fn[r][c] = true;
  };
  const finder = (r0: number, c0: number): void => {
    for (let dr = -1; dr <= 7; dr++)
      for (let dc = -1; dc <= 7; dc++) {
        const d = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
        set(r0 + dr, c0 + dc, d !== 2 && d !== 4);
      }
  };
  finder(0, 0);
  finder(0, size - 7);
  finder(size - 7, 0);
  for (let i = 8; i < size - 8; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  const pos = ALIGN[version - 1];
  for (const r of pos)
    for (const c of pos) {
      if ((r === 6 && c === 6) || (r === 6 && c === pos[pos.length - 1]) || (c === 6 && r === pos[pos.length - 1])) continue;
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) set(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
    }
  // Reserve format areas (drawn later) and the dark module.
  for (let i = 0; i < 9; i++) if (i !== 6) { set(8, i, false); set(i, 8, false); }
  for (let i = 0; i < 8; i++) { set(8, size - 1 - i, false); set(size - 1 - i, 8, false); }
  set(size - 8, 8, true);
  if (version >= 7) {
    const info = bch(version, 12, 0x1f25, 6);
    for (let i = 0; i < 18; i++) {
      const bit = ((info >> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      set(b, a, bit);
      set(a, b, bit);
    }
  }
}

function drawFormat(mods: Grid, mask: number): void {
  const size = mods.length;
  const data = (0 << 3) | mask; // level M is 00
  const bits = bch(data, 10, 0x537, 5) ^ 0x5412;
  const bit = (i: number): boolean => ((bits >> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) mods[i][8] = bit(i);
  mods[7][8] = bit(6);
  mods[8][8] = bit(7);
  mods[8][7] = bit(8);
  for (let i = 9; i < 15; i++) mods[8][14 - i] = bit(i);
  for (let i = 0; i < 8; i++) mods[8][size - 1 - i] = bit(i);
  for (let i = 8; i < 15; i++) mods[size - 15 + i][8] = bit(i);
  mods[size - 8][8] = true;
}

const MASKS: ReadonlyArray<(r: number, c: number) => boolean> = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

function placeData(mods: Grid, fn: Grid, words: number[]): void {
  const size = mods.length;
  const bits: boolean[] = [];
  for (const w of words) for (let i = 7; i >= 0; i--) bits.push(((w >> i) & 1) === 1);
  let k = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < size; v++) {
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        const up = ((right + 1) & 2) === 0;
        const r = up ? size - 1 - v : v;
        if (!fn[r][c] && k < bits.length) mods[r][c] = bits[k++];
      }
    }
  }
}

function penalty(m: Grid): number {
  const n = m.length;
  let score = 0;
  const lineScore = (get: (i: number) => boolean): void => {
    let run = 1;
    for (let i = 1; i < n; i++) {
      if (get(i) === get(i - 1)) run++;
      else { if (run >= 5) score += run - 2; run = 1; }
    }
    if (run >= 5) score += run - 2;
  };
  for (let r = 0; r < n; r++) lineScore((i) => m[r][i]);
  for (let c = 0; c < n; c++) lineScore((i) => m[i][c]);
  for (let r = 0; r < n - 1; r++)
    for (let c = 0; c < n - 1; c++) if (m[r][c] === m[r][c + 1] && m[r][c] === m[r + 1][c] && m[r][c] === m[r + 1][c + 1]) score += 3;
  const pat = [true, false, true, true, true, false, true, false, false, false, false];
  const rev = [...pat].reverse();
  const match = (get: (i: number) => boolean, at: number, p: boolean[]): boolean => p.every((v, i) => get(at + i) === v);
  for (let a = 0; a < n; a++)
    for (let b = 0; b <= n - 11; b++) {
      for (const p of [pat, rev]) {
        if (match((i) => m[a][i], b, p)) score += 40;
        if (match((i) => m[i][a], b, p)) score += 40;
      }
    }
  let dark = 0;
  for (const row of m) for (const v of row) if (v) dark++;
  score += Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
  return score;
}

/** Encode text to a QR grid, or null when it is too long for versions 1 to 10. */
export function encodeQr(text: string): boolean[][] | null {
  const bytes = utf8(text);
  let version = 0;
  for (let v = 1; v <= 10; v++) {
    const cap = VERSIONS[v - 1][2].reduce((s, [n, d]) => s + n * d, 0);
    const need = Math.ceil((4 + (v >= 10 ? 16 : 8) + bytes.length * 8) / 8);
    if (need <= cap) { version = v; break; }
  }
  if (!version) return null;
  const size = 17 + 4 * version;
  const { mods, fn } = emptyGrids(size);
  drawFunctionPatterns(version, mods, fn);
  placeData(mods, fn, codewords(version, bytes));
  let best: Grid | null = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const g = mods.map((row) => row.slice());
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (!fn[r][c] && MASKS[mask](r, c)) g[r][c] = !g[r][c];
    drawFormat(g, mask);
    const s = penalty(g);
    if (s < bestScore) { bestScore = s; best = g; }
  }
  return best;
}

/** An SVG string for the grid, with a four module quiet zone. */
export function qrSvg(grid: boolean[][], label: string): string {
  const n = grid.length;
  const q = 4;
  let path = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (grid[r][c]) path += 'M' + (c + q) + ' ' + (r + q) + 'h1v1h-1z';
  const esc = label.replace(/[&<>"]/g, '');
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + (n + 2 * q) + ' ' + (n + 2 * q) + '" role="img" aria-label="' + esc +
    '" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="' + path + '" fill="#000"/></svg>'
  );
}
