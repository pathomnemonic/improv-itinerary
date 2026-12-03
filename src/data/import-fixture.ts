import type { Repo } from '../services/repo';
import type { FixtureData } from './fixture-andes';

// Writes a fixture into any store through the repository, logging a created
// event per item so the event log tells the truth from the first import.
export async function importFixture(repo: Repo, fixture: FixtureData): Promise<void> {
  await repo.saveTrip(fixture.trip);
  for (const day of fixture.days) await repo.saveDay(day);
  for (const branch of fixture.branches) await repo.saveBranch(branch);
  for (const item of fixture.items) {
    await repo.saveItem(item);
    await repo.logEvent(fixture.trip.id, item.id, 'created', 'Fixture import');
  }
  for (const check of fixture.checks) await repo.saveCheck(check);
}
