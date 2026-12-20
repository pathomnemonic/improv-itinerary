// Startup flow view (mockups/ui-startup.html, screens 1 to 4; screen 5
// is the app's real Today view, which the flow lands on). Standalone
// module in the packing view idiom: it renders the flow's state and
// reports taps through callbacks; the caller (ui/app.ts) owns the repo
// writes through services/startup-flow.ts. Framework free. All text is
// written with textContent, never innerHTML, because booking titles and
// pasted names are user content. No input in this view is required:
// the paste box and the manual times are optional, everything else is
// a tap.

import type { Day, Item, Trip } from '../core/types';
import type { PlaceCandidate } from '../data/places';
import {
  ANCHOR_STATUS_LABEL,
  anchorCategoryLabel,
  anchorTimeLabel,
  anchorsByDay,
  dayCityLabel,
  openLabel,
  openSummary,
  tripDateRangeLabel,
  STARTUP_STEP_LABELS,
  STARTUP_TOTAL_STEPS,
  startupStepNumber,
  type StartupStep,
} from '../core/startup';
import { dateLabel, durationWords } from '../core/time';

export const STARTUP_STRINGS = {
  promise: 'Your trip, improvised around what is already booked.',
  promiseBody:
    'Flights and hotels become your Booked plans. Everything between them stays open, with good ideas ready the moment you want one.',
  startTrip: 'Start a trip',
  noForms: 'No forms to start. Bring whatever bookings you already have.',
  addTitle: 'How do you want to start?',
  addBody:
    'The fastest way is to have your AI plan the whole trip. Or bring bookings you already have.',
  aiTitle: 'Plan or import with your AI',
  aiBadge: 'Recommended',
  aiBody:
    'Your AI builds the whole trip from a prompt we give you. Works with ChatGPT, Claude, Gemini or any AI. The most accurate way to get everything in.',
  aiAction: 'Use my AI',
  forwardTitle: 'Forward a confirmation',
  forwardAddress: 'trips@improvitinerary.app',
  forwardNote:
    'Forwarding is not connected in this build yet. Paste the same email below and it works today.',
  pasteTitle: 'Paste booking text',
  pasteBody: 'Copy from any email, PDF, or message. We pull out the times and the names.',
  pasteAction: 'Find bookings in this text',
  pastePlaceholder: 'Paste a flight or hotel confirmation here (optional)',
  manualTitle: 'Add by hand',
  manualBody: 'Just a name and the times. Nothing else is required. One tap adds it with first pass times you can refine later.',
  addFlight: '+ Flight',
  addHotel: '+ Hotel',
  seeAnchors: 'See my Booked plans',
  skipBookings: 'Skip for now',
  skipNote:
    'Start with an empty trip. Days will not be timed, and ideas will not know where you are sleeping, until a booking is added.',
  anchorsTitle: 'Here is what is fixed',
  anchorsBody:
    'Your bookings are your Booked plans. One booking is enough to build a day around; everything else is yours to fill or leave open.',
  anchorsEmpty:
    'Nothing booked yet. Bookings you add show here as Booked plans, with the open time around them. Every day is open, on purpose.',
  pickPlaces: 'Now pick your places',
  addLater: 'I will add places later',
  pickTitle: 'What do you want to see?',
  pickBody:
    'You gave us bookings, not a plan, so we ask. Pick anything that sounds good. Picks wait in your Ideas. Nothing gets a time until it fits a real gap.',
  pick: 'Pick',
  picked: 'Picked ✓',
  buildFirstDay: 'Build my first day',
  skipPicks: 'Skip. Leave my Ideas empty',
  pickNoCity:
    'No city picks yet. Picks appear when a booking names a city we have places for. A stay on its own does not name one. For now your Ideas stay empty, and you can add places later from Plan.',
  openTime: 'Open time',
  nothingBooked: 'Nothing booked',
  onBench: (n: number) => n + ' picked',
  benchNote: (city: string) => 'In your Ideas for ' + city + '. Not scheduled.',
  found: (n: number) => 'Found ' + n,
  pasteNoneFound: 'Nothing found',
  pasteNoneFoundHint:
    'Nothing in that text looked like a booking. Try another format: copy the full confirmation email or message, times and all.',
  stepOf: (n: number, label: string) =>
    'Step ' + n + ' of ' + STARTUP_TOTAL_STEPS + ' · ' + label,
  stepDots: (n: number) =>
    '●'.repeat(n) + '○'.repeat(Math.max(0, STARTUP_TOTAL_STEPS - n)),
  postTripSignUp: 'Sign up or sign in',
  postTripSignUpBody: 'Your trip is saved on this device. Sign up to sync it across devices, or sign in if you already have an account.',
  postTripSignUpAction: 'Sign up or sign in',
  postTripSkip: 'Not now',
  otherWaysTitle: 'Other ways to add bookings',
};

