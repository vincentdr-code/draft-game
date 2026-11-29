import { describe, expect, it } from 'vitest';
import { coachAdjustment, defenseStrength, edge, effectiveRating, offenseStrength } from '../strength';
import { makeTeam } from './fixtures';

describe('strength', () => {
  it('applies the scheme bonus only to its slots', () => {
    const team = makeTeam('A', 70, 'AIR_RAID');
    expect(effectiveRating(team, 'QB')).toBe(75);
    expect(effectiveRating(team, 'WR')).toBe(75);
    expect(effectiveRating(team, 'RB')).toBe(70);
  });

  it('weights offense slots and adds +2 everywhere for BALANCED', () => {
    expect(offenseStrength(makeTeam('A', 70, 'BALANCED'))).toBeCloseTo(72);
  });

  it('uses D/ST plus scheme for defense', () => {
    expect(defenseStrength(makeTeam('A', 70, 'DEFENSIVE'))).toBeCloseTo(75);
  });

  it('adds a coach adjustment of (rating - 70) / 10', () => {
    expect(coachAdjustment(makeTeam('A', 70, 'BALANCED', 90))).toBeCloseTo(2);
    expect(offenseStrength(makeTeam('A', 70, 'BALANCED', 90))).toBeCloseTo(74);
  });

  it('gives zero edge between identical teams and clamps extremes', () => {
    expect(edge(makeTeam('A', 70), makeTeam('B', 70))).toBeCloseTo(0);
    expect(edge(makeTeam('A', 99), makeTeam('B', 0))).toBe(1.5);
    expect(edge(makeTeam('A', 0), makeTeam('B', 99))).toBe(-1.5);
  });
});
