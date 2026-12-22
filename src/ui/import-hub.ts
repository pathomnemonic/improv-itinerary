// The import hub: one sheet for every way a trip arrives. The best
// path is "use my own AI": the traveler copies the app's prompt into
// the AI they already use, and pastes the reply back, which arrives in
// one unified format (parse/itinerary-json.ts). The same box also
// takes a pasted document, a Google Doc export, an artifact's text or
// a file, and the app routes the text by what it looks like.

import type { Repo } from '../services/repo';
import { createReviewBack } from './review-back';
import { emlToText, looksLikeEml } from '../parse/eml';
import { loadProfile, profileService } from './profile';
import { EMPTY_BRIEF, SEND_NOW_TEXT, continueText, briefHasContent, briefText, loadBrief, saveBrief, type TripBrief } from '../parse/trip-brief';
import type { Trip } from '../core/types';
import { placesToImportJson, readPlacesFile } from '../parse/places-file';
import { downloadFile } from './download-file';
import { itineraryPromptText, updatePromptText, looksLikeItineraryJson, looksLikeTruncatedJson, mergeImportPlans, parseItineraryJson, type ImportPlan, type PromptMode } from '../parse/itinerary-json';
import { applyImportPlan, dedupeImportedItems } from '../parse/apply-plan';
import { geocodeImportItems } from '../parse/geocode';
import { diffPlanAgainstTrip, diffReviewHtml, planAddsOnly, applyTickedMoves, type PlanDiff } from '../parse/plan-diff';
import { dateLabel } from '../core/time';
import { snapshotTrip, undoImport } from '../services/import-undo';
import { looksLikeBooking } from '../core/clipboard-sniff';
import { getDefaultEmailInboxService, type EmailInboxService, type HeldEmailSummary, type LocalEmailDraft } from '../services/email-inbox';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function field(name: keyof TripBrief, label: string, placeholder: string, multi = false, rows = 2): string {
  const id = 'brief-' + name;
  return (
    '<label class="import-hub__field" for="' + id + '"><span>' + esc(label) + '</span>' +
    (multi
      ? '<textarea id="' + id + '" data-brief="' + name + '" rows="' + rows + '" placeholder="' + esc(placeholder) + '" autocomplete="off"></textarea>'
      : '<input id="' + id + '" data-brief="' + name + '" type="text" placeholder="' + esc(placeholder) + '" autocomplete="off" />') +
    '</label>'
  );
}

// Until the traveler says whether they already have a plan or are starting
// from scratch, only that question shows. Each gated block says who it is for;
// adding to an existing trip is always a conversion, so nothing is gated there.
function gate(add: boolean, who: 'plan' | 'convert' | 'any'): string {
  return add ? '' : ' data-intent-show="' + who + '" hidden';
}

/** Whether a gated block shows once the traveler has answered the question. */
export function intentShows(who: string | undefined, chosen: string | undefined): boolean {
  return who === 'any' || who === chosen;
}

/** The step strip: one circle per step, the current one filled by wiring. */
function stepperHtml(add: boolean): string {
  const labels = add ? ['Ask your AI', 'Paste the reply'] : ['Your goal', 'Ask your AI', 'Paste the reply'];
  const first = add ? 2 : 1;
  // In add-to-trip mode the hub's Back names its destination to avoid
  // colliding with the outer step-level Back that returns to the chooser.
  const backLabel = add ? '\u2039 Back to Ask your AI' : '\u2039 Back';
  return (
    '<ol class="import-steps" aria-label="Import steps">' +
    labels.map((l, n) => '<li data-step-dot="' + (first + n) + '"><span class="import-steps__n">' + (n + 1) + '</span><span class="import-steps__l">' + l + '</span></li>').join('') +
    '</ol><p class="import-step__back-row"><button type="button" class="btn-tertiary" data-step-go="back" hidden>' + backLabel + '</button></p>'
  );
}

function daysLeft(expiresAt: string): string {
  const ms = new Date(expiresAt).getTime() - Date.now();
  const days = Math.max(0, Math.ceil(ms / 86_400_000));
  if (days === 0) return 'expires today';
  if (days === 1) return '1 day left';
  return days + ' days left';
}

