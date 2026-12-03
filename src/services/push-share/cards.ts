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

export function renderCardPng(spec: CardSpec): Promise<Blob> {
  const scale = spec.scale ?? 2;
  const canvas = document.createElement("canvas");
  canvas.width = spec.width * scale;
  canvas.height = spec.height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("canvas 2d context is unavailable in this environment");
  }
  ctx.scale(scale, scale);

  if (Array.isArray(spec.background)) {
    const gradient = ctx.createLinearGradient(0, 0, 0, spec.height);
    const stops = spec.background;
    stops.forEach((color, index) => {
      gradient.addColorStop(
        stops.length === 1 ? 0 : index / (stops.length - 1),
        color,
      );
    });
    ctx.fillStyle = gradient;
  } else {
    ctx.fillStyle = spec.background;
  }
  ctx.fillRect(0, 0, spec.width, spec.height);

  spec.draw?.(ctx, spec.width, spec.height);

  const paddingX = spec.paddingX ?? 48;
  let y = spec.firstLineY ?? 96;
  for (const line of spec.lines) {
    y += line.gapBefore ?? 0;
    ctx.font = line.font;
    ctx.fillStyle = line.color;
    ctx.textAlign = line.align ?? "left";
    const x = line.align === "center"
      ? spec.width / 2
      : line.align === "right"
      ? spec.width - paddingX
      : paddingX;
    ctx.fillText(line.text, x, y);
    const metrics = ctx.measureText(line.text);
    const lineHeight = (metrics.actualBoundingBoxAscent ?? 0) +
      (metrics.actualBoundingBoxDescent ?? 0);
    y += Math.max(lineHeight, 1) + 18;
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("canvas produced no image"));
    }, "image/png");
  });
}
