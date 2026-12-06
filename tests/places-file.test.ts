import { describe, expect, it } from 'vitest';
import { placesToImportJson, readPlacesFile } from '../src/parse/places-file';
import { looksLikeItineraryJson, parseItineraryJson } from '../src/parse/itinerary-json';

describe('saved places files', () => {
  it('reads Takeout GeoJSON, ignoring 0,0 coordinates', () => {
    const t = JSON.stringify({ type: 'FeatureCollection', features: [
      { type: 'Feature', geometry: { type: 'Point', coordinates: [-9.13, 38.71] }, properties: { Title: 'Time Out Market', 'Google Maps URL': 'https://maps.google.com/?cid=1', location: { address: 'Av. 24 de Julho, Lisboa' } } },
      { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { Title: 'No pin' } },
    ] });
    const r = readPlacesFile(t)!;
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ title: 'Time Out Market', lat: 38.71, lng: -9.13 });
    expect(r[0].notes).toContain('https://maps.google.com');
    expect(r[1].lat).toBeNull();
  });
  it('reads a list CSV with quotes and commas', () => {
    const t = 'Title,Note,URL,Tags,Comment\n"Cafe, the good one","say hi",https://maps.google.com/?cid=2,,\n,,,,\n';
    const r = readPlacesFile(t)!;
    expect(r).toHaveLength(1);
    expect(r[0].title).toBe('Cafe, the good one');
    expect(r[0].notes).toContain('say hi');
  });
  it('reads KML and GPX', () => {
    const kml = '<kml><Document><Placemark><name>Castle &amp; keep</name><description><![CDATA[<b>Great</b> views]]></description><Point><coordinates>-9.133,38.714,0</coordinates></Point></Placemark></Document></kml>';
    expect(readPlacesFile(kml)![0]).toMatchObject({ title: 'Castle & keep', notes: 'Great views', lat: 38.714, lng: -9.133 });
    const gpx = '<gpx><wpt lat="41.15" lon="-8.61"><name>Ribeira</name></wpt></gpx>';
    expect(readPlacesFile(gpx)![0]).toMatchObject({ title: 'Ribeira', lat: 41.15, lng: -8.61 });
  });
  it('returns null for anything else and dedupes', () => {
    expect(readPlacesFile('hello world')).toBeNull();
    expect(readPlacesFile('')).toBeNull();
    const gpx = '<gpx><wpt lat="1" lon="2"><name>A</name></wpt><wpt lat="1" lon="2"><name>A</name></wpt></gpx>';
    expect(readPlacesFile(gpx)).toHaveLength(1);
  });
  it('becomes an ideas only import the normal parser accepts', () => {
    const rows = readPlacesFile('<gpx><wpt lat="41.15" lon="-8.61"><name>Ribeira</name></wpt></gpx>')!;
    const json = placesToImportJson(rows, '2027-05-15');
    expect(looksLikeItineraryJson(json)).toBe(true);
    const r = parseItineraryJson(json);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.plan.ideas).toHaveLength(1);
      expect(r.plan.ideas[0].coords).toEqual({ lat: 41.15, lng: -8.61 });
    }
  });
});
