// Offline map art: the same vector tiles, drawn three other ways. Pure recolouring of the
// style the app already holds, so it needs no network and no extra download: a sketch on
// paper, a soft watercolor wash, a blueprint. Roles come from each layer's type and id
// ("water", "park", "building", "rail" ...); anything unrecognised keeps the land colour.

export type MapArt = 'standard' | 'sketch' | 'watercolor' | 'blueprint';
export const MAP_ARTS: readonly MapArt[] = ['standard', 'sketch', 'watercolor', 'blueprint'];
export const MAP_ART_LABELS: Record<MapArt, string> = {
  standard: 'Standard',
  sketch: 'Sketch on paper',
  watercolor: 'Watercolor',
  blueprint: 'Blueprint',
};

interface Palette {
  land: string;
  water: string;
  green: string;
  building: string;
  road: string;
  transit: string;
  boundary: string;
  text: string;
  halo: string;
  /** Opacity of line layers: a wash is softer than an ink line. */
  line: number;
}

const PALETTES: Record<Exclude<MapArt, 'standard'>, Palette> = {
  sketch: { land: '#f4ecd8', water: '#cfdadb', green: '#e2e3c4', building: '#e6d9bd', road: '#6b5a45', transit: '#8a6f55', boundary: '#a89576', text: '#4a3b2a', halo: '#f4ecd8', line: 0.9 },
  watercolor: { land: '#f6f1e6', water: '#a9d4da', green: '#bfdcae', building: '#ecd6c3', road: '#c8b6a0', transit: '#d99aab', boundary: '#cdb9d6', text: '#4d5a66', halo: '#f6f1e6', line: 0.85 },
  blueprint: { land: '#12365e', water: '#0b2547', green: '#17426e', building: '#1d4d7e', road: '#8fc4ee', transit: '#c4e2fa', boundary: '#4f86b8', text: '#d6ebfb', halo: '#12365e', line: 0.9 },
};

type Layer = { id?: string; type?: string; paint?: Record<string, unknown>; [k: string]: unknown };
interface StyleLike { layers?: Layer[]; [k: string]: unknown }

export function normalizeMapArt(v: unknown): MapArt {
  return typeof v === 'string' && (MAP_ARTS as readonly string[]).includes(v) ? (v as MapArt) : 'standard';
}

function role(l: Layer): keyof Palette | 'skip' {
  const id = (l.id ?? '').toLowerCase();
  if (l.type === 'background') return 'land';
  if (l.type === 'symbol') return 'text';
  if (l.type === 'fill-extrusion') return 'building';
  if (l.type === 'fill') {
    if (/water|ocean|sea|lake/.test(id)) return 'water';
    if (/park|wood|forest|grass|green|garden|farm|cemetery|pitch|golf|landcover/.test(id)) return 'green';
    if (/building/.test(id)) return 'building';
    return 'land';
  }
  if (l.type === 'line') {
    if (/water|river|stream|canal/.test(id)) return 'water';
    if (/rail|transit|subway|ferry|aeroway|tram/.test(id)) return 'transit';
    if (/boundary|admin|border/.test(id)) return 'boundary';
    return 'road';
  }
  return 'skip';
}

/** Recolour a style. Never mutates the input; "standard" returns it as it came. */
export function applyMapArt<T extends StyleLike>(style: T, art: MapArt): T {
  if (art === 'standard') return style;
  const pal = PALETTES[art];
  const out = JSON.parse(JSON.stringify(style)) as T;
  for (const l of out.layers ?? []) {
    const r = role(l);
    if (r === 'skip') continue;
    const paint = (l.paint = l.paint ?? {});
    if (l.type === 'background') paint['background-color'] = pal.land;
    else if (l.type === 'symbol') {
      paint['text-color'] = pal.text;
      paint['text-halo-color'] = pal.halo;
    } else if (l.type === 'fill') {
      paint['fill-color'] = pal[r as 'land'];
      delete paint['fill-pattern'];
      delete paint['fill-outline-color'];
    } else if (l.type === 'fill-extrusion') {
      paint['fill-extrusion-color'] = pal.building;
      delete paint['fill-extrusion-pattern'];
    } else if (l.type === 'line') {
      paint['line-color'] = pal[r as 'road'];
      paint['line-opacity'] = pal.line;
      delete paint['line-pattern'];
    }
  }
  return out;
}
