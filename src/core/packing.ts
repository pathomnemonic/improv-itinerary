// The trip level packing checklist. Pure helpers over PackingItem
// records; persistence lives in the repo (the 'packingItems' collection,
// local only, out of SYNC_ORDER like companions).
//
// UI-SPEC.md ("Homes for the handbook content") in full: "Packing: a
// packing checklist at trip level with the weight budget shown (7 kg on
// the reference trip), separate from To-dos because it is packed once
// and reused across trips as a template." The spec names the budget but
// enumerates no list, so the seed below is a generic light travel list
// sized to that budget, written for any traveler: no trip specific, and
// certainly no personal, content. Every seeded item is an ordinary
// PackingItem: the traveler can check it off, rename the list by adding
// their own items, and remove any seeded item for good.

import type { PackingItem } from './types';
import { newId } from './types';

/** The light packing weight budget the view shows, in kilograms. */
export const PACKING_BUDGET_KG = 7;

/** The standard light packing list, in pack order. */
export const DEFAULT_PACKING_LABELS: readonly string[] = [
  'Passport and travel documents',
  'Phone and charger',
  'Power bank',
  'Travel adapter',
  'Earphones',
  'Toothbrush and toiletries',
  'Sunscreen',
  'Sunglasses',
  'Basic medicines and pain relief',
  'Light rain jacket',
  'Comfortable walking shoes',
  'Sandals',
  'Three tops',
  'Two bottoms',
  'Underwear and socks, four sets',
  'Sleepwear',
  'Swimsuit',
  'Small daypack',
  'Reusable water bottle',
  'Snacks for the travel day',
];

/** Packing items in display order: sortOrder, then label, then id. */
export function sortPackingItems(items: readonly PackingItem[]): PackingItem[] {
  return items
    .slice()
    .sort(
      (a, b) =>
        a.sortOrder - b.sortOrder ||
        a.label.localeCompare(b.label) ||
        a.id.localeCompare(b.id),
    );
}

export interface PackingProgress {
  total: number;
  packed: number;
  remaining: number;
  /** True when there is at least one item and every item is packed. */
  allPacked: boolean;
}

export function packingProgress(items: readonly PackingItem[]): PackingProgress {
  const total = items.length;
  const packed = items.filter((i) => i.done).length;
  return {
    total,
    packed,
    remaining: total - packed,
    allPacked: total > 0 && packed === total,
  };
}

export interface BuildPackingOptions {
  makeId?: (prefix: string) => string;
  atISO?: string;
}

/** Packing items built from a label list, in list order, all unpacked. */
export function buildPackingItemsFromLabels(
  tripId: string,
  labels: readonly string[],
  createdBy: string,
  options: BuildPackingOptions = {},
): PackingItem[] {
  const makeId = options.makeId ?? newId;
  const atISO = options.atISO ?? new Date().toISOString();
  return labels.map((label, index) => ({
    id: makeId('pack'),
    tripId,
    label,
    done: false,
    sortOrder: (index + 1) * 10,
    createdBy,
    createdAtISO: atISO,
  }));
}

/** The seeded list for a trip that has never opened its packing view. */
export function buildDefaultPackingItems(
  tripId: string,
  createdBy: string,
  options: BuildPackingOptions = {},
): PackingItem[] {
  return buildPackingItemsFromLabels(tripId, DEFAULT_PACKING_LABELS, createdBy, options);
}

/**
 * The template labels a trip's current list defines: its labels in
 * display order. Checked state is deliberately not part of a template:
 * a new trip seeded from these labels starts entirely unpacked.
 */
export function templateLabelsFromItems(items: readonly PackingItem[]): string[] {
  return sortPackingItems(items).map((i) => i.label);
}

/** A traveler's own item, appended after everything already on the list. */
export function buildPackingItem(
  tripId: string,
  label: string,
  createdBy: string,
  existing: readonly PackingItem[],
  options: BuildPackingOptions = {},
): PackingItem {
  const makeId = options.makeId ?? newId;
  const nextSort =
    existing.reduce((max, i) => Math.max(max, i.sortOrder), 0) + 10;
  return {
    id: makeId('pack'),
    tripId,
    label: label.trim(),
    done: false,
    sortOrder: nextSort,
    createdBy,
    createdAtISO: options.atISO ?? new Date().toISOString(),
  };
}
