// Data pack offer sheet, readiness surface, and facts surface.
// All UI pieces for the country packs feature, wired into the
// trip setup screens. Content renders as data: text is escaped,
// never inserted as markup.

import {
  type DataPack,
  type DataPackManifest,
  type InstalledPackRecord,
  type ManifestEntry,
  type ResolvedCountry,
  type PackDataState,
  countriesForTrip,
  packStateForCountry,
  topicFromPack,
  topicBodyText,
  installedPackForCountry,
  DATA_PACK_TOPIC_KEYS,
} from '../core/data-pack';
import type { DataPackService } from '../services/data-packs';
import { dataPacksEnabled } from '../services/data-packs';
import type { Trip } from '../core/types';

// ---------------------------------------------------------------------------
// Escaping (content renders as data, never as markup)
// ---------------------------------------------------------------------------

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return bytes + ' bytes';
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

// ---------------------------------------------------------------------------
// Topic display titles
// ---------------------------------------------------------------------------

const TOPIC_TITLES: Record<string, string> = {
  plugs: 'Plugs and power',
  connectivity: 'Getting connected',
  driving: 'Driving',
  money: 'Money',
};

// ---------------------------------------------------------------------------
// Offer sheet HTML
// ---------------------------------------------------------------------------

export interface OfferSheetOptions {
  trip: Trip;
  countries: ResolvedCountry[];
  manifest: DataPackManifest | null;
  index: InstalledPackRecord;
  onDownload: (country: string) => Promise<void>;
  onDownloadAll: () => Promise<void>;
  onDecline: (country: string) => void;
  onLater: () => void;
}

export function renderOfferSheet(opts: OfferSheetOptions): string {
  if (!dataPacksEnabled() || !opts.manifest) return '';
  const { countries, manifest, index } = opts;

  const rows = countries.map((c) => {
    const entry = manifest!.packs.find((p) => p.name === c.country);
    const installed = installedPackForCountry(index, c.country);
    const declined = (index.declines[opts.trip.id] ?? []).includes(c.country);

    let status = '';
    let action = '';

    if (installed) {
      status = '<span class="dp-status dp-status--installed">Installed at version ' + esc(installed.version) + '</span>';
    } else if (declined) {
      status = '<span class="dp-status dp-status--declined">Declined</span>';
    } else if (entry) {
      status = '<span class="dp-status">' + formatBytes(entry.size) + '</span>';
      action = '<button class="dp-download-btn" data-country="' + esc(c.country) + '">Download</button>';
    } else {
      status = '<span class="dp-status dp-status--unavailable">Not available</span>';
    }

    const labels: string[] = [];
    if (c.guess) labels.push('<span class="dp-label dp-label--guess">guess</span>');
    if (c.transitOnly) labels.push('<span class="dp-label dp-label--transit">transit only</span>');

    return '<li class="dp-offer-row">' +
      '<span class="dp-country-name">' + esc(c.country) + labels.join(' ') + '</span>' +
      status + action +
      '</li>';
  });

  const hasDownloadable = countries.some((c) => {
    const installed = installedPackForCountry(index, c.country);
    const declined = (index.declines[opts.trip.id] ?? []).includes(c.country);
    return !installed && !declined && manifest!.packs.some((p) => p.name === c.country);
  });

  return '<section class="card dp-offer-sheet">' +
    '<h2>Country facts packs</h2>' +
    '<p>Download practical facts for your destinations so they work with no signal.</p>' +
    '<ul class="plain dp-offer-list">' + rows.join('') + '</ul>' +
    (hasDownloadable
      ? '<div class="dp-offer-actions">' +
        '<button class="dp-download-all-btn">Download all</button>' +
        '<button class="dp-later-btn">Later</button>' +
        '</div>'
      : '') +
    '</section>';
}

// ---------------------------------------------------------------------------
// Readiness surface HTML
// ---------------------------------------------------------------------------

export function renderReadinessSurface(
  country: string,
  state: PackDataState,
): string {
  switch (state.kind) {
    case 'installed':
      return '<span class="dp-readiness dp-readiness--ok">Country facts installed (version ' + esc(state.version) + ')</span>';
    case 'update-available':
      return '<span class="dp-readiness dp-readiness--update">' +
        'Country facts update available: version ' + esc(state.newVersion) +
        (state.severity === 'safety' ? ' (safety update)' : '') +
        '</span>';
    case 'withdrawn':
      return '<span class="dp-readiness dp-readiness--withdrawn">Do not rely on this version of the country facts. ' +
        'The publisher has withdrawn it. The bundled information shows instead.</span>';
    case 'not-downloaded':
      return '<span class="dp-readiness dp-readiness--missing">Country facts have not been downloaded. ' +
        'A connection is needed to get them. The pack would contain plugs and power, connectivity, driving, and money facts for ' + esc(country) + '.</span>';
  }
}

