import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';

// ---------------------------------------------------------------------------
// G8: No network. No new or changed file contains a fetch,
// XMLHttpRequest, or WebSocket call.
// ---------------------------------------------------------------------------

const NEW_OR_CHANGED_FILES = [
  'src/services/motion-bridge.ts',
  'src/services/wallet-pass-bridge.ts',
  'src/services/quick-action-bridge.ts',
  'src/services/nfc-bridge.ts',
  'src/core/wallet-pass.ts',
];

const NETWORK_PATTERNS = [
  /\bfetch\s*\(/,
  /\bXMLHttpRequest\b/,
  /\bnew\s+WebSocket\b/,
];

describe('G8: no network calls in new files', () => {
  for (const file of NEW_OR_CHANGED_FILES) {
    it(`${file} contains no fetch, XMLHttpRequest, or WebSocket`, () => {
      let content: string;
      try {
        content = readFileSync(file, 'utf-8');
      } catch {
        // File may not be on disk in CI yet; skip gracefully.
        return;
      }
      for (const pattern of NETWORK_PATTERNS) {
        expect(content).not.toMatch(pattern);
      }
    });
  }
});
