// In app feedback (product layer, item 3): a Settings form writing
// to public.feedback on the shared Supabase project. The table's
// Row Level Security is the privacy contract (see
// supabase/migrations/2026-12-02-feedback.sql): a signed in user
// can insert rows carrying their own user id and can read nothing
// back at all, so feedback is write only from the app and nobody
// can read another traveler's words through the API.
//
// Diagnostics are opt in per submission: the form attaches the on
// device error log's export only when the traveler ticks the box,
// and the payload builder receives the text only in that case.

import type { SupabaseClient } from '@supabase/supabase-js';
import { APP_VERSION } from './error-log';

export const FEEDBACK_TOPICS = ['Bug', 'Idea', 'Question', 'Praise', 'Other'] as const;
export type FeedbackTopic = (typeof FEEDBACK_TOPICS)[number];

export const FEEDBACK_MESSAGE_MAX = 4000;
export const FEEDBACK_DIAGNOSTICS_MAX = 20000;

export interface FeedbackDraft {
  topic: string;
  message: string;
  /** The error log export, present only when the traveler opted in. */
  diagnostics?: string | null;
}

export interface FeedbackRow {
  user_id: string;
  topic: FeedbackTopic;
  message: string;
  diagnostics: string | null;
  app_version: string;
  /** Which app on the shared project wrote the row; delete_my_app_data scopes on it. */
  app_id: 'improv';
}

export function isFeedbackTopic(value: string): value is FeedbackTopic {
  return (FEEDBACK_TOPICS as readonly string[]).includes(value);
}

/**
 * Validate a draft and shape the row to insert. Throws an Error
 * with a traveler readable message on anything invalid; the form
 * shows it verbatim.
 */
export function buildFeedbackRow(draft: FeedbackDraft, userId: string): FeedbackRow {
  if (!userId) throw new Error('Sign in to send feedback.');
  if (!isFeedbackTopic(draft.topic)) throw new Error('Pick what this is about.');
  const message = draft.message.trim();
  if (!message) throw new Error('Write a few words first.');
  if (message.length > FEEDBACK_MESSAGE_MAX) {
    throw new Error('That is longer than feedback can carry. Shorten it a little.');
  }
  let diagnostics: string | null = null;
  if (typeof draft.diagnostics === 'string' && draft.diagnostics.length > 0) {
    // Keep the newest entries (the log is oldest first) and say it was cut.
    const marker = '[older diagnostics omitted]\n';
    diagnostics =
      draft.diagnostics.length > FEEDBACK_DIAGNOSTICS_MAX
        ? marker + draft.diagnostics.slice(draft.diagnostics.length - (FEEDBACK_DIAGNOSTICS_MAX - marker.length))
        : draft.diagnostics;
  }
  return {
    user_id: userId,
    topic: draft.topic,
    message,
    diagnostics,
    app_version: APP_VERSION,
    app_id: 'improv',
  };
}

/** The smallest client shape submit needs, so tests can stand in.
 *  The app's client defaults to the daybench schema; feedback
 *  lives in public, so submit goes through schema('public'). */
export interface FeedbackInsertClient {
  schema(name: string): {
    from(table: string): {
      insert(row: FeedbackRow): PromiseLike<{ error: { message: string } | null }>;
    };
  };
}

export class FeedbackService {
  private client: FeedbackInsertClient | null;

  constructor(client: SupabaseClient | null) {
    this.client = client as unknown as FeedbackInsertClient | null;
  }

  get available(): boolean {
    return this.client !== null;
  }

  async submit(draft: FeedbackDraft, userId: string | null): Promise<void> {
    if (!this.client) {
      throw new Error('Feedback needs an account connection, which this build does not have.');
    }
    const row = buildFeedbackRow(draft, userId ?? '');
    const table = this.client.schema('public').from('feedback');
    let { error } = await table.insert(row);
    // Until the app_id column migration (collision pack C3) is applied the
    // table has no such column; send the row without it rather than lose the
    // traveler's message. Rows written that way carry no app_id.
    if (error && /app_id/i.test(error.message)) {
      const { app_id: _omit, ...legacy } = row;
      void _omit;
      ({ error } = await table.insert(legacy as FeedbackRow));
    }
    if (error) throw new Error('Feedback could not be sent. ' + error.message);
  }
}

export function createFeedbackService(client: SupabaseClient | null): FeedbackService {
  return new FeedbackService(client);
}
