// Disclosure sheet: the in-app disclosure shown before any permission
// request for background recording. Implements the landed
// DisclosureSheetBridge interface.
//
// The sheet is a bottom sheet rendered into the document body,
// following the repo's own sheet and bar patterns (askChoiceBar).
// Continue resolves true, Not now / backdrop / dismissal resolves
// false. Showing a second sheet settles an already open one as false.

import type { DisclosureSheetBridge, RecordingMode } from '../services/background-recording';
import { disclosureCopy } from '../services/background-recording';

let activeSettle: (() => void) | null = null;

export function createDisclosureSheet(): DisclosureSheetBridge {
  return {
    show(opts: { tripName: string; mode: RecordingMode; batteryExpectation: string }): Promise<boolean> {
      // Settle any already open sheet as false.
      if (activeSettle) {
        activeSettle();
        activeSettle = null;
      }

      return new Promise<boolean>((resolve) => {
        let done = false;

        const finish = (result: boolean): void => {
          if (done) return;
          done = true;
          if (activeSettle === settle) activeSettle = null;
          backdrop.remove();
          sheet.remove();
          resolve(result);
        };

        const settle = (): void => finish(false);
        activeSettle = settle;

        // Backdrop
        const backdrop = document.createElement('div');
        backdrop.className = 'disclosure-sheet-backdrop';
        backdrop.style.cssText =
          'position:fixed;inset:0;background:rgba(0,0,0,0.4);z-index:9998;';
        backdrop.addEventListener('click', () => finish(false));

        // Sheet
        const sheet = document.createElement('div');
        sheet.className = 'disclosure-sheet';
        sheet.setAttribute('role', 'dialog');
        sheet.setAttribute('aria-label', 'Background recording disclosure');
        sheet.style.cssText =
          'position:fixed;bottom:0;left:0;right:0;z-index:9999;' +
          'background:var(--surface,#fff);border-radius:16px 16px 0 0;' +
          'padding:24px 20px 32px;max-height:80vh;overflow-y:auto;' +
          'box-shadow:0 -2px 16px rgba(0,0,0,0.15);';

        // Title
        const title = document.createElement('h2');
        title.style.cssText = 'margin:0 0 12px;font-size:1.125rem;';
        title.textContent = 'Background recording';
        sheet.appendChild(title);

        // Body text: the landed disclosureCopy
        const body = document.createElement('p');
        body.style.cssText = 'margin:0 0 20px;line-height:1.5;';
        body.textContent = disclosureCopy(opts.mode);
        sheet.appendChild(body);

        // Button row
        const btnRow = document.createElement('div');
        btnRow.style.cssText = 'display:flex;gap:12px;';

        const continueBtn = document.createElement('button');
        continueBtn.type = 'button';
        continueBtn.className = 'btn btn--primary';
        continueBtn.textContent = 'Continue';
        continueBtn.style.cssText = 'flex:1;padding:12px;border:none;border-radius:8px;font-size:1rem;cursor:pointer;';
        continueBtn.addEventListener('click', () => finish(true));

        const notNowBtn = document.createElement('button');
        notNowBtn.type = 'button';
        notNowBtn.className = 'btn btn--secondary';
        notNowBtn.textContent = 'Not now';
        notNowBtn.style.cssText = 'flex:1;padding:12px;border:1px solid #ccc;border-radius:8px;font-size:1rem;cursor:pointer;background:transparent;';
        notNowBtn.addEventListener('click', () => finish(false));

        btnRow.appendChild(continueBtn);
        btnRow.appendChild(notNowBtn);
        sheet.appendChild(btnRow);

        document.body.appendChild(backdrop);
        document.body.appendChild(sheet);
      });
    },
  };
}
