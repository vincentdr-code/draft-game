import { describe, expect, it } from 'vitest';
import {
  OFFENSE_WEIGHTS,
  coachAdjustment,
  defenseStrength,
  edge,
  effectiveRating,
  offenseStrength,
} from '../strength';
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

  it('weights a single high QB by 0.35 after BALANCED bonus', () => {
    const team = makeTeam('A', 70, 'BALANCED', 70, { QB: 90 });
    expect(offenseStrength(team)).toBeCloseTo(79);
  });

  it('applies AIR_RAID and GROUND_POUND offense bonuses to their slots', () => {
    expect(offenseStrength(makeTeam('A', 70, 'AIR_RAID', 70))).toBeCloseTo(72.75);
    expect(offenseStrength(makeTeam('A', 70, 'GROUND_POUND', 70))).toBeCloseTo(71.75);
  });

  it('keeps offense unchanged under DEFENSIVE and defense unchanged under AIR_RAID', () => {
    expect(offenseStrength(makeTeam('A', 70, 'DEFENSIVE', 70))).toBeCloseTo(70);
    expect(defenseStrength(makeTeam('A', 70, 'AIR_RAID', 70))).toBeCloseTo(70);
  });

  it('gives a negative coach adjustment for a 50-rated coach', () => {
    const team = makeTeam('A', 70, 'BALANCED', 50);
    expect(coachAdjustment(team)).toBeCloseTo(-2);
    expect(defenseStrength(team)).toBeCloseTo(70);
  });

  it('returns an unclamped edge that is antisymmetric', () => {
    const offense = makeTeam('A', 90, 'BALANCED', 70);
    const defense = makeTeam('B', 70, 'BALANCED', 70);
    expect(edge(offense, defense)).toBeCloseTo(0.5);
    expect(edge(defense, offense)).toBeCloseTo(-edge(offense, defense));
  });

  it('has offense weights that sum to 1', () => {
    const total = OFFENSE_WEIGHTS.reduce((sum, [, weight]) => sum + weight, 0);
    expect(total).toBeCloseTo(1);
  });
});
