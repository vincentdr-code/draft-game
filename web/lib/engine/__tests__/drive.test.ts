import { describe, expect, it } from 'vitest';
import { OFF_CALL_MULT } from '../calls';
import { BASE_DRIVE_SECONDS, outcomeWeights, resolveDrive } from '../drive';
import { createRng } from '../rng';

const share = (w: Record<string, number>, k: string) => w[k] / Object.values(w).reduce((a, b) => a + b, 0);

describe('outcomeWeights', () => {
  it('raises touchdown share as the edge grows', () => {
    expect(share(outcomeWeights(0.5, 'FEED', 'BASE'), 'TD')).toBeGreaterThan(
      share(outcomeWeights(-0.5, 'FEED', 'BASE'), 'TD'),
    );
  });

  it('makes AIR riskier than FEED', () => {
    expect(share(outcomeWeights(0, 'AIR', 'BASE'), 'TURNOVER')).toBeGreaterThan(
      share(outcomeWeights(0, 'FEED', 'BASE'), 'TURNOVER'),
    );
    expect(share(outcomeWeights(0, 'AIR', 'BASE'), 'TD')).toBeGreaterThan(share(outcomeWeights(0, 'FEED', 'BASE'), 'TD'));
  });

  it('makes BLITZ force more turnovers than COVER', () => {
    expect(share(outcomeWeights(0, 'FEED', 'BLITZ'), 'TURNOVER')).toBeGreaterThan(
      share(outcomeWeights(0, 'FEED', 'COVER'), 'TURNOVER'),
    );
  });

  it('moves all touchdown weight to field goals when capped', () => {
    const w = outcomeWeights(0, 'FEED', 'BASE', { capAtFieldGoal: true });
    expect(w.TD).toBe(0);
    expect(w.FG).toBeGreaterThan(outcomeWeights(0, 'FEED', 'BASE').FG);
  });
});

describe('resolveDrive', () => {
  it('is deterministic for a seed', () => {
    expect(resolveDrive(createRng(11), 0.2, 'AIR', 'BLITZ')).toEqual(resolveDrive(createRng(11), 0.2, 'AIR', 'BLITZ'));
  });

  it('keeps duration within 0.6x to 1.4x of the call clock', () => {
    const rng = createRng(12);
    const base = BASE_DRIVE_SECONDS * OFF_CALL_MULT.BLEED.clock;
    for (let i = 0; i < 200; i++) {
      const { duration } = resolveDrive(rng, 0, 'BLEED', 'BASE');
      expect(duration).toBeGreaterThanOrEqual(Math.floor(base * 0.6));
      expect(duration).toBeLessThanOrEqual(Math.ceil(base * 1.4));
    }
  });

  it('halves the clock with a clock multiplier of 0.5', () => {
    const full = resolveDrive(createRng(13), 0, 'FEED', 'BASE').duration;
    const half = resolveDrive(createRng(13), 0, 'FEED', 'BASE', { clockMult: 0.5 }).duration;
    expect(Math.abs(half - full / 2)).toBeLessThanOrEqual(1);
  });
});
