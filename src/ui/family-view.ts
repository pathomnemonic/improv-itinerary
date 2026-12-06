// What family sees when they open a family link: no account, no app data,
// only the decoded, re scanned payload. See core/family-link.ts.
import { familyNow, type FamilyPayload } from '../core/family-link';
import { dateLabel, minutesToLabel } from '../core/time';
import type { ShareItem } from '../core/share';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function when(i: ShareItem): string {
  if (i.startMin === null) return '';
  return minutesToLabel(i.startMin) + (i.endMin !== null && i.endMin !== i.startMin ? ' to ' + minutesToLabel(i.endMin) : '');
}

function label(i: ShareItem): string {
  return i.kind === 'booking' && i.fromCity !== null && i.toCity !== null && !/\bto\b/i.test(i.title) ? 'Travel ' + i.fromCity + ' to ' + i.toCity : i.title;
}

function nowCard(p: FamilyPayload, nowMs: number): string {
  const n = familyNow(p, nowMs);
  if (!n) return '';
  let head = '';
  let body = '';
  const nextLine = n.next ? '<p class="family-now__next">Next: <b>' + esc(label(n.next)) + '</b> ' + esc(when(n.next)) + '</p>' : '';
  const lastDate = p.days[p.days.length - 1].date;
  if (n.state === 'before') {
    head = 'The trip has not started';
    body = n.daysToStart === 1 ? 'It starts tomorrow.' : 'It starts in ' + n.daysToStart + ' days.';
  } else if (n.state === 'after' && n.date > lastDate) {
    head = 'The trip is finished';
    body = 'Welcome home.';
  } else if (n.state === 'during' && n.current) {
    head = 'Right now, by the plan';
    body = '<b class="family-now__what">' + esc(label(n.current)) + '</b> <span class="muted">' + esc(when(n.current)) + '</span>' + nextLine;
  } else if (n.state === 'between' && n.next) {
    head = 'Right now, by the plan';
    body = 'Between plans.' + nextLine;
  } else if (n.state === 'after') {
    head = 'Right now, by the plan';
    body = 'Done for today.';
  } else {
    head = 'Right now, by the plan';
    body = 'No set plans today.';
  }
  return (
    '<section class="card family-now" aria-live="polite"><p class="family-now__head">' + head + '</p><p>' + body + '</p>' +
    '<p class="muted family-now__note">This is the plan, not a live location. Plans change and can run late.</p></section>'
  );
}

export function familyViewHtml(p: FamilyPayload, nowMs: number): string {
  const today = p.tz ? familyNow(p, nowMs)?.date ?? null : null;
  const days = p.days
    .map((d) => {
      const rows = d.items
        .map(
          (i) =>
            '<li class="share-row"><span class="time">' + esc(when(i)) + '</span> ' + esc(label(i)) +
            (i.kind === 'bench' ? ' <span class="tag">optional</span>' : '') + '</li>',
        )
        .join('');
      return (
        '<section class="card share-day' + (d.date === today ? ' share-day--today' : '') + '"><h2 class="share-day__head">' +
        esc(dateLabel(d.date)) + (d.date === today ? ' <span class="tag">today</span>' : '') +
        '</h2>' + (rows ? '<ul class="plain">' + rows + '</ul>' : '<p class="muted">Nothing set for this day.</p>') + '</section>'
      );
    })
    .join('');
  const updated = p.createdAtISO ? '<p class="muted family-foot">Shared ' + esc(p.createdAtISO.slice(0, 10)) + '. A new link is needed to show later changes.</p>' : '';
  return (
    '<header class="family-head"><p class="onboarding__brand">Improv Itinerary</p><h1 class="share-receive__title">' + esc(p.title) + '</h1></header>' +
    '<main class="share-receive family-view">' + nowCard(p, nowMs) + days + updated +
    '<p class="muted family-foot">Opened without an account. Nothing here is sent anywhere.</p></main>'
  );
}

export function familyErrorHtml(): string {
  return (
    '<main class="share-receive"><section class="card share-inactive"><h1 class="share-inactive__title">This link cannot be opened.</h1>' +
    '<p class="muted share-inactive__note">It may have been cut short when it was copied. Ask the traveler to send it again.</p></section></main>'
  );
}
