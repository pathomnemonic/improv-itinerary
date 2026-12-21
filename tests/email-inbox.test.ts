import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { EmailInboxPort, HeldEmail, HeldEmailSummary, EmailInboxService } from '../src/services/email-inbox';
import { DefaultEmailInboxService } from '../src/services/email-inbox';
import type { LocalEmailDraft } from '../src/services/email-inbox-local';
import * as local from '../src/services/email-inbox-local';

// Mock localStorage for the local draft store.
const mockStorage: Record<string, string> = {};
beforeEach(() => {
  for (const k of Object.keys(mockStorage)) delete mockStorage[k];
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => mockStorage[k] ?? null,
    setItem: (k: string, v: string) => { mockStorage[k] = v; },
    removeItem: (k: string) => { delete mockStorage[k]; },
  });
});

function makeSummary(id: string): HeldEmailSummary {
  return {
    id,
    receivedAt: '2027-01-10T12:00:00Z',
    expiresAt: '2027-01-17T12:00:00Z',
    senderDisplay: 'Test Airline <noreply@airline.test>',
    subject: 'Your booking REF' + id,
    attachmentsDiscarded: false,
    bodyAvailable: true,
  };
}

function makeHeld(id: string): HeldEmail {
  return {
    ...makeSummary(id),
    bodyText: 'Flight AB123 from PHX to JFK on 15 Jan 2027.',
    dateHeader: 'Mon, 10 Jan 2027 12:00:00 +0000',
  };
}

class FakePort implements EmailInboxPort {
  items: HeldEmail[] = [];
  dismissed: string[] = [];
  acknowledged: string[] = [];
  failAck = false;

  async list(): Promise<{ items: HeldEmailSummary[]; nextCursor?: string }> {
    return { items: this.items.map((i) => ({ ...i, bodyText: undefined, dateHeader: undefined } as unknown as HeldEmailSummary)) };
  }

  async download(id: string): Promise<HeldEmail> {
    const found = this.items.find((i) => i.id === id);
    if (!found) throw new Error('Not found');
    return { ...found };
  }

  async acknowledge(id: string): Promise<void> {
    if (this.failAck) throw new Error('ack failed');
    this.acknowledged.push(id);
    this.items = this.items.filter((i) => i.id !== id);
  }

  async dismiss(id: string): Promise<void> {
    this.dismissed.push(id);
    this.items = this.items.filter((i) => i.id !== id);
  }
}

const USER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

describe('EmailInboxService', () => {
  it('listing does not delete server rows', async () => {
    const port = new FakePort();
    port.items = [makeHeld('e1'), makeHeld('e2')];
    const svc = new DefaultEmailInboxService(port, USER);
    const summaries = await svc.refresh();
    expect(summaries.length).toBe(2);
    expect(port.items.length).toBe(2);
    expect(port.acknowledged.length).toBe(0);
  });

  it('pickup: save precedes ack', async () => {
    const port = new FakePort();
    port.items = [makeHeld('e1')];
    const svc = new DefaultEmailInboxService(port, USER);
    const draft = await svc.pickup('e1');
    expect(draft.inboxId).toBe('e1');
    expect(draft.state).toBe('saved');
    // The draft was saved before ack.
    const drafts = await svc.drafts();
    expect(drafts.length).toBe(1);
    expect(drafts[0].ackPending).toBe(false);
    expect(port.acknowledged).toContain('e1');
  });

  it('pickup: crash during ack leaves ackPending true', async () => {
    const port = new FakePort();
    port.items = [makeHeld('e2')];
    port.failAck = true;
    const svc = new DefaultEmailInboxService(port, USER);
    const draft = await svc.pickup('e2');
    expect(draft.ackPending).toBe(true);
    expect(draft.state).toBe('saved');
    // Draft is durably saved.
    const drafts = await svc.drafts();
    expect(drafts.length).toBe(1);
    expect(drafts[0].ackPending).toBe(true);
  });

  it('flushAcknowledgements retries pending acks', async () => {
    const port = new FakePort();
    port.items = [makeHeld('e3')];
    port.failAck = true;
    const svc = new DefaultEmailInboxService(port, USER);
    await svc.pickup('e3');
    expect(port.acknowledged.length).toBe(0);
    // Now fix the port.
    port.failAck = false;
    await svc.flushAcknowledgements();
    expect(port.acknowledged).toContain('e3');
    const drafts = await svc.drafts();
    expect(drafts[0].ackPending).toBe(false);
  });

  it('a canceled review never marks imported', async () => {
    const port = new FakePort();
    port.items = [makeHeld('e4')];
    const svc = new DefaultEmailInboxService(port, USER);
    const draft = await svc.pickup('e4');
    // Simulate: review happens but is canceled. markImported is never called.
    // Draft stays in 'saved' state.
    const drafts = await svc.drafts();
    expect(drafts[0].state).toBe('saved');
    expect(drafts[0].state).not.toBe('imported');
  });

  it('markImported sets state to imported', async () => {
    const port = new FakePort();
    port.items = [makeHeld('e5')];
    const svc = new DefaultEmailInboxService(port, USER);
    const draft = await svc.pickup('e5');
    await svc.markImported(draft.draftId);
    const drafts = await svc.drafts();
    expect(drafts[0].state).toBe('imported');
  });

  it('dismissDraft sets state to dismissed', async () => {
    const port = new FakePort();
    port.items = [makeHeld('e6')];
    const svc = new DefaultEmailInboxService(port, USER);
    const draft = await svc.pickup('e6');
    await svc.dismissDraft(draft.draftId);
    const drafts = await svc.drafts();
    expect(drafts[0].state).toBe('dismissed');
  });

  it('one traveler cannot see another traveler drafts', () => {
    const userA = 'aaaa-aaaa';
    const userB = 'bbbb-bbbb';
    local.saveLocalDraft(userA, {
      draftId: 'd1', inboxId: 'i1', userId: userA,
      receivedAt: '', senderDisplay: '', subject: '', bodyText: '',
      attachmentsDiscarded: false, bodyAvailable: true, state: 'saved', ackPending: false,
    });
    expect(local.listLocalDrafts(userA).length).toBe(1);
    expect(local.listLocalDrafts(userB).length).toBe(0);
  });
});

describe('pickup states: attachment only email', () => {
  it('shows guidance for bodyAvailable false', async () => {
    const port = new FakePort();
    const noBody: HeldEmail = {
      ...makeHeld('noBody'),
      bodyText: '',
      bodyAvailable: false,
    };
    port.items = [noBody];
    const svc = new DefaultEmailInboxService(port, USER);
    const draft = await svc.pickup('noBody');
    expect(draft.bodyAvailable).toBe(false);
    expect(draft.state).toBe('saved');
  });
});
