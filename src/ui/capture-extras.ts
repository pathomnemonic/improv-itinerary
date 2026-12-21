// Extras for the capture sheet: scan a QR or barcode (BarcodeDetector where it exists), and a quiet
// "Paste what you copied" when the clipboard holds a booking. Each is absent
// when the device lacks it, never an error.
import { looksLikeBooking } from '../core/clipboard-sniff';

export function barcodeAvailable(): boolean {
  return typeof (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector === 'function';
}

export const EXTRAS_HTML =
  '<p class="capture-sheet__extras">' +
  '<label class="btn-secondary capture-sheet__scan" hidden>Scan a code<input type="file" accept="image/*" capture="environment" class="capture-sheet__scan-input" hidden /></label>' +
  '<button type="button" class="btn-secondary capture-sheet__clip" hidden>Paste what you copied</button></p>';

export function wireCaptureExtras(sheet: HTMLElement, text: HTMLTextAreaElement, note: HTMLElement): void {
  const fill = (value: string): void => {
    text.value = text.value ? text.value + '\n' + value : value;
    text.dispatchEvent(new Event('input'));
  };
  const scan = sheet.querySelector('.capture-sheet__scan') as HTMLElement | null;
  if (scan && barcodeAvailable()) {
    scan.hidden = false;
    scan.querySelector('input')?.addEventListener('change', (ev) => {
      const file = (ev.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const Det = (globalThis as unknown as { BarcodeDetector: new () => { detect(b: ImageBitmap): Promise<{ rawValue: string }[]> } }).BarcodeDetector;
      void createImageBitmap(file)
        .then((bmp) => new Det().detect(bmp))
        .then((codes) => {
          const v = codes[0]?.rawValue;
          if (v) fill(v);
          else note.textContent = 'No code found in that photo. Try again, closer and in better light.';
        })
        .catch(() => {
          note.textContent = 'That photo could not be read as a code.';
        });
    });
  }
  const clip = sheet.querySelector('.capture-sheet__clip') as HTMLButtonElement | null;
  const read = (navigator as { clipboard?: { readText?: () => Promise<string> } }).clipboard?.readText;
  if (clip && typeof read === 'function') {
    void navigator.clipboard.readText().then(
      (copied) => {
        if (!looksLikeBooking(copied).yes) return;
        clip.hidden = false;
        clip.addEventListener('click', () => {
          fill(copied);
          clip.hidden = true;
        });
      },
      () => undefined,
    );
  }
}
