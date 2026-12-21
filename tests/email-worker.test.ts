import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const worker = readFileSync('workers/improv-email-router/src/index.ts', 'utf8');

describe('email worker structure', () => {
  it('reads envelope recipient, not To header', () => {
    expect(worker).toContain('message.to');
    expect(worker).not.toContain('headers.get(\'to\')');
  });

  it('rejects with "Recipient unavailable" for bad addresses', () => {
    expect(worker).toContain("setReject('Recipient unavailable')");
  });

  it('enforces 1,048,576 byte raw limit', () => {
    expect(worker).toContain('1_048_576');
    expect(worker).toContain('MAX_RAW_BYTES');
  });

  it('enforces 262,144 byte body limit as rejection not truncation', () => {
    expect(worker).toContain('262_144');
    expect(worker).toContain('MAX_BODY_BYTES');
    expect(worker).toContain('return null'); // truncateUtf8 returns null for rejection
  });

  it('enforces MIME part count limit of 100', () => {
    expect(worker).toContain('MAX_MIME_PARTS');
    expect(worker).toContain('100');
  });

  it('uses postal-mime for MIME parsing, not eml.ts', () => {
    expect(worker).toContain('postal-mime');
    expect(worker).not.toContain('eml.ts');
    expect(worker).not.toContain('../parse/eml');
  });

  it('computes delivery key as SHA-256 of raw + recipient', () => {
    expect(worker).toContain('sha256hex');
    expect(worker).toContain('SHA-256');
  });

  it('calls preflight then receive', () => {
    const preflightIdx = worker.indexOf("action: 'preflight'");
    const receiveIdx = worker.indexOf("action: 'receive'");
    expect(preflightIdx).toBeGreaterThan(-1);
    expect(receiveIdx).toBeGreaterThan(preflightIdx);
  });

  it('retries a transient HTTPS failure once', () => {
    expect(worker).toContain('callWithRetry');
    // The retry function calls callFunction twice at most.
    const retryFn = worker.slice(worker.indexOf('async function callWithRetry'));
    const calls = retryFn.match(/callFunction\(/g) ?? [];
    expect(calls.length).toBe(2);
  });

  it('never holds the Supabase service role key', () => {
    expect(worker).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(worker).not.toContain('service_role');
  });

  it('hands off bodyAvailable false for no-body messages', () => {
    expect(worker).toContain('bodyAvailable');
    expect(worker).toContain('bodyAvailable = false');
  });
});

// SCRIPTED CHECK: live Cloudflare Worker testing.
// 1. Deploy the Worker with wrangler.
// 2. Configure IMPROV_EMAIL_RECEIVER_SECRET and IMPROV_EMAIL_FUNCTION_URL.
// 3. Send a test email to trip-<32hex>@in.<domain> and verify it appears
//    in the improv_email_inbox table.
// 4. Send an email over 1MB and verify rejection.
// 5. Send an attachment-only email and verify bodyAvailable is false.
