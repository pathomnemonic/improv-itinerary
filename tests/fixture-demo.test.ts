import { describe, expect, it } from 'vitest';
import { buildDemoFixture } from '../src/data/fixture-demo';

// The Jerónimos Monastery is closed on Mondays (its own published
// regulations; slice 20 record, E6). The demo trip's last day,
// Mon Mar 15, 2027, is the departure day, so the cloisters must sit
// on an open day instead.
describe('Lisbon demo fixture', () => {
  it('schedules the Jerónimos cloisters on a Saturday, not the Monday departure day', () => {
    const fixture = buildDemoFixture();
    const cloisters = fixture.items.find((i) => i.title === 'Jerónimos Monastery cloisters');
    expect(cloisters).toBeDefined();
    const day = fixture.days.find((d) => d.id === cloisters!.dayId);
    expect(day?.date).toBe('2027-03-13');
    // Mar 13, 2027 is a Saturday, a day the monastery is open.
    expect(new Date(`${day!.date}T12:00:00Z`).getUTCDay()).toBe(6);
    expect(cloisters!.startMin).toBe(900);
    expect(cloisters!.endMin).toBe(990);
    // No timed entry is claimed for the new slot.
    expect(cloisters!.notes).not.toContain('voucher');
  });

  it('keeps the Monday departure day free of the cloisters', () => {
    const fixture = buildDemoFixture();
    const monday = fixture.days.find((d) => d.date === '2027-03-15');
    expect(monday).toBeDefined();
    // Mar 15, 2027 is a Monday, the monastery's weekly closing day.
    expect(new Date(`${monday!.date}T12:00:00Z`).getUTCDay()).toBe(1);
    const mondayItems = fixture.items.filter((i) => i.dayId === monday!.id);
    expect(mondayItems.some((i) => i.title.includes('Jerónimos'))).toBe(false);
    // The rest of the departure day is intact.
    expect(mondayItems.map((i) => i.title)).toContain('Pastéis de Belém, warm from the oven');
    expect(mondayItems.map((i) => i.title)).toContain('Check out of Casa Amarela');
    expect(mondayItems.map((i) => i.title)).toContain('Metro to the airport');
  });

  it('does not overlap the cloisters with the other timed items that day', () => {
    const fixture = buildDemoFixture();
    const cloisters = fixture.items.find((i) => i.title === 'Jerónimos Monastery cloisters')!;
    const timed = fixture.items.filter(
      (i) => i.dayId === cloisters.dayId && i.startMin !== null && i.endMin !== null,
    );
    for (const other of timed) {
      if (other.id === cloisters.id) continue;
      expect(
        cloisters.endMin! <= other.startMin! || other.endMin! <= cloisters.startMin!,
        `${cloisters.title} overlaps ${other.title}`,
      ).toBe(true);
    }
  });
});
