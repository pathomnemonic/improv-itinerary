// Fixture and sample trips never sync.
//
// Bundled fixtures (src/data/fixture-*.ts) carry fixed literal trip
// ids: trip-lisbon-demo, trip-andes, trip-sample-*. Every install
// holds the same ids, and services/id-map.ts maps a local id to its
// remote envelope UUID deterministically, with no per user salt. The
// envelope tables key on that UUID alone, so the first account to
// push a fixture trip owns the remote id for everyone. Every other
// account's upsert then fails the server side write check
// (can_write_trip), the outbox entry never clears, trips is first in
// SYNC_ORDER, and that account's whole sync aborts and retries
// forever. Fixture content is demo data, identical everywhere; it has
// no business leaving the device at all.
//
// The rule, in order:
//   1. A trip record carrying the `fixture` marker (Trip.fixture in
//      core/types.ts, set by every fixture builder) is a fixture
//      trip. This is the going forward rule: a future fixture opts
//      out by marking its trip where the fixture is authored, and
//      the fixture tests assert the marker on every builder.
//   2. The literal ids below are the backstop for records and sync
//      states written before the marker existed (an imported demo
//      trip in an existing install carries no marker). They name
//      exactly the fixtures that shipped unmarked.
//
// Membership is decided per trip: a record belongs to a fixture trip
// when its own id (for the trips collection) or its tripId (for
// every child collection: days, branches, items, checks, events)
// names a fixture trip.

/** Trip ids of the fixtures that shipped before the fixture marker
 *  existed. Backstop only; new fixtures use the marker instead. */
export const KNOWN_FIXTURE_TRIP_IDS: ReadonlySet<string> = new Set<string>([
  'trip-lisbon-demo',
  'trip-andes',
  // Retired id of the pre fictionalization Andes fixture. Kept forever
  // as a backstop: installs that imported the old fixture before the
  // rename still hold records under this id, and those records must
  // never sync either.
  'trip-se-asia',
  'trip-sample-lisbon-porto',
  'trip-sample-kyoto-osaka',
  'trip-sample-mexico-city',
]);

/** True when a trip record is a bundled fixture or sample trip:
 *  it carries the fixture marker, or its id is one of the literal
 *  ids that shipped before the marker existed. */
export function isFixtureTripRecord(record: { id: string; fixture?: boolean }): boolean {
  return record.fixture === true || KNOWN_FIXTURE_TRIP_IDS.has(record.id);
}
