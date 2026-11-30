import type { Rng } from '../engine/rng';

export const GAUNTLET_LENGTH = 8;

export interface RankedChampion {
  id: string;
  teamRating: number;
}

const byStrength = (a: RankedChampion, b: RankedChampion) => a.teamRating - b.teamRating || (a.id < b.id ? -1 : 1);

/** 7 random champions from weakest to strongest, then the strongest champion of all (spec section 8). */
export function championSchedule(rng: Rng, champions: readonly RankedChampion[]): string[] {
  if (champions.length < GAUNTLET_LENGTH) throw new Error(`A Gauntlet needs ${GAUNTLET_LENGTH} champions`);
  const sorted = [...champions].sort(byStrength);
  const strongest = sorted.pop()!;
  for (let i = sorted.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [sorted[i], sorted[j]] = [sorted[j], sorted[i]];
  }
  return [...sorted.slice(0, GAUNTLET_LENGTH - 1).sort(byStrength), strongest].map((c) => c.id);
}
