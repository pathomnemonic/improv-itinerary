import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';

function allTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      results.push(...allTsFiles(full));
    } else if (full.endsWith('.ts') || full.endsWith('.tsx')) {
      results.push(full);
    }
  }
  return results;
}

describe('G-B5: showUndoBar is never called without a real undo handler', () => {
  const files = allTsFiles(join(__dirname, '..', 'src'));

  it('no showUndoBar call uses a no-op onUndo (async () => undefined)', () => {
    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      // Look for showUndoBar calls where onUndo is a no-op
      const noopPattern = /showUndoBar\s*\(\s*\{[^}]*onUndo\s*:\s*async\s*\(\s*\)\s*=>\s*undefined/g;
      const matches = content.match(noopPattern);
      expect(
        matches,
        `No-op showUndoBar found in ${file}`,
      ).toBeNull();
    }
  });
});
