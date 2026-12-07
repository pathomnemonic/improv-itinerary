// Extras for the capture sheet: dictate (speech recognition where the device
// has it), scan a QR or barcode (BarcodeDetector where it exists), and a quiet
// "Paste what you copied" when the clipboard holds a booking. Each is absent
// when the device lacks it, never an error.
import { looksLikeBooking } from '../core/clipboard-sniff';

type SpeechCtor = new () => {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  stop(): void;
};

function speechCtor(): SpeechCtor | undefined {
  const g = globalThis as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
  return g.SpeechRecognition ?? g.webkitSpeechRecognition;
}

export function dictationAvailable(): boolean {
  return !!speechCtor();
}

export function barcodeAvailable(): boolean {
  return typeof (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector === 'function';
}

export const EXTRAS_HTML =
  '<p class="capture-sheet__extras">' +
  '<button type="button" class="btn-secondary capture-sheet__mic" hidden aria-pressed="false">Speak</button>' +
  '<label class="btn-secondary capture-sheet__scan" hidden>Scan a code<input type="file" accept="image/*" capture="environment" class="capture-sheet__scan-input" hidden /></label>' +
  '<button type="button" class="btn-secondary capture-sheet__clip" hidden>Paste what you copied</button></p>';

export function wireCaptureExtras(sheet: HTMLElement, text: HTMLTextAreaElement, note: HTMLElement): void {
  const fill = (value: string): void => {
    text.value = text.value ? text.value + '\n' + value : value;
    text.dispatchEvent(new Event('input'));
  };
  const mic = sheet.querySelector('.capture-sheet__mic') as HTMLButtonElement | null;
  const Ctor = speechCtor();
  if (mic && Ctor) {
    mic.hidden = false;
    let rec: InstanceType<SpeechCtor> | null = null;
    mic.addEventListener('click', () => {
      if (rec) {
        rec.stop();
        return;
      }
      rec = new Ctor();
      rec.lang = document.documentElement.lang || navigator.language || 'en-US';
      rec.interimResults = false;
      rec.onresult = (e) => {
        const parts: string[] = [];
        for (let i = 0; i < e.results.length; i++) parts.push(e.results[i][0].transcript);
        fill(parts.join(' ').trim());
      };
      const done = (): void => {
        rec = null;
        mic.setAttribute('aria-pressed', 'false');
        mic.textContent = 'Speak';
      };
      rec.onend = done;
      rec.onerror = done;
      mic.setAttribute('aria-pressed', 'true');
      mic.textContent = 'Listening. Tap to stop';
      rec.start();
    });
  }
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
