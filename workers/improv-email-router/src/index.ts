// Email Worker: improv-email-router
// Cloudflare Email Routing catch-all -> this Worker -> Edge Function.
// Uses postal-mime (pinned) for MIME parsing. Never holds the Supabase
// service role key or any database credential.

import PostalMime from 'postal-mime';

interface Env {
  IMPROV_EMAIL_RECEIVER_SECRET: string;
  IMPROV_EMAIL_FUNCTION_URL: string;
}

interface EmailMessage {
  readonly from: string;
  readonly to: string;
  readonly headers: Headers;
  readonly raw: ReadableStream<Uint8Array>;
  readonly rawSize: number;
  setReject(reason: string): void;
  forward(to: string): Promise<void>;
}

const RECIPIENT_RE = /^trip-([0-9a-f]{32})@in\..+$/i;
const MAX_RAW_BYTES = 1_048_576;
const MAX_BODY_BYTES = 262_144;
const MAX_MIME_DEPTH = 8;
const MAX_MIME_PARTS = 100;
const DEADLINE_MS = 25_000;

function stripNewlines(s: string): string {
  return s.replace(/[\r\n]+/g, ' ').trim();
}

function truncateUtf8(s: string, maxBytes: number): string | null {
  const enc = new TextEncoder();
  const bytes = enc.encode(s);
  if (bytes.length <= maxBytes) return s;
  // Over the bound is a rejection, never a truncation.
  return null;
}

function htmlToText(html: string): string {
  return html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n')
    .replace(/<\/t[dh]>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function sha256hex(data: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

interface MimeNode {
  contentType: { type: string };
  content?: string;
  childNodes?: MimeNode[];
  headers?: Record<string, string>;
}

function countParts(parsed: { attachments?: unknown[]; text?: string; html?: string }): number {
  let count = 0;
  if (parsed.text) count++;
  if (parsed.html) count++;
  if (parsed.attachments) count += parsed.attachments.length;
  return count;
}

// postal-mime flattens its output, so it cannot report MIME nesting
// depth, and its part view merges some parts. The depth and part
// limits are therefore also measured with this scan of the raw
// message: it walks boundary delimiters and the Content-Type header
// of each part, tracking how deep multipart boundaries nest and how
// many parts the delimiters open. A non-multipart message is one
// part at depth zero.
function scanMimeStructure(raw: Uint8Array): { depth: number; parts: number } {
  const text = new TextDecoder('utf-8', { fatal: false }).decode(raw);
  const lines = text.split(/\r\n|\r|\n/);
  const boundaries = new Set<string>();
  let stack: string[] = [];
  let depth = 0;
  let parts = 0;
  let inHeaders = true;
  let headerBuf: string[] = [];

  const flushHeaders = (): void => {
    const block = headerBuf.join('\n');
    headerBuf = [];
    const m = /content-type:[ \t]*multipart\/[^;\n]*(?:;[^]*?)?boundary[ \t]*=[ \t]*(?:"([^"]+)"|([^;\s]+))/i.exec(block);
    if (m) {
      const b = (m[1] ?? m[2] ?? '').trim();
      if (b) {
        boundaries.add(b);
        stack.push(b);
        if (stack.length > depth) depth = stack.length;
      }
    }
  };

  for (const line of lines) {
    if (inHeaders) {
      if (line === '') {
        flushHeaders();
        inHeaders = false;
      } else {
        headerBuf.push(line);
      }
      continue;
    }
    const dm = /^--(.+?)(--)?[ \t]*$/.exec(line);
    if (dm && boundaries.has(dm[1])) {
      if (dm[2]) {
        const idx = stack.lastIndexOf(dm[1]);
        if (idx >= 0) stack = stack.slice(0, idx);
      } else {
        parts++;
        inHeaders = true;
        headerBuf = [];
      }
    }
  }
  if (inHeaders && headerBuf.length > 0) flushHeaders();
  return { depth, parts: Math.max(1, parts) };
}

async function callFunction(
  url: string,
  secret: string,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Improv-Email-Secret': secret,
    },
    body: JSON.stringify(body),
  });
  return (await res.json()) as Record<string, unknown>;
}

async function callWithRetry(
  url: string,
  secret: string,
  body: Record<string, unknown>,
  deadlineMs: number,
): Promise<Record<string, unknown>> {
  const start = Date.now();
  try {
    return await callFunction(url, secret, body);
  } catch (e) {
    const elapsed = Date.now() - start;
    if (elapsed >= deadlineMs) throw e;
    // Retry once on transient HTTPS failure.
    return await callFunction(url, secret, body);
  }
}

