// The decision the delete-account function makes, kept free of Deno and network so it is tested in
// vitest (tests/delete-account.test.ts). Account deletion is siloed per app: this app's data and
// membership always go; the shared sign in (the auth user) goes only when no other app still has a
// membership for it, and Sign in with Apple's link to this app is revoked first.

export type DeletionPlan =
  /** This app's data is still on the server: the client must run delete_my_app_data first. */
  | { step: 'refuse'; reason: 'app-data-remains' }
  /** The cross-app registry could not be read: change nothing, report it, never guess. */
  | { step: 'refuse'; reason: 'registry-unavailable' }
  /** Another app still uses this sign in: leave it. This app's membership is already closed. */
  | { step: 'keep'; reason: 'other-apps' }
  /** Apple linked this sign in but there is nothing to revoke it with: keep the account, say why. */
  | { step: 'keep'; reason: 'apple-revoke-unavailable' }
  | { step: 'delete'; revokeApple: boolean };

export interface DeletionFacts {
  /** Rows left in this app's own tables for the user. */
  appRowsRemaining: number;
  /** Memberships the user still has in other apps after this app's was closed; null when unknown. */
  otherMemberships: number | null;
  /** The auth user has an Apple identity. */
  hasApple: boolean;
  /** The client supplied a fresh Sign in with Apple authorization code. */
  appleCodeGiven: boolean;
  /** The Apple signing key and ids are configured on the server. */
  appleConfigured: boolean;
}

export function planDeletion(f: DeletionFacts): DeletionPlan {
  if (f.appRowsRemaining > 0) return { step: 'refuse', reason: 'app-data-remains' };
  if (f.otherMemberships === null || !Number.isInteger(f.otherMemberships) || f.otherMemberships < 0) {
    return { step: 'refuse', reason: 'registry-unavailable' };
  }
  if (f.otherMemberships > 0) return { step: 'keep', reason: 'other-apps' };
  if (f.hasApple && !(f.appleCodeGiven && f.appleConfigured)) return { step: 'keep', reason: 'apple-revoke-unavailable' };
  return { step: 'delete', revokeApple: f.hasApple };
}

export type DeletionOutcome = 'deleted' | 'kept-shared' | 'kept-needs-apple';

export function outcomeOf(plan: DeletionPlan): DeletionOutcome | null {
  if (plan.step === 'refuse') return null;
  if (plan.step === 'keep') return plan.reason === 'other-apps' ? 'kept-shared' : 'kept-needs-apple';
  return 'deleted';
}
