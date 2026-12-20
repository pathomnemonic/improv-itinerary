// Nothing the traveler can see may advertise a feature as unbuilt. A missing capability is either
// hidden or worded as an ordinary state of this device; it is never "coming", "not built" or
// "not available in this build". Unbuilt work lives in docs, not on screen.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const BANNED = /in this build|coming soon|not (yet )?built|not connected in|Not set up|under construction|work in progress/;

describe('no unbuilt-feature copy on screen', () => {
  it('src/ui contains none of the banned phrases in user-facing strings', () => {
    const dir = 'src/ui';
    const hits: string[] = [];
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.ts'))) {
      readFileSync(join(dir, f), 'utf8').split('\n').forEach((line, i) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
        if (BANNED.test(line)) hits.push(f + ':' + (i + 1) + ' ' + line.trim().slice(0, 100));
      });
    }
    expect(hits).toEqual([]);
  });
});
