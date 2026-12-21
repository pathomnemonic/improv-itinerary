// Settings as a short list that opens into five groups, instead of one page
// ten thousand pixels tall. Every card still renders and is wired once; this
// only decides which cards are visible for the route (#/settings or
// #/settings/<group>), so no handler or id changes.

export type SettingsGroupKey = 'you' | 'look' | 'planning' | 'account' | 'data';

export interface SettingsGroup {
  key: SettingsGroupKey;
  title: string;
  summary: string;
}

export const SETTINGS_GROUPS: readonly SettingsGroup[] = [
  { key: 'you', title: 'You', summary: 'Name, passport, your traveler' },
  { key: 'look', title: 'Look and feel', summary: 'Colors, calm mode, hand' },
  { key: 'planning', title: 'Planning', summary: 'Home, pacing, location, tuning' },
  { key: 'account', title: 'Account and alerts', summary: 'Sync, Pro, calendar, what the app can use' },
  { key: 'data', title: 'Your data', summary: 'Backup, help, privacy' },
];

export function isSettingsGroup(v: string | undefined): v is SettingsGroupKey {
  return SETTINGS_GROUPS.some((g) => g.key === v);
}

/** Which group a settings card belongs to, from its class names. Null: shown on the hub only. */
export function groupOfCard(className: string): SettingsGroupKey | null {
  const has = (...names: string[]): boolean => names.some((n) => className.split(/\s+/).includes(n));
  if (has('settings-card--profile', 'settings-card--traveler')) return 'you';
  if (has('settings-card--appearance', 'settings-card--access', 'settings-card--calm', 'settings-card--hand')) return 'look';
  if (
    has(
      'settings-card--location',
      'settings-card--tune',
      'settings-card--home',
      'settings-card--pacing',
      'settings-card--glance',
      'hidden-cards',
      'card-order',
      'gesture-help',
    )
  ) {
    return 'planning';
  }
  if (
    has(
      'settings-card--account',
      'settings-card--calendar-sync',
      'settings-card--notifications',
      'settings-card--perms',
      'settings-card--cloud-parse',
      'settings-card--email-forwarding',
      'settings-card--bundled-model',
    )
  ) {
    return 'account';
  }
  if (has('settings-card--feedback', 'settings-card--diagnostics', 'settings-card--data', 'settings-card--link')) {
    return 'data';
  }
  return null;
}

export function settingsHubHtml(): string {
  return (
    '<ul class="settings-hub plain" aria-label="Settings">' +
    SETTINGS_GROUPS.map(
      (g) =>
        '<li><a class="settings-hub__row" href="#/settings/' +
        g.key +
        '"><span class="settings-hub__text"><span class="settings-hub__title">' +
        g.title +
        '</span><span class="settings-hub__summary">' +
        g.summary +
        '</span></span><span class="settings-hub__arrow" aria-hidden="true">\u203A</span></a></li>',
    ).join('') +
    '</ul>'
  );
}

/**
 * Show only the cards of one group (or only the hub when group is null).
 * The pro upgrade mount and any unclassified block follow the account group.
 */
export function applySettingsGroup(main: HTMLElement, group: SettingsGroupKey | null): void {
  let last: SettingsGroupKey | null = null;
  for (const el of Array.from(main.children) as HTMLElement[]) {
    if (el.classList.contains('settings-hub')) {
      el.hidden = group !== null;
      continue;
    }
    if (el.classList.contains('safe-recovery') || el.hasAttribute('data-settings-always')) continue;
    const g: SettingsGroupKey | null = groupOfCard(el.className) ?? (el.id === 'pro-upgrade-mount' ? 'account' : last);
    if (g) last = g;
    el.hidden = group === null || g !== group;
  }
}
