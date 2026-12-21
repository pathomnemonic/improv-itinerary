// Generate the two fixture PDFs for the G1 gate tests.
// Run: npx tsx scripts/generate-pdf-fixtures.ts
// Output: tests/fixtures/fictional-confirmation.pdf
//         tests/fixtures/textless.pdf
//
// All content is fictional. No real person, booking, or airline.

import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(process.cwd(), 'tests/fixtures');
mkdirSync(dir, { recursive: true });

// --- Helper: build a minimal single page PDF with optional text ---

function buildPdf(textLines: string[]): Uint8Array {
  // A minimal PDF 1.4 with one page. When textLines is empty the page
  // has no text content stream, so pdfjs-dist returns no text items.
  const hasText = textLines.length > 0;

  const streamContent = hasText
    ? 'BT\n/F1 12 Tf\n' + textLines.map((line, i) => `1 0 0 1 72 ${700 - i * 20} Tm\n(${pdfEscape(line)}) Tj`).join('\n') + '\nET\n'
    : '';

  const streamBytes = new TextEncoder().encode(streamContent);

  const objects: string[] = [];
  let nextObj = 1;

  // Obj 1: Catalog
  const catalogObj = nextObj++;
  objects.push(`${catalogObj} 0 obj\n<< /Type /Catalog /Pages ${catalogObj + 1} 0 R >>\nendobj`);

  // Obj 2: Pages
  const pagesObj = nextObj++;
  const pageObj = nextObj; // will be next
  objects.push(`${pagesObj} 0 obj\n<< /Type /Pages /Kids [${pageObj} 0 R] /Count 1 >>\nendobj`);

  // Obj 3: Page
  nextObj++;
  const fontDictRef = hasText ? ` /Font << /F1 ${nextObj} 0 R >>` : '';
  const contentsRef = hasText ? ` /Contents ${nextObj + 1} 0 R` : '';
  objects.push(`${pageObj} 0 obj\n<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 612 792] /Resources <<${fontDictRef} >>${contentsRef} >>\nendobj`);

  if (hasText) {
    // Obj 4: Font
    const fontObj = nextObj++;
    objects.push(`${fontObj} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj`);

    // Obj 5: Content stream
    const streamObj = nextObj++;
    objects.push(`${streamObj} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n${streamContent}endstream\nendobj`);
  }

  // Build the file
  const header = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  let body = '';
  const offsets: number[] = [];
  let pos = header.length;

  for (const obj of objects) {
    offsets.push(pos);
    const line = obj + '\n';
    body += line;
    pos += new TextEncoder().encode(line).length;
  }

  const xrefStart = pos;
  let xref = `xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) {
    xref += String(off).padStart(10, '0') + ' 00000 n \n';
  }

  const trailer = `trailer\n<< /Size ${offsets.length + 1} /Root ${catalogObj} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  const full = header + body + xref + trailer;
  return new TextEncoder().encode(full);
}

function pdfEscape(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

// --- Fictional flight confirmation PDF ---
const confirmationLines = [
  'ZZ Airways Booking Confirmation',
  '',
  'Booking reference: FICT42',
  '',
  'ZZ500 Rome (FCO) to London (LHR)',
  'Thu, Mar 12, 2026 2:30 PM - 4:45 PM',
  '',
  'Passenger: Jordan Rivera',
  'Seat: 14A',
  '',
  'This is a fictional booking for testing only.',
];

writeFileSync(join(dir, 'fictional-confirmation.pdf'), buildPdf(confirmationLines));

// --- Textless PDF (a page with no text content) ---
writeFileSync(join(dir, 'textless.pdf'), buildPdf([]));

console.log('Fixtures written to tests/fixtures/');
