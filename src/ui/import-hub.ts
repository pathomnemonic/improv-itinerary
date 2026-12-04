// The import hub: one sheet for every way a trip arrives. The best
// path is "use my own AI": the traveler copies the app's prompt into
// the AI they already use, and pastes the reply back, which arrives in
// one unified format (parse/itinerary-json.ts). The same box also
// takes a pasted document, a Google Doc export, an artifact's text or
// a file, and the app routes the text by what it looks like.

import type { Repo } from '../services/repo';
import { itineraryPromptText, looksLikeItineraryJson, parseItineraryJson, type ImportPlan, type PromptMode } from '../parse/itinerary-json';
import { applyImportPlan } from '../parse/apply-plan';
import { dateLabel } from '../core/time';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function importHubHtml(): string {
  return (
    '<div class="import-hub">' +
    '<section class="import-hub__ai"><h3>Use your own AI <span class="import-hub__badge import-hub__badge--best">Recommended \u00B7 most accurate</span></h3>' +
    '<p class="muted">Works with ChatGPT, Claude, Gemini or any AI you like. Copy our prompt into it, add your plan or answer its questions, then paste its reply below. The reply comes back in a shape this app reads exactly, so nothing from your old itinerary gets lost: people, place notes, links and even things we did not plan a field for are kept.</p>' +
    '<div class="import-hub__prompts">' +
    '<button type="button" class="btn-secondary" data-import-prompt="plan">Copy prompt: plan a new trip</button>' +
    '<button type="button" class="btn-secondary" data-import-prompt="convert">Copy prompt: convert my plan</button>' +
    '</div><p class="import-hub__copied muted" id="import-copied" role="status"></p></section>' +
    '<section class="import-hub__paste"><h3>Paste the AI reply here</h3>' +
    '<label class="sr-only" for="doc-import-text">Paste here</label>' +
    '<textarea id="doc-import-text" rows="8" placeholder="Paste the AI reply here"></textarea>' +
    '<details class="import-hub__beta"><summary>Import a document or plain text instead <span class="import-hub__badge">Beta</span></summary>' +
    '<p class="muted">Pasting a document, a Google Doc, a Muse page or any itinerary text straight into the box above also works, but it is in beta: it finds dates, bookings and places, and can miss notes and details. For the most complete import, run it through your AI with our prompt first.</p>' +
    '<p class="import-hub__file"><label class="btn-tertiary import-hub__file-label">Open a file<input type="file" id="doc-import-file" accept=".json,.txt,.md,.html,.htm,text/plain,text/html,application/json" class="sr-only" /></label></p>' +
    '<details class="import-hub__tips"><summary>Where does my itinerary live?</summary><ul class="plain">' +
    '<li><b>Google Docs:</b> File, Download, Plain text (or select all, copy, paste).</li>' +
    '<li><b>Muse, Notion, other AI pages:</b> copy the page text, or save the page as HTML and open the file.</li>' +
    '<li><b>A chat with an AI:</b> use the prompt above, or paste the chat as it is.</li>' +
    '</ul></details></details></section>' +
    '<p><button type="button" class="btn-primary" id="doc-import-review">Review the import</button></p>' +
    '<p id="doc-import-error" class="warn" role="alert"></p>' +
    '<div id="import-hub-review" hidden></div></div>'
  );
}

export function planReviewHtml(plan: ImportPlan): string {
  const entries = plan.days.reduce((n, d) => n + d.entries.length, 0);
  const bookings = plan.days.reduce((n, d) => n + d.entries.filter((e) => 'item' in e && e.item.type === 'booking').length, 0);
  const choices = plan.days.reduce((n, d) => n + d.entries.filter((e) => 'choice' in e).length, 0);
  const li = (n: number, one: string, many: string): string => '<li>' + n + ' ' + (n === 1 ? one : many) + '</li>';
  return (
    '<section class="card doc-import"><h2>Import this trip?</h2>' +
    '<p><strong>' +
    esc(plan.title) +
    '</strong><br/><span class="muted">' +
    esc(dateLabel(plan.startDate)) +
    ' to ' +
    esc(dateLabel(plan.endDate)) +
    (plan.destinations.length ? ' · ' + esc(plan.destinations.join(', ')) : '') +
    '</span></p><ul class="plain doc-import__found">' +
    li(plan.days.length, 'day planned', 'days planned') +
    li(entries, 'entry', 'entries') +
    li(bookings, 'booking', 'bookings') +
    li(choices, 'decision to make', 'decisions to make') +
    li(plan.ideas.length, 'idea on the bench', 'ideas on the bench') +
    (plan.checks.length ? li(plan.checks.length, 'task with a deadline', 'tasks with deadlines') : '') +
    (plan.packing.length ? li(plan.packing.length, 'packing item', 'packing items') : '') +
    (plan.guide.length ? li(plan.guide.length, 'guide note', 'guide notes') : '') +
    (plan.contacts.length ? li(plan.contacts.length, 'emergency contact', 'emergency contacts') : '') +
    '</ul>' +
    '<ol class="import-preview">' +
    plan.days
      .map(
        (d) =>
          '<li><b>' +
          esc(dateLabel(d.date)) +
          (d.title ? ' · ' + esc(d.title) : '') +
          '</b><span class="muted">' +
          esc(
            d.entries
              .map((e) => ('item' in e ? e.item.title : e.choice.label + ' (choose one)'))
              .slice(0, 4)
              .join(', ') + (d.entries.length > 4 ? ', and ' + (d.entries.length - 4) + ' more' : ''),
          ) +
          '</span></li>',
      )
      .join('') +
    '</ol>' +
    (plan.warnings.length
      ? '<h3>Check these</h3><ul class="plain doc-import__notes">' + plan.warnings.map((w) => '<li class="muted">' + esc(w) + '</li>').join('') + '</ul>'
      : '') +
    '<p><button class="btn-primary" data-action="plan-import-confirm">Import ' +
    esc(plan.title) +
    '</button> <button class="btn-secondary" data-action="plan-import-back">Back</button></p></section>'
  );
}

