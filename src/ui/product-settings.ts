// Settings surfaces for the product layer (items 2, 3, and 4):
// the feedback form, the on device error log viewer, and the
// walkthrough replay, plus the link to the web glance page.
// Rendered as two Settings cards and wired here, in the
// bundled-model-settings pattern, so app.ts only hosts the cards.
//
// Privacy shape, stated on the cards themselves: the error log
// never leaves this device on its own; feedback is the only thing
// that sends, it sends only what the traveler typed, and the log
// rides along only when the attach box is ticked for that send.

import { FEEDBACK_TOPICS, type FeedbackService } from '../services/feedback';
import type { ErrorLog } from '../services/error-log';

export interface ProductSettingsDeps {
  feedback: FeedbackService | null;
  /** The signed in user's id, or null. Read fresh at submit time. */
  userId: () => string | null;
  errorLog: ErrorLog;
}

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function feedbackSectionHtml(deps: ProductSettingsDeps): string {
  const signedIn = deps.userId() !== null;
  const available = deps.feedback?.available ?? false;
  const entries = deps.errorLog.entries().length;
  const topicOptions = FEEDBACK_TOPICS.map(
    (t) => '<option value="' + t + '">' + t + '</option>',
  ).join('');
  const gate = !available
    ? '<p class="muted">Feedback sending is not available in this build.</p>'
    : !signedIn
      ? '<p class="muted">Sign in above to send feedback. What you write goes to the maker of the app, with nothing attached unless you choose it below.</p>'
      : '';
  return (
    '<h2>Help and feedback</h2>' +
    '<p><a class="settings-link" href="#/glance">Today at a glance<span class="settings-link__arrow" aria-hidden="true">›</span></a></p>' +
    '<p><a class="settings-link" href="#/welcome">Replay the welcome tour<span class="settings-link__arrow" aria-hidden="true">›</span></a></p>' +
    gate +
    '<form id="feedback-form" class="feedback-form">' +
    '<label>What is this about? ' +
    '<select name="topic" aria-label="Feedback topic">' +
    topicOptions +
    '</select></label>' +
    '<label>Your message ' +
    '<textarea name="message" rows="4" maxlength="4000" required aria-label="Your feedback message"></textarea></label>' +
    '<label class="settings-toggle"><input type="checkbox" name="attach" /> Attach the on device error log (' +
    entries +
    (entries === 1 ? ' entry' : ' entries') +
    ')</label>' +
    '<p class="muted">The log stays on this device unless you tick that box for this send.</p>' +
    '<p class="settings-actions"><button type="submit" class="btn-primary"' +
    (!available || !signedIn ? ' disabled' : '') +
    '>Send feedback</button></p>' +
    '<p class="feedback-status" role="status"></p>' +
    '</form>'
  );
}

export function diagnosticsSectionHtml(deps: ProductSettingsDeps): string {
  const entries = deps.errorLog.entries();
  const recent = entries.slice(-5).reverse();
  const list =
    recent.length === 0
      ? '<p class="muted">Nothing recorded. When the app hits an error, it lands here, on this device only.</p>'
      : '<ul class="error-log-list">' +
        recent
          .map(
            (e) =>
              '<li><strong>' +
              esc(e.kind) +
              '</strong> ' +
              esc(e.atISO.slice(0, 19).replace('T', ' ')) +
              '<br />' +
              esc(e.message) +
              '</li>',
          )
          .join('') +
        '</ul>';
  return (
    '<h2>Diagnostics</h2>' +
    '<p class="muted">Errors the app has recorded on this device (' +
    entries.length +
    '). Nothing here is sent anywhere on its own. Export it yourself, or attach it to feedback above when you choose to.</p>' +
    list +
    '<p class="settings-actions">' +
    '<button type="button" class="btn-secondary" data-action="export-error-log">Export the log</button> ' +
    '<button type="button" class="btn-secondary" data-action="clear-error-log">Clear the log</button></p>' +
    '<p class="diagnostics-status" role="status"></p>'
  );
}

function downloadText(filename: string, text: string): boolean {
  try {
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return false;
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}

export function wireProductSettings(root: HTMLElement, deps: ProductSettingsDeps): void {
  const status = root.querySelector('.diagnostics-status');
  root
    .querySelector('[data-action="export-error-log"]')
    ?.addEventListener('click', () => {
      const text = deps.errorLog.exportText();
      const ok = downloadText('improv-itinerary-error-log.json', text);
      if (status) {
        status.textContent = ok
          ? 'Log exported.'
          : 'Export is not available here. Attach the log to feedback instead.';
      }
    });
  root.querySelector('[data-action="clear-error-log"]')?.addEventListener('click', () => {
    deps.errorLog.clear();
    if (status) status.textContent = 'Log cleared.';
    const list = root.querySelector('.error-log-list');
    if (list) list.remove();
  });

  const form = root.querySelector('#feedback-form') as HTMLFormElement | null;
  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    void (async () => {
      const out = root.querySelector('.feedback-status');
      const data = new FormData(form);
      const attach = data.get('attach') === 'on';
      try {
        if (!deps.feedback) throw new Error('Feedback is not available in this build.');
        await deps.feedback.submit(
          {
            topic: String(data.get('topic') ?? ''),
            message: String(data.get('message') ?? ''),
            diagnostics: attach ? deps.errorLog.exportText() : null,
          },
          deps.userId(),
        );
        if (out) out.textContent = 'Sent. Thank you.';
        form.reset();
      } catch (e) {
        if (out) out.textContent = e instanceof Error ? e.message : 'Feedback could not be sent.';
      }
    })();
  });
}
