// Types for tools/place-identity.mjs, the shared identity gate the
// enrichment tools run on. Kept beside the module so the test suite
// can pin the gate's behaviour under the project's strict typecheck.

export type NameMatchLevel = 'exact' | 'strong' | 'weak' | null;

export interface IdentityCandidate {
  name: string;
  shortName?: string | null;
}

export interface IdentityElement {
  names: Array<string | null | undefined>;
  distanceM: number;
}

export interface IdentityVerdict {
  accepted: boolean;
  match: NameMatchLevel;
  similarity: number;
  distanceM: number;
  reason: string;
}

export const WEAK_MATCH_MAX_DISTANCE_M: number;

export function normalizeName(s: string): string;
export function distinctiveTokens(s: string): Set<string>;
export function nameMatchLevel(
  candidate: IdentityCandidate,
  osmNames: Array<string | null | undefined>,
): NameMatchLevel;
export function nameSimilarity(
  candidate: IdentityCandidate,
  osmNames: Array<string | null | undefined>,
): number;
export function distanceM(aLat: number, aLng: number, bLat: number, bLng: number): number;
export function evaluateIdentity(
  candidate: IdentityCandidate,
  element: IdentityElement,
  capM: number,
): IdentityVerdict;