export interface ImportHubDeps {
  repo: Repo;
  author: string;
  // Text that is not this app's own format goes to the document reader.
  onOtherText: (text: string) => void;
  // After an import: where to go.
  onImported: (tripId: string) => void;
}

async function copyText(text: string): Promise<boolean> {
  try {
    const nav = globalThis.navigator as unknown as { clipboard?: { writeText(t: string): Promise<void> } };
    if (!nav.clipboard) return false;
    await nav.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function wireImportHub(root: HTMLElement, deps: ImportHubDeps): void {
  const text = root.querySelector('#doc-import-text') as HTMLTextAreaElement | null;
  const file = root.querySelector('#doc-import-file') as HTMLInputElement | null;
  const err = root.querySelector('#doc-import-error') as HTMLElement | null;
  const copied = root.querySelector('#import-copied') as HTMLElement | null;
  const review = root.querySelector('#import-hub-review') as HTMLElement | null;
  const form = root.querySelector('.import-hub') as HTMLElement | null;

  root.querySelectorAll<HTMLElement>('[data-import-prompt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = (btn.dataset.importPrompt === 'convert' ? 'convert' : 'plan') as PromptMode;
      void copyText(itineraryPromptText(mode)).then((ok) => {
        if (!copied) return;
        if (ok) {
          copied.textContent =
            mode === 'plan'
              ? 'Copied. Paste it into your AI, answer its questions, then paste its reply below.'
              : 'Copied. Paste it into your AI, then paste your plan after it, and paste its reply below.';
        } else if (text) {
          // No clipboard access: show the prompt so it can be copied by hand.
          text.value = itineraryPromptText(mode);
          text.select();
          copied.textContent = 'Select all and copy this prompt, then replace it with your AI reply.';
        }
      });
    });
  });

  file?.addEventListener('change', () => {
    const f = file.files?.[0];
    if (!f) return;
    void f.text().then((t) => {
      if (text) text.value = t;
    });
  });

  root.querySelector('#doc-import-review')?.addEventListener('click', () => {
    const raw = text?.value ?? '';
    if (err) err.textContent = '';
    if (!raw.trim()) {
      if (err) err.textContent = 'Paste the text first, or open a file.';
      return;
    }
    if (!looksLikeItineraryJson(raw)) {
      deps.onOtherText(raw);
      return;
    }
    const result = parseItineraryJson(raw);
    if (!result.ok) {
      if (err) {
        err.innerHTML =
          esc(result.error) +
          ' Ask your AI to fix it with this message: <button type="button" class="btn-tertiary" data-copy-fix>Copy the fix request</button>';
        err.querySelector('[data-copy-fix]')?.addEventListener('click', () => void copyText(result.fixRequest));
      }
      return;
    }
    const plan = result.plan;
    if (!review || !form) return;
    review.innerHTML = planReviewHtml(plan);
    review.hidden = false;
    form.querySelectorAll<HTMLElement>('.import-hub__ai, .import-hub__paste, #doc-import-review').forEach((n) => (n.hidden = true));
    review.querySelector('[data-action="plan-import-back"]')?.addEventListener('click', () => {
      review.hidden = true;
      form.querySelectorAll<HTMLElement>('.import-hub__ai, .import-hub__paste, #doc-import-review').forEach((n) => (n.hidden = false));
    });
    review.querySelector('[data-action="plan-import-confirm"]')?.addEventListener('click', (ev) => {
      (ev.currentTarget as HTMLButtonElement).disabled = true;
      void applyImportPlan(deps.repo, plan, deps.author).then(
        (res) => deps.onImported(res.trip.id),
        (e) => {
          review.hidden = true;
          if (err) err.textContent = 'The import failed: ' + (e instanceof Error ? e.message : 'unknown error');
        },
      );
    });
  });
}
