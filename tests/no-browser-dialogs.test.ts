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

describe('G-B4: no browser dialogs remain in src/', () => {
  const files = allTsFiles(join(__dirname, '..', 'src'));

  it('no window.confirm call in any source file', { timeout: 30000 }, () => {
    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      const lines = content.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        // Skip comments
        if (line.trimStart().startsWith('//')) continue;
        expect(
          line.includes('window.confirm'),
          `window.confirm found in ${file}:${i + 1}: ${line.trim()}`,
        ).toBe(false);
      }
    }
  });

  it('no window.alert call in any source file', { timeout: 30000 }, () => {
    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      const lines = content.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line.trimStart().startsWith('//')) continue;
        expect(
          line.includes('window.alert'),
          `window.alert found in ${file}:${i + 1}: ${line.trim()}`,
        ).toBe(false);
      }
    }
  });
});
