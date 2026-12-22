// Safety check-in flow seam: the flow surface contract the design
// side's screens will call. Placeholder that renders nothing.

import type { SafetyCheckinService, SafetyCheckinExpectation } from '../services/safety-checkin';

// ---------------------------------------------------------------------------
// Flow states
// ---------------------------------------------------------------------------

export type SafetyCheckinFlowState =
  | { kind: 'not-armed' }
  | { kind: 'armed'; expectation: SafetyCheckinExpectation }
  | { kind: 'checked-in' }
  | { kind: 'alert-sent'; channel: string }
  | { kind: 'unavailable' };

/** What a surface shows for the 'unavailable' state. */
export const SAFETY_UNAVAILABLE_LINE = 'Could not check just now';

// ---------------------------------------------------------------------------
// Flow contract
// ---------------------------------------------------------------------------

export interface SafetyCheckinFlowContract {
  getState(tripId: string): Promise<SafetyCheckinFlowState>;
  arm(params: {
    tripId: string;
    contactUserId: string | null;
    contactEmail: string | null;
    expectedAt: string;
    windowMinutes: number;
  }): Promise<string>;
  checkin(tripId: string): Promise<void>;
  disarm(tripId: string): Promise<void>;
}

// ---------------------------------------------------------------------------
// Registration point
// ---------------------------------------------------------------------------

export type SafetyCheckinFlowMounter = (contract: SafetyCheckinFlowContract) => void;

let _mounter: SafetyCheckinFlowMounter | null = null;

export function registerSafetyCheckinFlowMounter(mounter: SafetyCheckinFlowMounter): void {
  _mounter = mounter;
}

// ---------------------------------------------------------------------------
// Placeholder implementation
// ---------------------------------------------------------------------------

export function createSafetyCheckinFlow(service: SafetyCheckinService): SafetyCheckinFlowContract {
  const contract: SafetyCheckinFlowContract = {
    async getState(tripId: string): Promise<SafetyCheckinFlowState> {
      let expectation: SafetyCheckinExpectation | null;
      try {
        expectation = await service.status(tripId);
      } catch {
        // A status read that fails is not "not armed": saying so would hide a live check in. The
        // flow shows SAFETY_UNAVAILABLE_LINE instead (R60-2).
        return { kind: 'unavailable' };
      }
      if (!expectation) return { kind: 'not-armed' };
      if (expectation.checkedInAt) return { kind: 'checked-in' };
      if (expectation.alertSentAt) return { kind: 'alert-sent', channel: expectation.alertChannel ?? 'unknown' };
      return { kind: 'armed', expectation };
    },

    async arm(params) {
      return service.arm(params);
    },

    async checkin(tripId: string) {
      return service.checkin(tripId);
    },

    async disarm(tripId: string) {
      return service.disarm(tripId);
    },
  };

  if (_mounter) _mounter(contract);

  return contract;
}
