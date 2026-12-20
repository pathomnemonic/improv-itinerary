import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { App } from '../src/ui/app';
import type { Companion, Trip } from '../src/core/types';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';

// Leg E (UI phase 3): the Settings page and the Trip hub surfaces
// (hub cards, the Companions card, and the Group votes overview)
// carry the design system classes and button roles. The suite has
// no DOM pattern for a full App render, so the card builders are
// exercised at the same seam app-wiring uses, and the Settings
// renderer is pinned at its source segment.

let repo: Repo;

beforeEach(async () => {
  const store = new MemoryStore();
  await store.init();
  repo = new Repo(store);
});

const trip: Trip = {
  id: 'trip_1',
  title: 'Hub Trip',
  startDate: '2027-05-14',
  endDate: '2027-05-15',
  destinations: ['Lisbon'],
  createdBy: 'user_1',
  createdAtISO: '2026-11-01T00:00:00Z',
};

type HubRenderers = {
  companionsCard(trip: Trip, companions: Companion[]): string;
  groupVotesHtml(trip: Trip): Promise<string>;
};

function makeHub(): HubRenderers {
  return new App(
    {} as HTMLElement,
    repo,
    {} as unknown as ParseService,
    {} as unknown as LocateService,
    {} as unknown as NotifyService,
    {} as unknown as VaultService,
  ) as unknown as HubRenderers;
}

describe('Trip hub: Companions card (leg E)', () => {
  it('renders companions as rows with a tertiary Remove and a primary Add', () => {
    const html = makeHub().companionsCard(trip, [
      { id: 'comp_1', tripId: 'trip_1', name: 'Priya Nair', createdBy: 'user_1' },
    ]);
    expect(html).toContain('card hub-card companions-card');
    expect(html).toContain('id="companions-card"');
    expect(html).toContain('<li class="companion-row"><span class="companion-row__name">Priya Nair</span>');
    expect(html).toContain('class="btn-tertiary companion-row__remove" data-action="companion-remove"');
    expect(html).toContain('class="btn-primary" data-action="companion-add"');
    // The vote as selector stays, with the owner as the first option.
    expect(html).toContain('<select id="vote-as" autocomplete="off">');
    expect(html).toContain('>You</option>');
    expect(html).toContain('>Priya Nair</option>');
  });

  it('keeps the empty state and the view only note', () => {
    const html = makeHub().companionsCard(trip, []);
    expect(html).toContain('companions-card__empty">No companions yet.</p>');
    expect(html).toContain('Nobody is invited, looked up or searchable');
    expect(html).toContain('nothing is sent');
  });

  it('uses the canonical choice words, never swap decks or branch choices', () => {
    const html = makeHub().companionsCard(trip, []);
    expect(html).toContain('their votes count on the choices in the plan');
    expect(html).not.toContain('swap deck');
    expect(html).not.toContain('branch choices');
  });
});

describe('Trip hub: Group votes overview (leg E)', () => {
  it('marks the empty overview with its calm empty class', async () => {
    const html = await makeHub().groupVotesHtml(trip);
    expect(html).toContain('card hub-card group-votes');
    expect(html).toContain('group-votes__empty');
    expect(html).toContain('No votes yet');
  });

  it('renders tallies as tabular caption spans and the pick as a choice tag', async () => {
    await repo.saveTrip(trip);
    await repo.saveDay({ id: 'day_1', tripId: 'trip_1', date: '2027-05-14', title: '', note: '' });
    await repo.saveBranch({
      id: 'branch_1',
      tripId: 'trip_1',
      dayId: 'day_1',
      label: 'Evening plan',
      scope: 'evening',
      options: [
        { id: 'opt_a', label: 'Fado night' },
        { id: 'opt_b', label: 'River walk' },
      ],
      selectedOptionId: null,
      createdBy: 'user_1',
    });
    await repo.saveVote({
      id: 'vote_1',
      tripId: 'trip_1',
      subjectKind: 'branchOption',
      subjectId: 'branch_1:opt_a',
      companionId: 'owner',
      choice: 'up',
      atISO: '2026-11-28T00:00:00Z',
    });
    const html = await makeHub().groupVotesHtml(trip);
    expect(html).toContain('class="group-votes__row"');
    expect(html).toContain('class="group-votes__branch"');
    expect(html).toContain('class="group-votes__option">Fado night');
    expect(html).toContain('muted group-votes__tally">1 up · 0 down</span>');
    expect(html).toContain('tag group-votes__pick">Group pick</span>');
  });

  it('says votes on Ideas stay with the Ideas, in canonical words', async () => {
    await repo.saveTrip(trip);
    await repo.saveVote({
      id: 'vote_item_1',
      tripId: 'trip_1',
      subjectKind: 'item',
      subjectId: 'item_1',
      companionId: 'owner',
      choice: 'up',
      atISO: '2026-11-28T00:00:00Z',
    });
    const html = await makeHub().groupVotesHtml(trip);
    expect(html).toContain('Votes so far are on Ideas for the day. Their tallies stay with those Ideas in Today and the Plan.');
    expect(html).not.toContain('swap deck');
  });
});

