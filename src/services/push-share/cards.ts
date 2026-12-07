// cards.ts: one canvas rasterizer for the fleet's share cards.
// Roundsy podium cards, Dx and Language Dash result cards, Cathology
// verse cards, and Improv trip summaries all render on device to a PNG
// blob. There is no server side image generation anywhere in the
// fleet, so sharing a card costs nothing to run.

export interface CardLine {
  text: string;
  /** CSS font string, for example "600 44px Georgia, serif". */
  font: string;
  color: string;
  align?: CanvasTextAlign;
  /** Vertical offset from the previous line's baseline, in px. */
  gapBefore?: number;
}

export interface CardSpec {
  width: number;
  height: number;
  /** Solid color, or gradient stops from top to bottom. */
  background: string | string[];
  /** Inner margin for left and right aligned lines. Default 48. */
  paddingX?: number;
  /** Baseline of the first line, from the top. Default 96. */
  firstLineY?: number;
  lines: CardLine[];
  /** Escape hatch for app specific drawing (icons, grids, borders). */
  draw?: (
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
  ) => void;
  /** Render scale for crisp shares. Default 2. */
  scale?: number;
}

export interface PlacedLine {
  text: string;
  font: string;
  color: string;
  align: CanvasTextAlign;
  x: number;
  y: number;
}

/** The pixel size inside a CSS font string, or a plain default. */
export function fontSizePx(font: string): number {
  const m = /(\d+(?:\.\d+)?)px/.exec(font);
  return m ? Number(m[1]) : 16;
}

/** Where each line goes. Pure, so it can be tested without a canvas.
 *  measure(line) gives the drawn width and glyph height, either of which
 *  may be missing on a webview with no text metrics: then the font size
 *  stands in. Lines are cut with an ellipsis to the card width, drawing
 *  stops at the card height, and an empty line adds no gap. */
export function layoutCardLines(
  spec: Pick<CardSpec, 'width' | 'height' | 'paddingX' | 'firstLineY' | 'lines'>,
  measure: (line: CardLine) => { width?: number; height?: number },
): PlacedLine[] {
  const paddingX = spec.paddingX ?? 48;
  const maxWidth = Math.max(spec.width - paddingX * 2, 1);
  const placed: PlacedLine[] = [];
  let y = spec.firstLineY ?? 96;
  let first = true;
  for (const line of spec.lines) {
    if (line.text === '') continue;
    if (!first) y += line.gapBefore ?? 0;
    const size = fontSizePx(line.font);
    const m = measure(line);
    let text = line.text;
    const width = m.width ?? text.length * size * 0.55;
    if (width > maxWidth) {
      const keep = Math.max(Math.floor((text.length * maxWidth) / width) - 1, 1);
      text = text.slice(0, keep).trimEnd() + '\u2026';
    }
    if (y > spec.height) break;
    const align = line.align ?? 'left';
    const x =
      align === 'center'
        ? spec.width / 2
        : align === 'right' || align === 'end'
          ? spec.width - paddingX
          : paddingX;
    placed.push({ text, font: line.font, color: line.color, align: align === 'end' ? 'right' : align === 'start' ? 'left' : align, x, y });
    const glyph = m.height && m.height > 0 ? m.height : size;
    y += Math.max(glyph, 1) + 18;
    first = false;
  }
  return placed;
}

export async function renderCardPng(spec: CardSpec): Promise<Blob> {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    throw new Error('Cards can only be drawn where a canvas exists.');
  }
  const scale = spec.scale ?? 2;
  if (!(spec.width > 0 && spec.height > 0 && scale > 0 && spec.width * scale <= 8192 && spec.height * scale <= 8192)) {
    throw new Error('That card size is not drawable.');
  }
  // Wait for web fonts, so text is not drawn in a fallback face.
  try {
    await (document as Document & { fonts?: { ready?: Promise<unknown> } }).fonts?.ready;
  } catch {
    // Fonts are a nicety; draw anyway.
  }
  const canvas = document.createElement('canvas');
  canvas.width = spec.width * scale;
  canvas.height = spec.height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('canvas 2d context is unavailable in this environment');
  }
  ctx.scale(scale, scale);

  if (Array.isArray(spec.background)) {
    const gradient = ctx.createLinearGradient(0, 0, 0, spec.height);
    const stops = spec.background;
    stops.forEach((color, index) => {
      gradient.addColorStop(stops.length === 1 ? 0 : index / (stops.length - 1), color);
    });
    ctx.fillStyle = gradient;
  } else {
    ctx.fillStyle = spec.background;
  }
  ctx.fillRect(0, 0, spec.width, spec.height);

  if (spec.draw) {
    // The callback may change transform, alpha or clip: keep that to itself.
    ctx.save();
    try {
      spec.draw(ctx, spec.width, spec.height);
    } finally {
      ctx.restore();
    }
  }

  const placed = layoutCardLines(spec, (line) => {
    ctx.font = line.font;
    const m = ctx.measureText(line.text);
    const asc = m.actualBoundingBoxAscent;
    const desc = m.actualBoundingBoxDescent;
    return {
      width: typeof m.width === 'number' ? m.width : undefined,
      height: typeof asc === 'number' && typeof desc === 'number' ? asc + desc : undefined,
    };
  });
  for (const line of placed) {
    ctx.font = line.font;
    ctx.fillStyle = line.color;
    ctx.textAlign = line.align;
    ctx.fillText(line.text, line.x, line.y);
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('canvas produced no image'));
    }, 'image/png');
  });
}
