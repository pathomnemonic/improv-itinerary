// Teaching empty states: tiny interactive demos in the five empty places.
//
// Each of five empty states gains a local DOM demo that teaches the
// move by letting the person make it once on a ghost version. Nothing
// here touches the repo or the store; the demos are local DOM only
// and save nothing. Ghost elements carry aria-hidden="true"; the text
// above them is the accessible content.
//
// The spec author writes the style.css rules: this module adds class
// names empty-demo* only and she fills the rules (listed in the hand
// back). Copy is plain words, no em dashes.

// ---------- Types ----------

import type { EmptyKind } from './states';

/** Kinds that get a demo. 'no-lessons' keeps its plain state. */
export type DemoKind = Exclude<EmptyKind, 'no-lessons'>;

export const DEMO_KINDS: readonly DemoKind[] = [
  'no-trips',
  'empty-day',
  'no-documents',
  'no-ideas',
  'no-tasks',
];

/** Fixed demo sentences from the spec, used exactly as written. */
export const DEMO_COPY = {
  emptyDayDone: "That's all it takes.",
  documentsFlipped: 'Your tickets will look like this.',
  tasksDone: 'Done feels like this.',
  showMe: 'Show me',
} as const;

// ---------- Reduced motion ----------

function reducedMotion(): boolean {
  try {
    return (
      typeof matchMedia === 'function' &&
      matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

// ---------- no-trips: looping SVG demo ----------

function noTripsDemo(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'empty-demo empty-demo-trips';
  wrap.setAttribute('aria-hidden', 'true');

  // A looping, silent three step SVG: a booking line is pasted,
  // a stop lands on a day, a day chip fills. Not a control.
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 240 80');
  svg.setAttribute('width', '240');
  svg.setAttribute('height', '80');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('class', 'empty-demo-trips__svg');
  svg.setAttribute('fill', 'none');

  // Step 1: a booking line being pasted
  const step1 = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  step1.setAttribute('class', 'empty-demo-trips__step empty-demo-trips__step--paste');
  const textLine = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  textLine.setAttribute('x', '8');
  textLine.setAttribute('y', '12');
  textLine.setAttribute('width', '64');
  textLine.setAttribute('height', '8');
  textLine.setAttribute('rx', '4');
  textLine.setAttribute('class', 'empty-demo-trips__line');
  const textLine2 = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  textLine2.setAttribute('x', '8');
  textLine2.setAttribute('y', '26');
  textLine2.setAttribute('width', '48');
  textLine2.setAttribute('height', '8');
  textLine2.setAttribute('rx', '4');
  textLine2.setAttribute('class', 'empty-demo-trips__line');
  step1.append(textLine, textLine2);

  // Step 2: a stop lands on a day
  const step2 = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  step2.setAttribute('class', 'empty-demo-trips__step empty-demo-trips__step--land');
  const dayRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  dayRect.setAttribute('x', '88');
  dayRect.setAttribute('y', '8');
  dayRect.setAttribute('width', '64');
  dayRect.setAttribute('height', '56');
  dayRect.setAttribute('rx', '8');
  dayRect.setAttribute('class', 'empty-demo-trips__day');
  const stopCard = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  stopCard.setAttribute('x', '96');
  stopCard.setAttribute('y', '20');
  stopCard.setAttribute('width', '48');
  stopCard.setAttribute('height', '16');
  stopCard.setAttribute('rx', '4');
  stopCard.setAttribute('class', 'empty-demo-trips__stop');
  step2.append(dayRect, stopCard);

  // Step 3: a day chip fills
  const step3 = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  step3.setAttribute('class', 'empty-demo-trips__step empty-demo-trips__step--fill');
  const chip = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  chip.setAttribute('x', '168');
  chip.setAttribute('y', '20');
  chip.setAttribute('width', '56');
  chip.setAttribute('height', '24');
  chip.setAttribute('rx', '12');
  chip.setAttribute('class', 'empty-demo-trips__chip');
  const chipDot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  chipDot.setAttribute('cx', '184');
  chipDot.setAttribute('cy', '32');
  chipDot.setAttribute('r', '4');
  chipDot.setAttribute('class', 'empty-demo-trips__chip-dot');
  step3.append(chip, chipDot);

  svg.append(step1, step2, step3);

  if (reducedMotion()) {
    // Show all three steps in their final frame, no animation.
    step1.setAttribute('opacity', '1');
    step2.setAttribute('opacity', '1');
    step3.setAttribute('opacity', '1');
    svg.classList.add('empty-demo-trips__svg--static');
  }

  wrap.appendChild(svg);
  return wrap;
}

// ---------- empty-day: drag ghost ideas ----------

function emptyDayDemo(container: HTMLElement): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'empty-demo empty-demo-day';
  wrap.setAttribute('aria-hidden', 'true');

  const reduced = reducedMotion();

  // Ghost day target
  const dayTarget = document.createElement('div');
  dayTarget.className = 'empty-demo-day__target';

  // The bench: two ghost idea cards
  const bench = document.createElement('div');
  bench.className = 'empty-demo-day__bench';

  const ghostA = document.createElement('div');
  ghostA.className = 'empty-demo-day__ghost';
  ghostA.textContent = 'Visit the old square';
  ghostA.setAttribute('draggable', 'true');
  ghostA.tabIndex = 0;
  ghostA.setAttribute('role', 'button');
  ghostA.setAttribute('aria-hidden', 'true');

  const ghostB = document.createElement('div');
  ghostB.className = 'empty-demo-day__ghost';
  ghostB.textContent = 'Try the market cafe';
  ghostB.setAttribute('draggable', 'true');
  ghostB.tabIndex = 0;
  ghostB.setAttribute('role', 'button');
  ghostB.setAttribute('aria-hidden', 'true');

  bench.append(ghostA, ghostB);

  // Show me button (keyboard and mouse alternative to drag)
  const showMe = document.createElement('button');
  showMe.type = 'button';
  showMe.className = 'empty-demo__show-me empty-demo-day__show-me';
  showMe.textContent = DEMO_COPY.showMe;
  showMe.setAttribute('aria-hidden', 'true');
  showMe.tabIndex = -1;

  let played = false;

  function finish(): void {
    if (played) return;
    played = true;
    bench.remove();
    showMe.remove();
    dayTarget.classList.add('empty-demo-day__target--filled');
    const solid = document.createElement('div');
    solid.className = 'empty-demo-day__solid';
    solid.textContent = 'Visit the old square';
    dayTarget.appendChild(solid);
    // Change the sentence: find the body paragraph in the parent
    // empty state.
    const body = container.querySelector('.empty-state__body');
    if (body) body.textContent = DEMO_COPY.emptyDayDone;
  }

  // Settlement repair: append before the reduced motion branch runs
  // finish(), whose bench and Show me removals only take effect once
  // the elements are in the tree (as delivered, finish() ran first and
  // the append below put both back).
  wrap.append(dayTarget, bench, showMe);

  if (reduced) {
    // Show final frame immediately.
    finish();
  } else {
    // Drag support
    ghostA.addEventListener('dragstart', (e: DragEvent) => {
      if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
      ghostA.classList.add('empty-demo-day__ghost--dragging');
    });
    ghostA.addEventListener('dragend', () => {
      ghostA.classList.remove('empty-demo-day__ghost--dragging');
    });
    dayTarget.addEventListener('dragover', (e: DragEvent) => {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      dayTarget.classList.add('empty-demo-day__target--over');
    });
    dayTarget.addEventListener('dragleave', () => {
      dayTarget.classList.remove('empty-demo-day__target--over');
    });
    dayTarget.addEventListener('drop', (e: DragEvent) => {
      e.preventDefault();
      dayTarget.classList.remove('empty-demo-day__target--over');
      finish();
    });

    // Keyboard: Enter or Space on a ghost card finishes
    ghostA.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        finish();
      }
    });
    ghostB.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        finish();
      }
    });

    // Click on ghost also works
    ghostA.addEventListener('click', () => finish());
    ghostB.addEventListener('click', () => finish());

    // Show me button plays the animation
    showMe.addEventListener('click', () => {
      ghostA.classList.add('empty-demo-day__ghost--flying');
      const dur = 400;
      setTimeout(() => finish(), dur);
    });
  }

  return wrap;
}

