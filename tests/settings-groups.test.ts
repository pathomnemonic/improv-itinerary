import { describe, expect, it } from 'vitest';
import { SETTINGS_GROUPS, groupOfCard, isSettingsGroup, settingsHubHtml } from '../src/ui/settings-groups';

describe('settings groups', () => {
  it('five groups, each reachable from the hub', () => {
    expect(SETTINGS_GROUPS).toHaveLength(5);
    const hub = settingsHubHtml();
    for (const g of SETTINGS_GROUPS) expect(hub).toContain('#/settings/' + g.key);
  });
  it('every settings card class lands in exactly one group', () => {
    const cases: Record<string, string> = {
      'card settings-card settings-card--profile': 'you',
      'card settings-card settings-card--appearance': 'look',
      'card settings-card settings-card--tune': 'planning',
      'card hidden-cards': 'planning',
      'card settings-card settings-card--notifications': 'account',
      'card settings-card settings-card--data': 'data',
    };
    for (const [cls, g] of Object.entries(cases)) expect(groupOfCard(cls)).toBe(g);
    expect(isSettingsGroup('nope')).toBe(false);
  });
});