function emailSectionHtml(
  summaries: HeldEmailSummary[],
  drafts: LocalEmailDraft[],
  offline: boolean,
  stale: boolean,
): string {
  const activeDrafts = drafts.filter((d) => d.state !== 'imported' && d.state !== 'dismissed');
  if (summaries.length === 0 && activeDrafts.length === 0 && !offline) return '';

  let body = '';

  if (offline && summaries.length === 0 && activeDrafts.length === 0) {
    body = '<p class="muted">You are offline. Your waiting emails will show when you are back online.</p>';
  } else {
    if (stale && summaries.length > 0) {
      body += '<p class="muted">These may be out of date. The app will check when you are back online.</p>';
    }

    for (const s of summaries) {
      body +=
        '<div class="import-hub__email-row" data-email-id="' + esc(s.id) + '">' +
        '<p><b>' + esc(s.subject || '(no subject)') + '</b><br>' +
        '<span class="muted">' + esc(s.senderDisplay) + ' · ' + esc(daysLeft(s.expiresAt)) + '</span></p>' +
        '<button type="button" class="btn-primary btn-sm" data-email-pickup="' + esc(s.id) + '">Read this email</button> ' +
        '<button type="button" class="btn-tertiary btn-sm" data-email-dismiss-remote="' + esc(s.id) + '">Dismiss</button>' +
        '</div>';
    }

    for (const d of activeDrafts) {
      body +=
        '<div class="import-hub__email-row" data-draft-id="' + esc(d.draftId) + '">' +
        '<p><b>' + esc(d.subject || '(no subject)') + '</b> <span class="muted">(saved on this device)</span><br>' +
        '<span class="muted">' + esc(d.senderDisplay) + '</span></p>';
      if (!d.bodyAvailable) {
        body +=
          '<p class="muted">No supported booking was found in the email body. Attachments were not read. Nothing has been added to your trip.</p>' +
          '<button type="button" class="btn-tertiary btn-sm" data-email-dismiss-draft="' + esc(d.draftId) + '">Dismiss</button>';
      } else if (d.state === 'saved' || d.state === 'review_ready') {
        body +=
          '<button type="button" class="btn-primary btn-sm" data-email-review-draft="' + esc(d.draftId) + '">Review this email</button> ' +
          '<button type="button" class="btn-tertiary btn-sm" data-email-dismiss-draft="' + esc(d.draftId) + '">Dismiss</button>';
      } else if (d.state === 'needs_help') {
        body +=
          '<p class="muted">No supported booking was found in the email body. Attachments were not read. Nothing has been added to your trip.</p>' +
          '<button type="button" class="btn-tertiary btn-sm" data-email-dismiss-draft="' + esc(d.draftId) + '">Dismiss</button>';
      }
      body += '</div>';
    }
  }

  return (
    '<section class="import-hub__emails" data-step1-only>' +
    '<h3 role="heading" aria-level="2">Emails waiting</h3>' +
    body +
    '</section>'
  );
}

