// The sample trip tour: instead of only slides, the first run can open a
// filled in sample trip and walk the five tabs with one short pointer
// each. The card lives on document.body so it survives re renders, and
// every step navigates to the tab it talks about, so the traveler sees
// the thing while reading about it.

export interface TourStep {
  /** Route suffix after #/trip/:id ('' is the Itinerary). */
  route: string;
  title: string;
  body: string;
}

export const TOUR_STEPS: readonly TourStep[] = [
  {
    route: '/today',
    title: 'Today',
    body: 'This is the day you are on: your next stop, its times and a map. Open the app on a trip day and this is what you see.',
  },
  {
    route: '',
    title: 'Itinerary',
    body: 'Every day of the trip, with gaps of 40 minutes or more shown as free time. Tap a stop to open it: its address, tickets and price are right inside. The row of dates jumps between days.',
  },
  {
    route: '/kit',
    title: 'Wallet',
    body: 'Tickets, documents, essentials and money. They work with no signal, so they are ready at the gate.',
  },
  {
    route: '/highlights',
    title: 'Explore',
    body: 'Ideas ranked for each day. Sort by most recommended, best fit for today or closest to you, then add one to your plan with a day and time.',
  },
  {
    route: '/trip',
    title: 'Trip',
    body: 'Companions, checklists, your trip recap (swipe through the story of the trip), photos and settings. When you are ready, bring in your own trip from your AI.',
  },
];

function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function tourCardHtml(index: number): string {
  const step = TOUR_STEPS[Math.min(Math.max(index, 0), TOUR_STEPS.length - 1)];
  const last = index >= TOUR_STEPS.length - 1;
  return (
    '<p class="tour-card__step">Sample trip · ' +
    (index + 1) +
    ' of ' +
    TOUR_STEPS.length +
    '</p><p class="tour-card__title">' +
    esc(step.title) +
    '</p><p class="tour-card__body">' +
    esc(step.body) +
    '</p><p class="tour-card__actions">' +
    (last
      ? '<button type="button" class="btn-primary" data-tour="real">Make this a real trip</button>'
      : '<button type="button" class="btn-primary" data-tour="next">Next</button>') +
    '<button type="button" class="btn-tertiary" data-tour="close">' +
    (last ? 'Keep looking around' : 'Skip') +
    '</button></p>'
  );
}

let card: HTMLElement | null = null;

export function closeTour(): void {
  card?.remove();
  card = null;
}

/** Start the tour. `go(route)` navigates to a route suffix; `onReal`
 *  runs when the traveler chooses to make it a real trip.
 *
 *  Defect 15 fix: startTour no longer calls markOnboardingSeen itself.
 *  The caller (app.ts startSampleTour) is responsible for marking
 *  onboarding seen at the right moment, which is when the tour ends
 *  (close or real), not when it starts. This prevents a stray tap
 *  from permanently hiding the first run experience. */
export function startTour(go: (route: string) => void, onReal: () => void): void {
  closeTour();
  let index = 0;
  const el = document.createElement('section');
  el.className = 'tour-card';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Sample trip tour');
  document.body.append(el);
  card = el;
  const paint = (): void => {
    el.innerHTML = tourCardHtml(index);
    el.querySelector('[data-tour="next"]')?.addEventListener('click', () => {
      index += 1;
      go(TOUR_STEPS[index].route);
      paint();
    });
    el.querySelector('[data-tour="close"]')?.addEventListener('click', closeTour);
    el.querySelector('[data-tour="real"]')?.addEventListener('click', () => {
      closeTour();
      onReal();
    });
  };
  go(TOUR_STEPS[0].route);
  paint();
}
