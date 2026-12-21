// A city's personality: a skyline you can recognise, an accent colour and a quiet texture.
// Pure data and a seeded generator, no network, no assets: the skyline is drawn from
// landmark shapes plus a repeatable run of rooftops, so an unlisted city still gets a
// skyline of its own (the same one every time) instead of a blank band.

import { CITY_ALIASES } from './city-aliases';

export type Landmark = 'tower' | 'dome' | 'spire' | 'bridge' | 'tram' | 'minaret' | 'sails' | 'pagoda' | 'tallblock' | 'arch';
export type Texture = 'tile' | 'cobble' | 'grid' | 'wave' | 'none';

export interface CityPersonality {
  city: string;
  landmarks: Landmark[];
  /** Hue 0..360: used for a tint, never for text. */
  hue: number;
  texture: Texture;
}

interface Curated { landmarks: Landmark[]; hue: number; texture: Texture }

const CURATED: Record<string, Curated> = {
  lisbon: { landmarks: ['tram', 'tower', 'dome'], hue: 42, texture: 'tile' },
  porto: { landmarks: ['bridge', 'tower'], hue: 215, texture: 'tile' },
  paris: { landmarks: ['tower', 'dome'], hue: 345, texture: 'cobble' },
  london: { landmarks: ['tower', 'dome', 'bridge'], hue: 8, texture: 'cobble' },
  rome: { landmarks: ['dome', 'arch', 'spire'], hue: 22, texture: 'cobble' },
  barcelona: { landmarks: ['spire', 'tower'], hue: 28, texture: 'tile' },
  amsterdam: { landmarks: ['spire', 'bridge'], hue: 200, texture: 'wave' },
  istanbul: { landmarks: ['minaret', 'dome', 'bridge'], hue: 175, texture: 'tile' },
  tokyo: { landmarks: ['tower', 'pagoda', 'tallblock'], hue: 350, texture: 'grid' },
  'new york city': { landmarks: ['tallblock', 'spire', 'bridge'], hue: 230, texture: 'grid' },
  sydney: { landmarks: ['sails', 'bridge'], hue: 195, texture: 'wave' },
  bangkok: { landmarks: ['pagoda', 'tallblock'], hue: 48, texture: 'none' },
};

const ALL: Landmark[] = ['tower', 'dome', 'spire', 'bridge', 'tram', 'minaret', 'sails', 'pagoda', 'tallblock', 'arch'];
const TEXTURES: Texture[] = ['tile', 'cobble', 'grid', 'wave', 'none'];

/** FNV-1a: a small stable hash, so the same name always draws the same skyline. */
export function hashCity(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A tiny seeded generator (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cityKey(city: string): string {
  const k = city.trim().toLowerCase();
  const alias = CITY_ALIASES[k];
  return (alias ?? k).toLowerCase();
}

export function personalityFor(city: string | null | undefined): CityPersonality | null {
  if (!city || !city.trim()) return null;
  const key = cityKey(city);
  const c = CURATED[key];
  if (c) return { city: city.trim(), ...c };
  const h = hashCity(key);
  const r = rng(h);
  const n = 1 + Math.floor(r() * 2);
  const marks: Landmark[] = [];
  for (let i = 0; i < n; i++) marks.push(ALL[Math.floor(r() * ALL.length)]);
  return { city: city.trim(), landmarks: marks, hue: h % 360, texture: TEXTURES[Math.floor(r() * TEXTURES.length)] };
}

export interface Rooftop { x: number; w: number; h: number }

/** A repeatable run of rooftops across a 0..120 wide band, with gaps left where landmarks stand. */
export function rooftopsFor(city: string, landmarkSlots: number): Rooftop[] {
  const r = rng(hashCity(cityKey(city)) ^ 0x9e3779b9);
  const out: Rooftop[] = [];
  const slotW = 120 / (landmarkSlots + 1);
  let x = 0;
  while (x < 118) {
    const w = 4 + Math.floor(r() * 6);
    const h = 4 + Math.floor(r() * 9);
    const mid = x + w / 2;
    const nearSlot = Array.from({ length: landmarkSlots }, (_, i) => (i + 1) * slotW).some((s) => Math.abs(mid - s) < 9);
    if (!nearSlot) out.push({ x, w: Math.min(w, 120 - x), h });
    x += w;
  }
  return out;
}

/** Where each landmark stands across the band (x centre). */
export function landmarkSpots(count: number): number[] {
  const slotW = 120 / (count + 1);
  return Array.from({ length: count }, (_, i) => Math.round((i + 1) * slotW));
}
