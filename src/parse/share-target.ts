// The Web Share Target receive seam. The manifest (public/
// manifest.webmanifest) registers the app as a share target with a GET
// action at /#/share-target, so a share from mail or a browser lands on
// that route carrying title, text, and url. Where exactly the browser
// puts the parameters depends on the platform: in the query string
// before the hash on some, inside the hash after the route on others.
// This reader accepts both, so the route works either way.
//
// The shared text then goes through the same tiered parser as a paste,
// and the result waits in the same review queue state (App.parsed /
// App.parseOutcome) on the trip the traveler picks. Nothing is added to
// any trip by the share itself.

export interface SharedContent {
  title: string;
  text: string;
  url: string;
}

function readParams(params: URLSearchParams): SharedContent {
  return {
    title: params.get('title') ?? '',
    text: params.get('text') ?? '',
    url: params.get('url') ?? '',
  };
}

function isEmpty(c: SharedContent): boolean {
  return !c.title.trim() && !c.text.trim() && !c.url.trim();
}

// Extract the shared title, text, and url from a location's search
// string and hash. Search params win; hash params fill the gaps. Returns
// null when the location carries no shared content at all.
export function parseShareTargetParams(input: {
  search?: string;
  hash?: string;
}): SharedContent | null {
  const fromSearch = readParams(
    new URLSearchParams((input.search ?? '').replace(/^\?/, '')),
  );
  const hash = input.hash ?? '';
  const q = hash.indexOf('?');
  const fromHash =
    q >= 0 ? readParams(new URLSearchParams(hash.slice(q + 1))) : null;

  const merged: SharedContent = {
    title: fromSearch.title || fromHash?.title || '',
    text: fromSearch.text || fromHash?.text || '',
    url: fromSearch.url || fromHash?.url || '',
  };
  return isEmpty(merged) ? null : merged;
}

// The single text the parser sees: title, then the shared text, then the
// url on its own line (unless the text already carries it), so a booking
// reference or flight number in any of the three is findable.
export function sharedText(content: SharedContent): string {
  const parts: string[] = [];
  if (content.title.trim()) parts.push(content.title.trim());
  if (content.text.trim()) parts.push(content.text.trim());
  if (content.url.trim() && !content.text.includes(content.url.trim())) {
    parts.push(content.url.trim());
  }
  return parts.join('\n');
}