export function importHubHtml(opts: { addToTrip?: boolean } = {}): string {
  const add = !!opts.addToTrip;
  return (
    '<div class="import-hub' + (add ? ' import-hub--add' : '') + '" data-first-step="' + (add ? 2 : 1) + '">' +
    stepperHtml(add) +
    // Email section placeholder, populated by wiring.
    '<div id="import-hub-emails"></div>' +
    (add
      ? ''
      : '<section class="import-step" data-step="1"><h3 role="heading" aria-level="2">What are you doing?</h3><div class="import-hub__intent" role="group" aria-label="What are you doing?">' +
        '<button type="button" class="import-hub__intent-btn" data-intent="convert" aria-pressed="false"><b>I already have a plan</b><span>Bring in an itinerary, notes or bookings from somewhere else.</span></button>' +
        '<button type="button" class="import-hub__intent-btn" data-intent="plan" aria-pressed="false"><b>Start from scratch</b><span>Have your AI plan a new trip with me.</span></button>' +
        '</div></section>') +
    '<section class="import-hub__ai import-step" data-step="2"' + (add ? '' : ' hidden') + '><h3 role="heading" aria-level="2">Use your own AI <span class="import-hub__badge import-hub__badge--best">Recommended \u00B7 most accurate</span></h3>' +
    '<details class="import-hub__tips"' + gate(add, 'any') + '><summary>Which AI, and which settings?</summary>' +
    '<p class="muted">Works with ChatGPT, Claude, Gemini or any AI. Copy our prompt, give it your plan, paste its reply below. Nothing from your old plan is lost.</p>' +
    '<ul class="import-hub__tip-list">' +
    '<li><b>Use the strongest model you have.</b> Pick the most capable option in the app (often called Thinking, Extended or Pro), not a fast or mini one. This is a long, careful job.</li>' +
    '<li><b>Turn on web search.</b> The AI can then check opening hours and give you real links instead of guessing.</li>' +
    '<li><b>Start a fresh chat</b> and paste our prompt first. Attach files or screenshots instead of pasting them if your AI allows it.</li>' +
    '<li><b>Paid plans give longer replies.</b> If the reply stops early, the app tells you and gives you a message that asks for the rest.</li>' +
    '<li><b>If your AI starts chatting</b> or asking questions instead of sending the file, use the "ask my AI to send the file now" button and paste that in.</li>' +
    '<li><b>Read the warnings.</b> Anything the AI was unsure of is marked, and the app lists what to double check before you rely on it.</li>' +
    '</ul><p class="muted">This is our current advice. We are still testing which AIs and settings do best.</p>' +
    '<p class="muted import-hub__convert-hint"' + gate(add, 'convert') + '><b>Planned it somewhere else?</b> Copy the convert prompt, give your AI everything you have (notes, emails, PDFs, screenshots), then paste its reply below. Your AI reads it all; this app only reads the reply.</p>' +
    '</details>' +
    (add ? '' : '<details class="import-hub__brief" open' + gate(add, 'plan') + '><summary>Planning a new trip? Tell it the basics <span class="muted">(optional, saved on this device)</span></summary>' +
    '<p class="muted">Write it however you like: loose, short, half finished. Your AI works out the details and builds the whole trip in one reply instead of interviewing you. Anything you leave blank it assumes and tells you.</p>' +
    '<div class="import-hub__fields">' +
    field('where', 'Where to', 'Lisbon and Porto, or just somewhere warm in southern Europe') +
    field('when', 'When and how long', 'Two weeks in the summer, or 12/8 to 12/13, or the long weekend in May') +
    field('who', 'Who is going', 'Me and my partner, one of us walks slowly') +
    field('passport', 'Passport', 'Canadian, or UK and Irish') +
    field('budget', 'Budget', 'Not too expensive, or about 150 EUR a day each') +
    '<label class="import-hub__field"><span>Pace</span><select name="pace" data-brief="pace" autocomplete="off"><option value="">No preference</option><option value="slow">Slow</option><option value="balanced">Balanced</option><option value="packed">Packed</option></select></label>' +
    field('loves', 'What you love', 'good food, viewpoints, anything with a view of the water', true) +
    field('avoid', 'What to avoid', 'crowds, early mornings, long drives', true) +
    field('booked', 'Already booked', 'Flight lands Friday morning, hotel booked for 3 nights. Or paste a confirmation email here as is.', true, 4) +
    field('extra', 'Anything else', 'It is our anniversary, we hate rushing, no seafood', true) +
    '</div></details>') +
        '<div class="import-hub__prompts"' + gate(add, 'any') + '>' +
    (add ? '' : '<button type="button" class="btn-primary" data-import-prompt="plan"' + gate(add, 'plan') + '>Copy prompt: plan a new trip</button>') +
    (add
      ? '<button type="button" class="btn-primary" data-import-prompt="update">Copy: update my trip with my AI</button>' +
        '<p class="import-hub__update muted">Your AI sees your trip as it is now and sends back only what changed.</p>' +
        '<details class="import-hub__more"><summary>More ways to ask</summary>' +
        '<button type="button" class="btn-secondary" data-import-tripfile>Save my trip as a file for my AI</button>' +
        '<button type="button" class="btn-secondary" data-import-prompt="convert">Copy prompt: convert my plan</button>' +
        '<button type="button" class="btn-secondary" data-import-sendnow>Copy: ask my AI to send the file now</button>' +
        '<button type="button" class="btn-secondary" data-import-rest>Copy: ask my AI to send the rest</button>' +
        '</details>'
      : '<button type="button" class="btn-primary" data-import-prompt="convert"' + gate(add, 'convert') + '>Copy prompt: convert my plan</button>' +
        '<button type="button" class="btn-secondary" data-import-sendnow>Copy: ask my AI to send the file now</button>' +
        '<button type="button" class="btn-secondary" data-import-rest>Copy: ask my AI to send the rest</button>') +
    '</div>' +
    '<p class="import-hub__copied muted" id="import-copied" role="status"></p>' +
    '<p class="import-step__nav"><button type="button" class="btn-primary" data-step-go="3">I have my AI\u2019s reply</button></p></section>' +
    '<div class="import-step" data-step="3" hidden><section class="import-hub__paste"><h3 role="heading" aria-level="2">Paste the AI reply here</h3>' +
    '<label class="sr-only" for="doc-import-text">Paste here</label>' +
    '<textarea id="doc-import-text" rows="8" placeholder="Paste the AI reply here" autocomplete="off"></textarea>' +
    '<button type="button" class="btn-secondary import-hub__paste-btn" id="import-paste-btn" hidden>Paste what you copied</button>' +
    '<p class="muted">Only got part of the reply? <button type="button" class="btn-secondary" data-import-rest>Copy: ask my AI to send the rest</button></p>' +
    '<div class="import-hub__file-alt">' +
    '<p class="import-hub__file"><label class="btn-primary import-hub__file-label"><span aria-hidden="true">\u2B06</span> Open the file from your AI<input type="file" id="doc-import-file" accept=".json,.geojson,.csv,.kml,.gpx,.txt,.md,.html,.htm,.eml,.pdf,message/rfc822,text/plain,text/html,application/json,application/pdf" class="sr-only"/></label></p>' +
    '<p class="muted">Best for long plans. Ask your AI to save its answer as a .json file, then open it here. A file never gets cut off the way a long paste can.</p>' +
    '</div>' +
    '<details class="import-hub__beta"><summary>Import a document or plain text instead <span class="import-hub__badge">Beta</span></summary>' +
    '<p class="muted">Pasting a document, a Google Doc, a Muse page or any itinerary text straight into the box above also works, but it is in beta: it finds dates, bookings and places, and can miss notes and details. For the most complete import, run it through your AI with our prompt first.</p>' +
    '<details class="import-hub__tips"><summary>Where does my itinerary live?</summary><ul class="plain">' +
    '<li><b>Google Docs:</b> File, Download, Plain text (or select all, copy, paste).</li>' +
    '<li><b>A booking email:</b> save it from your mail app (an .eml file) and open it here.</li>' +
    '<li><b>Muse, Notion, other AI pages:</b> copy the page text, or save the page as HTML and open the file.</li>' +
    '<li><b>A chat with an AI:</b> use the prompt above, or paste the chat as it is.</li>' +
    '</ul></details></details></section>' +
    '<p><button type="button" class="btn-primary" id="doc-import-review">Review the import</button></p>' +
    '<p id="doc-import-error" class="warn" role="alert"></p>' +
    '<div id="doc-import-note" class="import-note" role="status" hidden><b>Only part of the reply came across.</b> Long replies often do not fit in one copy or one paste, so this is usually not a problem with the file. Two ways to finish:<ol><li><b>Best:</b> ask your AI to save the answer as a .json file and use the <b>Open the file from your AI</b> button above.</li><li><b>Or paste the rest.</b> Copy the message below into the same chat, then paste the next part <b>straight after</b> what is already in the box (do not replace it) and press Review the import again.<br><button type="button" class="btn-secondary" data-import-rest>Copy: ask my AI to send the rest</button></li></ol></div>' +
    '<div id="import-hub-review" hidden></div></div></div>'
  );
}

