// A fictional trip in the shape of a long multi city Asia itinerary: 23 days, about 200 items, bench
// ideas, choices, checks, packing, guide notes. Every name is invented. Used by the audit tests.
export interface Built { json: string; itemTitles: string[]; ideaTitles: string[]; checks: number; packing: number; guide: number; days: number; }

const CITIES: [string, string, number, number, number][] = [
  ['Tokyo', 'Japan', 5, 35.68, 139.76], ['Kyoto', 'Japan', 4, 35.01, 135.77], ['Osaka', 'Japan', 2, 34.69, 135.5],
  ['Seoul', 'South Korea', 4, 37.57, 126.98], ['Bangkok', 'Thailand', 4, 13.75, 100.5], ['Chiang Mai', 'Thailand', 4, 18.79, 98.98],
];

function addDays(iso: string, n: number): string {
  const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}
const hm = (m: number) => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');

export function buildAsiaTrip(start = '2027-03-05'): Built {
  const days: unknown[] = [];
  const itemTitles: string[] = [];
  const ideaTitles: string[] = [];
  let dayNo = 0;
  const ideas: unknown[] = [];
  CITIES.forEach(([city, country, nights, lat, lng], ci) => {
    for (let n = 0; n < nights; n++, dayNo++) {
      const date = addDays(start, dayNo);
      const items: unknown[] = [];
      const t = (s: string) => { const title = `${city} ${s} d${dayNo + 1}`; itemTitles.push(title); return title; };
      if (n === 0) {
        items.push({ type: 'booking', title: t('transfer in'), start: '09:10', end: ci === 0 ? '22:50' : '11:30', flex: 'fixed', matters: 'must',
          booking: { kind: ci % 2 ? 'train' : 'flight', provider: 'Sample Air', reference: 'SAMPLE' + dayNo, flightNumber: 'ZZ ' + (100 + dayNo), from: 'AAA', to: 'BBB', cutoffs: [{ label: 'Check in closes', at: `${date}T07:10` }] },
          cost: { amount: 120 + dayNo, currency: 'USD' } });
        items.push({ type: 'booking', title: t('hotel check in'), start: '15:00', flex: 'fixed', matters: 'must', place: `Sample Inn ${city}`, lat, lng,
          booking: { kind: 'hotel', provider: 'Sample Inn ' + city, reference: 'H' + dayNo }, cost: { amount: 90 * nights, currency: 'USD' } });
      }
      for (let k = 0; k < 4; k++) {
        const startMin = 9 * 60 + k * 150;
        items.push({ type: 'anchor', title: t('stop ' + k), start: hm(startMin), durationMin: 90, flex: k % 2 ? 'movable' : 'fixed', matters: 'want',
          place: `Place ${k}, ${city}`, lat: lat + k / 100, lng: lng + k / 100, notes: k === 0 ? 'Why: sample. Verify: hours.' : '', cost: k === 1 ? { amount: 5, max: 9, currency: 'USD' } : undefined });
      }
      items.push({ type: 'anchor', title: t('untimed wander'), flex: 'loose', matters: 'nice', place: city });
      if (dayNo % 3 === 0) {
        const o1 = t('dinner A'), o2 = t('dinner B');
        items.push({ type: 'choice', label: 'Dinner', scope: 'evening', options: [
          { title: o1, start: '19:30', flex: 'fixed', matters: 'want' }, { title: o2, start: '19:00', flex: 'movable', matters: 'nice' }] });
      }
      if (dayNo % 5 === 4) items.push({ type: 'anchor', title: t('late night show'), start: '23:00', end: '01:30', flex: 'fixed', matters: 'want' });
      for (let k = 0; k < 2; k++) {
        const title = `${city} idea ${n}-${k}`; ideaTitles.push(title);
        items.push({ type: 'idea', title, durationMin: 60, flex: 'loose', matters: 'nice', idea: { daypart: 'afternoon', weather: k ? 'rain' : 'dry', energy: 'low' },
          suggest: [{ day: date, rank: k + 1 }], place: `Idea ${k}, ${city}`, lat: lat - k / 50, lng: lng - k / 50, notes: 'Why: sample.' });
      }
      days.push({ date, title: `${city} day ${n + 1}`, note: n === 0 ? 'Arrival. Keep it light.' : '', rest: n === 0 ? [{ start: '16:30', end: '18:30', label: 'Nap' }] : [], items });
    }
    ideas.push({ title: `${city} anytime idea`, durationMin: 120, flex: 'loose', matters: 'nice', idea: { weather: 'any', energy: 'any' }, suggest: [], place: city });
    ideaTitles.push(`${city} anytime idea`);
  });
  const checks = Array.from({ length: 18 }, (_, i) => ({ title: `Check ${i}`, deadline: addDays(start, -30 + i) }));
  const packing = Array.from({ length: 45 }, (_, i) => `Packing thing ${i}`);
  const sections = ['money', 'connectivity', 'health', 'getting-around', 'emergency', 'safety', 'customs', 'practical', 'arrival', 'other'];
  const guide = Array.from({ length: 36 }, (_, i) => ({ section: sections[i % sections.length], title: `Guide note ${i}`, place: CITIES[i % CITIES.length][1], body: `Body ${i} `.repeat(20) }));
  const end = addDays(start, dayNo - 1);
  const doc = { format: 'improv-itinerary', version: 1, trip: { title: 'Asia loop', startDate: start, endDate: end, destinations: CITIES.map((c) => c[0]) }, days, ideas, checks, packing, guide, contacts: [{ name: 'Sample Contact', relationship: 'Sibling', phone: '+1 555 0100' }] };
  return { json: JSON.stringify(doc), itemTitles, ideaTitles, checks: checks.length, packing: packing.length, guide: guide.length, days: dayNo };
}
