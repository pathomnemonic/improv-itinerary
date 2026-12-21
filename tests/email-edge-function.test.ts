import { describe, expect, it } from 'vitest';

// These tests verify the Edge Function's auth logic by examining the
// source code structure. A full integration test requires a live
// Supabase deployment (noted in the hand-back).

import { readFileSync } from 'node:fs';

const fn = readFileSync('supabase/functions/improv-inbound-email/index.ts', 'utf8');

describe('edge function auth and structure', () => {
  it('requires X-Improv-Email-Secret header', () => {
    expect(fn).toContain("X-Improv-Email-Secret");
    expect(fn).toContain("Missing secret");
  });

  it('receiver secret gates preflight and receive', () => {
    expect(fn).toContain("IMPROV_EMAIL_RECEIVER_SECRET");
    // The receiver check is applied for preflight and receive.
    expect(fn).toContain("action === 'preflight' || action === 'receive'");
  });

  it('maintenance secret gates purge', () => {
    expect(fn).toContain("IMPROV_EMAIL_MAINTENANCE_SECRET");
    expect(fn).toContain("action === 'purge'");
  });

  it('receiver secret cannot purge (separate branches)', () => {
    // The if-else structure ensures the receiver secret check only
    // applies to preflight/receive, and purge has its own branch.
    const receiverBlock = fn.indexOf("action === 'preflight' || action === 'receive'");
    const purgeBlock = fn.indexOf("action === 'purge'");
    expect(receiverBlock).toBeGreaterThan(-1);
    expect(purgeBlock).toBeGreaterThan(receiverBlock);
    // They are in separate if/else-if blocks.
    const between = fn.slice(receiverBlock, purgeBlock);
    expect(between).toContain('} else if');
  });

  it('never logs secrets, auth headers, or email bodies', () => {
    // The function should not console.log the secret or body.
    expect(fn).not.toContain('console.log(secret');
    expect(fn).not.toContain('console.log(body.bodyText');
    // Only console.error/warn for rpc errors.
    const logs = fn.match(/console\.(log|info)\(/g) ?? [];
    expect(logs.length).toBe(0);
  });

  it('never calls parse-document or any AI', () => {
    expect(fn).not.toContain('parse-document');
    expect(fn).not.toContain('anthropic');
    expect(fn).not.toContain('ANTHROPIC');
  });

  it('validates recipient shape locally', () => {
    expect(fn).toContain('trip-([0-9a-f]{32})@in\\.');
  });
});

// SCRIPTED CHECK: live backend required for full integration testing.
// Steps for the live check:
// 1. Deploy the function with verify_jwt OFF.
// 2. Set IMPROV_EMAIL_RECEIVER_SECRET and IMPROV_EMAIL_MAINTENANCE_SECRET.
// 3. POST { action: 'preflight', recipient: 'trip-<known-token>@in.<domain>' }
//    with the receiver secret -> expect { ok: true, exists: true }.
// 4. POST { action: 'purge' } with the receiver secret -> expect 403.
// 5. POST { action: 'receive', ... } with the maintenance secret -> expect 403.
// 6. POST { action: 'purge' } with the maintenance secret -> expect 200.
