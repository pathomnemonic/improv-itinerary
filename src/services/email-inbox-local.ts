// Local draft persistence for email inbox.
// Drafts are namespaced by the signed-in user's id so one account's
// drafts are never visible to another. Survives an app restart.
// Cleared when the app's own device data is erased.
//
// Storage mechanism: localStorage, the same device-local storage the
// codebase already uses for device-only state (trip brief, theme,
// calm mode, hand, pacing, glance settings, hidden cards). Each user
// gets a key: 'improv-email-drafts-<userId>'.
//
// Drafts are device only: never synced, never exported, never written
// into the trip store.

export interface LocalEmailDraft {
  draftId: string;
  inboxId: string;
  userId: string;
  receivedAt: string;
  senderDisplay: string;
  subject: string;
  bodyText: string;
  attachmentsDiscarded: boolean;
  bodyAvailable: boolean;
  state: 'saved' | 'review_ready' | 'needs_help' | 'imported' | 'dismissed';
  ackPending: boolean;
}

function storageKey(userId: string): string {
  return 'improv-email-drafts-' + userId;
}

function getStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function readAll(userId: string): LocalEmailDraft[] {
  const store = getStorage();
  if (!store) return [];
  try {
    const raw = store.getItem(storageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAll(userId: string, drafts: LocalEmailDraft[]): void {
  const store = getStorage();
  if (!store) throw new Error('Local storage is unavailable.');
  // A failed save must surface: pickup saves the draft durably
  // BEFORE acknowledging the server copy, so a silent failure here
  // would lose the only copy of the email.
  store.setItem(storageKey(userId), JSON.stringify(drafts));
}

export function saveLocalDraft(userId: string, draft: LocalEmailDraft): void {
  const all = readAll(userId);
  const idx = all.findIndex((d) => d.draftId === draft.draftId);
  if (idx >= 0) {
    all[idx] = draft;
  } else {
    all.push(draft);
  }
  writeAll(userId, all);
}

export function listLocalDrafts(userId: string): LocalEmailDraft[] {
  return readAll(userId);
}

export function getLocalDraft(userId: string, draftId: string): LocalEmailDraft | null {
  const all = readAll(userId);
  return all.find((d) => d.draftId === draftId) ?? null;
}

export function updateLocalDraft(userId: string, draftId: string, update: Partial<LocalEmailDraft>): void {
  const all = readAll(userId);
  const idx = all.findIndex((d) => d.draftId === draftId);
  if (idx >= 0) {
    all[idx] = { ...all[idx], ...update };
    writeAll(userId, all);
  }
}

export function removeLocalDraft(userId: string, draftId: string): void {
  const all = readAll(userId).filter((d) => d.draftId !== draftId);
  writeAll(userId, all);
}
