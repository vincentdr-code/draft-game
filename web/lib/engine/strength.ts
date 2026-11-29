import type { Scheme, Slot, Team } from './types';

// Bonuses are added to card ratings before offense weighting.
export const SCHEME_BONUS: Readonly<Record<Scheme, Readonly<Partial<Record<Slot, number>>>>> = {
  AIR_RAID: { QB: 5, WR: 5 },
  GROUND_POUND: { RB: 5, OL: 5 },
  BALANCED: { QB: 2, RB: 2, WR: 2, TE: 2, OL: 2, DST: 2 },
  DEFENSIVE: { DST: 5 },
};

export const OFFENSE_WEIGHTS: readonly (readonly [Slot, number])[] = [
  ['QB', 0.35], ['OL', 0.2], ['WR', 0.2], ['RB', 0.15], ['TE', 0.1],
];

/** Bigger divisor = closer games. Tuned by the balance tests (Task 7). */
export const EDGE_DIVISOR = 40;
export const MAX_EDGE = 1.5;

export function coachAdjustment(team: Team): number {
  return (team.cards.COACH.rating - 70) / 10;
}

export function effectiveRating(team: Team, slot: Slot): number {
  const scheme = team.cards.COACH.scheme;
  const bonus = scheme ? (SCHEME_BONUS[scheme][slot] ?? 0) : 0;
  return team.cards[slot].rating + bonus;
}

export function offenseStrength(team: Team): number {
  let total = 0;
  for (const [slot, weight] of OFFENSE_WEIGHTS) {
    total += weight * effectiveRating(team, slot);
  }
  return total + coachAdjustment(team);
}

export function defenseStrength(team: Team): number {
  return effectiveRating(team, 'DST') + coachAdjustment(team);
}

/** Positive when the offense is stronger than the defense, clamped to ±MAX_EDGE. */
export function edge(offense: Team, defense: Team): number {
  const raw = (offenseStrength(offense) - defenseStrength(defense)) / EDGE_DIVISOR;
  return Math.max(-MAX_EDGE, Math.min(MAX_EDGE, raw));
}
