// Place freshness flow seam: the findings shape and service entry
// points the design side's flow will call. Placeholder that renders
// nothing. No UI, no app.ts edits.

import type { FreshnessFinding } from '../core/place-freshness';
import type { PlaceFreshnessPort } from '../services/place-freshness';
import type { NeedsCheckFieldKind } from '../core/needs-check';
import type { PlaceCandidate } from '../data/places';

// ---------------------------------------------------------------------------
// Flow contract
// ---------------------------------------------------------------------------

export { type FreshnessFinding } from '../core/place-freshness';

export interface PlaceFreshnessFlowContract {
  findingsForTrip(tripId: string): Promise<FreshnessFinding[]>;
  refreshPlace(candidate: PlaceCandidate): Promise<FreshnessFinding[]>;
  confirmField(input: {
    tripId: string;
    itemId: string;
    field: NeedsCheckFieldKind;
    confirmedBy: string;
  }): Promise<void>;
}

// ---------------------------------------------------------------------------
// Registration point
// ---------------------------------------------------------------------------

export type PlaceFreshnessFlowMounter = (contract: PlaceFreshnessFlowContract) => void;

let _mounter: PlaceFreshnessFlowMounter | null = null;

export function registerPlaceFreshnessFlowMounter(mounter: PlaceFreshnessFlowMounter): void {
  _mounter = mounter;
}

// ---------------------------------------------------------------------------
// Placeholder implementation
// ---------------------------------------------------------------------------

export function createPlaceFreshnessFlow(service: PlaceFreshnessPort): PlaceFreshnessFlowContract {
  const contract: PlaceFreshnessFlowContract = {
    async findingsForTrip(tripId: string) {
      return service.findingsForTrip(tripId);
    },

    async refreshPlace(candidate: PlaceCandidate) {
      return service.refreshPlace(candidate);
    },

    async confirmField(input) {
      await service.recordConfirmation(input);
    },
  };

  if (_mounter) _mounter(contract);

  return contract;
}
