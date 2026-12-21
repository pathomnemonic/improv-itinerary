import { beforeEach, describe, expect, it } from 'vitest';
import type { AlertCandidate } from '../src/core/alerts';
import type { NotifyMessage, NotifyService } from '../src/services/capabilities';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { dispatchAlerts } from '../src/services/alert-dispatch';

// Alert dispatch: planned candidates go out through the one
// NotifyService and are marked sent in the repo only after a
// successful notify, so nothing is ever sent twice and a failure
// never loses the rest.

class FakeNotify implements NotifyService {
  messages: NotifyMessage[] = [];
  failOn: string | null = null;

  async notify(message: NotifyMessage): Promise<void> {
    if (this.failOn !== null && message.title === this.failOn) {
      throw new Error('notify failed');
    }
    this.messages.push(message);
  }
}

function candidate(over: Partial<AlertCandidate> & Pick<AlertCandidate, 'dedupeKey' | 'title'>): AlertCandidate {
  return {
    id: over.dedupeKey,
    kind: 'leaveby',
    body: 'Body for ' + over.title,
    why: 'Why for ' + over.title,
    ...over,
  };
}

const scheduled = candidate({
  dedupeKey: 'alert:leaveby:2025-05-10:train',
  title: 'Leave by 1:30 PM',
  atISO: '2025-05-10T13:30:00',
});
const immediate = candidate({
  dedupeKey: 'alert:behind:day_1:museum',
  title: 'Running behind',
  kind: 'behind',
});
const third = candidate({
  dedupeKey: 'alert:time:train:Boarding closes:2025-05-10T13:20',
  title: 'Boarding closes',
  kind: 'cutoff',
});

let repo: Repo;
let notify: FakeNotify;

beforeEach(async () => {
  const store = new MemoryStore();
  await store.init();
  repo = new Repo(store);
  notify = new FakeNotify();
});

describe('dispatchAlerts', () => {
  it('sends each candidate once and marks it sent', async () => {
    const sent = await dispatchAlerts(notify, repo, 'trip_1', [scheduled, immediate]);
    expect(sent).toEqual([scheduled, immediate]);
    expect(notify.messages).toEqual([
      { title: 'Leave by 1:30 PM', body: scheduled.body, atISO: '2025-05-10T13:30:00', route: '#/trip/trip_1/today', actionTypeId: 'leaveby-alert-actions', extra: { tripId: 'trip_1', lateRoute: '#/trip/trip_1/today?late=1', snoozeTitle: 'Leave by 1:30 PM', snoozeBody: scheduled.body, snoozeActionTypeId: 'leaveby-alert-actions' } },
      { title: 'Running behind', body: immediate.body, route: '#/trip/trip_1/today', actionTypeId: 'alert-actions' },
    ]);
    expect(await repo.listAlertSent('trip_1')).toEqual([scheduled.dedupeKey, immediate.dedupeKey]);
  });

  it('passes atISO through and omits it on immediate candidates', async () => {
    await dispatchAlerts(notify, repo, 'trip_1', [scheduled, immediate]);
    expect(notify.messages[0].atISO).toBe('2025-05-10T13:30:00');
    expect('atISO' in notify.messages[1]).toBe(false);
  });

  it('sends nothing on a second dispatch', async () => {
    await dispatchAlerts(notify, repo, 'trip_1', [scheduled, immediate]);
    const again = await dispatchAlerts(notify, repo, 'trip_1', [scheduled, immediate]);
    expect(again).toEqual([]);
    expect(notify.messages).toHaveLength(2);
  });

  it('skips candidates the repo already holds, per trip', async () => {
    await repo.markAlertSent('trip_1', scheduled.dedupeKey);
    const sent = await dispatchAlerts(notify, repo, 'trip_1', [scheduled, immediate]);
    expect(sent).toEqual([immediate]);
    // Another trip has its own sent record.
    const other = await dispatchAlerts(notify, repo, 'trip_2', [scheduled]);
    expect(other).toEqual([scheduled]);
  });

  it('a failing sent record read sends nothing and does not reject', async () => {
    const brokenRepo = {
      listAlertSent: async () => {
        throw new Error('store unavailable');
      },
      markAlertSent: async () => undefined,
    } as unknown as Repo;
    await expect(dispatchAlerts(notify, brokenRepo, 'trip_1', [scheduled, immediate])).resolves.toEqual(
      [],
    );
    expect(notify.messages).toEqual([]);
  });

  it('a failing sent record write does not reject or block the rest', async () => {
    const brokenRepo = {
      listAlertSent: async () => [],
      markAlertSent: async () => {
        throw new Error('store unavailable');
      },
    } as unknown as Repo;
    const sent = await dispatchAlerts(notify, brokenRepo, 'trip_1', [scheduled, immediate]);
    // Both were notified, so both count as sent for this call.
    expect(sent).toEqual([scheduled, immediate]);
    expect(notify.messages).toHaveLength(2);
  });

  it('a failing notify does not block the rest and is not marked sent', async () => {
    notify.failOn = 'Running behind';
    const sent = await dispatchAlerts(notify, repo, 'trip_1', [scheduled, immediate, third]);
    expect(sent).toEqual([scheduled, third]);
    expect(notify.messages.map((m) => m.title)).toEqual(['Leave by 1:30 PM', 'Boarding closes']);
    expect(await repo.listAlertSent('trip_1')).toEqual([scheduled.dedupeKey, third.dedupeKey]);
    // The failed candidate can be retried by a later dispatch.
    notify.failOn = null;
    const retry = await dispatchAlerts(notify, repo, 'trip_1', [immediate]);
    expect(retry).toEqual([immediate]);
    expect(await repo.listAlertSent('trip_1')).toContain(immediate.dedupeKey);
  });
});
