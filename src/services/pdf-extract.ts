// On device PDF text extraction using pdfjs-dist (Mozilla PDF.js).
// Loaded lazily: nothing in this module joins the first load bundle.
// The bytes stay on device; nothing is uploaded anywhere.

import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url';

/**
 * Extract all text from a PDF file, page by page in page order,
 * with page breaks preserved as line breaks. Returns the joined
 * text, or null when the PDF has no readable text layer (a scan).
 * Throws on a corrupt or unreadable file so the caller can show
 * its existing failure treatment.
 */
/** The worker source pdf.js can load: a file path under a test run, the asset URL otherwise. */
export function workerSource(url: string, cwd?: string): string {
  if (url.startsWith('/@fs/')) return url.slice('/@fs'.length);
  if (url.startsWith('/node_modules/')) {
    const root = cwd ?? (globalThis as { process?: { cwd?: () => string } }).process?.cwd?.();
    if (root) return root.replace(/\/$/, '') + url;
  }
  return url;
}

export async function extractPdfText(file: File): Promise<string | null> {
  // Dynamic import keeps pdfjs-dist out of the main bundle.
  const pdfjsLib = await import('pdfjs-dist');

  // Configure the worker from the package's own worker entry, carried
  // as a URL asset by Vite so the version always matches the library.
  // Under Vitest the asset URL is not a web URL: it is either a
  // '/@fs/...' path (the package sits outside the project root) or a
  // root relative '/node_modules/...' path (it sits inside it, as in CI).
  // pdf.js loads the worker as a module from a file path there, so hand
  // it the real file path. In the shipped build the URL is an ordinary
  // asset path ('/assets/...') and passes through untouched.
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerSource(pdfWorkerUrl);

  const buffer = await file.arrayBuffer();
  const doc = await pdfjsLib.getDocument({ data: buffer }).promise;

  const pageTexts: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const lines = content.items
      .filter((item) => 'str' in item)
      .map((item) => (item as { str: string }).str);
    pageTexts.push(lines.join(' '));
  }

  await doc.destroy();

  const text = pageTexts.join('\n').trim();
  if (text === '') return null;
  return text;
}
