import { SqliteStore } from '../../src/services/store';
import { Repo } from '../../src/services/repo';
import { importFixture } from '../../src/data/import-fixture';
import { buildSampleLisbonPorto, buildSampleKyotoOsaka } from '../../src/data/fixture-samples';
import { buildSampleThreeWeeks } from '../../src/data/fixture-long-trip';
import { createIndexedDbVault, EngineVaultService } from '../../src/services/vault';
import { EncryptedVaultEngine, KeyVault } from '../../src/services/vault-crypto';
import { createVaultEngine } from '../../src/services/vault-native';
// @ts-expect-error asset url import resolved by vite
import sqlWasmUrl from '../../node_modules/sql.js/dist/sql-wasm.wasm?url';

const TRIP_ID = 'trip-sample-lisbon-porto';
const FLIGHT_ITEM_ID = 'item-day-lisporto-2027-05-14-10';

async function seed(): Promise<void> {
  const store = new SqliteStore({
    locateWasm: () => sqlWasmUrl as string,
    persist: true,
  });
  await store.init();
  const repo = new Repo(store);
  await importFixture(repo, buildSampleLisbonPorto());
  await importFixture(repo, buildSampleKyotoOsaka());
  await importFixture(repo, buildSampleThreeWeeks());
  // Two stops with positions on the Lisbon sample's first day, so the map and
  // the step by step guide have something to route between (fictional trip).
  for (const [id, lat, lng] of [
    ['item-day-lisporto-2027-05-14-20', 38.7139, -9.1394],
    ['item-day-lisporto-2027-05-14-40', 38.7110, -9.1306],
  ] as const) {
    const it = (await repo.listItems('day-lisporto-2027-05-14')).find((x) => x.id === id);
    if (it) await repo.saveItem({ ...it, coords: { lat, lng } });
  }

  // Empty trip for the empty states pass: a trip record with two days
  // and nothing else, written through the app's own Repo.
  await repo.saveTrip({
    id: 'trip-empty-proof',
    title: 'Empty proof trip',
    startDate: '2027-06-10',
    endDate: '2027-06-11',
    destinations: [],
    createdBy: 'sample-seed',
    createdAtISO: '2027-04-01T00:00:00.000Z',
  });
  await repo.saveDay({ id: 'day-empty-2027-06-10', tripId: 'trip-empty-proof', date: '2027-06-10', title: 'Day one', note: '' });
  await repo.saveDay({ id: 'day-empty-2027-06-11', tripId: 'trip-empty-proof', date: '2027-06-11', title: 'Day two', note: '' });

  // A trip that stays at home (US locale): no phrases, entry forms or passport help expected.
  await repo.saveTrip({
    id: 'trip-domestic-proof',
    title: 'Arkansas road trip (sample)',
    startDate: '2027-06-10',
    endDate: '2027-06-11',
    destinations: ['Arkansas', 'Hot Springs'],
    createdBy: 'sample-seed',
    createdAtISO: '2027-04-01T00:00:00.000Z',
  });
  await repo.saveDay({ id: 'day-dom-2027-06-10', tripId: 'trip-domestic-proof', date: '2027-06-10', title: 'Hot Springs', note: '' });

  // End of day mood proofs: one trip, three days, each with a different outcome.
  await repo.saveTrip({ id: 'trip-mood-proof', title: 'Mood proof (sample)', startDate: '2027-06-10', endDate: '2027-06-12', destinations: ['Lisbon'], createdBy: 'sample-seed', createdAtISO: '2027-04-01T00:00:00.000Z' });
  const mk = (day: string, n: number, status: 'planned' | 'dropped') => ({
    id: 'item-mood-' + day + '-' + n, tripId: 'trip-mood-proof', dayId: 'day-mood-' + day, kind: 'anchor' as const, title: 'Plan ' + n, notes: '',
    startMin: 540 + n * 90, endMin: 600 + n * 90, durationMin: 60, leaveByBufferMin: null, conditions: null, booking: null, branchId: null, branchOptionId: null,
    status, sortOrder: n * 10, costAmount: null, costCurrency: null, createdBy: 'sample-seed', visibility: 'private' as const, createdAtISO: '2027-04-01T00:00:00.000Z',
  });
  for (const [day, statuses] of [['10', ['planned', 'planned', 'planned', 'planned']], ['11', ['planned', 'dropped', 'planned', 'planned']], ['12', ['dropped', 'dropped', 'planned', 'dropped']]] as const) {
    await repo.saveDay({ id: 'day-mood-' + day, tripId: 'trip-mood-proof', date: '2027-06-' + day, title: 'Lisbon', note: '' });
    for (let n = 0; n < statuses.length; n++) await repo.saveItem(mk(day, n, statuses[n] as 'planned' | 'dropped'));
  }

  // Plan linter proof (a Monday): an overlap, a stop that says it is closed, and a hop too far for its gap.
  await repo.saveTrip({ id: 'trip-lint-proof', title: 'Lint proof (sample)', startDate: '2027-09-13', endDate: '2027-09-13', destinations: ['Lisbon'], createdBy: 'sample-seed', createdAtISO: '2027-04-01T00:00:00.000Z' });
  await repo.saveDay({ id: 'day-lint-1', tripId: 'trip-lint-proof', date: '2027-09-13', title: 'Lisbon', note: '' });
  const lint = (n: number, title: string, startMin: number, endMin: number, extra: Record<string, unknown> = {}) => ({
    id: 'item-lint-' + n, tripId: 'trip-lint-proof', dayId: 'day-lint-1', kind: 'anchor' as const, title, notes: '', startMin, endMin, durationMin: endMin - startMin,
    leaveByBufferMin: null, conditions: null, booking: null, branchId: null, branchOptionId: null, status: 'planned' as const, sortOrder: n * 10, costAmount: null, costCurrency: null,
    createdBy: 'sample-seed', visibility: 'private' as const, createdAtISO: '2027-04-01T00:00:00.000Z', ...extra,
  });
  await repo.saveItem(lint(1, 'Morning tram ride', 540, 630));
  await repo.saveItem(lint(2, 'Market walk', 610, 680));
  await repo.saveItem(lint(3, 'Maritime museum', 720, 780, { notes: 'Closed Mondays', coords: { lat: 38.6979, lng: -9.2062 } }));
  await repo.saveItem(lint(4, 'Castle viewpoint', 790, 850, { coords: { lat: 38.7139, lng: -9.1334 } }));

  // Zero day trip: for the album/wrapped states that need no days at all.
  await repo.saveTrip({
    id: 'trip-noday-proof',
    title: 'No days proof trip',
    startDate: '2027-06-10',
    endDate: '2027-06-11',
    destinations: [],
    createdBy: 'sample-seed',
    createdAtISO: '2027-04-01T00:00:00.000Z',
  });
  // Blank titled days: for the trails state that needs no place names.
  await repo.saveTrip({
    id: 'trip-blank-proof',
    title: 'Blank proof trip',
    startDate: '2027-06-10',
    endDate: '2027-06-11',
    destinations: [],
    createdBy: 'sample-seed',
    createdAtISO: '2027-04-01T00:00:00.000Z',
  });
  await repo.saveDay({ id: 'day-blank-2027-06-10', tripId: 'trip-blank-proof', date: '2027-06-10', title: '', note: '' });
  await repo.saveDay({ id: 'day-blank-2027-06-11', tripId: 'trip-blank-proof', date: '2027-06-11', title: '', note: '' });

  // Messy data proof: a very long title, emoji, right to left text, a long
  // run of days and hundreds of items, written through the app's own Repo.
  // For the bug sweep only; every string is fictional.
  const MESSY = 'trip-messy-proof';
  await repo.saveTrip({
    id: MESSY,
    title:
      'The extraordinarily long titled fictional expedition to every sample place we could possibly imagine 🌍✈️🏔️ مرحبا بالعالم',
    startDate: '2027-05-01',
    endDate: '2027-05-30',
    destinations: ['Sampleville', 'שלום עולם', 'Ōsaka-shi 🍜'],
    createdBy: 'sample-seed',
    createdAtISO: '2027-04-01T00:00:00.000Z',
  });
  let messySeq = 0;
  for (let d = 1; d <= 30; d += 1) {
    const dayId = 'day-messy-' + d;
    const date = '2027-05-' + String(d).padStart(2, '0');
    await repo.saveDay({
      id: dayId,
      tripId: MESSY,
      date,
      title: d % 3 === 0 ? 'يوم ' + d + ' 🌅 with a rather long day title that keeps going and going' : 'Day ' + d,
      note: '',
    });
    for (let k = 0; k < 14; k += 1) {
      messySeq += 1;
      await repo.saveItem({
        id: 'item-messy-' + messySeq,
        tripId: MESSY,
        dayId,
        kind: k % 5 === 4 ? 'bench' : 'anchor',
        title: k % 2 === 0 ? 'A long fictional stop name that wraps over several lines on small screens ' + messySeq : 'שלום ' + messySeq + ' 🍣',
        notes: '',
        startMin: 8 * 60 + k * 50,
        endMin: 8 * 60 + k * 50 + 40,
        durationMin: 40,
        leaveByBufferMin: null,
        conditions: null,
        booking: null,
        branchId: null,
        branchOptionId: null,
        status: 'planned',
        sortOrder: k,
        costAmount: null,
        costCurrency: null,
        createdBy: 'sample-seed',
        visibility: 'shared',
        createdAtISO: '2027-04-01T00:00:00.000Z',
      } as never);
    }
  }

  let vaultStatus = 'not attempted';
  try {
    const resp = await fetch('/boarding-pass.png');
    const blob = await resp.blob();
    const vault = createIndexedDbVault();
    const doc = await vault.attach(blob, {
      tripId: TRIP_ID,
      dayId: 'day-lisporto-2027-05-14',
      itemId: FLIGHT_ITEM_ID,
      linkedItemId: FLIGHT_ITEM_ID,
      name: 'Sample Air ZZ214 boarding pass (fictional).png',
      createdBy: 'sample-seed',
    });
    const resolved = await vault.documentForItem(TRIP_ID, FLIGHT_ITEM_ID);
    vaultStatus =
      'attached ' + doc.id + '; documentForItem=' + (resolved ? resolved.id : 'NULL');
  } catch (e) {
    vaultStatus = 'FAILED: ' + String(e).slice(0, 300);
  }
  // The ticket wallet proof: a fictional ticket on every other booking of the
  // sample trip (the same sample image, one PDF stub, one booking with two
  // documents), so the wallet stack has several passes to draw. Written
  // through the encrypted engine the app itself reads with, so the app (once
  // unlocked) sees them; the plain attach above predates the encryption.
  try {
    const vault = new EngineVaultService({
      engine: new EncryptedVaultEngine(await createVaultEngine(), new KeyVault()),
    });
    const resp = await fetch('/boarding-pass.png');
    const png = await resp.blob();
    const pdf = new Blob(['%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF'], {
      type: 'application/pdf',
    });
    const bookings = (await repo.listTripItems(TRIP_ID)).filter(
      (i) => i.kind === 'booking' && i.id !== FLIGHT_ITEM_ID,
    );
    let n = 0;
    for (const b of bookings) {
      n += 1;
      await vault.attach(n % 4 === 0 ? pdf : png, {
        tripId: TRIP_ID,
        dayId: b.dayId,
        itemId: b.id,
        linkedItemId: b.id,
        name: 'Sample ticket ' + n + (n % 4 === 0 ? '.pdf' : '.png'),
        createdBy: 'sample-seed',
      });
    }
    if (bookings[0]) {
      await vault.attach(png, {
        tripId: TRIP_ID,
        dayId: bookings[0].dayId,
        itemId: bookings[0].id,
        linkedItemId: bookings[0].id,
        name: 'Sample ticket second.png',
        createdBy: 'sample-seed',
      });
    }
  } catch (e) {
    console.log('VAULT wallet extras failed:', String(e).slice(0, 200));
  }
  const el = document.getElementById('status');
  if (el) el.textContent = vaultStatus;
  console.log('VAULT:', vaultStatus);

  await new Promise((resolve) => setTimeout(resolve, 800));
  document.title = 'SEEDED';
}

void seed();
