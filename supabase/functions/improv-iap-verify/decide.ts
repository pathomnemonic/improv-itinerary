// improv-iap-verify: the decision, kept free of Deno and network calls so
// it is testable. index.ts fetches the transaction from Apple and hands the
// decoded payload here; this says whether to grant, and what.
//
// Rules, each one pinned by tests/iap-verify-decision.test.ts:
//  - the transaction must be for this app and the product asked about;
//  - it must be bound to the account asking: Apple's appAccountToken has to
//    be this user's id (the client sets it at order time). A token that is
//    missing is refused unless the deployment turned the requirement off;
//  - a Sandbox transaction is granted only while sandbox is allowed, and is
//    labelled so it can be told from a real purchase;
//  - an expired or revoked transaction grants nothing.

export interface DecideInput {
  txPayload: Record<string, unknown>;
  userId: string;
  productId: string;
  bundleId: string;
  nowMs: number;
  /** Default true: App Review and TestFlight buy in the sandbox. */
  allowSandbox: boolean;
  /** Default true: a purchase made in the app always carries the account id. */
  requireAccountToken: boolean;
}

export type Decision =
  | { kind: 'reject'; status: number; error: string }
  | { kind: 'not_valid'; revoked: boolean }
  | {
      kind: 'grant';
      plan: 'annual' | 'monthly';
      source: 'apple' | 'apple-sandbox';
      untilIso: string;
      originalTransactionId: string;
      environment: 'Production' | 'Sandbox';
    };

export function decideGrant(input: DecideInput): Decision {
  const tx = input.txPayload;
  if (tx.bundleId !== input.bundleId) return { kind: 'reject', status: 400, error: 'Wrong app.' };
  if (tx.productId && tx.productId !== input.productId) {
    return { kind: 'reject', status: 400, error: 'That purchase is for a different product.' };
  }

  const environment = tx.environment === 'Sandbox' ? 'Sandbox' : 'Production';
  if (environment === 'Sandbox' && !input.allowSandbox) {
    return { kind: 'reject', status: 400, error: 'Test purchases are not accepted here.' };
  }

  const token = typeof tx.appAccountToken === 'string' ? tx.appAccountToken.toLowerCase() : '';
  const me = String(input.userId).toLowerCase();
  if (token) {
    if (token !== me) return { kind: 'reject', status: 403, error: 'That purchase belongs to a different account.' };
  } else if (input.requireAccountToken) {
    return { kind: 'reject', status: 403, error: 'That purchase is not linked to an account.' };
  }

  const expiresMs = typeof tx.expiresDate === 'number' ? tx.expiresDate : 0;
  const revoked = typeof tx.revocationDate === 'number' && tx.revocationDate > 0;
  if (!(expiresMs > input.nowMs) || revoked) return { kind: 'not_valid', revoked };

  const original = String(tx.originalTransactionId ?? tx.transactionId ?? '');
  if (original.length < 4) return { kind: 'reject', status: 400, error: 'That purchase could not be read.' };

  return {
    kind: 'grant',
    plan: input.productId.includes('annual') ? 'annual' : 'monthly',
    source: environment === 'Sandbox' ? 'apple-sandbox' : 'apple',
    untilIso: new Date(expiresMs).toISOString(),
    originalTransactionId: original,
    environment,
  };
}