// The "only part of the trip" warning is replaced, while it is open, by the
// Add the rest block above; repeating it here would contradict that block.
function shownWarnings(plan: ImportPlan): string[] {
  return plan.partial ? plan.warnings.filter((w) => !w.startsWith('Your AI says this is only part')) : plan.warnings;
}

export function planReviewHtml(plan: ImportPlan, addToTrip = false): string {
  const entries = plan.days.reduce((n, d) => n + d.entries.length, 0);
  const bookings = plan.days.reduce((n, d) => n + d.entries.filter((e) => 'item' in e && e.item.type === 'booking').length, 0);
  const choices = plan.days.reduce((n, d) => n + d.entries.filter((e) => 'choice' in e).length, 0);
  const li = (n: number, one: string, many: string): string => '<li>' + n + ' ' + (n === 1 ? one : many) + '</li>';
  // In add-to-trip mode the review Back names its destination to avoid
  // colliding with the outer step-level Back that returns to the chooser.
  const reviewBackLabel = addToTrip ? 'Back to paste' : 'Back';
  return (
    '<section class="card doc-import"><h2>' + (plan.partial ? 'Part of your trip is in' : addToTrip ? 'Add this to your trip?' : 'Import this trip?') + '</h2>' +
    (plan.partial
      ? '<div class="import-rest" role="status"><h3>Your AI is not finished yet</h3>' +
        '<p class="warn">It stopped at: ' + esc(plan.partial) + '. Add the rest before you import, so nothing is missing from the trip.</p>' +
        '<ol class="import-rest__steps"><li><button type="button" class="btn-secondary" data-copy-rest>Copy the message that asks for the rest</button></li>' +
        '<li>Paste it into the same chat with your AI.</li>' +
        '<li>Paste its reply here:<label class="sr-only" for="plan-rest-text">The rest of the trip</label><textarea id="plan-rest-text" rows="5" placeholder="Paste the rest of the trip here" autocomplete="off"></textarea>' +
        '<button type="button" class="btn-primary" data-action="plan-rest-add">Add the rest</button><p class="warn" id="plan-rest-error" role="alert"></p></li></ol></div>'
      : '') +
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
    (shownWarnings(plan).length
      ? '<h3>Check these</h3><ul class="plain doc-import__notes">' + shownWarnings(plan).map((w) => '<li class="muted">' + esc(w) + '</li>').join('') + '</ul>'
      : '') +
    (plan.partial
      ? '<p><button class="btn-primary" disabled data-action="plan-import-locked">Add the rest to import</button> <button class="btn-secondary" data-action="plan-import-back">' + reviewBackLabel + '</button></p>' +
        '<details class="import-rest__skip"><summary>Import only this part</summary><p class="muted">The trip will be missing everything after ' + esc(plan.partial) + '. You can add the rest later from the trip page.</p><p><button class="btn-tertiary" data-action="plan-import-confirm">Import this part anyway</button></p></details>'
      : '<p><button class="btn-primary" data-action="plan-import-confirm">' + (addToTrip ? 'Add to trip' : 'Import ' + esc(plan.title)) +
        '</button> <button class="btn-secondary" data-action="plan-import-back">' + reviewBackLabel + '</button></p>') +
    '</section>'
  );
}

