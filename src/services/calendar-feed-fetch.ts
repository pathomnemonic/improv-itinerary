// The one network seam of calendar sync: turn a feed URL into its
// ICS text. Kept apart from the sync engine (services/calendar-sync.ts)
// so the engine stays testable with a fake fetcher and liftable into a
// second app, which only has to provide its own fetcher if its platform
// fetches differently. Zero cost by construction: a plain GET of the
// secret ICS link the calendar provider already publishes, no API key,
// no OAuth, no server of ours in between.

export type FeedFetcher = (url: string) => Promise<string>;

// Calendar apps hand out webcal:// links for the same document an
// https:// GET returns; normalize so one stored URL works everywhere.
export function normalizeFeedUrl(url: string): string {
  const trimmed = url.trim();
  if (trimmed.toLowerCase().startsWith('webcal://')) {
    return 'https://' + trimmed.slice('webcal://'.length);
  }
  return trimmed;
}

export function isPlausibleFeedUrl(url: string): boolean {
  const normalized = normalizeFeedUrl(url);
  return /^https?:\/\/.+/i.test(normalized);
}

export const fetchFeedText: FeedFetcher = async (url: string): Promise<string> => {
  const response = await fetch(normalizeFeedUrl(url));
  if (!response.ok) {
    throw new Error('The calendar feed answered with status ' + response.status + '.');
  }
  return response.text();
};
