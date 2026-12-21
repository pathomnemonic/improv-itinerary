// Restore flow seam: the flow surface contract the design side's
// screens will call. Placeholder implementation wires the service
// and renders nothing. No screens, no styling, no app.ts wiring.

import type { LostPhoneService, RestoreStatus } from '../services/lost-phone';
import type { RestoreResult } from '../services/backup';
import type { Store } from '../services/store';

// ---------------------------------------------------------------------------
// Flow states
// ---------------------------------------------------------------------------

export type RestoreFlowState =
  | { kind: 'not-enabled' }
  | { kind: 'enabled'; lastRefreshISO: string | null }
  | { kind: 'restoring' }
  | { kind: 'restored'; result: RestoreResult }
  | { kind: 'wrong-code' }
  | { kind: 'unavailable' };

// ---------------------------------------------------------------------------
// Flow contract
// ---------------------------------------------------------------------------

export interface RestoreFlowContract {
  getState(): Promise<RestoreFlowState>;
  enable(store: Store): Promise<{ formattedCode: string }>;
  refresh(store: Store): Promise<void>;
  restore(formattedCode: string, store: Store): Promise<RestoreResult>;
  disable(): Promise<void>;
}

// ---------------------------------------------------------------------------
// Registration point for the design side
// ---------------------------------------------------------------------------

export type RestoreFlowMounter = (contract: RestoreFlowContract) => void;

let _mounter: RestoreFlowMounter | null = null;

export function registerRestoreFlowMounter(mounter: RestoreFlowMounter): void {
  _mounter = mounter;
}

// ---------------------------------------------------------------------------
// Placeholder implementation
// ---------------------------------------------------------------------------

export function createRestoreFlow(service: LostPhoneService): RestoreFlowContract {
  const contract: RestoreFlowContract = {
    async getState(): Promise<RestoreFlowState> {
      const status = await service.status();
      if ('unavailable' in status) return { kind: 'unavailable' };
      if (!status.exists) return { kind: 'not-enabled' };
      return { kind: 'enabled', lastRefreshISO: status.updatedAt ?? null };
    },

    async enable(store: Store): Promise<{ formattedCode: string }> {
      return service.enable(store);
    },

    async refresh(store: Store): Promise<void> {
      return service.refresh(store);
    },

    async restore(formattedCode: string, store: Store): Promise<RestoreResult> {
      const result = await service.restore(formattedCode, store);
      return result;
    },

    async disable(): Promise<void> {
      return service.disable();
    },
  };

  // Wire the design side's mounter if registered.
  if (_mounter) _mounter(contract);

  return contract;
}