const S = STARTUP_STRINGS;

export interface StartupViewOptions {
  step: StartupStep;
  trip: Trip | null;
  days: readonly Day[];
  items: readonly Item[];
  city: string | null;
  candidates: readonly PlaceCandidate[];
  pickedIds: ReadonlySet<string>;
  foundCount: number;
  /**
   * Whether the traveler has run a paste through the parser yet.
   * foundCount alone cannot distinguish "never pasted" from "pasted
   * and nothing was recognized" (both read 0); the paste card's
   * badge states the two cases differently. Optional: hosts that do
   * not track it get the never pasted reading.
   */
  pasteAttempted?: boolean;
  note: string;
  onStart: () => void;
  onSignIn: () => void;
  /** The AI import route: the lead, recommended path. */
  onAiImport: () => void;
  onPaste: (text: string) => void;
  onManual: (subtype: 'flight' | 'hotel') => void;
  onSeeAnchors: () => void;
  onSkipBookings: () => void;
  onPickPlaces: () => void;
  onAddLater: () => void;
  onTogglePick: (candidateId: string) => void;
  onBuildFirstDay: () => void;
  onSkipPicks: () => void;
}

export interface StartupHandle {
  update: (next: StartupViewOptions) => void;
  destroy: () => void;
}

type El = HTMLElement;

