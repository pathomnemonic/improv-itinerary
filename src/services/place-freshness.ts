// Place freshness service: the owned interface behind the self-healing
// data pipeline. No new server objects. Everything runs on device from
// the enrichment cache and field confirmations.
//
// findingsForTrip performs no network fetch. refreshPlace fetches
// exactly one place through the existing PlaceEnrichmentService.

import type { Store } from './store';
import type { Item } from '../core/types';
import type { PlaceEnrichment } from '../core/place-enrichment';
import type { FieldConfirmation } from '../core/field-confirmations';
import { fieldConfirmationValue } from '../core/field-confirmations';
import { ENRICHMENT_TTL_MS, type PlaceEnrichmentService, type EnrichmentCache } from './place-enrichment';
import { listFieldConfirmations, recordFieldConfirmation } from './field-confirmations';
import { detectFindingsWithValues, type FreshnessFinding, type ItemFacts } from '../core/place-freshness';
import type { NeedsCheckFieldKind } from '../core/needs-check';
import type { PlaceCandidate } from '../data/places';

// ---------------------------------------------------------------------------
// Owned interface
// ---------------------------------------------------------------------------

export interface PlaceFreshnessPort {
  findingsForTrip(tripId: string): Promise<FreshnessFinding[]>;
  refreshPlace(candidate: PlaceCandidate): Promise<FreshnessFinding[]>;
  recordConfirmation(input: {
    tripId: string;
    itemId: string;
    field: NeedsCheckFieldKind;
    confirmedBy: string;
  }): Promise<FieldConfirmation>;
}

// ---------------------------------------------------------------------------
// Implementation
// ---------------------------------------------------------------------------

export class PlaceFreshnessService implements PlaceFreshnessPort {
  private readonly store: Store;
  private readonly enrichmentService: PlaceEnrichmentService;
  private readonly enrichmentCache: EnrichmentCache;
  private readonly now: () => number;

  constructor(options: {
    store: Store;
    enrichmentService: PlaceEnrichmentService;
    enrichmentCache: EnrichmentCache;
    now?: () => number;
  }) {
    this.store = options.store;
    this.enrichmentService = options.enrichmentService;
    this.enrichmentCache = options.enrichmentCache;
    this.now = options.now ?? (() => Date.now());
  }

  /**
   * Findings for every placed item in a trip. Reads only the
   * enrichment cache and confirmations, never the network.
   */
  async findingsForTrip(tripId: string): Promise<FreshnessFinding[]> {
    const items = (await this.store.all<Item>('items')).filter(
      (item) => item.tripId === tripId,
    );
    const confirmations = await listFieldConfirmations(this.store, tripId);
    const findings: FreshnessFinding[] = [];
    const now = this.now();

    for (const item of items) {
      const candidateId = (item as unknown as { candidateId?: string }).candidateId;
      if (!candidateId) continue;

      const cached = await this.enrichmentCache.get(candidateId);
      const itemFacts: ItemFacts = {
        name: item.title,
        addressText: item.booking?.address,
        costText: undefined, // items do not carry a cost text in a standard field
      };

      const itemConfirmations = confirmations.filter((c) => c.itemId === item.id);

      const currentValue = (field: string): string | null => {
        return fieldConfirmationValue(item, field as NeedsCheckFieldKind);
      };

      const itemFindings = detectFindingsWithValues(
        item.id,
        candidateId,
        cached,
        null, // no fresh record (no fetch)
        itemFacts,
        itemConfirmations,
        currentValue,
        ENRICHMENT_TTL_MS,
        now,
      );
      findings.push(...itemFindings);
    }

    return findings;
  }

  /**
   * Refresh one place through the existing enrichment service,
   * then detect moved or changed findings.
   */
  async refreshPlace(candidate: PlaceCandidate): Promise<FreshnessFinding[]> {
    const cached = await this.enrichmentCache.get(candidate.id);
    const fresh = await this.enrichmentService.enrich(candidate);

    // Find items using this candidate.
    const allItems = await this.store.all<Item>('items');
    const items = allItems.filter(
      (item) => (item as unknown as { candidateId?: string }).candidateId === candidate.id,
    );

    const findings: FreshnessFinding[] = [];
    const now = this.now();

    for (const item of items) {
      const confirmations = await listFieldConfirmations(this.store, item.tripId, item.id);
      const itemFacts: ItemFacts = {
        name: item.title,
        addressText: item.booking?.address,
      };

      const currentValue = (field: string): string | null => {
        return fieldConfirmationValue(item, field as NeedsCheckFieldKind);
      };

      const itemFindings = detectFindingsWithValues(
        item.id,
        candidate.id,
        cached,
        fresh,
        itemFacts,
        confirmations,
        currentValue,
        ENRICHMENT_TTL_MS,
        now,
      );
      findings.push(...itemFindings);
    }

    return findings;
  }

  /**
   * Passthrough to the existing recordFieldConfirmation.
   */
  async recordConfirmation(input: {
    tripId: string;
    itemId: string;
    field: NeedsCheckFieldKind;
    confirmedBy: string;
  }): Promise<FieldConfirmation> {
    return recordFieldConfirmation(this.store, input);
  }
}
