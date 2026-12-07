// Reads a saved email (.eml, RFC 822) into plain text for the parser.
// Booking confirmations arrive as email; saving one as a file (or dragging it
// out of a mail app) and opening it here is the on device path, and the same
// reader serves a forwarded message once an inbox exists. Plain text part
// first, the HTML part with its tags removed when there is no plain part.
// Attachments are ignored: they carry no text this reader can trust.

function unfold(headers: string): Map<string, string> {
  const out = new Map<string, string>();
  const lines = headers.replace(/\r\n/g, '\n').split('\n');
  let key = '';
  for (const line of lines) {
    if (/^[ \t]/.test(line) && key) {
      out.set(key, (out.get(key) ?? '') + ' ' + line.trim());
    } else {
      const i = line.indexOf(':');
      if (i > 0) {
        key = line.slice(0, i).trim().toLowerCase();
        out.set(key, line.slice(i + 1).trim());
      }
    }
  }
  return out;
}

function bytesToString(bytes: number[], charset: string): string {
  const cs = /^(utf-?8|us-ascii)$/i.test(charset) ? 'utf-8' : charset.toLowerCase();
  try {
    return new TextDecoder(cs).decode(new Uint8Array(bytes));
  } catch {
    return new TextDecoder('utf-8').decode(new Uint8Array(bytes));
  }
}

function decodeQuotedPrintable(s: string, charset: string): string {
  const joined = s.replace(/=\r?\n/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < joined.length; i++) {
    const c = joined[i];
    if (c === '=' && /^[0-9A-Fa-f]{2}$/.test(joined.slice(i + 1, i + 3))) {
      bytes.push(parseInt(joined.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(...new TextEncoder().encode(c));
    }
  }
  return bytesToString(bytes, charset);
}

function decodeBase64(s: string, charset: string): string {
  try {
    const bin = atob(s.replace(/\s+/g, ''));
    return bytesToString(Array.from(bin, (ch) => ch.charCodeAt(0)), charset);
  } catch {
    return '';
  }
}

/** Decodes an encoded-word header value (=?utf-8?B?...?= and ?Q?). */
export function decodeHeader(value: string): string {
  return value.replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, (_m, charset: string, enc: string, data: string) =>
    enc.toLowerCase() === 'b' ? decodeBase64(data, charset) : decodeQuotedPrintable(data.replace(/_/g, ' '), charset),
  );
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

function param(header: string, name: string): string {
  const m = new RegExp(name + '\\s*=\\s*(?:"([^"]*)"|([^;\\s]+))', 'i').exec(header);
  return m ? (m[1] ?? m[2] ?? '') : '';
}

interface Part {
  type: string;
  text: string;
}

function readPart(raw: string, depth = 0): Part[] {
  const norm = raw.replace(/\r\n/g, '\n');
  const split = norm.indexOf('\n\n');
  const headerText = split >= 0 ? norm.slice(0, split) : norm;
  const body = split >= 0 ? norm.slice(split + 2) : '';
  const h = unfold(headerText);
  const ctype = h.get('content-type') ?? 'text/plain';
  const type = ctype.split(';')[0].trim().toLowerCase();
  if (type.startsWith('multipart/') && depth < 5) {
    const boundary = param(ctype, 'boundary');
    if (!boundary) return [];
    const parts = body.split('--' + boundary).slice(1).filter((p) => !p.startsWith('--'));
    return parts.flatMap((p) => readPart(p.replace(/^\n/, ''), depth + 1));
  }
  if (type !== 'text/plain' && type !== 'text/html') return [];
  if (/attachment/i.test(h.get('content-disposition') ?? '')) return [];
  const enc = (h.get('content-transfer-encoding') ?? '7bit').toLowerCase();
  const charset = param(ctype, 'charset') || 'utf-8';
  const text =
    enc === 'quoted-printable' ? decodeQuotedPrintable(body, charset) : enc === 'base64' ? decodeBase64(body, charset) : body;
  return [{ type, text }];
}

export function looksLikeEml(text: string): boolean {
  const head = text.slice(0, 2000);
  // Real mail has a blank line between its headers and its body. Pasted
  // text that merely starts with a "Subject:" line and runs on has no
  // such split; reading it as mail would drop everything after the first
  // line, so it is treated as plain text.
  if (!/\r?\n\r?\n/.test(text)) return false;
  return /^(from|to|subject|date|message-id|mime-version|received|return-path):/im.test(head) && /^subject:/im.test(head);
}

/** The email as plain text: From, Subject and Date lines, then the body. */
export function emlToText(eml: string): string {
  const norm = eml.replace(/\r\n/g, '\n');
  const split = norm.indexOf('\n\n');
  const h = unfold(split >= 0 ? norm.slice(0, split) : norm);
  const parts = readPart(norm);
  const plain = parts.find((p) => p.type === 'text/plain' && p.text.trim());
  const html = parts.find((p) => p.type === 'text/html');
  const body = plain ? plain.text.trim() : html ? htmlToText(html.text) : '';
  const lines: string[] = [];
  const from = h.get('from');
  const subject = h.get('subject');
  const date = h.get('date');
  if (from) lines.push('From: ' + decodeHeader(from));
  if (subject) lines.push('Subject: ' + decodeHeader(subject));
  if (date) lines.push('Date: ' + date);
  return lines.join('\n') + (lines.length ? '\n\n' : '') + body;
}
