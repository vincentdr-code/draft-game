import { defenseStrength, offenseStrength } from '../engine/strength';
import { SLOTS, type EngineCard, type Slot, type Team } from '../engine/types';

export function teamFromCards(id: string, list: EngineCard[]): Team {
  const cards = {} as Record<Slot, EngineCard>;
  for (const c of list) cards[c.slot] = c;
  const missing = SLOTS.filter((s) => !cards[s]);
  if (missing.length) throw new Error(`Team ${id} is missing ${missing.join(', ')}`);
  return { id, cards };
}

/** Average of offense and defense strength, exactly as the engine computes them. */
export function teamStrength(team: Team): number {
  return (offenseStrength(team) + defenseStrength(team)) / 2;
}

export function teamRating(team: Team): number {
  return Math.round(teamStrength(team) * 10) / 10;
}