// ---------- no-documents: ghost pass flip ----------
// Reuses the pivot card's two face flip pattern (src/ui/pivot-card.ts):
// a card with a front and a back, tapping flips it once.

function noDocumentsDemo(container: HTMLElement): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'empty-demo empty-demo-docs';
  wrap.setAttribute('aria-hidden', 'true');

  const reduced = reducedMotion();

  // Ghost shelf
  const shelf = document.createElement('div');
  shelf.className = 'empty-demo-docs__shelf';

  // Ghost pass card (two face, like pivot-card.ts front/back)
  const card = document.createElement('div');
  card.className = 'empty-demo-docs__card';
  card.tabIndex = 0;
  card.setAttribute('role', 'button');
  card.setAttribute('aria-hidden', 'true');

  const front = document.createElement('div');
  front.className = 'empty-demo-docs__face empty-demo-docs__face--front';
  front.innerHTML =
    '<span class="empty-demo-docs__kind">Flight</span>' +
    '<span class="empty-demo-docs__title">Boarding pass</span>' +
    '<span class="empty-demo-docs__ref">Ref ABC123</span>';

  const back = document.createElement('div');
  back.className = 'empty-demo-docs__face empty-demo-docs__face--back';
  back.innerHTML =
    '<span class="empty-demo-docs__barcode"></span>' +
    '<span class="empty-demo-docs__scan-line">Scan at the gate</span>';

  card.append(front, back);
  shelf.appendChild(card);

  // Show me button
  const showMe = document.createElement('button');
  showMe.type = 'button';
  showMe.className = 'empty-demo__show-me empty-demo-docs__show-me';
  showMe.textContent = DEMO_COPY.showMe;
  showMe.setAttribute('aria-hidden', 'true');
  showMe.tabIndex = -1;

  let flipped = false;

  function flipOnce(): void {
    if (flipped) return;
    flipped = true;
    card.classList.add('empty-demo-docs__card--flipped');
    showMe.remove();
    const body = container.querySelector('.empty-state__body');
    if (body) body.textContent = DEMO_COPY.documentsFlipped;
  }

  // Settlement repair: append before the reduced motion branch, whose
  // Show me removal only takes effect once the button is in the tree.
  wrap.append(shelf, showMe);

  if (reduced) {
    // Show back face directly, no motion.
    flipped = true;
    card.classList.add('empty-demo-docs__card--flipped');
    card.classList.add('empty-demo-docs__card--static');
    showMe.remove();
    // Set the text
    const body = container.querySelector('.empty-state__body');
    if (body) body.textContent = DEMO_COPY.documentsFlipped;
  } else {
    card.addEventListener('click', () => flipOnce());
    card.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        flipOnce();
      }
    });
    showMe.addEventListener('click', () => flipOnce());
  }

  return wrap;
}