function h(tag: string, className: string, text?: string): El {
  const el = document.createElement(tag) as El;
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function button(className: string, text: string, onClick: () => void): El {
  const b = h('button', className, text) as HTMLButtonElement;
  b.type = 'button';
  b.addEventListener('click', () => onClick());
  return b;
}

export function mount(container: HTMLElement, options: StartupViewOptions): StartupHandle {
  let state = options;
  let destroyed = false;
  const root = h('section', 'startup-shell');
  root.setAttribute('aria-label', 'Startup');
  container.appendChild(root);

  // Progression, on every screen: "Step N of 5 · <what this step is>"
  // in words, plus a five dot meter with N dots filled. Step 5 is the
  // Today landing, so the meter counts all five even though only
  // four screens render here.
  function head(step: StartupStep): El {
    const n = startupStepNumber(step);
    const row = h('div', 'startup__hdrow');
    row.appendChild(h('span', '', S.stepOf(n, STARTUP_STEP_LABELS[step])));
    const dots = h('span', 'startup__hdrow-r', S.stepDots(n));
    dots.setAttribute('aria-hidden', 'true');
    row.appendChild(dots);
    return row;
  }

  // The lock marker beside the Fixed status (iteration 6): a small
  // padlock drawn in the status color, aria hidden; the word Fixed
  // beside it carries the fact.
  function lockMarker(): El {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 12 12');
    svg.setAttribute('class', 'startup__lock');
    svg.setAttribute('aria-hidden', 'true');
    const shackle = document.createElementNS(NS, 'path');
    shackle.setAttribute('d', 'M3.5 5.5 V4 a2.5 2.5 0 0 1 5 0 v1.5');
    shackle.setAttribute('fill', 'none');
    shackle.setAttribute('stroke', 'currentColor');
    shackle.setAttribute('stroke-width', '1.4');
    const bodyRect = document.createElementNS(NS, 'rect');
    bodyRect.setAttribute('x', '2.2');
    bodyRect.setAttribute('y', '5.2');
    bodyRect.setAttribute('width', '7.6');
    bodyRect.setAttribute('height', '5.6');
    bodyRect.setAttribute('rx', '1.2');
    bodyRect.setAttribute('fill', 'currentColor');
    svg.append(shackle, bodyRect);
    return svg as unknown as El;
  }

  function anchorCard(item: Item, sub: string): El {
    const card = h('div', 'startup__card startup__anchorcard');
    const body = h('div', 'startup__cbody');
    const meta = h('div', 'startup__meta');
    // Category and status in their own positions (iteration 6):
    // the category tag first, then the status with its lock marker,
    // then the time. No fused mid dot label.
    const category = anchorCategoryLabel(item);
    if (category) meta.appendChild(h('span', 'startup__kind', category));
    const status = h('span', 'startup__status');
    status.appendChild(lockMarker());
    status.appendChild(h('span', '', ANCHOR_STATUS_LABEL));
    meta.appendChild(status);
    meta.appendChild(h('span', 'startup__time', anchorTimeLabel(item)));
    body.appendChild(meta);
    body.appendChild(h('div', 'startup__ctitle', item.title));
    if (sub) body.appendChild(h('div', 'startup__cline', sub));
    card.appendChild(body);
    return card;
  }

  function openStrip(label: string): El {
    const strip = h('div', 'startup__openstrip');
    strip.appendChild(h('span', 'startup__gl', S.openTime));
    strip.appendChild(h('span', 'startup__gt', label));
    return strip;
  }

  function renderStart(): void {
    root.appendChild(head('start'));
    root.appendChild(h('div', 'startup__mark', 'Improv Itinerary'));
    root.appendChild(h('div', 'startup__promise', S.promise));
    root.appendChild(h('p', 'startup__body', S.promiseBody));
    const preview = h('div', 'startup__preview');
    // The mockup's illustrative preview card: fictional example
    // content, drawn exactly as designed, before any real state exists.
    preview.appendChild(
      anchorCard(
        {
          id: 'preview',
          kind: 'booking',
          title: 'Lisbon, Sat May 15',
          startMin: 9 * 60 + 40,
          booking: { subtype: 'flight' },
        } as unknown as Item,
        'Your first Booked plan. The day bends around it, never the other way.',
      ),
    );
    const strip = openStrip('5 h 20');
    strip.appendChild(h('span', 'startup__cap', 'Ideas wait here. Nothing is forced in.'));
    preview.appendChild(strip);
    root.appendChild(preview);
    // Defect 3 fix: the first screen leads with "Start a trip" only.
    // No sign in choice is offered before the trip exists.
    // The user makes the trip first, and only afterwards is offered
    // the option to sign in.
    root.appendChild(button('startup__btn startup__btn-primary', S.startTrip, () => state.onStart()));
    const micro = h('p', 'startup__micro', S.noForms);
    root.appendChild(micro);
  }

  function renderAdd(): void {
    root.appendChild(head('add'));
    root.appendChild(h('div', 'startup__h-title', S.addTitle));
    root.appendChild(h('p', 'startup__body', S.addBody));

    // The AI route leads: it is the most accurate way to get a whole
    // trip, so it carries the primary treatment and the recommended
    // badge, matching the design intent in import-hub.ts and app.ts.
    const aiCard = h('div', 'startup__card startup__opt startup__opt-lead');
    const ab = h('div', 'startup__cbody');
    const ahead = h('div', 'startup__opthead');
    ahead.appendChild(h('div', 'startup__ctitle', S.aiTitle));
    ahead.appendChild(h('span', 'startup__badge startup__badge-best', S.aiBadge));
    ab.appendChild(ahead);
    ab.appendChild(h('div', 'startup__cline', S.aiBody));
    ab.appendChild(
      button('startup__btn startup__btn-primary', S.aiAction, () => state.onAiImport()),
    );
    aiCard.appendChild(ab);
    root.appendChild(aiCard);

    // The other ways to add bookings, below the AI route.
    root.appendChild(h('div', 'startup__alt-heading', S.otherWaysTitle));

    const forward = h('div', 'startup__card startup__opt');
    const fb = h('div', 'startup__cbody');
    const fhead = h('div', 'startup__opthead');
    fhead.appendChild(h('div', 'startup__ctitle', S.forwardTitle));
    // The forward badge is always 'Not set up': there is no inbound
    // receiver in this build, so this card must never report finds.
    // foundCount belongs to the paste card alone; sharing it here made
    // a successful paste (or a manual add) read as a forwarded booking
    // found, which is exactly the claim this card must not make.
    fhead.appendChild(h('span', 'startup__badge startup__badge-none', 'Not set up'));
    fb.appendChild(fhead);
    fb.appendChild(h('div', 'startup__cline', 'Send any flight or hotel email to your trip address:'));
    fb.appendChild(h('span', 'startup__addrchip', S.forwardAddress));
    fb.appendChild(h('div', 'startup__cline', S.forwardNote));
    forward.appendChild(fb);
    root.appendChild(forward);

    const paste = h('div', 'startup__card startup__opt');
    const pb = h('div', 'startup__cbody');
    const phead = h('div', 'startup__opthead');
    phead.appendChild(h('div', 'startup__ctitle', S.pasteTitle));
    // Three honest badge states: found n; pasted but nothing
    // recognized (never the same word as the untouched card); and
    // nothing pasted yet.
    const pasteNoneFound = !state.foundCount && state.pasteAttempted === true;
    phead.appendChild(
      h(
        'span',
        'startup__badge' + (state.foundCount ? '' : ' startup__badge-none'),
        state.foundCount ? S.found(state.foundCount) : pasteNoneFound ? S.pasteNoneFound : 'Empty',
      ),
    );
    pb.appendChild(phead);
    pb.appendChild(h('div', 'startup__cline', S.pasteBody));
    if (pasteNoneFound) pb.appendChild(h('div', 'startup__cline', S.pasteNoneFoundHint));
    const box = h('textarea', 'startup__paste') as HTMLTextAreaElement;
    box.setAttribute('placeholder', S.pastePlaceholder);
    box.setAttribute('aria-label', S.pasteTitle);
    box.setAttribute('autocomplete', 'off');
    pb.appendChild(box);
    pb.appendChild(
      button('startup__minibtn', S.pasteAction, () => state.onPaste((box as HTMLTextAreaElement).value ?? '')),
    );
    paste.appendChild(pb);
    root.appendChild(paste);

    const manual = h('div', 'startup__card startup__opt');
    const mb = h('div', 'startup__cbody');
    const mhead = h('div', 'startup__opthead');
    mhead.appendChild(h('div', 'startup__ctitle', S.manualTitle));
    mhead.appendChild(h('span', 'startup__badge startup__badge-none', '2 minutes'));
    mb.appendChild(mhead);
    mb.appendChild(h('div', 'startup__cline', S.manualBody));
    const row = h('div', 'startup__minirow');
    row.appendChild(button('startup__minibtn', S.addFlight, () => state.onManual('flight')));
    row.appendChild(button('startup__minibtn', S.addHotel, () => state.onManual('hotel')));
    mb.appendChild(row);
    manual.appendChild(mb);
    root.appendChild(manual);

    if (state.note) root.appendChild(h('p', 'startup__note', state.note));
    root.appendChild(button('startup__btn startup__btn-secondary', S.seeAnchors, () => state.onSeeAnchors()));
    const skip = h('div', 'startup__skipbox');
    skip.appendChild(button('startup__btn-quiet', S.skipBookings, () => state.onSkipBookings()));
    skip.appendChild(h('p', 'startup__cap', S.skipNote));
    root.appendChild(skip);
    // Defect 3 fix: no sign in option on the add-bookings screen.
    // The user has not gotten value yet. Sign in is offered after the trip exists.
  }

  function renderAnchors(): void {
    root.appendChild(head('anchors'));
    root.appendChild(h('div', 'startup__h-title', S.anchorsTitle));
    root.appendChild(h('p', 'startup__body', S.anchorsBody));
    const rows = anchorsByDay(state.days, state.items);
    if (!rows.some((r) => r.anchors.length)) {
      const empty = h('div', 'startup__empty');
      empty.appendChild(h('p', 'startup__empty-text', S.anchorsEmpty));
      root.appendChild(empty);
    }
    for (const row of rows) {
      const block = h('div', 'startup__dayblock');
      const label = h('div', 'startup__daylabel');
      // A transit day names both cities in travel order (iteration
      // 7, shell leg): the first booked plan's route decides, and a
      // day that stays put keeps the single city label.
      const cityText = dayCityLabel(row.anchors, state.city);
      const city = cityText ? ' · ' + cityText : '';
      label.appendChild(h('span', '', dateLabel(row.day.date) + city));
      label.appendChild(
        h('span', 'startup__span', row.anchors.length ? '' : S.nothingBooked),
      );
      block.appendChild(label);
      if (!row.anchors.length) {
        const strip = openStrip('All day');
        strip.appendChild(h('span', 'startup__cap', 'Nothing fixed at all. A blank day, on purpose.'));
        block.appendChild(strip);
      } else {
        row.anchors.forEach((item, idx) => {
          // A parsed flight's title leads with its flight number
          // ("ZZ214 London Heathrow to Lisbon"); the card's subline
          // adds the number only when the title does not already
          // carry it, so the number prints once (set F panel).
          const flightNumber =
            item.booking?.subtype === 'flight' ? (item.booking.flightNumber ?? '') : '';
          const sub =
            item.booking?.subtype === 'flight'
              ? [
                  item.booking.terminal ? 'Terminal ' + item.booking.terminal : '',
                  flightNumber && !item.title.toLowerCase().includes(flightNumber.toLowerCase())
                    ? flightNumber
                    : '',
                ]
                  .filter(Boolean)
                  .join(' · ')
              : item.booking?.subtype === 'hotel'
                ? [item.booking.checkOutDate ? 'Check out ' + dateLabel(item.booking.checkOutDate) : '']
                    .filter(Boolean)
                    .join(' · ')
                : item.notes;
          block.appendChild(anchorCard(item, sub));
          const gap = row.gaps[idx];
          if (gap) block.appendChild(openStrip(openLabel(gap.minutes)));
        });
      }
      root.appendChild(block);
    }
    const sum = h('div', 'startup__sumstrip');
    const left = h('div', '');
    // The count names its subject (iteration 10, set K judging):
    // the days holding booked plans, not the trip's whole length.
    // "1 day" floated beside the date range and the plan count
    // with nothing saying which days it counted, and on a longer
    // trip it counted days with nothing fixed at all. The date
    // range beneath still spans the trip.
    const fixedDays = rows.filter((r) => r.anchors.length > 0).length;
    left.appendChild(
      h(
        'div',
        'startup__sv',
        fixedDays === 0
          ? 'No fixed days'
          : fixedDays + (fixedDays === 1 ? ' fixed day' : ' fixed days'),
      ),
    );
    left.appendChild(
      h('div', 'startup__sl', state.trip ? tripDateRangeLabel(state.trip.startDate, state.trip.endDate) : ''),
    );
    sum.appendChild(left);
    const summary = openSummary(rows);
    const right = h('div', '');
    right.appendChild(h('div', 'startup__sv', summary.value));
    right.appendChild(h('div', 'startup__sl', summary.caption));
    sum.appendChild(right);
    root.appendChild(sum);
    root.appendChild(button('startup__btn startup__btn-primary', S.pickPlaces, () => state.onPickPlaces()));
    root.appendChild(button('startup__btn-quiet', S.addLater, () => state.onAddLater()));
  }

  function renderPick(): void {
    root.appendChild(head('pick'));
    root.appendChild(h('div', 'startup__kick', state.city ? 'Your places · ' + state.city : 'Your places'));
    root.appendChild(h('div', 'startup__h-title', S.pickTitle));
    root.appendChild(h('p', 'startup__body', S.pickBody));
    if (!state.city || !state.candidates.length) {
      const empty = h('div', 'startup__empty');
      empty.appendChild(h('p', 'startup__empty-text', S.pickNoCity));
      root.appendChild(empty);
    } else {
      const grid = h('div', 'startup__grid');
      for (const c of state.candidates) {
        const picked = state.pickedIds.has(c.id);
        const card = h('div', 'startup__card startup__place' + (picked ? ' startup__place-picked' : ''));
        const body = h('div', 'startup__cbody');
        body.appendChild(h('div', 'startup__ptitle', c.name));
        body.appendChild(
          h('div', 'startup__pmeta', durationWords(c.estimatedDurationMin) + ' · ' + c.gloss),
        );
        body.appendChild(
          button('startup__pickbtn', picked ? S.picked : S.pick, () => state.onTogglePick(c.id)),
        );
        card.appendChild(body);
        grid.appendChild(card);
      }
      root.appendChild(grid);
      const strip = h('div', 'startup__benchstrip');
      strip.appendChild(h('span', 'startup__bv', S.onBench(state.pickedIds.size)));
      strip.appendChild(h('span', 'startup__cap', S.benchNote(state.city)));
      root.appendChild(strip);
    }
    root.appendChild(button('startup__btn startup__btn-primary', S.buildFirstDay, () => state.onBuildFirstDay()));
    root.appendChild(button('startup__btn-quiet', S.skipPicks, () => state.onSkipPicks()));
  }

  function render(): void {
    if (destroyed) return;
    root.replaceChildren();
    if (state.step === 'start') renderStart();
    else if (state.step === 'add') renderAdd();
    else if (state.step === 'anchors') renderAnchors();
    else renderPick();
  }

  render();
  return {
    update(next: StartupViewOptions): void {
      state = next;
      render();
    },
    destroy(): void {
      destroyed = true;
      root.remove();
    },
  };
}
