// The email inbox capability behind one owned interface.
// Remote held emails are listed, downloaded, and acknowledged through
// the EmailInboxPort. Local drafts are persisted through
// email-inbox-local.ts. The service coordinates: download, save
// locally, then ack the server copy. If ack fails, it stays pending
// and flushAcknowledgements retries.
//
// Follows the dependency injection port pattern of share-inbox.ts
// but NOT its destructive drain: remote mail is saved durably on the
// device first and acknowledged second.

import { createSupabaseClient } from './supabase-client';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  saveLocalDraft,
  listLocalDrafts,
  getLocalDraft,
  updateLocalDraft,
  removeLocalDraft,
  type LocalEmailDraft,
} from './email-inbox-local';

// ---------------------------------------------------------------------------
// Interfaces
// ---------------------------------------------------------------------------

export interface HeldEmailSummary {
  id: string;
  receivedAt: string;
  expiresAt: string;
  senderDisplay: string;
  subject: string;
  attachmentsDiscarded: boolean;
  bodyAvailable: boolean;
}

export interface HeldEmail extends HeldEmailSummary {
  bodyText: string;
  dateHeader: string;
}

export interface EmailInboxPort {
  list(cursor?: string): Promise<{ items: HeldEmailSummary[]; nextCursor?: string }>;
  download(id: string): Promise<HeldEmail>;
  acknowledge(id: string): Promise<void>;
  dismiss(id: string): Promise<void>;
}

export interface EmailInboxService {
  refresh(): Promise<HeldEmailSummary[]>;
  pickup(id: string): Promise<LocalEmailDraft>;
  dismissRemote(id: string): Promise<void>;
  dismissDraft(draftId: string): Promise<void>;
  markImported(draftId: string): Promise<void>;
  flushAcknowledgements(): Promise<void>;
  drafts(): Promise<LocalEmailDraft[]>;
}

export type { LocalEmailDraft };

// ---------------------------------------------------------------------------
// Production port: Supabase RPC
// ---------------------------------------------------------------------------

class SupabaseEmailInboxPort implements EmailInboxPort {
  constructor(private readonly client: SupabaseClient) {}

  async list(cursor?: string): Promise<{ items: HeldEmailSummary[]; nextCursor?: string }> {
    // The client defaults to the daybench schema. Expired rows are
    // excluded from reads at expiry, even before the purge deletes
    // them. Errors throw so the caller can tell a failed fetch (the
    // offline and stale paths) from an empty inbox.
    let query = this.client
      .from('improv_email_inbox')
      .select('id, received_at, expires_at, sender_display, subject, attachments_discarded, body_available')
      .gt('expires_at', new Date().toISOString())
      .order('received_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(25);

    if (cursor) {
      // cursor is "receivedAt|id"
      const [cursorAt, cursorId] = cursor.split('|');
      query = (query as any).or(`received_at.gt.${cursorAt},and(received_at.eq.${cursorAt},id.gt.${cursorId})`);
    }

    const { data, error } = await (query as any);
    if (error) throw error;
    if (!Array.isArray(data)) return { items: [] };

    const items: HeldEmailSummary[] = data.map((r: any) => ({
      id: r.id,
      receivedAt: r.received_at,
      expiresAt: r.expires_at,
      senderDisplay: r.sender_display,
      subject: r.subject,
      attachmentsDiscarded: r.attachments_discarded,
      bodyAvailable: r.body_available,
    }));

    const nextCursor =
      items.length === 25 ? `${items[items.length - 1].receivedAt}|${items[items.length - 1].id}` : undefined;

    return { items, nextCursor };
  }

  async download(id: string): Promise<HeldEmail> {
    const { data, error } = await this.client
      .from('improv_email_inbox')
      .select('*')
      .eq('id', id)
      .single();

    if (error || !data) throw new Error('Email not found or access denied.');
    // An expired row is unreadable even before the purge deletes it.
    if (new Date(data.expires_at).getTime() <= Date.now()) {
      throw new Error('Email not found or access denied.');
    }

    return {
      id: data.id,
      receivedAt: data.received_at,
      expiresAt: data.expires_at,
      senderDisplay: data.sender_display,
      subject: data.subject,
      attachmentsDiscarded: data.attachments_discarded,
      bodyAvailable: data.body_available,
      bodyText: data.body_text,
      dateHeader: data.date_header,
    };
  }

  async acknowledge(id: string): Promise<void> {
    const { error } = await this.client.rpc('improv_email_ack', { p_id: id });
    if (error) throw error;
  }

  async dismiss(id: string): Promise<void> {
    const { error } = await this.client.rpc('improv_email_dismiss', { p_id: id });
    if (error) throw error;
  }
}

// ---------------------------------------------------------------------------
// Service implementation
// ---------------------------------------------------------------------------

export class DefaultEmailInboxService implements EmailInboxService {
  private readonly port: EmailInboxPort;
  private readonly userId: string;