export interface ImportHubDeps {
  repo: Repo;
  author: string;
  // Text that is not this app's own format goes to the document reader.
  onOtherText: (text: string, source?: { kind: 'email'; draftId: string }) => void;
  // After an import: where to go.
  onImported: (tripId: string) => void;
  // Called when the post-import dedupe removed duplicates.
  onDeduped?: (tripId: string, removed: number) => void;
  // Add mode only: offered after the import so it can be taken back whole.
  onUndoable?: (tripId: string, undo: () => Promise<number>) => void;
  // Add mode: the reply is merged into this trip; its plans are kept.
  existing?: Trip;
  // Add mode: the trip as it stands now (the app's own export, with the
  // traveler's edits), for the "update my trip with my AI" request.
  currentTripJson?: () => Promise<string>;
  // Email inbox service override for tests.
  emailInboxService?: EmailInboxService | null;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    const nav = globalThis.navigator as unknown as { clipboard?: { writeText(t: string): Promise<void> } };
    if (!nav.clipboard) return false;
    await nav.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** The paste stopped early: say so as a note, not an error, and point at the two ways forward. */
export function showCutOffNote(root: ParentNode, textarea?: HTMLTextAreaElement | null): void {
  const err = root.querySelector('#doc-import-error') as HTMLElement | null;
  if (err) err.textContent = '';
  const note = root.querySelector('#doc-import-note') as HTMLElement | null;
  if (note) note.hidden = false;
  if (textarea) {
    textarea.focus();
    const n = textarea.value.length;
    try { textarea.setSelectionRange(n, n); } catch { /* not focusable */ }
  }
}

export async function wireImportHub(root: HTMLElement, deps: ImportHubDeps): Promise<void> {
  const text = root.querySelector('#doc-import-text') as HTMLTextAreaElement | null;
  const file = root.querySelector('#doc-import-file') as HTMLInputElement | null;
  // E10: gated Paste button in step 3, same plausibility gate as capture.
  const pasteBtn = root.querySelector('#import-paste-btn') as HTMLButtonElement | null;
  if (pasteBtn && text) {
    const clipRead = (navigator as { clipboard?: { readText?: () => Promise<string> } }).clipboard?.readText;
    if (typeof clipRead === 'function') {
      let pasteShown = false;
      const tryShowPaste = (): void => {
        void navigator.clipboard.readText().then(
          (copied) => {
            if (pasteShown || !looksLikeBooking(copied).yes) return;
            pasteShown = true;
            pasteBtn.hidden = false;
            pasteBtn.addEventListener('click', () => {
              text.value = text.value ? text.value + copied : copied;
              text.dispatchEvent(new Event('input'));
              pasteBtn.hidden = true;
            });
          },
          () => undefined,
        );
      };
      tryShowPaste();
      // Some browsers refuse a clipboard read until the traveler has
      // actually touched the page, so the wiring time read above can
      // be refused however suitable the clipboard's contents are.
      // Retry the same read once on the textarea's first focus, a
      // real gesture, when it did not already show the button.
      text.addEventListener('focus', () => {
        if (!pasteShown) tryShowPaste();
      }, { once: true });
    }
  }
  const err = root.querySelector('#doc-import-error') as HTMLElement | null;
  const copied = root.querySelector('#import-copied') as HTMLElement | null;
  const review = root.querySelector('#import-hub-review') as HTMLElement | null;
  const form = root.querySelector('.import-hub') as HTMLElement | null;
  const reviewBack = createReviewBack(() => root.isConnected);

  // --- Email section wiring ---
  const emailMount = root.querySelector('#import-hub-emails') as HTMLElement | null;
  let emailService: EmailInboxService | null = deps.emailInboxService ?? null;
  // Track the active email draftId so markImported can reach it from the import completion.
  let activeEmailDraftId: string | null = null;

  const renderEmailSection = (summaries: HeldEmailSummary[], drafts: LocalEmailDraft[], offline: boolean, stale: boolean): void => {
    if (!emailMount) return;
    emailMount.innerHTML = emailSectionHtml(summaries, drafts, offline, stale);
    wireEmailActions();
  };

  // Cache of held summaries for offline display, scoped to this
  // mount: the offline fallback holds only what this mount itself
  // fetched, and a remount starts from an honest empty state.
  let cachedSummaries: HeldEmailSummary[] | null = null;

  const refreshEmails = async (): Promise<void> => {
    if (!emailMount) return;
    // Lazy resolve service.
    if (!emailService && deps.emailInboxService === undefined) {
      try {
        emailService = await getDefaultEmailInboxService();
      } catch {
        emailService = null;
      }
    }
    if (!emailService) {
      emailMount.innerHTML = '';
      return;
    }

    let summaries: HeldEmailSummary[] = [];
    let offline = false;
    let stale = false;
    try {
      summaries = await emailService.refresh();
      cachedSummaries = summaries;
    } catch {
      offline = true;
      if (cachedSummaries) {
        summaries = cachedSummaries;
        stale = true;
      }
    }

    let drafts: LocalEmailDraft[] = [];
    try {
      drafts = await emailService.drafts();
    } catch { /* empty */ }

    renderEmailSection(summaries, drafts, offline, stale);
  };

  const wireEmailActions = (): void => {
    if (!emailMount || !emailService) return;
    const svc = emailService;

    emailMount.querySelectorAll<HTMLElement>('[data-email-pickup]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.emailPickup!;
        btn.textContent = 'Saving...';
        (btn as HTMLButtonElement).disabled = true;
        void (async () => {
          try {
            const draft = await svc.pickup(id);
            if (!draft.bodyAvailable) {
              // Show guidance inline, re-render.
              void refreshEmails();
              return;
            }
            // Run through emlToText for consistency with the .eml path.
            const bodyForParse = emlToText(
              'From: ' + draft.senderDisplay + '\n' +
              'Subject: ' + draft.subject + '\n' +
              (draft.bodyText ? '\n' + draft.bodyText : ''),
            );
            activeEmailDraftId = draft.draftId;
            deps.onOtherText(bodyForParse, { kind: 'email', draftId: draft.draftId });
          } catch (e) {
            if (err) err.textContent = 'Could not download the email. Try again.';
          }
        })();
      });
    });

    emailMount.querySelectorAll<HTMLElement>('[data-email-review-draft]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const draftId = btn.dataset.emailReviewDraft!;
        void (async () => {
          try {
            const drafts = await svc.drafts();
            const draft = drafts.find((d) => d.draftId === draftId);
            if (!draft) return;
            if (!draft.bodyAvailable) {
              void refreshEmails();
              return;
            }
            const bodyForParse = emlToText(
              'From: ' + draft.senderDisplay + '\n' +
              'Subject: ' + draft.subject + '\n' +
              (draft.bodyText ? '\n' + draft.bodyText : ''),
            );
            activeEmailDraftId = draft.draftId;
            deps.onOtherText(bodyForParse, { kind: 'email', draftId: draft.draftId });
          } catch {
            if (err) err.textContent = 'Could not read the saved email.';
          }
        })();
      });
    });

    emailMount.querySelectorAll<HTMLElement>('[data-email-dismiss-remote]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.emailDismissRemote!;
        void (async () => {
          try {
            await svc.dismissRemote(id);
            void refreshEmails();
          } catch {
            if (err) err.textContent = 'Could not dismiss the email. Try again.';
          }
        })();
      });
    });

    emailMount.querySelectorAll<HTMLElement>('[data-email-dismiss-draft]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const draftId = btn.dataset.emailDismissDraft!;
        void (async () => {
          try {
            await svc.dismissDraft(draftId);
            void refreshEmails();
          } catch { /* ignore */ }
        })();
      });
    });
  };

  // Refresh emails on hub open.
  void refreshEmails();

  // The trip brief: a draft kept on this device, folded into the plan prompt.
  const store = (() => {
    try {
      return globalThis.localStorage ?? null;
    } catch {
      return null;
    }
  })();
  const brief: TripBrief = loadBrief(store);
  // Sync first, then read: the passport below comes from the account profile.
  try { await profileService().sync(); } catch { /* offline is fine */ }
  // A passport saved in Settings fills the brief until the traveler types one here.
  if (brief.passport.trim() === '') brief.passport = profileService().get().passport;
  const briefEls = root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('[data-brief]');
  briefEls.forEach((el) => {
    const key = el.dataset.brief as keyof TripBrief;
    el.value = brief[key] ?? EMPTY_BRIEF[key];
    el.addEventListener('input', () => {
      (brief[key] as string) = el.value;
      saveBrief(store, brief);
    });
  });
  // The first question: already have a plan, or starting from scratch.
  const gated = root.querySelectorAll<HTMLElement>('[data-intent-show]');
  const intentBtns = root.querySelectorAll<HTMLElement>('[data-intent]');
  intentBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const chosen = btn.dataset.intent;
      intentBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      gated.forEach((el) => {
        const who = el.dataset.intentShow;
        el.hidden = !intentShows(who, chosen);
      });
    });
  });
  // The walkthrough: one step on screen at a time.
  const steps = root.querySelectorAll<HTMLElement>('[data-step]');
  const dots = root.querySelectorAll<HTMLElement>('[data-step-dot]');
  const backBtn = root.querySelector<HTMLElement>('[data-step-go="back"]');
  const firstStep = Number(form?.dataset.firstStep ?? '1') || 1;
  let current = firstStep;
  const showStep = (n: number): void => {
    current = Math.max(firstStep, Math.min(3, n));
    steps.forEach((el) => {
      el.hidden = Number(el.dataset.step) !== current;
    });
    dots.forEach((el) => {
      const d = Number(el.dataset.stepDot);
      el.classList.toggle('is-current', d === current);
      el.classList.toggle('is-done', d < current);
      if (d === current) el.setAttribute('aria-current', 'step');
      else el.removeAttribute('aria-current');
    });
    if (backBtn) backBtn.hidden = current <= firstStep;
    // Cards that belong beside the first step only (they would crowd the paste step).
    root.querySelectorAll<HTMLElement>('[data-step1-only]').forEach((el) => {
      el.hidden = current !== firstStep;
    });
  };
  showStep(firstStep);
  root.querySelectorAll<HTMLElement>('[data-step-go]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const go = btn.dataset.stepGo;
      showStep(go === 'back' ? current - 1 : Number(go));
    });
  });
  intentBtns.forEach((btn) => btn.addEventListener('click', () => showStep(2)));
  const promptFor = (mode: PromptMode): string =>
    itineraryPromptText(mode, mode === 'plan' && briefHasContent(brief) ? briefText(brief) : undefined);
  root.querySelector('[data-import-sendnow]')?.addEventListener('click', () => {
    void copyText(SEND_NOW_TEXT).then((ok) => {
      if (copied) copied.textContent = ok ? 'Copied. Paste it into the same chat, then paste its reply below.' : SEND_NOW_TEXT;
    });
  });

  root.querySelectorAll('[data-import-rest]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const text = continueText('');
      void copyText(text).then((ok) => {
        const note = root.querySelector('#import-copied');
        if (note) note.textContent = ok ? 'Copied. Paste it into the same chat, then paste the next reply here.' : text;
      });
    }),
  );

  let tripFileSaved = false;
  root.querySelector('[data-import-tripfile]')?.addEventListener('click', () => {
    void deps.currentTripJson?.().then((json) => {
      const ok = downloadFile('improv-itinerary.json', json, 'application/json');
      tripFileSaved = ok;
      if (copied) {
        copied.textContent = ok
          ? 'Saved. Attach improv-itinerary.json to your AI, then press Copy: update my trip with my AI and paste it with the file attached.'
          : 'The file could not be saved here. Use Copy: update my trip with my AI instead; it carries the trip in the message.';
      }
    });
  });
  root.querySelectorAll<HTMLElement>('[data-import-prompt="update"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      void (deps.currentTripJson?.() ?? Promise.resolve(null)).then((json) =>
        copyText(updatePromptText(tripFileSaved ? null : json)).then((ok) => {
          if (!copied) return;
          copied.textContent = ok
            ? 'Copied. Paste it into your AI, then tell it what to change or paste the new booking after it. Paste the reply below; you will see exactly what changes before anything does.'
            : 'Your browser would not let the app copy. Use Save my trip as a file instead, and attach it.';
        }),
      );
    });
  });

  root.querySelectorAll<HTMLElement>('[data-import-prompt]:not([data-import-prompt="update"])').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = (btn.dataset.importPrompt === 'convert' ? 'convert' : 'plan') as PromptMode;
      void copyText(promptFor(mode)).then((ok) => {
        if (!copied) return;
        if (ok) {
          copied.textContent =
            mode === 'plan'
              ? briefHasContent(brief)
                ? 'Copied with your trip brief. Paste it into your AI. It should answer with the finished file in one reply; paste that reply below.'
                : 'Copied. Paste it into your AI, answer its questions, then paste its reply below.'
              : 'Copied. Paste it into your AI. It will ask for everything you have planned (notes, documents, drafts, emails, flights). Send all of it, then paste its reply below.';
        } else if (text) {
          // No clipboard access: show the prompt so it can be copied by hand.
          text.value = promptFor(mode);
          text.select();
          copied.textContent = 'Select all and copy this prompt, then replace it with your AI reply.';
        }
      });
    });
  });

  file?.addEventListener('change', () => {
    const f = file.files?.[0];
    if (!f) return;
    // PDF files: extract text on device using pdfjs-dist, lazily loaded.
    if (f.name.toLowerCase().endsWith('.pdf') || f.type === 'application/pdf') {
      if (err) err.textContent = '';
      void import('../services/pdf-extract').then(({ extractPdfText }) =>
        extractPdfText(f).then(
          (extracted) => {
            if (extracted === null) {
              if (err) err.textContent = 'This PDF has no readable text. Try the photo route or paste the text instead.';
              return;
            }
            if (text) text.value = extracted;
          },
          () => {
            if (err) err.textContent = 'This file could not be read.';
          },
        ),
      );
      return;
    }
    void f.text().then((t) => {
      // A saved email is read into its text first, so a confirmation
      // dragged out of a mail app imports like pasted text.
      // A saved places file (Google Takeout, a list CSV, KML, GPX) becomes
      // the app's own ideas import, so it reviews like any other.
      const places = looksLikeItineraryJson(t) ? null : readPlacesFile(t);
      if (text) text.value = places ? placesToImportJson(places, new Date().toISOString().slice(0, 10)) : looksLikeEml(t) ? emlToText(t) : t;
    });
  });

  root.querySelector('#doc-import-review')?.addEventListener('click', () => {
    const raw = text?.value ?? '';
    if (err) err.textContent = '';
    const noteEl = root.querySelector('#doc-import-note') as HTMLElement | null;
    if (noteEl) noteEl.hidden = true;
    if (!raw.trim()) {
      if (err) err.textContent = 'Paste the text first, or open a file.';
      return;
    }
    if (!looksLikeItineraryJson(raw)) {
      if (looksLikeTruncatedJson(raw)) {
        showCutOffNote(root, text);
        return;
      }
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
    if (!review || !form) return;
    const showReview = (plan: ImportPlan): void => {
      review.innerHTML = planReviewHtml(plan, !!deps.existing);
      // Into a trip that already has plans: show what would be added, changed
      // and left out before anything is written. Removals are off by default.
      // The diff promise is awaited before Confirm can write anything.
      let diffResult: { resolved: true; diff: PlanDiff } | { resolved: true; error: string } | { resolved: false } = { resolved: false };
      if (deps.existing) {
        const tripId = deps.existing.id;
        // Disable all confirm buttons until the diff is ready.
        const confirmBtns = review.querySelectorAll<HTMLButtonElement>('[data-action="plan-import-confirm"]');
        confirmBtns.forEach((btn) => {
          btn.disabled = true;
          btn.textContent = btn.textContent + ' (loading\u2026)';
        });
        Promise.all([deps.repo.listDays(tripId), deps.repo.listTripItems(tripId)]).then(
          ([days, items]) => {
            const diff = diffPlanAgainstTrip(plan, days, items);
            diffResult = { resolved: true, diff };
            const holder = document.createElement('div');
            holder.innerHTML = diffReviewHtml(diff);
            review.querySelector('[data-action="plan-import-confirm"]')?.closest('p')?.before(holder);
            // Re-enable the confirm buttons now that the diff is known.
            confirmBtns.forEach((btn) => {
              btn.disabled = false;
              btn.textContent = btn.textContent!.replace(' (loading\u2026)', '');
            });
          },
          (e) => {
            diffResult = { resolved: true, error: 'Could not read the trip to compare: ' + (e instanceof Error ? e.message : 'unknown error') + '. The import was stopped so nothing is written twice. Go back and try again.' };
            confirmBtns.forEach((btn) => {
              btn.disabled = true;
              btn.textContent = btn.textContent!.replace(' (loading\u2026)', '');
            });
            // Show the error in the review area.
            const errEl = document.createElement('p');
            errEl.className = 'warn';
            errEl.setAttribute('role', 'alert');
            errEl.textContent = diffResult.error;
            review.querySelector('[data-action="plan-import-confirm"]')?.closest('p')?.before(errEl);
          },
        );
      } else {
        // No existing trip: no diff needed, mark as resolved with no diff.
        diffResult = { resolved: true, diff: null as unknown as PlanDiff };
      }
      review.querySelector('[data-copy-rest]')?.addEventListener('click', () => void copyText(continueText(plan.partial ?? '')));
      review.hidden = false;
      form.querySelectorAll<HTMLElement>('.import-hub__ai, .import-hub__paste, #doc-import-review').forEach((n) => (n.hidden = true));
      // The review is its own place: it takes one history entry, so the browser back button, the edge
      // swipe, Escape and the system back button all return to the paste step, exactly as Back does.
      reviewBack.open(() => {
        review.hidden = true;
        form.querySelectorAll<HTMLElement>('.import-hub__ai, .import-hub__paste, #doc-import-review').forEach((n) => (n.hidden = false));
      });
      review.querySelector('[data-action="plan-import-back"]')?.addEventListener('click', () => reviewBack.back());
      // The second round: the review will not offer a normal import until the
      // AI's remaining reply has been added (or the traveler chooses to skip).
      review.querySelector('[data-action="plan-rest-add"]')?.addEventListener('click', () => {
        const restErr = review.querySelector('#plan-rest-error') as HTMLElement | null;
        const rest = (review.querySelector('#plan-rest-text') as HTMLTextAreaElement | null)?.value ?? '';
        if (restErr) restErr.textContent = '';
        if (!rest.trim() || !looksLikeItineraryJson(rest)) {
          if (rest.trim() && looksLikeTruncatedJson(rest)) {
            if (restErr) restErr.textContent =
              'This looks like part of your AI\'s reply, but it was cut off, probably during the paste, and the end is missing. ' +
              'Ask your AI for just the part that is missing, or paste the reply in two smaller pieces, then add the rest again.';
            return;
          }
          if (restErr) restErr.textContent = 'Paste your AI\'s reply to the message you copied.';
          return;
        }
        const more = parseItineraryJson(rest);
        if (!more.ok) {
          if (restErr) restErr.textContent = more.error + ' Ask your AI to fix it, then paste the new reply.';
          return;
        }
        showReview(mergeImportPlans(plan, more.plan));
      });
      review.querySelectorAll<HTMLElement>('[data-action="plan-import-confirm"]').forEach((btn) => {
        btn.addEventListener('click', (ev) => {
          (ev.currentTarget as HTMLButtonElement).disabled = true;
          // When an existing trip is set, the diff must be resolved before
          // anything is written. If it failed, show the error and stop.
          if (deps.existing) {
            if (!diffResult.resolved) {
              // Should not happen: buttons are disabled while loading.
              if (err) err.textContent = 'Still comparing against the trip. Wait a moment and try again.';
              (ev.currentTarget as HTMLButtonElement).disabled = false;
              return;
            }
            if ('error' in diffResult) {
              if (err) err.textContent = diffResult.error;
              return;
            }
          }
          const diff = diffResult.resolved && 'diff' in diffResult ? diffResult.diff : null;
          const ticked = (kind: string): string[] =>
            Array.from(review.querySelectorAll<HTMLInputElement>('input[data-diff="' + kind + '"]:checked')).map((i) => i.dataset.id ?? '');
          const toApply = diff ? planAddsOnly(plan, diff) : plan;
          let undoSnap: Awaited<ReturnType<typeof snapshotTrip>> | null = null;
          const takeSnap = async (): Promise<void> => {
            if (deps.existing) undoSnap = await snapshotTrip(deps.repo.rawStore(), deps.existing.id).catch(() => null);
          };
          void takeSnap().then(() => applyImportPlan(deps.repo, toApply, deps.author, deps.existing)).then(
            async (res) => {
              if (undoSnap && deps.onUndoable) {
                const snap = undoSnap;
                deps.onUndoable(res.trip.id, () => undoImport(deps.repo.rawStore(), snap));
              }
              if (diff) {
                const items = await deps.repo.listTripItems(res.trip.id);
                for (const id of ticked('change')) {
                  const c = diff.changes.find((x) => x.itemId === id);
                  const it = items.find((x) => x.id === id);
                  if (c && it) await deps.repo.saveItem({ ...it, startMin: c.startMin, endMin: c.endMin });
                }
                for (const id of ticked('remove')) {
                  const it = items.find((x) => x.id === id);
                  if (it) await deps.repo.saveItem({ ...it, status: 'dropped' });
                }
                // Apply ticked moves.
                await applyTickedMoves(ticked('move'), diff, deps.repo, res.trip.id);
              }
              // Defect 27 follow up: run the automatic dedupe on the trip
              // the import went into, after the import's own writes. If it
              // removed duplicates, tell the App so the notice survives the
              // navigation that onImported performs.
              // Geocode items whose place was set at import but whose
              // coords are still null. Runs only on the real import
              // path, after apply and before the dedupe below. The
              // geocode pass never throws: its failures leave coords
              // null, so the import completion is safe here.
              await geocodeImportItems(deps.repo, res.trip.id);
              try {
                const dedupeRemoved = await dedupeImportedItems(deps.repo, res.trip.id);
                if (dedupeRemoved > 0 && deps.onDeduped) {
                  deps.onDeduped(res.trip.id, dedupeRemoved);
                }
              } catch {
                // A cleanup failure never breaks the import completion.
              }
              // Mark email draft as imported if this was an email import.
              if (activeEmailDraftId && emailService) {
                try {
                  await emailService.markImported(activeEmailDraftId);
                } catch { /* non-fatal */ }
                activeEmailDraftId = null;
              }
              deps.onImported(res.trip.id);
            },
            (e) => {
              review.hidden = true;
              if (err) err.textContent = 'The import failed: ' + (e instanceof Error ? e.message : 'unknown error');
            },
          );
        });
      });
    };
    showReview(result.plan);
  });
}
