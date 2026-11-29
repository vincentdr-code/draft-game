import { describe, expect, it } from 'vitest';
import { autoPlay, randomPolicy, type Policy } from '../autoplay';
import type { Team } from '../types';
import { makeTeam } from './fixtures';

/** Random calls and clutch options, but taps land within ±0.2 of the zone center, like a decent human. */
const decentPolicy: Policy = (p, driver) => {
  if (p.kind === 'call') return randomPolicy(p, driver);
  const option = driver.pick(p.options);
  const meter = Math.min(1, Math.max(0, p.zones[option].center + (driver.next() - 0.5) * 0.4));
  return { kind: 'clutch', option, meter, tapMs: 300 };
};

function winRate(human: Team, opponent: Team, games = 1000): number {
  let wins = 0;
  for (let seed = 0; seed < games; seed++) {
    if (autoPlay(human, opponent, seed, decentPolicy).result.winner === 'human') wins++;
  }
  return wins / games;
}

describe('balance (spec section 12)', () => {
  it('a tier-stronger team wins most but not all games', () => {
    const rate = winRate(makeTeam('S', 85), makeTeam('A', 70));
    expect(rate).toBeGreaterThan(0.6);
    expect(rate).toBeLessThan(0.85);
  });

  it('a tier-weaker team still wins sometimes', () => {
    const rate = winRate(makeTeam('A', 70), makeTeam('S', 85));
    expect(rate).toBeGreaterThan(0.1);
    expect(rate).toBeLessThan(0.4);
  });

  it('equal teams split games roughly evenly', () => {
    const rate = winRate(makeTeam('A', 75), makeTeam('B', 75));
    expect(rate).toBeGreaterThan(0.35);
    expect(rate).toBeLessThan(0.65);
  });
});
