// A partial AI reply must be completed before the normal import is offered.
import { describe, expect, it } from 'vitest';
import { mergeImportPlans, parseItineraryJson, type ImportPlan } from '../src/parse/itinerary-json';
import { planReviewHtml } from '../src/ui/import-hub';

const plan = (json: object): ImportPlan => {
  const r = parseItineraryJson(JSON.stringify(json));
  if (!r.ok) throw new Error(r.error);
  return r.plan;
};

const first = () =>
  plan({ complete: false, stoppedAt: 'Day 3 in Porto', title: 'Iberia', startDate: '2027-05-14', endDate: '2027-05-16', destinations: ['Lisbon'], days: [{ date: '2027-05-14', title: 'Arrive', items: [{ title: 'Flight' }] }, { date: '2027-05-15', items: [{ title: 'Museum' }] }] });
const second = () =>
  plan({ title: 'Iberia', startDate: '2027-05-14', endDate: '2027-05-18', destinations: ['Lisbon', 'Porto'], days: [{ date: '2027-05-15', items: [{ title: 'Lunch' }] }, { date: '2027-05-17', items: [{ title: 'Wine cellar' }] }] });

describe('the second round of a partial import', () => {
  it('a partial plan locks the normal import and asks for the rest', () => {
    const html = planReviewHtml(first());
    expect(html).toContain('Your AI is not finished yet');
    expect(html).toContain('Day 3 in Porto');
    expect(html).toContain('data-action="plan-rest-add"');
    expect(html).toContain('data-action="plan-import-locked"');
    expect(html).toMatch(/data-action="plan-import-locked"/);
    // The only confirm left is the quiet "import this part anyway".
    expect(html).toContain('Import this part anyway');
  });
  it('a complete plan imports normally', () => {
    const whole = plan({ startDate: '2027-05-14', endDate: '2027-05-14', days: [{ date: '2027-05-14', items: [{ title: 'Flight' }] }] });
    const html = planReviewHtml(whole);
    expect(html).not.toContain('not finished yet');
    expect(html).not.toContain('plan-import-locked');
    expect(html).toContain('data-action="plan-import-confirm"');
  });
  it('merges the later part: same days combined, new days added, dates widened', () => {
    const m = mergeImportPlans(first(), second());
    expect(m.days.map((d) => d.date)).toEqual(['2027-05-14', '2027-05-15', '2027-05-17']);
    expect(m.days[1].entries).toHaveLength(2);
    expect(m.days[0].title).toBe('Arrive');
    expect(m.endDate).toBe('2027-05-18');
    expect(m.destinations).toEqual(['Lisbon', 'Porto']);
    expect(m.title).toBe('Iberia');
  });
  it('is complete once the later part is, and still partial if it says so', () => {
    expect(mergeImportPlans(first(), second()).partial).toBeNull();
    const again = plan({ complete: false, stoppedAt: 'Day 5', startDate: '2027-05-14', endDate: '2027-05-18', days: [{ date: '2027-05-17', items: [{ title: 'Wine cellar' }] }] });
    expect(mergeImportPlans(first(), again).partial).toBe('Day 5');
  });
  it('drops exact duplicates between the parts', () => {
    const a = plan({ startDate: '2027-05-14', endDate: '2027-05-14', packing: ['Adapter'], days: [] });
    const b = plan({ startDate: '2027-05-14', endDate: '2027-05-14', packing: ['adapter', 'Hat'], days: [] });
    expect(mergeImportPlans(a, b).packing).toEqual(['Adapter', 'Hat']);
  });
});

describe('the partial review does not contradict itself', () => {
  it('shows one explanation, not the parse warning as well', () => {
    const html = planReviewHtml(first());
    expect(html).toContain('Part of your trip is in');
    expect(html).not.toContain('Import this part, then ask it for the rest');
  });
});
