// G1: PDF confirmation import. A fixture PDF yields extracted text
// containing the confirmation's flight line, and the hub route sends
// that text to the same parse entry pasted text uses. A textless
// fixture PDF yields the plain "no readable text" message.
//
// Negative control at this head: the accept list has no .pdf and the
// PDF routing does not exist.

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { importHubHtml } from '../src/ui/import-hub';

describe('PDF import (G1)', () => {
  // ---------- Accept list ----------

  it('the file input accept list includes .pdf and application/pdf', () => {
    const html = importHubHtml();
    const match = html.match(/accept="([^"]*)"/);
    expect(match).not.toBeNull();
    const accept = match![1];
    expect(accept).toContain('.pdf');
    expect(accept).toContain('application/pdf');
  });

  // ---------- Extraction from a real fixture PDF ----------

  it('extracts text from the fictional flight confirmation fixture PDF', async () => {
    const { extractPdfText } = await import('../src/services/pdf-extract');
    const bytes = readFileSync(join(process.cwd(), 'tests/fixtures/fictional-confirmation.pdf'));
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const file = new File([blob], 'fictional-confirmation.pdf', { type: 'application/pdf' });
    const text = await extractPdfText(file);
    expect(text).not.toBeNull();
    // The fixture contains a fictional flight line the tier 1 parser would see.
    expect(text).toContain('ZZ500');
    expect(text).toContain('FCO');
    expect(text).toContain('LHR');
  });

  it('returns null for the textless fixture PDF', async () => {
    const { extractPdfText } = await import('../src/services/pdf-extract');
    const bytes = readFileSync(join(process.cwd(), 'tests/fixtures/textless.pdf'));
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const file = new File([blob], 'textless.pdf', { type: 'application/pdf' });
    const text = await extractPdfText(file);
    expect(text).toBeNull();
  });

  // ---------- Routing: PDF text goes to the same parse entry as pasted text ----------

  it('the hub file handler routes PDFs through extractPdfText and places text in the textarea', () => {
    const hub = readFileSync(join(process.cwd(), 'src/ui/import-hub.ts'), 'utf8');
    // The PDF branch must exist in the file change handler.
    expect(hub).toContain("import('../services/pdf-extract')");
    expect(hub).toContain('extractPdfText');
    // The extracted text is placed in the same textarea pasted text uses.
    const pdfBranch = hub.slice(hub.indexOf('extractPdfText'));
    expect(pdfBranch).toContain('text.value = extracted');
  });
});

import { workerSource } from '../src/services/pdf-extract';
describe('pdf worker source', () => {
  it('maps the test run forms to a file path and leaves shipped URLs alone', () => {
    expect(workerSource('/@fs/a/b/pdf.worker.mjs')).toBe('/a/b/pdf.worker.mjs');
    expect(workerSource('/node_modules/pdfjs-dist/build/pdf.worker.mjs', '/work/app/')).toBe('/work/app/node_modules/pdfjs-dist/build/pdf.worker.mjs');
    expect(workerSource('/assets/pdf.worker-abc123.mjs', '/work/app')).toBe('/assets/pdf.worker-abc123.mjs');
  });
});
