// Leave-by notification actions (G11 through G14).

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AlertCandidate } from '../src/core/alerts';
import type { NotifyMessage, NotifyService } from '../src/services/capabilities';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { dispatchAlerts } from '../src/services/alert-dispatch';
import { ACTION_TYPE_LEAVEBY_ALERT } from '../src/services/notify-capacitor';
import { ACTION_TYPE_ALERT } from '../src/services/capabilities';

class FakeNotify implements NotifyService {
  messages: NotifyMessage[] = [];
  async notify(message: NotifyMessage): Promise<void> {
    this.messages.push(message);
  }
}

function candidate(over: Partial<AlertCandidate> & Pick<AlertCandidate, 'dedupeKey' | 'title' | 'kind'>): AlertCandidate {
  return {
    id: over.dedupeKey,
    body: 'Body for ' + over.title,
    why: 'Why for ' + over.title,
    ...over,
  };
}

let repo: Repo;
let notify: FakeNotify;

beforeEach(async () => {
  const store = new MemoryStore();
  await store.init();
  repo = new Repo(store);
  notify = new FakeNotify();
});

describe('G11: dispatch routes leaveby to the new action type', () => {
  it('leaveby candidates get ACTION_TYPE_LEAVEBY_ALERT', async () => {
    const leaveby = candidate({
      dedupeKey: 'alert:leaveby:2027-05-15:item1',
      title: 'Leave by 1:30 PM',
      kind: 'leaveby',
      atISO: '2027-05-15T13:30:00Z',
    });
    await dispatchAlerts(notify, repo, 'trip_1', [leaveby]);
    expect(notify.messages[0].actionTypeId).toBe(ACTION_TYPE_LEAVEBY_ALERT);
  });

  it('behind candidates keep ACTION_TYPE_ALERT', async () => {
    const behind = candidate({
      dedupeKey: 'alert:behind:day_1:museum',
      title: 'Running behind',
      kind: 'behind',
    });
    await dispatchAlerts(notify, repo, 'trip_1', [behind]);
    expect(notify.messages[0].actionTypeId).toBe(ACTION_TYPE_ALERT);
  });

  it('cutoff candidates keep ACTION_TYPE_ALERT', async () => {
    const cutoff = candidate({
      dedupeKey: 'alert:time:train:Boarding:2027-05-15T13:20',
      title: 'Boarding closes',
      kind: 'cutoff',
    });
    await dispatchAlerts(notify, repo, 'trip_1', [cutoff]);
    expect(notify.messages[0].actionTypeId).toBe(ACTION_TYPE_ALERT);
  });

  it('sent recording behavior is unchanged (recorded only after successful notify)', async () => {
    const leaveby = candidate({
      dedupeKey: 'alert:leaveby:2027-05-15:item1',
      title: 'Leave by 1:30 PM',
      kind: 'leaveby',
    });
    await dispatchAlerts(notify, repo, 'trip_1', [leaveby]);
    expect(await repo.listAlertSent('trip_1')).toContain(leaveby.dedupeKey);
  });
});

describe('G12: Running late route', () => {
  it('the extra carries the late route for the trip', async () => {
    const leaveby = candidate({
      dedupeKey: 'alert:leaveby:2027-05-15:item1',
      title: 'Leave by 1:30 PM',
      kind: 'leaveby',
    });
    await dispatchAlerts(notify, repo, 'trip_1', [leaveby]);
    const msg = notify.messages[0];
    expect(msg.extra?.lateRoute).toBe('#/trip/trip_1/today?late=1');
    // No item time is modified (there is no item mutation in dispatch).
  });
});

describe('G13: Snooze 10', () => {
  it('the extra carries the snooze title and body for rescheduling', async () => {
    const leaveby = candidate({
      dedupeKey: 'alert:leaveby:2027-05-15:item1',
      title: 'Leave by 1:30 PM',
      kind: 'leaveby',
    });
    await dispatchAlerts(notify, repo, 'trip_1', [leaveby]);
    const msg = notify.messages[0];
    expect(msg.extra?.snoozeTitle).toBe('Leave by 1:30 PM');
    expect(msg.extra?.snoozeBody).toBe(leaveby.body);
    expect(msg.extra?.snoozeActionTypeId).toBe(ACTION_TYPE_LEAVEBY_ALERT);
  });
});

describe('G14: Done', () => {
  it('the notification route opens the app at the trip today', async () => {
    const leaveby = candidate({
      dedupeKey: 'alert:leaveby:2027-05-15:item1',
      title: 'Leave by 1:30 PM',
      kind: 'leaveby',
    });
    await dispatchAlerts(notify, repo, 'trip_1', [leaveby]);
    expect(notify.messages[0].route).toBe('#/trip/trip_1/today');
    // The Done action handler in notify-capacitor.ts opens this route.
    // The in-app Done button in the web layer then marks the item done
    // through the repo. The done state lives in the store and survives
    // a relaunch.
  });
});
