// Hashed denylist check. Reads text on stdin, or hashes a token (--hash x).
// Splits the text into lowercase tokens (whole email-like strings, their
// local parts, and runs of letters and digits), hashes each with SHA-256 and
// fails when any hash is in scripts/denylist.sha256. The list is committed
// on purpose: it holds only hashes, so it works on CI runners and in every
// agent's checkout, unlike a private file outside the repo that is absent
// exactly where the scan runs. A missing or empty list is a failure, never
// a skip.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const sha = (t) => createHash('sha256').update(t).digest('hex');

if (process.argv[2] === '--hash') {
  console.log(sha(String(process.argv[3] ?? '').toLowerCase()));
  process.exit(0);
}

const listPath = process.env.DENYLIST_FILE || join(dirname(fileURLToPath(import.meta.url)), 'denylist.sha256');
let denied;
try {
  denied = new Set(
    readFileSync(listPath, 'utf8')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => /^[0-9a-f]{64}$/.test(l)),
  );
} catch {
  denied = new Set();
}
if (denied.size === 0) {
  console.error('DENYLIST MISSING OR EMPTY: scripts/denylist.sha256 must exist; refusing to skip');
  process.exit(2);
}

const text = readFileSync(0, 'utf8').toLowerCase();
const tokens = new Set();
for (const m of text.matchAll(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g)) {
  tokens.add(m[0]);
  tokens.add(m[0].split('@')[0]);
}
for (const m of text.matchAll(/[a-z0-9]+/g)) tokens.add(m[0]);

let hit = false;
for (const t of tokens) {
  if (denied.has(sha(t))) {
    hit = true;
    console.error('DENYLIST HIT: a denied token appears in the scanned text (hash ' + sha(t).slice(0, 12) + ')');
  }
}
process.exit(hit ? 1 : 0);