  constructor(port: EmailInboxPort, userId: string) {
    this.port = port;
    this.userId = userId;
  }

  async refresh(): Promise<HeldEmailSummary[]> {
    await this.flushAcknowledgements();
    const all: HeldEmailSummary[] = [];
    let cursor: string | undefined;
    // Fetch up to a few pages (guard against runaway).
    for (let i = 0; i < 10; i++) {
      const page = await this.port.list(cursor);
      all.push(...page.items);
      if (!page.nextCursor) break;
      cursor = page.nextCursor;
    }
    return all;
  }

  async pickup(id: string): Promise<LocalEmailDraft> {
    const email = await this.port.download(id);
    const draft: LocalEmailDraft = {
      draftId: 'draft-' + crypto.randomUUID(),
      inboxId: email.id,
      userId: this.userId,
      receivedAt: email.receivedAt,
      senderDisplay: email.senderDisplay,
      subject: email.subject,
      bodyText: email.bodyText,
      attachmentsDiscarded: email.attachmentsDiscarded,
      bodyAvailable: email.bodyAvailable,
      state: 'saved',
      ackPending: true,
    };

    // Save durably on device first.
    saveLocalDraft(this.userId, draft);

    // Then acknowledge (delete server row).
    try {
      await this.port.acknowledge(id);
      draft.ackPending = false;
      saveLocalDraft(this.userId, draft);
    } catch {
      // Stays pending; flushAcknowledgements will retry.
    }

    return draft;
  }

  async dismissRemote(id: string): Promise<void> {
    await this.port.dismiss(id);
  }

  async dismissDraft(draftId: string): Promise<void> {
    const draft = getLocalDraft(this.userId, draftId);
    if (draft) {
      draft.state = 'dismissed';
      saveLocalDraft(this.userId, draft);
    }
  }

  async markImported(draftId: string): Promise<void> {
    const draft = getLocalDraft(this.userId, draftId);
    if (draft) {
      draft.state = 'imported';
      saveLocalDraft(this.userId, draft);
    }
  }

  async flushAcknowledgements(): Promise<void> {
    const drafts = listLocalDrafts(this.userId);
    for (const draft of drafts) {
      if (draft.ackPending) {
        try {
          await this.port.acknowledge(draft.inboxId);
          draft.ackPending = false;
          saveLocalDraft(this.userId, draft);
        } catch {
          // Will retry next time.
        }
      }
    }
  }

  async drafts(): Promise<LocalEmailDraft[]> {
    return listLocalDrafts(this.userId);
  }
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

let _lazyService: EmailInboxService | null = null;
let _lazyUserId: string | null = null;

export function createEmailInboxPort(client: SupabaseClient): EmailInboxPort {
  return new SupabaseEmailInboxPort(client);
}

export function createEmailInboxService(port: EmailInboxPort, userId: string): EmailInboxService {
  return new DefaultEmailInboxService(port, userId);
}

/**
 * Lazily created default service for the signed-in user, so the import
 * hub and settings can call it without app.ts wiring. Returns null when
 * there is no Supabase client or no signed-in user.
 */
export async function getDefaultEmailInboxService(): Promise<EmailInboxService | null> {
  const client = createSupabaseClient();
  if (!client) return null;
  const { data } = await client.auth.getUser();
  const userId = data?.user?.id;
  if (!userId) return null;
  if (_lazyService && _lazyUserId === userId) return _lazyService;
  _lazyUserId = userId;
  _lazyService = new DefaultEmailInboxService(new SupabaseEmailInboxPort(client), userId);
  return _lazyService;
}

/** Reset the cached service (for sign-out). */
export function resetEmailInboxService(): void {
  _lazyService = null;
  _lazyUserId = null;
}
