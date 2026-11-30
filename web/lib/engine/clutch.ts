import type { Rng } from './rng';
import { effectiveRating } from './strength';
import type { ClutchOption, MeterGrade, MeterZone, PlayableOutcome, Team } from './types';

export const MAX_CLUTCH = 3;
export const BIG_MOMENT_CHANCE = 0.12;
export const MIN_TAP_MS = 120;
export const YELLOW_EXTRA = 0.12;
export const CLUTCH_OPTIONS: readonly ClutchOption[] = Object.freeze(['AGGRESSIVE', 'CONSERVATIVE'] as const);

/** Outcomes are always from the offense's point of view. */
export const CLUTCH_OUTCOMES: Record<
  'offense' | 'defense',
  Record<ClutchOption, Record<MeterGrade, PlayableOutcome>>
> = {
  offense: {
    AGGRESSIVE: { GREEN: 'TD', YELLOW: 'PUNT', MISS: 'TURNOVER' },
    CONSERVATIVE: { GREEN: 'FG', YELLOW: 'FG', MISS: 'PUNT' },
  },
  defense: {
    AGGRESSIVE: { GREEN: 'TURNOVER', YELLOW: 'TD', MISS: 'TD' },
    CONSERVATIVE: { GREEN: 'PUNT', YELLOW: 'FG', MISS: 'TD' },
  },
};

export function isLateAndClose(elapsed: number, quarter: number, scoreDiff: number): boolean {
  if (quarter >= 5) return true;
  return quarter === 4 && 3600 - elapsed <= 120 && Math.abs(scoreDiff) <= 8;
}

export function greenHalfWidth(rating: number, bonus = 0): number {
  const r = Math.max(0, Math.min(1, (rating - 40) / 59));
  return 0.03 + 0.1 * r + bonus;
}

export function gradeMeter(zone: MeterZone, meter: number | null): MeterGrade {
  if (meter === null) return 'MISS';
  const distance = Math.abs(meter - zone.center);
  if (distance <= zone.green) return 'GREEN';
  if (distance <= zone.yellow) return 'YELLOW';
  return 'MISS';
}

/**
 * One rng draw (the shared center). Offense: QB drives AGGRESSIVE, RB drives CONSERVATIVE. Defense: D/ST for both.
 * The bonus applies only to the offense AGGRESSIVE (QB) zone; the offense CONSERVATIVE (RB) zone and both defense zones get no bonus.
 */
export function makeZones(
  rng: Rng,
  humanTeam: Team,
  humanSide: 'offense' | 'defense',
  bonus: number,
): Record<ClutchOption, MeterZone> {
  const center = 0.3 + Math.floor(rng.next() * 500) / 1000;
  const zone = (rating: number, zoneBonus = 0): MeterZone => {
    const green = greenHalfWidth(rating, zoneBonus);
    return { center, green, yellow: green + YELLOW_EXTRA };
  };
  if (humanSide === 'offense') {
    return {
      AGGRESSIVE: zone(effectiveRating(humanTeam, 'QB'), bonus),
      CONSERVATIVE: zone(effectiveRating(humanTeam, 'RB')),
    };
  }
  const dst = effectiveRating(humanTeam, 'DST');
  return { AGGRESSIVE: zone(dst), CONSERVATIVE: zone(dst) };
}