// ---------- no-ideas: swipe ghost idea to ghost day ----------
// Reuses the swipe pattern from swap-deck.ts (swipeFlipDirection
// and horizontal gesture detection).

function noIdeasDemo(container: HTMLElement): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'empty-demo empty-demo-ideas';
  wrap.setAttribute('aria-hidden', 'true');

  const reduced = reducedMotion();

  const ghostDay = document.createElement('div');
  ghostDay.className = 'empty-demo-ideas__ghost-day';
  ghostDay.textContent = 'Tuesday';

  const cardA = document.createElement('div');
  cardA.className = 'empty-demo-ideas__card';
  cardA.textContent = 'Sunset viewpoint';
  cardA.tabIndex = 0;
  cardA.setAttribute('role', 'button');
  cardA.setAttribute('aria-hidden', 'true');

  const cardB = document.createElement('div');
  cardB.className = 'empty-demo-ideas__card';
  cardB.textContent = 'Canal boat ride';

  // Show me button
  const showMe = document.createElement('button');
  showMe.type = 'button';
  showMe.className = 'empty-demo__show-me empty-demo-ideas__show-me';
  showMe.textContent = DEMO_COPY.showMe;
  showMe.setAttribute('aria-hidden', 'true');
  showMe.tabIndex = -1;

  const THRESHOLD = 48; // matches swap-deck swipe threshold
  let played = false;
  let touchStartX: number | null = null;
  let touchStartY: number | null = null;

  function finishSwipe(): void {
    if (played) return;
    played = true;
    cardA.classList.add('empty-demo-ideas__card--swiped');
    showMe.remove();
  }

  // Settlement repair: append before the reduced motion branch, whose
  // Show me removal only takes effect once the button is in the tree.
  wrap.append(ghostDay, cardA, cardB, showMe);

  if (reduced) {
    // Show final frame: the first card has slid to the ghost day.
    played = true;
    cardA.classList.add('empty-demo-ideas__card--swiped');
    cardA.classList.add('empty-demo-ideas__card--static');
    showMe.remove();
  } else {
    // Touch swipe (rightward sends to the ghost day)
    cardA.addEventListener(
      'touchstart',
      (e: TouchEvent) => {
        const t = e.touches[0];
        if (t) {
          touchStartX = t.clientX;
          touchStartY = t.clientY;
        }
      },
      { passive: true },
    );
    cardA.addEventListener(
      'touchend',
      (e: TouchEvent) => {
        if (touchStartX === null || touchStartY === null) return;
        const t = e.changedTouches[0];
        if (!t) return;
        const dx = t.clientX - touchStartX;
        const dy = t.clientY - touchStartY;
        touchStartX = null;
        touchStartY = null;
        // Right swipe only, mostly horizontal
        if (dx >= THRESHOLD && Math.abs(dy) < Math.abs(dx)) {
          finishSwipe();
        }
      },
      { passive: true },
    );
    cardA.addEventListener('touchcancel', () => {
      touchStartX = null;
      touchStartY = null;
    });

    // Mouse drag simulation: click also works
    cardA.addEventListener('click', () => finishSwipe());
    cardA.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') {
        e.preventDefault();
        finishSwipe();
      }
    });

    showMe.addEventListener('click', () => {
      cardA.classList.add('empty-demo-ideas__card--flying');
      setTimeout(() => finishSwipe(), 400);
    });
  }

  return wrap;
}

