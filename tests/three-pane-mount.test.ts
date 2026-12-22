// @vitest-environment jsdom
// Mount-level pins for the three-pane planner: the weather strip and day selection.
// Negative control for each: with the behavior removed (strip always shown, or selectDay a no-op) the assertion fails.
import { describe, expect, it, vi } from 'vitest';

const mapCalls: Array<{ stops: Array<{ item: { id: string } }> }> = [];
vi.mock('../src/ui/day-map', () => ({
  buildDayMapModel: () => ({}),
  mountDayMap: (_h: unknown, o: { stops: Array<{ item: { id: string } }> }) => {
    mapCalls.push(o);
    return { update(n: { stops: Array<{ item: { id: string } }> }) { mapCalls.push(n); }, setBottomInset() {}, setSelected() {}, destroy() {} };
  },
}));
vi.mock('../src/ui/day-map-maplibre', () => ({ defaultDayMapAdapterFactory: () => null }));

import { mountThreePane } from '../src/ui/three-pane';
import type { Trip, Day, Item } from '../src/core/types';
import type { ForecastProvider } from '../src/services/weather';

const trip = {
  id: 't1', title: 'Four days in Ruritania', startDate: '2027-03-10', endDate: '2027-03-13',
  destinations: ['Lisbon'], createdBy: 'test', createdAtISO: '2027-01-01T00:00:00Z',
} as unknown as Trip;
const days = ['2027-03-10', '2027-03-11', '2027-03-12', '2027-03-13'].map((date, i) => ({
  id: 'd' + (i + 1), tripId: 't1', date, title: 'Day ' + (i + 1), note: '',
})) as unknown as Day[];
const items = [
  { id: 'i1', tripId: 't1', dayId: 'd1', kind: 'activity', title: 'Morning walk', notes: '', place: 'Lisbon', startMin: 540, endMin: null, durationMin: 60, status: 'planned' },
  { id: 'i2', tripId: 't1', dayId: 'd2', kind: 'activity', title: 'Castle visit', notes: '', place: 'Lisbon', startMin: 600, endMin: null, durationMin: 90, status: 'planned' },
] as unknown as Item[];

function mount(forecast: ForecastProvider, summaryRows?: { label: string; value: string }[]) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const handle = mountThreePane(host, {
    trip, days, allItems: items, forecast, summaryRows,
    resolveCoords: (i) => ({ lat: 38.7 + (i.id === 'i2' ? 0.01 : 0), lng: -9.1 }),
    loadRoute: async () => null, onEdit: () => {}, onSelect: () => {},
  });
  return { host, handle };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('three-pane mount', () => {
  it('keeps the weather strip hidden when no forecast arrives', async () => {
    const { host } = mount({ id: 'none', forecastFor: async () => null });
    await flush(); await flush();
    const strip = host.querySelector('.three-pane__weather') as HTMLElement;
    expect(strip).not.toBeNull();
    expect(strip.hidden).toBe(true);
    expect(strip.querySelector('.three-pane__weather-cell')).toBeNull();
  });

  it('shows the weather strip with a cell per forecast day when forecasts arrive', async () => {
    const { host } = mount({
      id: 'fake',
      forecastFor: async (place, date) => ({ date, place, highC: 21, lowC: 12, weatherCode: 0, label: 'Clear' }),
    });
    await flush(); await flush();
    const strip = host.querySelector('.three-pane__weather') as HTMLElement;
    expect(strip.hidden).toBe(false);
    expect(strip.querySelectorAll('.three-pane__weather-cell').length).toBeGreaterThan(0);
    expect(strip.textContent).toContain('Clear');
  });

  it('selecting a day moves the selection and swaps the timeline', async () => {
    const { host } = mount({ id: 'none', forecastFor: async () => null });
    const titles = () => Array.from(host.querySelectorAll('.three-pane__item-title')).map((e) => e.textContent);
    expect(titles()).toContain('Morning walk');
    const second = host.querySelector('.three-pane__week-day[data-day="d2"]') as HTMLButtonElement;
    expect(second).not.toBeNull();
    second.click();
    expect(second.classList.contains('three-pane__week-day--selected')).toBe(true);
    expect(second.getAttribute('aria-pressed')).toBe('true');
    expect(titles()).toContain('Castle visit');
    expect(titles()).not.toContain('Morning walk');
    const first = host.querySelector('.three-pane__week-day[data-day="d1"]') as HTMLElement;
    expect(first.classList.contains('three-pane__week-day--selected')).toBe(false);
  });

  it('the map draws only the selected day, numbered from 1', async () => {
    mapCalls.length = 0;
    const { host } = mount({ id: 'none', forecastFor: async () => null });
    const ids = () => mapCalls[mapCalls.length - 1].stops.map((s) => s.item.id);
    expect(ids()).toEqual(['i1']);
    (host.querySelector('.three-pane__week-day[data-day="d2"]') as HTMLButtonElement).click();
    expect(ids()).toEqual(['i2']);
  });

  it('draws the extra summary rows it is given, and none when it is given none', () => {
    const none = mount({ id: 'none', forecastFor: async () => null }).host;
    expect(none.querySelectorAll('.three-pane__summary-row').length).toBe(2);
    const some = mount({ id: 'none', forecastFor: async () => null }, [{ label: 'Planned costs', value: '120.00 EUR' }]).host;
    const rows = Array.from(some.querySelectorAll('.three-pane__summary-row')).map((r) => r.textContent);
    expect(rows.length).toBe(3);
    expect(rows[2]).toContain('Planned costs');
    expect(rows[2]).toContain('120.00 EUR');
  });
});
