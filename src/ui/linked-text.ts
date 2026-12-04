// Notes written by the traveler or their AI carry https addresses. This
// turns them into tap targets with a short readable label (the site's
// name, or "Open in Maps"), built from text nodes only so markup in a
// note stays inert. A note with no address is plain text, unchanged.

import { linkifySegments } from './expansion';

export function linkLabel(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '');
    if ((host === 'google.com' || host.endsWith('.google.com')) && u.pathname.startsWith('/maps')) return 'Open in Maps';
    if (host === 'maps.app.goo.gl' || host === 'goo.gl') return 'Open in Maps';
    return host;
  } catch {
    return url;
  }
}

export function setLinkedText(target: HTMLElement, text: string): void {
  const segments = linkifySegments(text);
  if (!segments.some((s) => s.kind === 'link')) {
    target.textContent = text;
    return;
  }
  for (const segment of segments) {
    if (segment.kind === 'link') {
      const a = document.createElement('a');
      a.className = 'linked-text__link';
      a.href = segment.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = linkLabel(segment.url);
      a.setAttribute('aria-label', linkLabel(segment.url) + ' (opens in your browser)');
      target.appendChild(a);
    } else if (segment.text) {
      target.appendChild(document.createTextNode(segment.text));
    }
  }
}
