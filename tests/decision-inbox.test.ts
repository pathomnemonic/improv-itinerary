import { describe, expect, it } from 'vitest';
import { inboxLine, openDecisions } from '../src/core/decision-inbox';
import type { Branch, Vote } from '../src/core/types';

const br = (id: string, extra: Partial<Branch> = {}): Branch => ({
  id, tripId: 't', dayId: 'd', label: 'Dinner ' + id, scope: 'block' as Branch['scope'], selectedOptionId: null, createdBy: 'x',
  options: [{ id: 'a', label: 'Fado house' } as Branch['options'][number], { id: 'b', label: 'Seafood' } as Branch['options'][number]], ...extra,
});
const vote = (subject: string, who: string, v: 'up' | 'down', at = '2027-01-01T00:00:00Z'): Vote =>
  ({ id: subject + who + at, tripId: 't', subjectKind: 'branchOption', subjectId: subject, companionId: who, choice: v, atISO: at } as unknown as Vote);

describe('decision inbox', () => {
  it('nobody voted is waiting', () => {
    expect(openDecisions([br('1')], [])[0]).toMatchObject({ state: 'waiting', who: [] });
  });
  it('a split is listed, a chosen or single option branch is not', () => {
    const votes = [vote('1:a', 'ana', 'up'), vote('1:a', 'ben', 'down')];
    expect(openDecisions([br('1')], votes)[0].state).toBe('split');
    expect(openDecisions([br('1', { selectedOptionId: 'a' })], votes)).toEqual([]);
    expect(openDecisions([br('2', { options: [br('2').options[0]] })], [])).toEqual([]);
  });
  it('unanimous is not listed; a changed vote replaces the old one', () => {
    expect(openDecisions([br('1')], [vote('1:a', 'ana', 'up'), vote('1:b', 'ben', 'down')]).length).toBe(0);
    const changed = [vote('1:a', 'ana', 'down', '2027-01-01T00:00:00Z'), vote('1:a', 'ana', 'up', '2027-01-02T00:00:00Z'), vote('1:a', 'ben', 'down')];
    expect(openDecisions([br('1')], changed)[0].state).toBe('split');
  });
  it('tied tops', () => {
    expect(openDecisions([br('1')], [vote('1:a', 'ana', 'up'), vote('1:b', 'ben', 'up')])[0].state).toBe('tied');
  });
  it('line words', () => {
    expect(inboxLine([])).toBe('No open decisions.');
    expect(inboxLine([{ id: '1', title: 'x', state: 'waiting', who: [] }])).toContain('waiting for votes');
  });
});
