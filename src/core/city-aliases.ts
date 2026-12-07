// Short forms travelers write that name one catalog city in full.
// One table, read by holidays and forecast, so the two cannot drift.

export const CITY_ALIASES: Readonly<Record<string, string>> = {
  'new york': 'New York City',
  rio: 'Rio de Janeiro',
};
