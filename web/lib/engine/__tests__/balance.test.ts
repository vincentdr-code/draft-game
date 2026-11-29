import { describe, expect, it } from 'vitest';
import { autoPlay, decentPolicy, type Policy } from '../autoplay';
import type { Team } from '../types';
import { makeTeam } from './fixtures';

function winRate(human: Team, opponent: Team, policy: Policy = decentPolicy(), games = 1000): number {
  let wins = 0;
  for (let seed = 0; seed < games; seed++) {
    if (autoPlay(human, opponent, seed, policy).result.winner === 'human') wins++;
  }
  return wins / games;
}

// Deterministic (fixed seeds). A failure means balance shifted after a constant change, not flakiness - retune, don't widen ranges.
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

  it('no single offense strategy dominates', () => {
    const base = decentPolicy();
    const alwaysAir: Policy = (p, d) =>
      p.kind === 'call' && p.offense === 'human' ? { kind: 'call', call: 'AIR', power: false } : base(p, d);
    expect(winRate(makeTeam('A', 75), makeTeam('B', 75), alwaysAir)).toBeLessThan(0.8);
  });
});