describe('Settings page (leg E)', () => {
  const appSource = readFileSync(new URL('../src/ui/app.ts', import.meta.url), 'utf8');
  const settingsSegment = appSource.slice(
    appSource.indexOf('private async renderSettings'),
    appSource.indexOf('// ---------- Builder flow'),
  );

  it('keeps all four account states and gives their actions button roles', () => {
    expect(settingsSegment).toContain('Accounts are not available in this build');
    expect(settingsSegment).toContain('id="sync-toggle"');
    expect(settingsSegment).toContain('class="btn-primary" data-action="sync-now"');
    expect(settingsSegment).toContain('class="btn-secondary" data-action="sign-out"');
    expect(settingsSegment).toContain('id="magic-link-form" class="magic-link-form"');
    expect(settingsSegment).toContain('<button type="submit" class="btn-secondary">Email me a sign in link</button>');
    // Fleet parity sign in (Nov 30): the password form carries the
    // primary role, and Google and Apple are plain button actions.
    expect(settingsSegment).toContain('id="password-form" class="password-form"');
    expect(settingsSegment).toContain('<button type="submit" class="btn-primary" data-signup="1">Sign up</button>');
    expect(settingsSegment).toContain('<button type="submit" class="btn-secondary">Sign in</button>');
    expect(settingsSegment).toContain('data-action="sign-in-google">Sign in with Google</button>');
    expect(settingsSegment).toContain('data-action="sign-in-apple">Sign in with Apple</button>');
  });

  it('states exactly what syncs and what never syncs, in plain words', () => {
    expect(settingsSegment).toContain(
      'Your trips, days, plans, bookings, choices, tasks, and trip activity sync to your account when you are signed in and online.',
    );
    expect(settingsSegment).toContain('Documents, photos, companions, votes, emergency contacts, and app settings never sync. They stay on this device only.');
    expect(settingsSegment).toContain('Sync is off. Everything stays on this device and nothing is sent anywhere.');
    expect(settingsSegment).not.toContain('reflow');
    expect(settingsSegment).not.toContain('readiness');
  });

  it('renders the pacing radios as choice rows and keeps the privacy link section', () => {
    expect(settingsSegment).toContain('class="settings-toggle pacing-option"');
    expect(settingsSegment).toContain('class="pacing-option__radio" name="pacing"');
    expect(settingsSegment).toContain('settings-card--pacing');
    expect(settingsSegment).toContain('settings-card--link');
    expect(settingsSegment).toContain('href="privacy.html"');
    expect(settingsSegment).toContain('Privacy policy');
  });
});

describe('leg E stylesheet layer', () => {
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  // Bounded at the next leg's banner: later fleet legs stack their own
  // layers after this one in the merged stylesheet (merge step, Nov 30).
  const legE = css.slice(
    css.indexOf('UI phase 3, leg E'),
    css.indexOf('UI phase 3, Documents and vault leg'),
  );

  it('lands after the phase 3 layer and stays on the tokens', () => {
    expect(css.indexOf('UI phase 3, leg E')).toBeGreaterThan(css.indexOf('UI phase 3, pass 3'));
    expect(legE).toContain('--type-title');
    expect(legE).toContain('--type-body');
    // Iteration 24: the pacing radio rule loses its accent-color
    // declaration; the choice accent survives in the shared checkbox
    // and radio drawing, pinned in tests/form-controls.test.ts.
    expect(legE).not.toContain('accent-color');
    expect(legE).toContain('background: var(--role-review)');
    expect(legE).toContain('font-variant-numeric: tabular-nums');
    expect(legE).not.toContain('15.5px');
    expect(legE).not.toContain('dashed');
  });
});
