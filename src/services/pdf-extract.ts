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
export async function extractPdfText(file: File): Promise<string | null> {
  // Dynamic import keeps pdfjs-dist out of the main bundle.
  const pdfjsLib = await import('pdfjs-dist');

  // Configure the worker from the package's own worker entry, carried
  // as a URL asset by Vite so the version always matches the library.
  // Under Vitest the asset URL is a '/@fs/...' path; pdf.js loads the
  // worker as a module, so hand it the plain file path there. In the
  // shipped build the URL is an ordinary asset path and passes through.
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl.startsWith('/@fs/')
    ? pdfWorkerUrl.slice('/@fs'.length)
    : pdfWorkerUrl;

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
