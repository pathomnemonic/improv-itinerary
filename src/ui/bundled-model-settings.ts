// Settings section for the bundled small model (services/bundled-
// model.ts): the traveler's consent surface for the one time model
// download, its progress, and its deletion. Parsing never downloads
// anything; this section is the only place the download starts.
//
// Copy rules, matching the app's privacy posture: the size is stated
// before the tap, the download waits for WiFi by default, everything
// the model reads stays on the phone, and deleting the model is one
// tap with no penalty beyond returning to the other parse tiers.

import type { BundledStatus } from '../services/bundled-model';
import { BUNDLED_MODEL } from '../services/bundled-model';

export interface BundledSettingsManager {
  status(): Promise<BundledStatus>;
  download(): Promise<BundledStatus>;
  remove(): Promise<BundledStatus>;
}

const SIZE_LABEL = `${Math.round(BUNDLED_MODEL.sizeBytes / 1_000_000)} MB`;

// The section renders as an HTML string, so any free text that
// reaches it must be escaped at the interpolation. status.error is
// the one free text value in the section: the service sets it from
// its own constants and from one catch all that passes a caught
// exception's message through, and exception messages can carry
// runtime and platform text. Escaping keeps that text inert
// however its provenance changes (slice 14b claim 2).
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function bundledModelSectionHtml(status: BundledStatus | null): string {
  const head =
    '<h2>Reading pasted confirmations</h2>' +
    '<p class="muted">Newer phones read pasted confirmations with a model built into the phone. ' +
    'On other phones, this app can download a small model of its own (' +
    SIZE_LABEL +
    ', one time, on WiFi) and read them the same way, entirely on this device. ' +
    'Nothing you paste is sent anywhere, with or without the model.</p>';
  if (status === null) {
    return head + '<p class="muted">Checking this device…</p>';
  }
  switch (status.state) {
    case 'unsupported':
      return (
        head +
        '<p class="muted">This device reads pasted confirmations with the built in rules. ' +
        'Anything they cannot read can be added by hand.</p>'
      );
    case 'ready':
      return (
        head +
        '<p>The on device model is downloaded and ready.</p>' +
        '<p class="settings-actions"><button class="btn-secondary" data-action="bundled-model-remove">Delete the model</button></p>' +
        '<p class="muted">Deleting frees ' + SIZE_LABEL + '. You can download it again here at any time.</p>'
      );
    case 'downloading':
      return (
        head +
        '<p>Downloading the model… ' +
        (status.progress !== null ? Math.round(status.progress * 100) + '%' : '') +
        '</p>'
      );
    case 'verifying':
      return head + '<p>Checking the downloaded file…</p>';
    case 'error':
      return (
        head +
        '<p class="warn">' +
        escapeHtml(status.error ?? 'The model download failed.') +
        '</p>' +
        '<p class="settings-actions"><button class="btn-primary" data-action="bundled-model-download">Try the download again</button></p>'
      );
    default:
      return (
        head +
        '<p class="settings-actions"><button class="btn-primary" data-action="bundled-model-download">Download the model (' +
        SIZE_LABEL +
        ')</button></p>'
      );
  }
}

/** Fill and wire the section container inside a rendered Settings page. */
export function wireBundledModelSettings(root: HTMLElement, manager: BundledSettingsManager): void {
  const container = root.querySelector('#bundled-model-body');
  if (!container) return;
  let timer: ReturnType<typeof setInterval> | null = null;
  // Generation token: incremented on every render so that a poll
  // whose status() call started before the download settled but
  // resolves after the terminal render sees a stale token and
  // skips its repaint. This is the fix for the poll race where a
  // late-arriving 'downloading' snapshot overwrote the terminal
  // 'ready' state (fix/bundled-model-settings-poll-race).
  let generation = 0;

  const stopPolling = () => {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };

  /** True for states where the download is in progress and needs observation. */
  const isActive = (state: string): boolean =>
    state === 'downloading' || state === 'verifying';

  // The last HTML this view painted. A poll that returns a status
  // rendering to the identical string (a download holding at the
  // same rounded progress, say) must not repaint: replacing the
  // section's innerHTML twice a second destroys focus and screen
  // reader position for no visible change (code review pass 3,
  // slice 17, finding 7).
  let lastHtml: string | null = null;

  const render = (status: BundledStatus | null) => {
    generation++;
    const html = bundledModelSectionHtml(status);
    const repainted = html !== lastHtml;
    if (repainted) {
      lastHtml = html;
      container.innerHTML = html;
    }

    // Start polling whenever the rendered state is active (downloading
    // or verifying), regardless of whether this view initiated the
    // download. This is the fix for the frozen-snapshot defect: a
    // settings view mounted during an already active download now
    // observes it. Polling stops at terminal states. Each poll keeps
    // the generation guard from fix/bundled-model-settings-poll-race:
    // a status() result that resolves after a newer render is stale
    // and skips its repaint.
    if (status !== null && isActive(status.state)) {
      if (timer === null) {
        timer = setInterval(() => {
          // Self cancel: the host replaces the Settings page's
          // content on navigation, which detaches this section's
          // container. A poll whose container has left the document
          // has nothing left to observe, so it stops here, on its
          // first tick after the page went away, instead of polling
          // storage and repainting a detached node until the
          // download settles on its own (and instead of a second
          // interval stacking beside it on re entry). Only a
          // positively detached container cancels: a container
          // whose connected state is unknown keeps polling.
          if (container.isConnected === false) {
            stopPolling();
            return;
          }
          const tokenAtPollStart = generation;
          void manager.status().then((s) => {
            if (generation === tokenAtPollStart) {
              render(s);
            }
          });
        }, 500);
      }
    } else {
      stopPolling();
    }

    // The buttons are wired only on a repaint: an unchanged string
    // means the buttons already in the DOM are the ones this HTML
    // describes, and they carry their listeners from the render
    // that painted them. Wiring again would stack duplicate click
    // handlers on the same nodes.
    if (repainted) {
      container.querySelector('[data-action="bundled-model-download"]')?.addEventListener('click', () => {
        void (async () => {
          render({ state: 'downloading', progress: 0, sizeBytes: null, error: null });
          try {
            render(await manager.download());
          } finally {
            stopPolling();
          }
        })();
      });
      container.querySelector('[data-action="bundled-model-remove"]')?.addEventListener('click', () => {
        void (async () => {
          render(await manager.remove());
        })();
      });
    }
  };

  void manager.status().then(render);
}
