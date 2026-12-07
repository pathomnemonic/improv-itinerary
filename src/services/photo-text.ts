// Reading text from a photo, behind one owned interface. A traveler who holds a paper itinerary
// can photograph it and have the words land in the capture box, where the ordinary paste review
// takes over (nothing is applied directly). The browser implementation uses the platform's text
// detector where one exists (Chromium based browsers and WebViews with the Shape Detection API);
// a native plugin can replace it without touching callers. No model is bundled. Where nothing can
// read the photo, the reader says so plainly and the app points to the phone's own copy-text.

export interface PhotoTextReader {
  /** True when this device can read text from an image. */
  available(): boolean;
  read(image: Blob): Promise<string>;
}

interface DetectedText {
  rawValue: string;
  boundingBox?: { x: number; y: number; width: number; height: number };
}
interface TextDetectorLike {
  detect(image: ImageBitmap): Promise<DetectedText[]>;
}

type TextDetectorCtor = new () => TextDetectorLike;

function detectorCtor(): TextDetectorCtor | null {
  const g = globalThis as { TextDetector?: TextDetectorCtor };
  return typeof g.TextDetector === 'function' ? g.TextDetector : null;
}

/** Lines in reading order: top to bottom, left to right within a line. Pure, for tests. */
export function orderDetectedText(found: readonly DetectedText[]): string {
  const withBox = found.filter((f) => f.rawValue.trim() !== '');
  const sorted = [...withBox].sort((a, b) => {
    const ay = a.boundingBox?.y ?? 0;
    const by = b.boundingBox?.y ?? 0;
    const tol = Math.max(a.boundingBox?.height ?? 0, b.boundingBox?.height ?? 0) / 2;
    if (Math.abs(ay - by) > tol) return ay - by;
    return (a.boundingBox?.x ?? 0) - (b.boundingBox?.x ?? 0);
  });
  const lines: string[] = [];
  let lastY = -1e9;
  for (const f of sorted) {
    const y = f.boundingBox?.y ?? lines.length;
    const h = f.boundingBox?.height ?? 0;
    if (lines.length && Math.abs(y - lastY) <= h / 2) lines[lines.length - 1] += ' ' + f.rawValue.trim();
    else lines.push(f.rawValue.trim());
    lastY = y;
  }
  return lines.join('\n');
}

export class BrowserPhotoTextReader implements PhotoTextReader {
  available(): boolean {
    return detectorCtor() !== null && typeof createImageBitmap === 'function';
  }

  async read(image: Blob): Promise<string> {
    const Ctor = detectorCtor();
    if (!Ctor) throw new Error('This device cannot read text from a photo.');
    const bitmap = await createImageBitmap(image);
    try {
      return orderDetectedText(await new Ctor().detect(bitmap));
    } finally {
      bitmap.close?.();
    }
  }
}
