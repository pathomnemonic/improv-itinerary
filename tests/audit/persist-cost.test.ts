import { join } from 'node:path';
import { it } from 'vitest';
import { SqliteStore } from '../../src/services/store';
import { Repo } from '../../src/services/repo';
import { parseItineraryJson } from '../../src/parse/itinerary-json';
import { applyImportPlan } from '../../src/parse/apply-plan';
import { buildAsiaTrip } from './asia-shape';

it('cost of one full database export with the Asia trip loaded', async () => {
  const s = new SqliteStore({ persist: false, locateWasm: (f: string) => join(process.cwd(), 'node_modules', 'sql.js', 'dist', f) });
  await s.init();
  const repo = new Repo(s);
  const p = parseItineraryJson(buildAsiaTrip().json);
  if (!p.ok) throw new Error('x');
  const t0 = performance.now();
  await applyImportPlan(repo, p.plan, 'owner');
  const t1 = performance.now();
  const db = (s as unknown as { db: { export(): Uint8Array } }).db;
  const e0 = performance.now();
  let bytes = 0;
  for (let i = 0; i < 20; i++) bytes = db.export().length;
  const e1 = performance.now();
  console.log(`import ${(t1 - t0).toFixed(0)}ms; db ${(bytes / 1024).toFixed(0)}KB; export avg ${((e1 - e0) / 20).toFixed(1)}ms`);
});