// ---------------------------------------------------------------------------
// Facts surface HTML
// ---------------------------------------------------------------------------

export function renderFactsSurface(
  country: string,
  pack: DataPack | null,
  state: PackDataState,
  bundledMoneyText: { tip: string; pay: string } | null,
): string {
  // Withdrawn: show bundled fallback, not pack content
  if (state.kind === 'withdrawn') {
    if (!bundledMoneyText) {
      return '<section class="dp-facts dp-facts--withdrawn">' +
        '<p>The country facts for ' + esc(country) + ' have been withdrawn by the publisher. Do not rely on them.</p>' +
        '</section>';
    }
    return '<section class="dp-facts dp-facts--withdrawn">' +
      '<p>The country facts for ' + esc(country) + ' have been withdrawn by the publisher. Do not rely on them.</p>' +
      '<div class="dp-topic"><h3>Money</h3>' +
      '<p>' + esc(bundledMoneyText.tip) + '</p>' +
      '<p>' + esc(bundledMoneyText.pay) + '</p>' +
      '</div></section>';
  }

  // Not downloaded: show placeholder
  if (!pack || state.kind === 'not-downloaded') {
    const parts: string[] = [];
    parts.push('<section class="dp-facts dp-facts--empty">');
    parts.push('<p>The country facts pack for ' + esc(country) + ' has not been downloaded. A connection is needed to get it.</p>');
    parts.push('<p>The pack would contain: plugs and power, connectivity, driving, and money facts.</p>');
    // Show bundled money if available
    if (bundledMoneyText) {
      parts.push('<div class="dp-topic"><h3>Money (bundled)</h3>');
      parts.push('<p>' + esc(bundledMoneyText.tip) + '</p>');
      parts.push('<p>' + esc(bundledMoneyText.pay) + '</p>');
      parts.push('</div>');
    }
    parts.push('</section>');
    return parts.join('');
  }

  // Installed: show pack topics
  const parts: string[] = [];
  parts.push('<section class="dp-facts">');

  for (const key of DATA_PACK_TOPIC_KEYS) {
    const topic = topicFromPack(pack, key);
    if (!topic) continue;

    parts.push('<div class="dp-topic">');
    parts.push('<h3>' + esc(TOPIC_TITLES[key] || topic.title) + '</h3>');

    const bodyText = topicBodyText(topic);
    const lines = bodyText.split('\n');
    for (const line of lines) {
      if (line.trim()) parts.push('<p>' + esc(line) + '</p>');
    }

    parts.push('<p class="dp-source">Source: ' + esc(topic.source) + ', checked ' + esc(topic.checkedAt) + '</p>');
    parts.push('</div>');
  }

  if (state.kind === 'update-available') {
    parts.push('<p class="dp-update-notice">An update is available (version ' + esc(state.newVersion) + ').' +
      (state.severity === 'safety' ? ' This is a safety update.' : '') + '</p>');
  }

  parts.push('</section>');
  return parts.join('');
}

// ---------------------------------------------------------------------------
// Removal surface HTML
// ---------------------------------------------------------------------------

export function renderRemovalConfirm(country: string, sizeBytes: number): string {
  return '<div class="dp-removal">' +
    '<p>Remove the country facts pack for ' + esc(country) + '?</p>' +
    '<p>This frees ' + formatBytes(sizeBytes) + '. The bundled information will show instead. ' +
    'Your itinerary is not changed.</p>' +
    '</div>';
}

// ---------------------------------------------------------------------------
// Updated confirmation line
// ---------------------------------------------------------------------------

export function renderUpdatedLine(country: string, version: string): string {
  return '<p class="dp-updated">Updated ' + esc(country) + ' country facts to version ' + esc(version) + '.</p>';
}

// ---------------------------------------------------------------------------
// Wiring helpers for app.ts mount
// ---------------------------------------------------------------------------

export function dataPackReadinessChips(
  index: InstalledPackRecord,
  manifest: DataPackManifest | null,
  countries: string[],
): string {
  if (!countries.length) return '';
  const chips = countries.map((country) => {
    const state = packStateForCountry(index, manifest, country);
    switch (state.kind) {
      case 'installed':
        return '<span class="city-ready__chip city-ready__chip--on">✓ ' + esc(country) + ' facts</span>';
      case 'update-available':
        return '<span class="city-ready__chip">↑ ' + esc(country) + ' facts</span>';
      case 'withdrawn':
        return '<span class="city-ready__chip">⚠ ' + esc(country) + ' facts</span>';
      case 'not-downloaded':
        return '<span class="city-ready__chip">· ' + esc(country) + ' facts</span>';
    }
  });
  return chips.join('');
}