export default {
  async email(message: EmailMessage, env: Env): Promise<void> {
    const recipient = message.to.toLowerCase();
    const match = RECIPIENT_RE.exec(recipient);
    if (!match) {
      message.setReject('Recipient unavailable');
      return;
    }

    // Check declared raw size.
    if (message.rawSize > MAX_RAW_BYTES) {
      message.setReject('Recipient unavailable');
      return;
    }

    // Stream the raw bytes and enforce the byte limit.
    const reader = message.raw.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_RAW_BYTES) {
        message.setReject('Recipient unavailable');
        return;
      }
      chunks.push(value);
    }

    const rawBytes = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      rawBytes.set(chunk, offset);
      offset += chunk.byteLength;
    }

    // Parse MIME with postal-mime.
    const parser = new PostalMime();
    let parsed: Awaited<ReturnType<typeof parser.parse>>;
    try {
      parsed = await parser.parse(rawBytes);
    } catch {
      message.setReject('Recipient unavailable');
      return;
    }

    // Enforce the MIME depth and part count limits. postal-mime
    // flattens, so both are measured on the raw message as well and
    // the larger count wins.
    const structure = scanMimeStructure(rawBytes);
    if (structure.depth > MAX_MIME_DEPTH) {
      message.setReject('Recipient unavailable');
      return;
    }
    const partCount = Math.max(countParts(parsed), structure.parts);
    if (partCount > MAX_MIME_PARTS) {
      message.setReject('Recipient unavailable');
      return;
    }

    // Build the bounded text fields.
    const senderDisplay = stripNewlines(parsed.from?.name || parsed.from?.address || message.from || '').slice(0, 320);
    const subject = (parsed.subject || '').slice(0, 500);
    const dateHeader = stripNewlines(parsed.date || message.headers.get('date') || '').slice(0, 100);

    // Attachments: record if any were discarded.
    const attachmentsDiscarded = (parsed.attachments?.length ?? 0) > 0;

    // Body: prefer plain text, fall back to HTML converted to text.
    let bodyText = '';
    let bodyAvailable = true;

    if (parsed.text && parsed.text.trim()) {
      bodyText = parsed.text;
    } else if (parsed.html && parsed.html.trim()) {
      bodyText = htmlToText(parsed.html);
    } else {
      bodyAvailable = false;
    }

    // Enforce body byte limit (rejection, not truncation).
    if (bodyAvailable && bodyText) {
      const checked = truncateUtf8(bodyText, MAX_BODY_BYTES);
      if (checked === null) {
        message.setReject('Recipient unavailable');
        return;
      }
      bodyText = checked;
    }

    // Delivery key: SHA-256 of raw bytes + normalized recipient.
    const keyInput = new Uint8Array(rawBytes.length + new TextEncoder().encode(recipient).length);
    keyInput.set(rawBytes, 0);
    keyInput.set(new TextEncoder().encode(recipient), rawBytes.length);
    const deliveryKey = await sha256hex(keyInput);

    const functionUrl = env.IMPROV_EMAIL_FUNCTION_URL;
    const secret = env.IMPROV_EMAIL_RECEIVER_SECRET;

    // Preflight.
    let preflightResult: Record<string, unknown>;
    try {
      preflightResult = await callWithRetry(
        functionUrl,
        secret,
        { action: 'preflight', recipient },
        DEADLINE_MS,
      );
    } catch {
      message.setReject('Recipient unavailable');
      return;
    }

    if (!preflightResult.ok || preflightResult.exists !== true) {
      message.setReject('Recipient unavailable');
      return;
    }

    // Receive.
    let receiveResult: Record<string, unknown>;
    try {
      receiveResult = await callWithRetry(
        functionUrl,
        secret,
        {
          action: 'receive',
          recipient,
          deliveryKey,
          rawBytes: totalBytes,
          senderDisplay,
          subject,
          dateHeader,
          bodyText,
          attachmentsDiscarded,
          bodyAvailable,
        },
        DEADLINE_MS,
      );
    } catch {
      message.setReject('Recipient unavailable');
      return;
    }

    if (!receiveResult.ok) {
      message.setReject('Recipient unavailable');
      return;
    }

    const result = receiveResult.result;
    if (result === 'accepted' || result === 'duplicate') {
      // Handler completes: message accepted.
      return;
    }

    // 'rejected' or unknown: reject.
    message.setReject('Recipient unavailable');
  },
};
