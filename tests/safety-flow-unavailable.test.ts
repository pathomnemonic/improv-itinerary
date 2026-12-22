import { describe, expect, it } from 'vitest';
import { createSafetyCheckinFlow, SAFETY_UNAVAILABLE_LINE } from '../src/ui/safety-checkin-flow-seam';
import type { SafetyCheckinService } from '../src/services/safety-checkin';

const svc = (status: () => Promise<unknown>): SafetyCheckinService => ({ status } as unknown as SafetyCheckinService);

describe('safety flow, failed status read (R60-2)', () => {
  it('a throwing status read is unavailable, not not-armed', async () => {
    const flow = createSafetyCheckinFlow(svc(async () => { throw new Error('offline'); }));
    expect(await flow.getState('t')).toEqual({ kind: 'unavailable' });
  });
  it('no expectation is still not-armed', async () => {
    const flow = createSafetyCheckinFlow(svc(async () => null));
    expect(await flow.getState('t')).toEqual({ kind: 'not-armed' });
  });
  it('the line is plain words', () => {
    expect(SAFETY_UNAVAILABLE_LINE).toBe('Could not check just now');
  });
});