// ---------- no-tasks: ghost check row with completion sweep ----------
// Reuses the completion sweep from complete-motion.ts
// (row--completing class and COMPLETE_BEAT_MS timing).

import { COMPLETE_BEAT_MS } from './complete-motion';

function noTasksDemo(container: HTMLElement): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'empty-demo empty-demo-tasks';
  wrap.setAttribute('aria-hidden', 'true');

  const reduced = reducedMotion();

  // Ghost check row
  const row = document.createElement('div');
  row.className = 'empty-demo-tasks__row';

  const circle = document.createElement('button');
  circle.type = 'button';
  circle.className = 'empty-demo-tasks__circle';
  circle.setAttribute('aria-hidden', 'true');
  circle.tabIndex = 0;

  const label = document.createElement('span');
  label.className = 'empty-demo-tasks__label';
  label.textContent = 'Book the airport shuttle';

  row.append(circle, label);

  let completed = false;

  function finish(): void {
    if (completed) return;
    completed = true;
    row.classList.add('empty-demo-tasks__row--done');
    circle.classList.add('empty-demo-tasks__circle--done');
    label.classList.add('empty-demo-tasks__label--done');
    const body = container.querySelector('.empty-state__body');
    if (body) body.textContent = DEMO_COPY.tasksDone;
  }

  if (reduced) {
    // Show final frame, no motion.
    finish();
  } else {
    circle.addEventListener('click', () => {
      if (completed) return;
      // Reuse the completion sweep: add row--completing, then finish
      // after the beat (same timing as complete-motion.ts).
      row.classList.add('row--completing');
      setTimeout(() => finish(), COMPLETE_BEAT_MS);
    });
    circle.addEventListener('keydown', (e: KeyboardEvent) => {
      if (completed) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        row.classList.add('row--completing');
        setTimeout(() => finish(), COMPLETE_BEAT_MS);
      }
    });
  }

  wrap.appendChild(row);
  return wrap;
}

// ---------- Public API ----------

/**
 * Build the demo element for a given empty kind. Returns null for
 * 'no-lessons' (no demo). The container is the parent empty state
 * element so the demo can find and update the body paragraph.
 */
export function buildDemo(kind: EmptyKind, container: HTMLElement): HTMLElement | null {
  switch (kind) {
    case 'no-trips':
      return noTripsDemo();
    case 'empty-day':
      return emptyDayDemo(container);
    case 'no-documents':
      return noDocumentsDemo(container);
    case 'no-ideas':
      return noIdeasDemo(container);
    case 'no-tasks':
      return noTasksDemo(container);
    case 'no-lessons':
      return null;
  }
}

/**
 * Mount demos on all empty states currently in the given root.
 * Returns a destroy handle. Idempotent: will not double mount.
 */
export function mountEmptyDemos(root: HTMLElement): { destroy(): void } {
  const mounted: HTMLElement[] = [];
  for (const kind of DEMO_KINDS) {
    const selector = '.empty-state--' + kind;
    const el = root.querySelector<HTMLElement>(selector);
    if (!el || el.querySelector('.empty-demo')) continue;
    const demo = buildDemo(kind, el);
    if (demo) {
      el.appendChild(demo);
      mounted.push(demo);
    }
  }
  return {
    destroy(): void {
      for (const el of mounted) el.remove();
      mounted.length = 0;
    },
  };
}
